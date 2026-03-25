import argparse
import json
import os
import urllib.parse
import urllib.request
import urllib.robotparser
from typing import Any, Dict


def _success(payload: Dict[str, Any]) -> Dict[str, Any]:
    result = {"status": "success"}
    result.update(payload)
    return result


def _failure(message: str, status: str = "failure") -> Dict[str, Any]:
    return {"status": status, "content": "", "error": message}


def _robot_allows(url: str, user_agent: str) -> bool:
    parsed = urllib.parse.urlparse(url)
    robots_url = f"{parsed.scheme}://{parsed.netloc}/robots.txt"
    rp = urllib.robotparser.RobotFileParser()
    try:
        rp.set_url(robots_url)
        rp.read()
        return rp.can_fetch(user_agent, url)
    except Exception:
        return True


def handle(payload: Dict[str, Any]) -> Dict[str, Any]:
    url = payload.get("url")
    if not url:
        return _failure("Missing url")

    parsed = urllib.parse.urlparse(str(url))
    if parsed.scheme not in {"http", "https"}:
        return _failure("Only http/https URLs are allowed")

    user_agent = os.environ.get("USER_AGENT", "circuittelligence-os/1.0")
    if not _robot_allows(str(url), user_agent):
        return _failure("Blocked by robots.txt")

    follow_redirects = bool(payload.get("follow_redirects", True))
    max_redirects = int(payload.get("max_redirects") or 5)
    timeout_seconds = int(payload.get("timeout_seconds") or os.environ.get("HTTP_TIMEOUT", "20"))
    headers = payload.get("headers") or {}

    class _NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, req, fp, code, msg, hdrs, newurl):
            return None

    opener = urllib.request.build_opener(_NoRedirect() if not follow_redirects else urllib.request.HTTPRedirectHandler())
    req = urllib.request.Request(
        str(url),
        headers={"User-Agent": user_agent, **{str(k): str(v) for k, v in headers.items()}},
        method="GET",
    )

    try:
        with opener.open(req, timeout=timeout_seconds) as resp:
            content_bytes = resp.read(int(os.environ.get("WEB_FETCH_MAX_BYTES", "1048576")))
            content = content_bytes.decode("utf-8", errors="replace")
            return _success(
                {
                    "content": content,
                    "headers": dict(resp.headers),
                    "status_code": resp.status,
                    "final_url": resp.geturl(),
                }
            )
    except urllib.error.HTTPError as exc:
        return _failure(f"HTTPError: {exc.code}", status="failure")
    except urllib.error.URLError as exc:
        reason = getattr(exc, "reason", exc)
        if "timed out" in str(reason).lower():
            return _failure("Timeout", status="timeout")
        return _failure(f"URLError: {reason}", status="failure")
    except Exception as exc:
        return _failure(f"Fetch failed: {exc}", status="failure")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--payload", required=True, help="JSON payload")
    args = parser.parse_args()
    try:
        payload = json.loads(args.payload)
    except json.JSONDecodeError as exc:
        print(json.dumps(_failure(f"Invalid JSON payload: {exc}")))
        return
    print(json.dumps(handle(payload)))


if __name__ == "__main__":
    main()
