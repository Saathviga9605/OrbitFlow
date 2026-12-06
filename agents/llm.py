"""Minimal chat client for the policy agents. Never used in the real-time beam loop.

Providers are tried in order: OpenAI (gpt-4o-mini, cheap and fast) if OPENAI_API_KEY is set, then free OpenRouter models
if OPENROUTER_API_KEY is set. Keys come from the environment or a local, git-ignored .env file and are never logged.
Override the order with ORBITFLOW_LLM_MODELS, e.g. "openai:gpt-4o-mini,openrouter:google/gemma-4-31b-it:free".
"""
from __future__ import annotations

import json
import os
import time
import urllib.error
import urllib.request

from utils.config import ROOT

URLS = {"openai": "https://api.openai.com/v1/chat/completions", "openrouter": "https://openrouter.ai/api/v1/chat/completions"}
# An OpenAI-compatible gateway (OPENAI_BASE_URL) replaces api.openai.com. Its default model is the cheapest one it offers by
# public list price: Claude Haiku 5.5 ($0.10 in / $0.50 out per million tokens, checked December 2026).
GATEWAY_MODEL = "claude-haiku-5-5"
KEYS = {"openai": "OPENAI_API_KEY", "openrouter": "OPENROUTER_API_KEY"}
MODELS = ["openai:gpt-4o-mini", "openrouter:nvidia/nemotron-3-ultra-550b-a55b:free", "openrouter:google/gemma-4-31b-it:free"]


class LLMError(RuntimeError):
    pass


def setting(name: str) -> str | None:
    if os.environ.get(name):
        return os.environ[name].strip()
    path = os.path.join(ROOT, ".env")
    if os.path.exists(path):
        with open(path, encoding="utf8") as f:
            for line in f:
                if line.startswith(name + "="):
                    return line.split("=", 1)[1].strip() or None
    return None


def url(provider: str) -> str:
    base = setting("OPENAI_BASE_URL") if provider == "openai" else None
    return base.rstrip("/") + "/chat/completions" if base else URLS[provider]


def api_key(provider: str = "openrouter") -> str | None:
    name = KEYS[provider]
    if os.environ.get(name):
        return os.environ[name].strip()
    path = os.path.join(ROOT, ".env")
    if os.path.exists(path):
        with open(path, encoding="utf8") as f:
            for line in f:
                if line.startswith(name + "="):
                    return line.split("=", 1)[1].strip() or None
    return None


def models() -> list[tuple[str, str]]:
    """(provider, model) pairs whose key is available, in order of preference."""
    env = os.environ.get("ORBITFLOW_LLM_MODELS")
    raw = [m.strip() for m in env.split(",") if m.strip()] if env else MODELS
    pairs = [tuple(m.split(":", 1)) for m in raw]
    if not env and setting("OPENAI_BASE_URL"):
        pairs = [("openai", setting("OPENAI_MODEL") or GATEWAY_MODEL)] + [x for x in pairs if x[0] != "openai"]
    return [(p, m) for p, m in pairs if p in URLS and api_key(p)]


def parse_json(text: str) -> dict:
    """The first JSON object in a reply (models sometimes wrap it in prose or code fences)."""
    start, end = text.find("{"), text.rfind("}")
    if start < 0 or end <= start:
        raise ValueError("no JSON object in reply")
    return json.loads(text[start:end + 1])


def chat_json(system: str, user: str, max_tokens: int = 5000, timeout: int = 150) -> dict:
    """One JSON reply. Returns {"data", "model", "latency_s", "usage", "reasoning"}; raises LLMError if every model fails."""
    todo = models()
    if not todo:
        raise LLMError("no OPENAI_API_KEY or OPENROUTER_API_KEY set")
    errors = []
    for provider, model in todo:
        body = {"model": model, "temperature": 0, "max_tokens": max_tokens,
                "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}]}
        if provider == "openai" and setting("OPENAI_BASE_URL"):
            body.pop("temperature")   # the gateway's Haiku 5.5 accepts only its default temperature, and no response_format
        else:
            body["response_format"] = {"type": "json_object"}
        if provider == "openrouter":
            body.update(max_tokens=max(max_tokens, 6000), reasoning={"effort": "low"})
        headers = {"Authorization": f"Bearer {api_key(provider)}", "Content-Type": "application/json"}
        if provider == "openrouter":
            headers["X-Title"] = "OrbitFlow policy council"
        t0 = time.time()
        try:
            with urllib.request.urlopen(urllib.request.Request(url(provider), json.dumps(body).encode(), headers), timeout=timeout) as r:
                resp = json.load(r)
            choice = resp["choices"][0]
            msg = choice["message"]
            if not (msg.get("content") or "").strip():
                raise ValueError(f"empty reply, finish_reason={choice.get('finish_reason')}")
            return {"data": parse_json(msg["content"]), "model": resp.get("model", model), "latency_s": round(time.time() - t0, 2),
                    "usage": {k: resp.get("usage", {}).get(k) for k in ("prompt_tokens", "completion_tokens")},
                    "reasoning": (msg.get("reasoning") or "")[:4000]}
        except urllib.error.HTTPError as e:
            errors.append(f"{model}: HTTP {e.code}")
        except (urllib.error.URLError, TimeoutError, OSError) as e:
            errors.append(f"{model}: {type(e).__name__}")
        except (KeyError, IndexError, ValueError) as e:
            errors.append(f"{model}: unusable reply ({e})")
    raise LLMError("; ".join(errors))
