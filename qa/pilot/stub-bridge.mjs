// A stand-in for the clinic bridge, for walking the السكرايب tab without the real models.
// It answers exactly the three calls the app makes, on the same address, with the same shape.
import { createServer } from "node:http";

const PORT = 8765;
const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type",
  "access-control-max-age": "86400",
};

const server = createServer((req, res) => {
  const url = req.url || "/";
  if (req.method === "OPTIONS") {
    res.writeHead(204, cors);
    res.end();
    return;
  }
  if (req.method === "GET" && url === "/health") {
    res.writeHead(200, { ...cors, "content-type": "application/json" });
    res.end(JSON.stringify({
      ok: true,
      version: "stub",
      reply: { ready: true, state: "ready", model: "stub" },
      stt: { ready: true, state: "ready", model: "stub-whisper" },
      guard: true,
    }));
    return;
  }
  if (req.method === "POST" && url === "/api/transcribe") {
    let bytes = 0;
    req.on("data", (chunk) => { bytes += chunk.length; });
    req.on("end", () => {
      console.log(`stub: transcribe got ${bytes} bytes of ${req.headers["content-type"]}`);
      res.writeHead(200, { ...cors, "content-type": "application/json" });
      res.end(JSON.stringify({
        ok: true,
        text: "المريض بيقول عنده صداع من تلات أيام، وبياخد كونكور ٥ مجم مرة في اليوم. الضغط ١٢٠ على ٨٠.",
        duration_s: 12.4,
        elapsed_s: 1.1,
        rtf: 0.09,
        guard: { checklist: ["رقم: ١٢٠ على ٨٠ — أكده", "دواء: كونكور ٥ مجم — أكد الجرعة"] },
      }));
    });
    return;
  }
  if (req.method === "POST" && url === "/api/guard") {
    let body = "";
    req.on("data", (chunk) => { body += chunk; });
    req.on("end", () => {
      res.writeHead(200, { ...cors, "content-type": "application/json" });
      res.end(JSON.stringify({ checklist: ["فحص النص: " + body.length + " حرف"] }));
    });
    return;
  }
  res.writeHead(404, { ...cors, "content-type": "application/json" });
  res.end(JSON.stringify({ ok: false, error: "not found" }));
});

server.listen(PORT, "127.0.0.1", () => console.log(`stub bridge on http://127.0.0.1:${PORT}`));
