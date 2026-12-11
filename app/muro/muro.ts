// Lo que el muro sabe de sus cositas y de la hora. Todo va en hora de Ciudad de
// México, igual que en el servidor: un día no cambia según el dispositivo.

export type Post = { id: string; text: string; photos: string[]; photo_urls: (string | null)[]; day: string; created_at: string };
export type Counts = Record<string, number>;
export type Api = <T>(path: string, options?: RequestInit) => Promise<T>;

export const MAX_PHOTOS = 4;
export const MAX_TEXT = 2000;

const timeZone = "America/Mexico_City";
const dayFormat = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
const hourFormat = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", hourCycle: "h23" });
const clockFormat = new Intl.DateTimeFormat("es-MX", { timeZone, hour: "numeric", minute: "2-digit", hour12: true });

export const dayOf = (ms: number) => dayFormat.format(ms);
export const hourOf = (ms: number) => Number(hourFormat.format(ms));
export const clock = (iso: string) => clockFormat.format(new Date(iso)).replace(/\s?([ap])\.?\s?m\.?/i, " $1m");

export const sendJson = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

const utc = (day: string) => new Date(`${day}T12:00:00Z`);
const named = (day: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("es-MX", { ...options, timeZone: "UTC" }).format(utc(day));

export const monthName = (month: string) => named(`${month}-01`, { month: "long" });

/** "martes 8"; con el mes si no es el de ahora, y el año si tampoco. */
export function dayLabel(day: string, today: string): string {
  let label = `${named(day, { weekday: "long" })} ${Number(day.slice(8))}`;
  if (day.slice(0, 7) !== today.slice(0, 7)) label += ` de ${named(day, { month: "long" })}`;
  if (day.slice(0, 4) !== today.slice(0, 4)) label += ` de ${day.slice(0, 4)}`;
  return label;
}

export function isYesterday(day: string, today: string): boolean {
  return utc(today).getTime() - utc(day).getTime() === 86_400_000;
}

export const daysBefore = (day: string, days: number) => new Date(utc(day).getTime() - days * 86_400_000).toISOString().slice(0, 10);

/** Lo recién subido se cuenta en minutos; lo demás, con su hora. */
export function ago(iso: string, now: number): string {
  const minutes = Math.floor((now - new Date(iso).getTime()) / 60_000);
  if (minutes < 2) return "ahorita";
  if (minutes < 60) return `hace ${minutes} min`;
  return clock(iso);
}

/** El muro vive a la misma hora que ella. */
export function wallLight(now: number): "dia" | "tarde" | "noche" {
  const hour = hourOf(now);
  return hour >= 20 || hour < 6 ? "noche" : hour >= 18 ? "tarde" : "dia";
}

/** El color de cada notita sale de la hora en que la subió. */
export function noteTone(iso: string): string {
  const hour = hourOf(new Date(iso).getTime());
  return hour >= 20 || hour < 6 ? "noche" : hour < 12 ? "manana" : hour < 17 ? "mediodia" : "atardecer";
}

/** El tulipán del día: un botoncito, entreabierto o florecido. */
export const tulipFor = (count: number) => `/muro/tulipan-${Math.min(Math.max(count, 1), 3)}.svg`;

/** Reparte en columnas cuidando que queden parejas; lo más nuevo siempre arriba. */
export function intoColumns(posts: Post[], columns: number): Post[][] {
  const out: Post[][] = Array.from({ length: Math.max(1, Math.min(columns, posts.length)) }, () => []);
  const heights = out.map(() => 0);
  for (const post of posts) {
    const shortest = heights.indexOf(Math.min(...heights));
    out[shortest].push(post);
    heights[shortest] += 60 + Math.min(260, Math.ceil(post.text.length / 20) * 22) + (post.photos.length ? 210 : 0);
  }
  return out;
}
