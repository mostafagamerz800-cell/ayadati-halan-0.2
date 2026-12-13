#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""جسر عيادتي حالا — الموديلين على جهاز العيادة، والواجهة بتتكلم معاهم من المتصفح.

    python server.py            # يفتح على http://127.0.0.1:8777

المسارات:
    GET  /                      صفحة الطبيب (تشتغل على الموبايل)
    GET  /health                حالة الموديلين
    POST /api/reply             {"message": "...", "clinic": {...}, "history": [...]}
    POST /api/transcribe        صوت خام في البودي (webm/wav/ogg/m4a/mp3)
    POST /api/guard             {"text": "..."} فحص أرقام وأدوية على نص معدّل
    POST /api/warm              تحميل الموديلين قبل أول استخدام

مفيش أي بيانات بتخرج من الجهاز. مفيش تسجيل ولا لوج للمحتوى.
"""

import argparse
import json
import os
import re
import sys
import tempfile
import threading
import time
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

ROOT = os.path.dirname(os.path.abspath(__file__))


def _ensure_streams():
    """لما البرنامج يشتغل من غير شباك (pythonw) مفيش stdout/stderr،
    و print بيكسر. بنحوّل الاتنين لملف لوج جوه مجلد البرنامج."""
    if sys.stdout is not None and sys.stderr is not None:
        return
    try:
        fh = open(os.path.join(ROOT, "server.log"), "a", encoding="utf-8", buffering=1)
    except Exception:
        fh = open(os.devnull, "w")
    if sys.stdout is None:
        sys.stdout = fh
    if sys.stderr is None:
        sys.stderr = fh


_ensure_streams()
sys.path.insert(0, ROOT)

import engines  # noqa: E402
import prompts  # noqa: E402

try:
    import guard as guard_mod  # noqa: E402
except Exception:  # طبقة الفحص اختيارية
    guard_mod = None

MAX_AUDIO_BYTES = 25 * 1024 * 1024
STARTED = time.time()
CONFIG = engines.load_config(ROOT)
LLAMA = engines.LlamaServer(CONFIG)
WHISPER = engines.Whisper(CONFIG)
LEXICONS = None


def get_lexicons():
    global LEXICONS
    if LEXICONS is None and guard_mod is not None:
        try:
            LEXICONS = guard_mod.load_lexicons(os.path.join(ROOT, "lexicons.json"))
        except Exception:
            LEXICONS = {}
    return LEXICONS


AUDIO_SUFFIX = {
    "audio/webm": ".webm", "video/webm": ".webm", "audio/ogg": ".ogg",
    "audio/wav": ".wav", "audio/x-wav": ".wav", "audio/wave": ".wav",
    "audio/mp4": ".m4a", "audio/m4a": ".m4a", "audio/x-m4a": ".m4a",
    "audio/mpeg": ".mp3", "audio/mp3": ".mp3", "audio/flac": ".flac",
}


def health_payload():
    reply_ready = LLAMA.state == "ready"
    stt_ready = WHISPER.state == "ready"
    return {
        "ok": True,
        "version": "1.0",
        "uptime_s": int(time.time() - STARTED),
        "reply": {
            "ready": reply_ready,
            "state": LLAMA.state,
            "error": LLAMA.error,
            "model": CONFIG.get("model_name"),
            "backend": "llama.cpp",
        },
        "stt": {
            "ready": stt_ready,
            "state": WHISPER.state,
            "error": WHISPER.error,
            "model": os.path.basename(CONFIG.get("whisper_dir") or ""),
            "backend": "faster-whisper",
        },
        "guard": guard_mod is not None,
        "device_only": True,
    }


class Handler(BaseHTTPRequestHandler):
    server_version = "ayadati-bridge/1.0"
    protocol_version = "HTTP/1.1"

    # ---------------------------------------------------------------- helpers
    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Max-Age", "86400")

    def _json(self, obj, status=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self._cors()
        self.end_headers()
        self.wfile.write(body)

    def _error(self, message, status=500, **extra):
        payload = {"ok": False, "error": message}
        payload.update(extra)
        self._json(payload, status)

    def _body(self):
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0:
            return b""
        if length > MAX_AUDIO_BYTES:
            raise ValueError("الملف كبير أوي (الحد 25 ميجا)")
        return self.rfile.read(length)

    def _json_body(self):
        raw = self._body()
        if not raw:
            return {}
        return json.loads(raw.decode("utf-8"))

    def log_message(self, fmt, *args):  # بدون أي محتوى في اللوج
        sys.stderr.write("[%s] %s\n" % (time.strftime("%H:%M:%S"), fmt % args))

    # ---------------------------------------------------------------- routes
    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self):
        path = urlparse(self.path).path
        try:
            if path in ("/health", "/api/health"):
                return self._json(health_payload())
            if path in ("/", "/index.html"):
                return self._static("index.html", "text/html; charset=utf-8")
            if path.startswith("/static/"):
                return self._static(path[len("/static/"):])
            if path == "/favicon.ico":
                self.send_response(204)
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            self._error("مش موجود", 404)
        except BrokenPipeError:
            pass
        except Exception as exc:
            self._error("خطأ: %s" % exc, 500)

    def do_POST(self):
        path = urlparse(self.path).path
        query = parse_qs(urlparse(self.path).query)
        try:
            if path == "/api/reply":
                return self._reply()
            if path == "/api/transcribe":
                return self._transcribe(query)
            if path == "/api/guard":
                return self._guard()
            if path == "/api/warm":
                return self._warm()
            self._error("مش موجود", 404)
        except BrokenPipeError:
            pass
        except engines.EngineError as exc:
            self._error(str(exc), 503)
        except ValueError as exc:
            self._error(str(exc), 400)
        except Exception as exc:
            traceback.print_exc()
            self._error("خطأ غير متوقع: %s" % exc, 500)

    # ------------------------------------------------------------- endpoints
    def _reply(self):
        data = self._json_body()
        message = (data.get("message") or "").strip()
        if not message:
            return self._error("مفيش رسالة", 400)
        clinic = data.get("clinic") or {}
        history = data.get("history") or []
        messages = prompts.build_messages(clinic, history, message)
        max_tokens = int(data.get("max_tokens") or CONFIG["max_tokens"])
        temperature = data.get("temperature")
        text, usage, elapsed = LLAMA.chat(
            messages, max_tokens=max_tokens,
            temperature=None if temperature is None else float(temperature),
        )
        parsed = prompts.parse_reply(text)
        tokens = int(usage.get("completion_tokens") or 0)
        self._json({
            "ok": True,
            "reply": parsed["reply"],
            "intent": parsed["intent"],
            "handoff": parsed["handoff"],
            "parsed": parsed["parsed"],
            "raw": text,
            "meta": {
                "model": CONFIG.get("model_name"),
                "latency_s": round(elapsed, 2),
                "completion_tokens": tokens,
                "prompt_tokens": int(usage.get("prompt_tokens") or 0),
                "tokens_per_s": round(tokens / elapsed, 2) if elapsed and tokens else None,
                "doctor_sends": True,
            },
        })

    def _transcribe(self, query):
        ctype = (self.headers.get("Content-Type") or "audio/webm").split(";")[0].strip()
        suffix = AUDIO_SUFFIX.get(ctype, ".webm")
        raw = self._body()
        if len(raw) < 800:
            return self._error("التسجيل قصير أوي", 400)
        lang = (query.get("lang") or [None])[0]
        prompt = (query.get("prompt") or [None])[0]
        tmp = None
        try:
            with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as fh:
                fh.write(raw)
                tmp = fh.name
            result = WHISPER.transcribe(tmp, language=lang, prompt=prompt)
        finally:
            if tmp and os.path.exists(tmp):
                os.unlink(tmp)
        payload = {
            "ok": True,
            "text": result["text"],
            "segments": result["segments"],
            "duration_s": result["duration_s"],
            "elapsed_s": result["elapsed_s"],
            "rtf": result["rtf"],
            "language": result["language"],
            "doctor_reviews": True,
        }
        if guard_mod is not None:
            try:
                g = guard_mod.analyze(result["text"], get_lexicons())
                payload["guard"] = {
                    "holds": g.get("holds", []),
                    "drugs": g.get("drugs", []),
                    "ambiguous": g.get("ambiguous", []),
                    "candidates": g.get("candidates", []),
                    "unread": g.get("unread", []),
                    "checklist": guard_mod.checklist(g),
                }
            except Exception as exc:
                payload["guard"] = {"error": str(exc)}
        self._json(payload)

    def _guard(self):
        data = self._json_body()
        text = (data.get("text") or "").strip()
        if guard_mod is None:
            return self._error("طبقة الفحص مش متسطبة على الجهاز", 503)
        g = guard_mod.analyze(text, get_lexicons())
        self._json({
            "ok": True,
            "holds": g.get("holds", []),
            "drugs": g.get("drugs", []),
            "ambiguous": g.get("ambiguous", []),
            "candidates": g.get("candidates", []),
            "unread": g.get("unread", []),
            "checklist": guard_mod.checklist(g),
        })

    def _warm(self):
        data = self._json_body() if self.headers.get("Content-Length") else {}
        want = (data or {}).get("target", "both")
        errors = {}
        if want in ("both", "reply"):
            try:
                LLAMA.ensure()
            except Exception as exc:
                errors["reply"] = str(exc)
        if want in ("both", "stt"):
            try:
                WHISPER.ensure()
            except Exception as exc:
                errors["stt"] = str(exc)
        self._json({"ok": not errors, "errors": errors, "health": health_payload()})

    # ---------------------------------------------------------------- static
    def _static(self, rel, ctype=None):
        rel = re.sub(r"[^A-Za-z0-9._/-]", "", rel).lstrip("/")
        path = os.path.join(ROOT, "static", rel)
        if not os.path.isfile(path):
            return self._error("مش موجود", 404)
        if ctype is None:
            ext = os.path.splitext(path)[1].lower()
            ctype = {
                ".html": "text/html; charset=utf-8",
                ".css": "text/css; charset=utf-8",
                ".js": "application/javascript; charset=utf-8",
                ".json": "application/json; charset=utf-8",
                ".svg": "image/svg+xml",
                ".png": "image/png",
                ".woff2": "font/woff2",
            }.get(ext, "application/octet-stream")
        with open(path, "rb") as fh:
            body = fh.read()
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self._cors()
        self.end_headers()
        self.wfile.write(body)


def local_addresses():
    """عناوين الجهاز على الشبكة المحلية — ده اللي الموبايل بيستخدمه."""
    import socket
    out = []
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ip = info[4][0]
            if ip and not ip.startswith("127.") and ip not in out:
                out.append(ip)
    except Exception:
        pass
    if not out:
        try:
            s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            s.connect(("8.8.8.8", 80))
            out.append(s.getsockname()[0])
            s.close()
        except Exception:
            pass
    return out


def main():
    ap = argparse.ArgumentParser(description="جسر عيادتي حالا")
    ap.add_argument("--host", default=CONFIG["host"])
    ap.add_argument("--port", type=int, default=int(CONFIG["port"]))
    ap.add_argument("--warm", action="store_true", help="حمّل الموديلين قبل ما تفتح الصفحة")
    args = ap.parse_args()

    srv = ThreadingHTTPServer((args.host, args.port), Handler)
    srv.daemon_threads = True
    print("جسر عيادتي حالا شغال على http://%s:%d" % (args.host, args.port))
    for ip in local_addresses():
        print("  من الموبايل (نفس الواي فاي): http://%s:%d" % (ip, args.port))
    print("افتح العنوان ده من موبايلك (أو من واجهة الدكتور) وابدأ.")
    if args.warm:
        threading.Thread(target=lambda: (
            _safe(LLAMA.ensure), _safe(WHISPER.ensure)), daemon=True).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\nقافل.")
    finally:
        LLAMA.stop()


def _safe(fn):
    try:
        fn()
    except Exception as exc:
        print("تحميل مبدئي فشل: %s" % exc, file=sys.stderr)


if __name__ == "__main__":
    main()
