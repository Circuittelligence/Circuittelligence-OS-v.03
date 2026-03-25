import { DurableObject } from "cloudflare:workers";

interface AgentRuntimeState {
  runtime_id: string;
  agent_id: string;
  tenant_id: string;
  session_id: string;
  current_phase: string;
  attempt_counter: number;
  status: "idle" | "running" | "waiting" | "completed" | "failed";
  active_lease_id?: string;
  last_error?: string;
  updated_at: string;
}

type DispatchRequest = {
  intent: Record<string, any>;
};

export class AgentRuntime extends DurableObject {
  private runtimeState: AgentRuntimeState | null = null;
  private ctx: DurableObjectState;
  private runtimeEnv: Record<string, any>;

  constructor(ctx: DurableObjectState, env: Record<string, any>) {
    super(ctx, env);
    this.ctx = ctx;
    this.runtimeEnv = env;
  }

  private async loadState(): Promise<AgentRuntimeState> {
    if (this.runtimeState) return this.runtimeState;
    const stored = await this.ctx.storage.get<AgentRuntimeState>("runtime");
    if (stored) {
      this.runtimeState = stored;
      return stored;
    }
    const now = new Date().toISOString();
    this.runtimeState = {
      runtime_id: `rt_${Date.now()}`,
      agent_id: "agent-unknown",
      tenant_id: "tenant-unknown",
      session_id: "session-unknown",
      current_phase: "idle",
      attempt_counter: 0,
      status: "idle",
      updated_at: now,
    };
    await this.ctx.storage.put("runtime", this.runtimeState);
    return this.runtimeState;
  }

  private async saveState(next: AgentRuntimeState): Promise<void> {
    this.runtimeState = next;
    await this.ctx.storage.put("runtime", next);
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/state") {
      const current = await this.loadState();
      return Response.json(current);
    }

    if (request.method === "POST" && url.pathname === "/execute") {
      const current = await this.loadState();
      const payload = (await request.json()) as DispatchRequest;
      const intent = payload.intent;

      const formaStamp = intent?.forma_stamp;
      if (!formaStamp || !['AUTHORIZED_EXECUTION', 'ADMIT'].includes(formaStamp)) {
        return new Response("Invalid FORMA stamp", { status: 403 });
      }

      const now = new Date().toISOString();
      const runningState: AgentRuntimeState = {
        ...current,
        agent_id: intent.agent_id || current.agent_id,
        tenant_id: intent.tenant_id || current.tenant_id,
        session_id: intent.session_id || current.session_id,
        current_phase: "capability_request",
        attempt_counter: current.attempt_counter + 1,
        status: "running",
        updated_at: now,
      };
      await this.saveState(runningState);

      const hubUrl = this.runtimeEnv.HUB_EXECUTION_URL || "http://127.0.0.1:8000";

      const capabilityRequest = {
        requested_capability_class: "skill",
        requested_scope: { domain: intent.domain || "unknown" },
        reasoning_summary: "Agent requires a bounded execution capability to fulfill the intent.",
        context_refs: [],
        priority: 5,
      };

      // Phase 1: hub_dispatch (capability request -> FunctionGemma -> lease)
      const dispatchResponse = await fetch(`${hubUrl}/hub_dispatch`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ intent, capability_request: capabilityRequest }),
      });

      if (!dispatchResponse.ok) {
        const errorBody = await dispatchResponse.text();
        await this.saveState({
          ...runningState,
          current_phase: "failed",
          status: "failed",
          last_error: errorBody,
          updated_at: new Date().toISOString(),
        });
        return new Response(errorBody, { status: dispatchResponse.status });
      }

      const dispatchData = (await dispatchResponse.json()) as {
        selected_skill: string;
        lease_id: string;
        lease?: Record<string, any>;
      };

      const execIntent = {
        ...intent,
        target_skill: dispatchData.selected_skill,
        lease_id: dispatchData.lease_id,
      };

      await this.saveState({
        ...runningState,
        current_phase: "lease_assembled",
        active_lease_id: dispatchData.lease_id,
        updated_at: new Date().toISOString(),
      });

      // Phase 2: execute via HUB
      const execResponse = await fetch(`${hubUrl}/execute`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ intent: execIntent }),
      });

      const execPayload = await execResponse.text();
      const finalState: AgentRuntimeState = {
        ...runningState,
        current_phase: execResponse.ok ? "completed" : "failed",
        status: execResponse.ok ? "completed" : "failed",
        active_lease_id: dispatchData.lease_id,
        last_error: execResponse.ok ? undefined : execPayload,
        updated_at: new Date().toISOString(),
      };
      await this.saveState(finalState);

      return new Response(execPayload, { status: execResponse.status });
    }

    return new Response("Not Found", { status: 404 });
  }
}
