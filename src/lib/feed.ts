/**
 * The app's own notifications: things worth reading back later. Kept on the device, newest
 * first, so a booking, a visit, a payment or a rating can be looked at again instead of
 * flashing past.
 */
export type FeedKind = "booking" | "visit" | "money" | "rating" | "message" | "clinic";
export type FeedItem = { id: string; at: number; kind: FeedKind; title: string; body: string; read: boolean };

const KEY = "ayadati.feed";
const listeners = new Set<() => void>();

function read(): FeedItem[] {
  try {
    const raw = window.localStorage.getItem(KEY);
    const rows = raw ? (JSON.parse(raw) as FeedItem[]) : [];
    return Array.isArray(rows) ? rows.filter((row) => row && typeof row.at === "number").slice(0, 100) : [];
  } catch {
    return [];
  }
}

function write(rows: FeedItem[]) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(rows.slice(0, 100)));
  } catch {
    /* storage full or blocked: the screen still works for this session */
  }
  listeners.forEach((fn) => fn());
}

export function pushNotice(kind: FeedKind, title: string, body: string): void {
  const rows = read();
  rows.unshift({ id: `n-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, at: Date.now(), kind, title, body, read: false });
  write(rows);
}

export function watchFeed(onRows: (rows: FeedItem[]) => void): () => void {
  onRows(read());
  const fn = () => onRows(read());
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function unreadCount(rows: FeedItem[]): number {
  return rows.filter((row) => !row.read).length;
}

export function markAllRead(): void {
  write(read().map((row) => ({ ...row, read: true })));
}

export function clearFeed(): void {
  write([]);
}
