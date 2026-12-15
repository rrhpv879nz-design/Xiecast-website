"""Start and stop one verified local GGUF model as an OpenAI-compatible server."""
from __future__ import annotations

import os
import subprocess
import time
import urllib.error
import urllib.request
from pathlib import Path

MODELS_DIR = Path(os.environ.get("XIE_MODELS_DIR", "/workspace/models"))
LLAMA_SERVER = Path(os.environ.get("LLAMA_SERVER", "/workspace/llama.cpp/build/bin/llama-server"))

ROLES = {
    "manager": {
        "model": "Qwen_Qwen3-8B-Q4_K_M.gguf",
        "port": int(os.environ.get("XIE_MANAGER_PORT", "8081")),
        "alias": "qwen3-8b-manager",
        "prefix": "XIE_MANAGER",
    },
    "red_team": {
        "model": "Meta-Llama-3.1-8B-Instruct-Q4_K_M.gguf",
        "port": int(os.environ.get("XIE_RED_TEAM_PORT", "8082")),
        "alias": "llama-3.1-8b-red-team",
        "prefix": "XIE_RED_TEAM",
    },
}


class LocalServer:
    """Context manager that exposes one role through an OpenAI-compatible endpoint."""

    def __init__(self, role: str):
        if role not in ROLES:
            raise ValueError(f"unknown local model role: {role}")
        self.role = role
        self.spec = ROLES[role]
        self.model = MODELS_DIR / self.spec["model"]
        self.port = self.spec["port"]
        self.url = f"http://127.0.0.1:{self.port}/v1/models"
        self.process = None
        self.log = None
        self._previous = {}

    def _set_env(self):
        prefix = self.spec["prefix"]
        values = {
            f"{prefix}_PROVIDER": "openai",
            f"{prefix}_API_KEY": "local",
            f"{prefix}_MODEL": self.spec["alias"],
            f"{prefix}_API_URL": f"http://127.0.0.1:{self.port}/v1/chat/completions",
        }
        for key, value in values.items():
            self._previous[key] = os.environ.get(key)
            os.environ[key] = value

    def _restore_env(self):
        for key, value in self._previous.items():
            if value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = value

    def _ready(self) -> bool:
        try:
            with urllib.request.urlopen(self.url, timeout=2) as response:
                return response.status == 200
        except (urllib.error.URLError, OSError):
            return False

    def __enter__(self):
        if not LLAMA_SERVER.is_file():
            raise RuntimeError(f"llama-server not found at {LLAMA_SERVER}; build llama.cpp first")
        if not self.model.is_file():
            raise RuntimeError(f"missing model: {self.model}")
        if self._ready():
            raise RuntimeError(f"port {self.port} is already serving a model")

        self._set_env()
        self.log = open(f"/tmp/xie_local_{self.role}.log", "wb")
        try:
            self.process = subprocess.Popen(
                [
                    str(LLAMA_SERVER),
                    "-m", str(self.model),
                    "--host", "127.0.0.1",
                    "--port", str(self.port),
                    "-c", "4096",
                    "-t", "4",
                    "--alias", self.spec["alias"],
                ],
                stdout=self.log,
                stderr=subprocess.STDOUT,
                start_new_session=True,
            )
            deadline = time.time() + 120
            while time.time() < deadline:
                if self.process.poll() is not None:
                    raise RuntimeError(f"local {self.role} model exited during startup; see /tmp/xie_local_{self.role}.log")
                if self._ready():
                    return self
                time.sleep(1)
            raise RuntimeError(f"local {self.role} model did not start; see /tmp/xie_local_{self.role}.log")
        except Exception:
            if self.process and self.process.poll() is None:
                self.process.terminate()
                self.process.wait(timeout=5)
            self.log.close()
            self._restore_env()
            raise

    def __exit__(self, exc_type, exc, tb):
        if self.process and self.process.poll() is None:
            self.process.terminate()
            try:
                self.process.wait(timeout=10)
            except subprocess.TimeoutExpired:
                self.process.kill()
                self.process.wait(timeout=5)
        if self.log:
            self.log.close()
        self._restore_env()
        return False
