// Lo que el muro sabe de sus cositas y de la hora. Todo va en hora de Ciudad de
// México, igual que en el servidor: un día no cambia según el dispositivo.

export type Extra =
  | { type: "song"; spotify_id: string; title: string; artist: string; cover_url: string | null }
  | { type: "series"; tmdb_id: number; title: string; detail: string; poster_url: string | null }
  | { type: "link"; url: string };
export const DOODLES = ["gato", "mono", "corazon", "brillos", "tulipan", "ninguno"] as const;
export type Doodle = (typeof DOODLES)[number];
export type Post = {
  id: string;
  text: string;
  photos: string[];
  photo_urls: (string | null)[];
  day: string;
  created_at: string;
  extra?: Extra | null;
  favorite?: boolean;
  /** El que ella eligió; sin elegir, sale solo. */
  doodle?: Doodle | null;
};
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

/** De noche el muro se oscurece; lo que ella sube se lee igual, sobre blanco. */
export function wallLight(now: number): "dia" | "noche" {
  const hour = hourOf(now);
  return hour >= 20 || hour < 6 ? "noche" : "dia";
}

/** El tulipán del día: un botoncito, entreabierto o florecido. */
export const tulipFor = (count: number) => `/muro/tulipan-${Math.min(Math.max(count, 1), 3)}.svg`;

/** Un número fijo para cada cosita: su color y su dibujito no cambian al recargar. */
const seed = (id: string) => parseInt(id.slice(0, 8), 16) || 0;

/** El dibujito que sale solo: según lo que escribió o, si no dice nada, al azar. */
function ownDoodle(post: Post): Doodle {
  const text = post.text.toLowerCase();
  if (!text) return "ninguno";
  if (/sueñ|dorm|siesta|cansad|\bgat[oi]/.test(text)) return "gato";
  if (/\bamo\b|amor|bonit|lind[oa]|hermos|precios/.test(text)) return "corazon";
  const few: Doodle[] = ["mono", "corazon", "brillos"];
  // Con fotos o canción los grandes quitarían lugar.
  const options: Doodle[] = post.photos.length || post.extra ? few : [...few, "tulipan", "tulipan"];
  return options[seed(post.id) % options.length];
}

export const doodleOf = (post: Post): Doodle => post.doodle ?? ownDoodle(post);

/** El papel de la tarjeta: crema con fotos o acompañada; si solo es texto, azul o durazno. */
export function paperOf(post: Post): "crema" | "azul" | "durazno" {
  if (post.photos.length || post.extra) return "crema";
  return (seed(post.id) >> 4) % 2 ? "azul" : "durazno";
}

export const isOdd = (post: Post) => seed(post.id) % 2 === 1;

export function siteOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
