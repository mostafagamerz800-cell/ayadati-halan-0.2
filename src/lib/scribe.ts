/**
 * السكرايب: تحويل كلام الزيارة لنص، على جهاز العيادة نفسه.
 *
 * Every call in this file goes to the bridge on this machine and nowhere else. There is one
 * address, it is local, and it is shown on the screen so a doctor can see what the app talks to.
 * The bridge is a small program that runs on the clinic's own computer; the audio and the text
 * never leave it.
 */
export const BRIDGE_BASE = "http://127.0.0.1:8765";

export type BridgeHealth = {
  ok: boolean;
  version?: string;
  reply?: { ready: boolean; state: string; error?: string | null; model?: string };
  stt?: { ready: boolean; state: string; error?: string | null; model?: string };
  guard?: boolean;
};

export type GuardResult = {
  holds?: unknown[];
  drugs?: unknown[];
  ambiguous?: unknown[];
  unread?: unknown[];
  checklist?: string[];
  error?: string;
};

export type Transcript = {
  ok: boolean;
  text: string;
  durationS?: number;
  guard?: GuardResult;
  error?: string;
};

/** A fetch that gives up instead of leaving the screen waiting for ever. */
async function localCall(path: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(`${BRIDGE_BASE}${path}`, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** Is the bridge running on this machine? Throws only when it cannot be reached at all. */
export async function bridgeHealth(): Promise<BridgeHealth> {
  const response = await localCall("/health", { method: "GET" }, 4000);
  if (!response.ok) throw Error(`الجسر رد بـ ${response.status}.`);
  return (await response.json()) as BridgeHealth;
}

/** Send one recording to the bridge and get the transcript back. */
export async function transcribe(audio: Blob): Promise<Transcript> {
  const response = await localCall(
    "/api/transcribe",
    { method: "POST", headers: { "content-type": audio.type || "audio/webm" }, body: audio },
    180000,
  );
  const body = (await response.json().catch(() => ({}))) as Transcript;
  if (!response.ok || !body || body.ok === false) {
    throw Error(body?.error || `الجسر رد بـ ${response.status}.`);
  }
  return body;
}

/** The bridge's own number list for a text the doctor edited: numbers and drugs to check. */
export async function guardText(text: string): Promise<GuardResult> {
  const response = await localCall(
    "/api/guard",
    { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }) },
    8000,
  );
  if (!response.ok) throw Error(`الجسر رد بـ ${response.status}.`);
  return (await response.json()) as GuardResult;
}
