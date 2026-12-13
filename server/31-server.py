#!/usr/bin/env python3
"""
Ayadati Halan - local transcription server.
Runs on the clinic PC. Audio never leaves the device.

    python server.py                  # medium model, port 8765
    python server.py --model large-v3 # best Arabic accuracy, slower
    python server.py --port 9000

Endpoints (localhost only):
    GET  /health      -> {"ok": true, "model": "medium"}
    POST /transcribe  -> raw audio bytes in body (webm/wav/mp3/m4a/ogg)
                         returns {"text": "...", "language": "ar",
                                  "segments": [{"start":0.0,"end":2.1,"text":"..."}]}
    POST /scribe?specialty=pediatrics|internal|obgyn|orthopedics
                      -> raw audio bytes; scribe v2 pipeline (correction
                         layer + specialty template + missing fields +
                         follow-up questions + review flags). Draft only:
                         nothing is saved; clinician must review/sign.

Audio goes to a temp file that is deleted immediately after transcription.
"""

import argparse
import io
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MODEL = None
MODEL_NAME = "medium"
BEAM = 5

# Hybrid trick, tested 2026-12-12 on real Egyptian-dialect speech:
# large-v3 alone swallows English terms; medium catches them but its Arabic
# is rougher. Feeding large-v3 an initial_prompt that lists English medical /
# technical terms keeps BOTH: clean Arabic + English terms intact.
# Edit prompt.txt next to this file to add your clinic's drug names etc.
DEFAULT_PROMPT = (
    'محادثة بالعربية المصرية بين دكتور ومريض في عيادة مصرية، مع مصطلحات إنجليزية طبية تظهر كما هي بالإنجليزية. تخصصات: باطنة، أطفال، نسا وتوليد، عظام، جلدية، عيون، أنف وأذن وحنجرة، أسنان، قلب، مخ وأعصاب، مسالك بولية، جراحة، نفسية، صدر، جهاز هضمي وكبد، غدد وسكر، كلى، روماتيزم، أورام، تخدير، طوارئ، أشعة، تحاليل. مصطلحات: diabetes, hypertension, blood pressure, sugar, insulin, dose, mg, antibiotic, paracetamol, ibuprofen, pain, fever, cough, asthma, allergy, infection, inflammation, fracture, X-ray, MRI, CT scan, ultrasound, ECG, CBC, liver function, kidney function, cholesterol, thyroid, pregnancy, cesarean, vaccination, follow-up, prescription, diagnosis, symptoms, chronic, acute, virtual machine, link, github, agent, personal assistant, task, access, model.'
)


def load_prompt():
    from pathlib import Path
    p = Path(__file__).with_name("prompt.txt")
    if p.exists():
        text = p.read_text(encoding="utf-8").strip()
        if text:
            return text
    return DEFAULT_PROMPT


PROMPT = load_prompt()


class Handler(BaseHTTPRequestHandler):
    def _send_json(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        # Allow the clinic web app (any origin) to call this localhost server.
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        # Chrome Private Network Access: the published app is HTTPS on a
        # public origin calling http://127.0.0.1, so its preflight asks for
        # private-network permission; without this header Chrome blocks the
        # request and the tab reports the server as offline.
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self._send_json(200, {"ok": True})

    def do_GET(self):
        if self.path == "/health":
            self._send_json(200, {"ok": True, "model": MODEL_NAME, "beam": BEAM, "scribe": True})
        else:
            self._send_json(404, {"ok": False, "error": "not found"})

    def do_POST(self):
        from urllib.parse import urlparse, parse_qs
        parsed = urlparse(self.path)
        if parsed.path == "/scribe":
            self._handle_scribe(parse_qs(parsed.query))
            return
        if parsed.path != "/transcribe":
            self._send_json(404, {"ok": False, "error": "not found"})
            return
        length = int(self.headers.get("Content-Length", 0))
        audio = self.rfile.read(length)
        if not audio:
            self._send_json(400, {"ok": False, "error": "empty body"})
            return
        tmp = None
        try:
            # Write to a temp file: some PyAV versions reject BytesIO input.
            import os, tempfile
            fd, tmp = tempfile.mkstemp(suffix=".audio")
            with os.fdopen(fd, "wb") as f:
                f.write(audio)
            segments, info = MODEL.transcribe(
                tmp,
                language=None,       # auto-detect Arabic / English
                beam_size=BEAM,
                vad_filter=True,     # skip silence -> fewer hallucinations
                initial_prompt=PROMPT,  # hybrid: keep English terms intact
            )
            segs = [
                {"start": round(s.start, 2), "end": round(s.end, 2),
                 "text": s.text.strip()}
                for s in segments if s.text.strip()
            ]
            self._send_json(200, {
                "ok": True,
                "text": " ".join(s["text"] for s in segs),
                "language": info.language,
                "segments": segs,
            })
        except Exception as e:  # keep server alive on a bad chunk
            self._send_json(500, {"ok": False, "error": str(e)})
        finally:
            if tmp:
                try:
                    os.unlink(tmp)
                except OSError:
                    pass

    def _handle_scribe(self, query):
        specialty = (query.get("specialty") or ["pediatrics"])[0]
        if specialty not in ("pediatrics", "internal", "obgyn", "orthopedics"):
            specialty = "pediatrics"
        length = int(self.headers.get("Content-Length", 0))
        audio = self.rfile.read(length)
        if not audio:
            self._send_json(400, {"ok": False, "error": "empty body"})
            return
        tmp = None
        try:
            import os, sys, tempfile
            from pathlib import Path
            fd, tmp = tempfile.mkstemp(suffix=".audio")
            with os.fdopen(fd, "wb") as f:
                f.write(audio)
            scribe_dir = str(Path(__file__).resolve().parent / "scribe_v2")
            if scribe_dir not in sys.path:
                sys.path.insert(0, scribe_dir)
            import scribe as scribe_mod
            note = scribe_mod.run(tmp, specialty=specialty, beam=BEAM, model=MODEL)
            note.pop("audio", None)
            self._send_json(200, {"ok": True, "model": MODEL_NAME, **note})
        except Exception as e:
            self._send_json(500, {"ok": False, "error": str(e)})
        finally:
            if tmp:
                try:
                    os.unlink(tmp)
                except OSError:
                    pass

    def log_message(self, fmt, *args):  # quieter logs
        print(f"[{self.command} {self.path}] " + (fmt % args))


def main():
    global MODEL, MODEL_NAME, BEAM, PROMPT
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", default="medium",
                    help="small | medium (default) | large-v3 (best Arabic)")
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--host", default="127.0.0.1",
                    help="127.0.0.1 (this PC only, default) | 0.0.0.0 (also other devices on the same Wi-Fi)")
    ap.add_argument("--device", default="cpu", help="cpu | cuda (NVIDIA GPU)")
    ap.add_argument("--no-prompt", action="store_true",
                    help="disable initial_prompt (needed for the Arabic fine-tuned model: "
                         "tested 2026-12-12, the long prompt makes it repeat and run ~4x slower)")
    ap.add_argument("--beam", type=int, default=5,
                    help="5 = best accuracy (default) | 1 = ~20%% faster, tested same text on Egyptian dialect")
    args = ap.parse_args()

    from faster_whisper import WhisperModel
    MODEL_NAME = args.model
    BEAM = args.beam
    if args.no_prompt:
        PROMPT = None
    compute = "float16" if args.device == "cuda" else "int8"
    print(f"Loading model '{args.model}' on {args.device} "
          f"(first run downloads it once, then cached)...")
    MODEL = WhisperModel(args.model, device=args.device, compute_type=compute)
    print(f"Ready. Listening on http://{args.host}:{args.port}  (Ctrl+C to stop)")
    ThreadingHTTPServer((args.host, args.port), Handler).serve_forever()


if __name__ == "__main__":
    main()
