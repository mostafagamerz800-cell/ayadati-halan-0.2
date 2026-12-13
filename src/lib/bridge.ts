// جسر الموديل المحلي: الرد والتحويل بيتنفذوا على جهاز العيادة،
// والواجهة دي بتكلمهم على العنوان اللي الطبيب بيحدده مرة واحدة.

export type BridgeClinic = {
  name: string;
  specialty: string;
  services: { name: string; price: string; minutes: string }[];
  hours: string;
  address: string;
  prep: string;
  payment: string;
  change_policy: string;
};

export type BridgeHealth = {
  ok: boolean;
  reply: { ready: boolean; state: string; error?: string | null; model?: string };
  stt: { ready: boolean; state: string; error?: string | null; model?: string };
  guard?: boolean;
};

export type BridgeReply = {
  ok: boolean;
  reply: string;
  intent: string | null;
  handoff: boolean | null;
  parsed: boolean;
  raw?: string;
  error?: string;
  meta?: {
    model?: string;
    latency_s?: number;
    completion_tokens?: number;
    tokens_per_s?: number | null;
  };
};

export type GuardResult = {
  ok?: boolean;
  holds?: unknown[];
  drugs?: unknown[];
  ambiguous?: unknown[];
  unread?: unknown[];
  checklist?: string[];
  error?: string;
};

export type BridgeTranscript = {
  ok: boolean;
  text: string;
  duration_s?: number;
  elapsed_s?: number;
  rtf?: number | null;
  segments?: { start: number; end: number; text: string }[];
  guard?: GuardResult;
  error?: string;
};

const URL_KEY = 'ayadati_bridge_url';

export const EMPTY_CLINIC: BridgeClinic = {
  name: '',
  specialty: '',
  services: [],
  hours: '',
  address: '',
  prep: '',
  payment: '',
  change_policy: '',
};

export function getBridgeUrl(): string {
  try {
    return localStorage.getItem(URL_KEY) || '';
  } catch {
    return '';
  }
}

export function setBridgeUrl(url: string): void {
  try {
    localStorage.setItem(URL_KEY, url);
  } catch {
    /* ignore */
  }
}

export function normalizeBridgeUrl(input: string): string {
  let url = (input || '').trim();
  if (!url) return '';
  if (!/^https?:\/\//i.test(url)) url = 'http://' + url;
  return url.replace(/\/+$/, '');
}

async function call<T>(base: string, path: string, init?: RequestInit): Promise<T> {
  const url = normalizeBridgeUrl(base) + path;
  const res = await fetch(url, init);
  const json = (await res.json()) as T & { error?: string };
  if (!res.ok) throw new Error(json?.error || `الجسر رجّع ${res.status}`);
  return json;
}

export function fetchHealth(base: string): Promise<BridgeHealth> {
  return call<BridgeHealth>(base, '/health', { cache: 'no-store' });
}

export function warmBridge(base: string): Promise<unknown> {
  return call(base, '/api/warm', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ target: 'both' }),
  });
}

export function suggestReply(
  base: string,
  message: string,
  clinic: BridgeClinic
): Promise<BridgeReply> {
  return call<BridgeReply>(base, '/api/reply', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, clinic }),
  });
}

export function transcribeAudio(
  base: string,
  audio: Blob,
  lang: 'ar' | 'en' = 'ar'
): Promise<BridgeTranscript> {
  return call<BridgeTranscript>(base, `/api/transcribe?lang=${lang}`, {
    method: 'POST',
    headers: { 'Content-Type': audio.type || 'audio/webm' },
    body: audio,
  });
}

export function guardText(base: string, text: string): Promise<GuardResult> {
  return call<GuardResult>(base, '/api/guard', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });
}

export function loadClinic(tenantId?: string): BridgeClinic {
  const key = 'ayadati_assistant_clinic_' + (tenantId || 'default');
  try {
    const raw = localStorage.getItem(key);
    if (raw) return { ...EMPTY_CLINIC, ...JSON.parse(raw) };
  } catch {
    /* ignore */
  }
  return { ...EMPTY_CLINIC };
}

export function saveClinic(clinic: BridgeClinic, tenantId?: string): void {
  const key = 'ayadati_assistant_clinic_' + (tenantId || 'default');
  try {
    localStorage.setItem(key, JSON.stringify(clinic));
  } catch {
    /* ignore */
  }
}
