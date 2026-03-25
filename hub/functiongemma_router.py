import json
import os
import random
import threading
from collections import deque
from typing import Dict, List, Optional, Tuple

import torch
from transformers import AutoModelForCausalLM, AutoTokenizer
from peft import LoraConfig, get_peft_model, PeftModel


class FunctionGemmaRouter:
    def __init__(
        self,
        model_id: str,
        adapter_path: str,
        buffer_size: int = 100,
        max_new_tokens: int = 128,
        learning_rate: float = 2e-5,
        confidence_floor: float = 0.7,
        save_every: int = 5,
    ) -> None:
        self.model_id = model_id
        self.adapter_path = adapter_path
        self.buffer_size = buffer_size
        self.max_new_tokens = max_new_tokens
        self.learning_rate = learning_rate
        self.confidence_floor = confidence_floor
        self.save_every = save_every

        self.lock = threading.Lock()
        self.replay_buffer: deque[Tuple[str, str]] = deque(maxlen=buffer_size)
        self.update_count = 0

        # Tokenizer
        try:
            self.tokenizer = AutoTokenizer.from_pretrained(model_id, fix_mistral_regex=True)
        except TypeError:
            # Older transformers versions do not accept fix_mistral_regex.
            self.tokenizer = AutoTokenizer.from_pretrained(model_id)
        if self.tokenizer.pad_token is None:
            self.tokenizer.pad_token = self.tokenizer.eos_token

        # Base model (CPU)
        dtype = torch.float32
        base_model = AutoModelForCausalLM.from_pretrained(
            model_id,
            torch_dtype=dtype,
            device_map="cpu",
        )

        # LoRA adapter
        if os.path.exists(adapter_path):
            self.model = PeftModel.from_pretrained(base_model, adapter_path)
        else:
            peft_config = LoraConfig(
                r=16,
                lora_alpha=32,
                target_modules=["q_proj", "v_proj"],
                lora_dropout=0.05,
                bias="none",
                task_type="CAUSAL_LM",
            )
            self.model = get_peft_model(base_model, peft_config)

        self.optimizer = torch.optim.AdamW(self.model.parameters(), lr=learning_rate)

    def format_prompt(self, intent: dict, registry: List[dict]) -> str:
        skill_lines = []
        for skill in registry:
            skill_lines.append({
                "name": skill.get("name"),
                "domain": skill.get("domain"),
                "description": skill.get("description", ""),
                "allowed_tasks": (skill.get("purpose") or {}).get("allowed_tasks", []),
            })

        routing_domain = intent.get("domain") or self._infer_domain(intent)
        intent_payload = {
            "target_mode": intent.get("target_mode"),
            "requested_outcome": intent.get("requested_outcome"),
            "execution_payload": intent.get("execution_payload", {}),
        }
        if routing_domain:
            intent_payload["domain"] = routing_domain

        system = (
            "You are FunctionGemma, a tool routing model. "
            "Choose exactly one skill from the provided list. "
            "Respond ONLY with JSON: {\"selected_skill\": string, \"semantic_fit\": number, \"rationale\": string}. "
            "\"semantic_fit\" must be a number between 0 and 1 indicating language fit only."
        )
        user = json.dumps({
            "intent": intent_payload,
            "skills": skill_lines,
            "allowed_skill_names": [s.get("name") for s in registry],
        })

        return (
            f"<start_of_turn>system\n{system}<end_of_turn>\n"
            f"<start_of_turn>user\n{user}<end_of_turn>\n"
            f"<start_of_turn>model\n"
        )

    def _extract_json_candidates(self, raw: str) -> List[dict]:
        candidates = []
        i = 0
        while i < len(raw):
            start = raw.find("{", i)
            if start == -1:
                break
            depth = 0
            end = None
            for j in range(start, len(raw)):
                if raw[j] == "{":
                    depth += 1
                elif raw[j] == "}":
                    depth -= 1
                    if depth == 0:
                        end = j
                        break
            if end is None:
                break
            blob = raw[start:end + 1]
            try:
                payload = json.loads(blob)
                if isinstance(payload, dict):
                    candidates.append(payload)
            except json.JSONDecodeError:
                pass
            i = end + 1
        return candidates

    def _infer_domain(self, intent: dict) -> Optional[str]:
        text = " ".join(filter(None, [
            str(intent.get("requested_outcome") or ""),
            str((intent.get("execution_payload") or {}).get("raw_text") or ""),
        ])).lower()

        if any(token in text for token in ("/var/", "/etc/", "/home/", "/tmp/", "syslog", "file", "directory")):
            return "system"
        if any(token in text for token in ("select ", " from ", " where ", " join ", "sql", "database")):
            return "data"
        if any(token in text for token in ("git ", "commit", "branch", "pull request", "repository")):
            return "coding"
        return None

    def _compute_evidence_score(self, manifest: dict) -> float:
        if not manifest:
            return 0.5
        counters = (manifest.get("evidence_log") or {}).get("counters", {})
        total_runs = float(counters.get("total_runs", 0) or 0)
        total_successes = float(counters.get("total_successes", 0) or 0)
        success_rate = (total_successes / total_runs) if total_runs > 0 else 0.5
        schema_failures = float(counters.get("schema_failures", 0) or 0)
        schema_match_from_counters = (
            (1.0 - (schema_failures / total_runs)) if total_runs > 0 else success_rate
        )

        observation = manifest.get("observation_metadata") or {}
        schema_match_rate = observation.get("output_schema_match_rate")
        if schema_match_rate is None:
            schema_match_rate = schema_match_from_counters
        else:
            try:
                schema_match_rate = float(schema_match_rate)
            except (TypeError, ValueError):
                schema_match_rate = schema_match_from_counters
        schema_match_rate = max(schema_match_from_counters, schema_match_rate)
        timeout_rate = float(observation.get("timeout_rate", 0.0) or 0.0)
        timeout_rate = max(0.0, min(1.0, timeout_rate))

        base = (0.6 * float(success_rate)) + (0.4 * float(schema_match_rate))
        base *= (1.0 - timeout_rate)

        drift_flags = observation.get("drift_flags") or []
        drift_penalty = min(0.2, 0.05 * len(drift_flags))
        score = base - drift_penalty
        return max(0.0, min(1.0, score))

    def _combine_confidence(self, semantic_fit: float, evidence_score: float) -> float:
        semantic_fit = max(0.0, min(1.0, float(semantic_fit)))
        evidence_score = max(0.0, min(1.0, float(evidence_score)))
        combined = (0.7 * evidence_score) + (0.3 * semantic_fit)
        return round(max(0.0, min(1.0, combined)), 4)

    def predict_skill(self, intent: dict, registry: List[dict]) -> Dict[str, object]:
        prompt = self.format_prompt(intent, registry)
        with self.lock:
            self.model.eval()
            inputs = self.tokenizer(prompt, return_tensors="pt")
            with torch.no_grad():
                outputs = self.model.generate(
                    **inputs,
                    max_new_tokens=self.max_new_tokens,
                    do_sample=False,
                )

            raw = self.tokenizer.decode(outputs[0][inputs.input_ids.shape[1]:], skip_special_tokens=True).strip()

        candidates = self._extract_json_candidates(raw)
        if not candidates:
            return {"selected_skill": "ROUTING_REVIEW", "confidence_score": 0.0, "routing_logic": raw}

        allowed = {s.get("name") for s in registry}
        intent_domain = (intent.get("domain") or "").lower()

        # Collect distinct candidates in order
        ordered_candidates: List[dict] = []
        seen = set()
        for cand in candidates:
            name = cand.get("selected_skill")
            if not name or name not in allowed or name in seen:
                continue
            seen.add(name)
            ordered_candidates.append(cand)

        if not ordered_candidates:
            return {"selected_skill": "ROUTING_REVIEW", "confidence_score": 0.0, "routing_logic": raw}

        # Prefer candidates whose registry domain matches intent domain
        def domain_match(skill_name: str) -> bool:
            manifest = next((s for s in registry if s.get("name") == skill_name), None)
            if not manifest or not intent_domain:
                return False
            domains = manifest.get("domain", [])
            if isinstance(domains, str):
                domains = [domains]
            return any(str(d).lower() == intent_domain for d in domains)

        matching = [c for c in ordered_candidates if domain_match(c.get("selected_skill"))]

        def success_rate(skill_name: str) -> float:
            manifest = next((s for s in registry if s.get("name") == skill_name), None)
            if not manifest:
                return 0.0
            counters = (manifest.get("evidence_log") or {}).get("counters", {})
            total_runs = float(counters.get("total_runs", 0) or 0)
            total_successes = float(counters.get("total_successes", 0) or 0)
            return (total_successes / total_runs) if total_runs > 0 else 0.0

        payload = None
        if matching:
            payload = max(matching, key=lambda c: success_rate(c.get("selected_skill")))
        else:
            payload = ordered_candidates[0]
        if payload is None:
            return {"selected_skill": "ROUTING_REVIEW", "confidence_score": 0.0, "routing_logic": raw}

        selected_skill = payload.get("selected_skill")
        semantic_fit = payload.get("semantic_fit", payload.get("confidence"))
        try:
            semantic_fit = float(semantic_fit) if semantic_fit is not None else 0.5
        except (TypeError, ValueError):
            semantic_fit = 0.5
        rationale = payload.get("rationale", "")

        if not selected_skill or selected_skill not in allowed:
            return {"selected_skill": "ROUTING_REVIEW", "confidence_score": 0.0, "routing_logic": "invalid_skill"}

        manifest = next((s for s in registry if s.get("name") == selected_skill), None)
        evidence_score = self._compute_evidence_score(manifest)
        confidence = self._combine_confidence(semantic_fit, evidence_score)

        return {
            "selected_skill": selected_skill,
            "confidence_score": confidence,
            "routing_logic": rationale,
        }

    def update_from_telemetry(self, prompt: str, ideal_tool_call: str, confidence: float) -> Optional[float]:
        if confidence < self.confidence_floor:
            return None

        with self.lock:
            self.model.train()
            self.replay_buffer.append((prompt, ideal_tool_call))

            batch_size = min(len(self.replay_buffer), 4)
            samples = random.sample(self.replay_buffer, batch_size)
            if (prompt, ideal_tool_call) not in samples:
                samples[0] = (prompt, ideal_tool_call)

            total_loss = 0.0
            for mem_prompt, mem_ideal in samples:
                full_text = mem_prompt + mem_ideal + self.tokenizer.eos_token
                inputs = self.tokenizer(full_text, return_tensors="pt", truncation=True, max_length=512)
                outputs = self.model(**inputs, labels=inputs["input_ids"])
                loss = outputs.loss
                loss.backward()
                total_loss += float(loss.item())

            self.optimizer.step()
            self.optimizer.zero_grad()

            self.update_count += 1
            if self.update_count % self.save_every == 0:
                os.makedirs(self.adapter_path, exist_ok=True)
                self.model.save_pretrained(self.adapter_path)

            return total_loss / batch_size
