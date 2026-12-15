"""Provider-neutral model calls for the manager and red team.

No model is called unless both the API key and the model name are set.
The default provider is an OpenAI-compatible chat endpoint; Anthropic and
Gemini are supported when the provider is set explicitly.
"""
import json
import os
import urllib.error
import urllib.request


def _env(policy, key, default=None):
    name = policy.get(key)
    if not name:
        return default
    return os.environ.get(name) or default


def is_configured(policy):
    return bool(_env(policy, "api_key_env") and _env(policy, "model_env"))


def _extract_json(text):
    if not isinstance(text, str):
        return None
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = cleaned.strip("`")
        if cleaned.startswith("json"):
            cleaned = cleaned[4:]
    start, end = cleaned.find("{"), cleaned.rfind("}")
    if start < 0 or end <= start:
        return None
    try:
        value = json.loads(cleaned[start:end + 1])
        return value if isinstance(value, dict) else None
    except Exception:
        return None


def _openai(policy, key, model, system, user, temperature):
    url = _env(policy, "api_url_env", "https://api.openai.com/v1/chat/completions")
    body = {
        "model": model,
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
        "temperature": temperature,
        "max_tokens": policy.get("max_tokens", 700),
    }
    req = urllib.request.Request(url, data=json.dumps(body).encode(), headers={
        "Authorization": "Bearer " + key,
        "Content-Type": "application/json",
    })
    with urllib.request.urlopen(req, timeout=policy.get("timeout_seconds", 25)) as resp:
        payload = json.loads(resp.read().decode())
    text = payload["choices"][0]["message"]["content"]
    return text, "openai"


def _anthropic(policy, key, model, system, user, temperature):
    url = _env(policy, "api_url_env", "https://api.anthropic.com/v1/messages")
    body = {
        "model": model,
        "max_tokens": 900,
        "temperature": temperature,
        "system": system,
        "messages": [{"role": "user", "content": user}],
    }
    req = urllib.request.Request(url, data=json.dumps(body).encode(), headers={
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json",
    })
    with urllib.request.urlopen(req, timeout=25) as resp:
        payload = json.loads(resp.read().decode())
    text = "".join(part.get("text", "") for part in payload.get("content", []))
    return text, "anthropic"


def _gemini(policy, key, model, system, user, temperature):
    base = _env(policy, "api_url_env", "https://generativelanguage.googleapis.com/v1beta")
    url = f"{base.rstrip('/')}/models/{model}:generateContent?key={key}"
    body = {
        "contents": [{"parts": [{"text": system + "\n\n" + user}]}],
        "generationConfig": {"temperature": temperature},
    }
    req = urllib.request.Request(url, data=json.dumps(body).encode(), headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=25) as resp:
        payload = json.loads(resp.read().decode())
    text = "".join(part.get("text", "") for part in payload["candidates"][0]["content"].get("parts", []))
    return text, "gemini"


def call_model(policy, system, user, temperature=None):
    if not is_configured(policy):
        return {"status": "rules_only", "message": "No model key and model name are configured; the deterministic rule path ran."}
    key = _env(policy, "api_key_env")
    model = _env(policy, "model_env")
    provider = (_env(policy, "provider_env", policy.get("default_provider", "openai")) or "openai").lower()
    temp = policy.get("temperature", 0) if temperature is None else temperature
    try:
        if provider in ("anthropic", "claude"):
            text, provider = _anthropic(policy, key, model, system, user, temp)
        elif provider in ("gemini", "google"):
            text, provider = _gemini(policy, key, model, system, user, temp)
        else:
            text, provider = _openai(policy, key, model, system, user, temp)
        return {"status": "ok", "provider": provider, "model": model, "text": text, "json": _extract_json(text)}
    except urllib.error.HTTPError as exc:
        return {"status": "error", "provider": provider, "model": model, "message": f"HTTP {exc.code}"}
    except Exception as exc:
        return {"status": "error", "provider": provider, "model": model, "message": type(exc).__name__}
