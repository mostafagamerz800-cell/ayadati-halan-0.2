/**
 * السكرايب: تحويل كلام الزيارة لنص، على جهاز العيادة نفسه.
 *
 * Every call in this file goes to the bridge on this machine and nowhere else. There is one
 * address, it is local, and it is shown on the screen so a doctor can see what the app talks to.
 * The bridge is a small program that runs on the clinic's own computer; the audio and the text
 * never leave it. It listens on 8777 on a fresh install and on an upgrade (the 8765 port belonged
 * to the older standalone service).
 */
export const BRIDGE_BASE = "http://127.0.0.1:8777";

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
  segments?: { start: number; end: number; text: string }[];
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

/** Arabic-Indic digits to Latin, so one rule reads both ways of writing a number. */
function latinDigits(text: string): string {
  return text.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660));
}

const DOSE_WORDS = /(mg|mcg|gm|ml|iu|وحده|وحدة|مجم|مل|جم|قرص|كبسوله|كبسولة|نقط|امبول|أمبول)/i;

export type DraftItem = { key: string; kind: "number" | "dose"; value: string; context: string };

/**
 * Every number and every dose the draft shows, each one its own item to confirm.
 *
 * The engine test put word accuracy around 81% and turned a glucose reading of 240 into 42 every
 * time it was tried, so a number the doctor has not looked at is a number that may be wrong.
 * This list is built from the text the doctor is looking at, not from the engine's own claims,
 * and it is rebuilt whenever the text changes.
 */
export function draftItems(text: string): DraftItem[] {
  const normal = latinDigits(text);
  const items: DraftItem[] = [];
  const seen = new Set<string>();
  const pattern = /\d+(?:[.,]\d+)?/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(normal))) {
    const around = normal.slice(Math.max(0, match.index - 14), Math.min(normal.length, match.index + match[0].length + 14)).trim();
    const kind: "number" | "dose" = DOSE_WORDS.test(around) ? "dose" : "number";
    const key = `${kind}:${match[0]}`;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({ key, kind, value: match[0], context: around });
  }
  return items;
}

/** A spoken question, so the answer beside it keeps its meaning. */
export function isQuestion(text: string): boolean {
  const clean = text.trim();
  return /[?\u061F]\s*$/.test(clean) || /^(هل|إيه|ايه|كام|فين|امتى|إمتى|ليه|عندك|بتاخد|بتاخدي|بياخد|بتحس|حاسس)/.test(clean);
}
