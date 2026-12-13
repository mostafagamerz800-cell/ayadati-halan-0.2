# -*- coding: utf-8 -*-
"""تشغيل الموديلين على جهاز العيادة.

- الرد: llama-server (llama.cpp) بيشتغل كعملية منفصلة على 127.0.0.1،
  والجسر بيكلمه على /v1/chat/completions. مفيش مكتبات بايثون للموديل.
- التحويل: faster-whisper (CTranslate2) جوّه نفس العملية.

كل حاجة على 127.0.0.1 — مفيش موديل بيبعت حاجة للإنترنت.
"""

import json
import os
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request

DEFAULTS = {
    "host": "0.0.0.0",
    "port": 8777,
    "llama_server": "bin/llama-server",
    "gguf": "models/ayadati-halan-v3-Q4_K_M.gguf",
    "llama_port": 8091,
    "threads": 0,
    "ctx": 4096,
    "max_tokens": 220,
    "temperature": 0.0,
    "whisper_dir": "models/whisper-small-arazn-ct2",
    "whisper_compute": "int8",
    "whisper_language": "ar",
    "whisper_beam": 1,
    "whisper_idle_unload_s": 900,
    "model_name": "ayadati-halan-v3 Q4_K_M",
}


def load_config(root):
    cfg = dict(DEFAULTS)
    path = os.path.join(root, "config.json")
    if os.path.exists(path):
        try:
            with open(path, encoding="utf-8") as fh:
                cfg.update(json.load(fh))
        except Exception as exc:  # config بايظ مايوقفش الجسر
            print("config.json مقروءش: %s" % exc, file=sys.stderr)
    for key in ("llama_server", "gguf", "whisper_dir"):
        value = cfg.get(key) or ""
        if value and not os.path.isabs(value):
            cfg[key] = os.path.normpath(os.path.join(root, value))
    if not cfg.get("threads"):
        cfg["threads"] = max(2, (os.cpu_count() or 4) // 2)
    return cfg


class EngineError(RuntimeError):
    pass


class LlamaServer:
    """عملية llama-server واحدة، بتقوم أول مرة تتحتاج وبتفضل شغالة."""

    def __init__(self, cfg):
        self.cfg = cfg
        self._proc = None
        self._lock = threading.Lock()
        self._chat_lock = threading.Lock()
        self.state = "idle"          # idle | loading | ready | error
        self.error = None
        self.started_at = None

    @property
    def base_url(self):
        return "http://127.0.0.1:%d" % int(self.cfg["llama_port"])

    def _health(self, timeout=2):
        try:
            with urllib.request.urlopen(self.base_url + "/health", timeout=timeout) as r:
                return r.status == 200
        except Exception:
            return False

    def ensure(self, timeout_s=300):
        with self._lock:
            if self.state == "ready" and self._proc and self._proc.poll() is None:
                return
            if self.state == "loading":
                # عملية تحميل شغالة في ثريد تاني — نستنى عليها
                for _ in range(timeout_s):
                    if self.state != "loading":
                        break
                    time.sleep(1)
                if self.state == "ready":
                    return
                raise EngineError(self.error or "الموديل لسه بيتحمّل")
            self.state = "loading"
            self.error = None
            try:
                self._spawn(timeout_s)
                self.state = "ready"
                self.started_at = time.time()
            except Exception as exc:
                self.state = "error"
                self.error = str(exc)
                raise EngineError(self.error)

    def _spawn(self, timeout_s):
        exe = self.cfg["llama_server"]
        model = self.cfg["gguf"]
        # على ويندوز الملف بيبقى llama-server.exe والمسار في الكونفيج من غير اللاحقة
        if not os.path.exists(exe) and os.name == "nt" and os.path.exists(exe + ".exe"):
            exe = exe + ".exe"
        if not os.path.exists(exe):
            raise EngineError("مش لاقي llama-server على المسار: %s" % exe)
        if not os.path.exists(model):
            raise EngineError("مش لاقي ملف الموديل على المسار: %s" % model)
        cmd = [
            exe, "-m", model,
            "-c", str(self.cfg["ctx"]),
            "-t", str(self.cfg["threads"]),
            "--host", "127.0.0.1",
            "--port", str(self.cfg["llama_port"]),
            "-np", "1",
            "--no-webui",
        ]
        log_path = os.path.join(os.path.dirname(model), "llama-server.log")
        creation = 0
        if os.name == "nt":
            creation = getattr(subprocess, "CREATE_NO_WINDOW", 0)
        log = open(log_path, "ab", buffering=0)
        self._proc = subprocess.Popen(
            cmd, stdout=log, stderr=subprocess.STDOUT, creationflags=creation
        )
        deadline = time.time() + timeout_s
        while time.time() < deadline:
            if self._proc.poll() is not None:
                tail = ""
                try:
                    with open(log_path, "rb") as fh:
                        fh.seek(max(0, os.path.getsize(log_path) - 2000))
                        tail = fh.read().decode("utf-8", "replace")
                except Exception:
                    pass
                raise EngineError("llama-server وقف وهو بيحمّل. آخر اللوج:\n" + tail)
            if self._health():
                return
            time.sleep(1.5)
        raise EngineError("الموديل محمّلش في %d ثانية. شوف %s" % (timeout_s, log_path))

    def chat(self, messages, max_tokens=None, temperature=None, timeout=600):
        self.ensure()
        body = json.dumps({
            "messages": messages,
            "temperature": self.cfg["temperature"] if temperature is None else temperature,
            "max_tokens": max_tokens or self.cfg["max_tokens"],
            "stop": ["<|im_end|>"],
        }).encode("utf-8")
        req = urllib.request.Request(
            self.base_url + "/v1/chat/completions",
            data=body,
            headers={"Content-Type": "application/json"},
        )
        with self._chat_lock:  # llama-server بنسخة slot واحدة
            t0 = time.time()
            try:
                with urllib.request.urlopen(req, timeout=timeout) as r:
                    data = json.loads(r.read().decode("utf-8"))
            except urllib.error.HTTPError as exc:
                raise EngineError("llama-server رفض الطلب: %s" % exc.read()[:300])
            except Exception as exc:
                raise EngineError("مش قادر أوصل لـ llama-server: %s" % exc)
            elapsed = time.time() - t0
        choice = (data.get("choices") or [{}])[0]
        text = (choice.get("message") or {}).get("content", "")
        usage = data.get("usage") or {}
        return text, usage, elapsed

    def stop(self):
        proc = self._proc
        self._proc = None
        self.state = "idle"
        if proc and proc.poll() is None:
            try:
                proc.terminate()
                proc.wait(timeout=10)
            except Exception:
                try:
                    proc.kill()
                except Exception:
                    pass


class Whisper:
    """faster-whisper على موديل arazn (Egyptian Arabic small)."""

    def __init__(self, cfg):
        self.cfg = cfg
        self._model = None
        self._lock = threading.Lock()
        self._run_lock = threading.Lock()
        self.state = "idle"
        self.error = None
        self.last_used = 0.0

    def ensure(self):
        with self._lock:
            if self._model is not None:
                return
            self.state = "loading"
            self.error = None
            try:
                from faster_whisper import WhisperModel
                path = self.cfg["whisper_dir"]
                if not os.path.isdir(path):
                    raise EngineError("مش لاقي موديل التحويل على المسار: %s" % path)
                self._model = WhisperModel(
                    path, device="cpu", compute_type=self.cfg["whisper_compute"],
                    cpu_threads=self.cfg["threads"],
                )
                self.state = "ready"
            except EngineError:
                self.state = "error"
                raise
            except Exception as exc:
                self.state = "error"
                self.error = str(exc)
                raise EngineError("موديل التحويل محمّلش: %s" % exc)

    def transcribe(self, audio_path, language=None, prompt=None):
        self.ensure()
        lang = language or self.cfg["whisper_language"]
        t0 = time.time()
        with self._run_lock:
            segments, info = self._model.transcribe(
                audio_path,
                language=lang,
                beam_size=int(self.cfg["whisper_beam"]),
                vad_filter=True,
                vad_parameters={"min_silence_duration_ms": 400},
                initial_prompt=prompt or None,
                condition_on_previous_text=False,
            )
            segs = []
            for s in segments:
                segs.append({
                    "start": round(float(s.start), 2),
                    "end": round(float(s.end), 2),
                    "text": s.text.strip(),
                })
        elapsed = time.time() - t0
        self.last_used = time.time()
        text = " ".join(s["text"] for s in segs).strip()
        duration = float(getattr(info, "duration", 0.0) or 0.0)
        return {
            "text": text,
            "segments": segs,
            "duration_s": round(duration, 2),
            "elapsed_s": round(elapsed, 2),
            "rtf": round(elapsed / duration, 2) if duration else None,
            "language": getattr(info, "language", lang),
        }

    def maybe_unload(self):
        idle = time.time() - (self.last_used or time.time())
        if self._model is not None and idle > self.cfg["whisper_idle_unload_s"]:
            with self._lock:
                self._model = None
                self.state = "idle"
