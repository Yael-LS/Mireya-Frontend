// Audios del chat: se graban en el celular y suben DIRECTO al bucket privado con
// un permiso firmado (el proxy de Vercel solo acepta ~4.5 MB y 5 minutos pueden
// pesar más). Al mandar el mensaje solo viaja la ruta.

export const MAX_AUDIO_SECONDS = 5 * 60;
// Calidad de voz: 5 minutos quedan en ~1.2 MB.
const BITS_PER_SECOND = 32_000;
// Chrome en Android graba WebM/Opus (probado con Gemini); el iPhone, MP4/AAC.
const TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus", "audio/aac"];

export type VoiceNote = { blob: Blob; url: string; seconds: number; type: string; path?: string };

export function canRecord() {
  return typeof window !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder !== "undefined";
}

export function pickType() {
  return TYPES.find((type) => MediaRecorder.isTypeSupported(type)) ?? "";
}

export function recorderFor(stream: MediaStream) {
  const mimeType = pickType();
  return new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: BITS_PER_SECOND });
}

export function micError(cause: unknown) {
  const name = cause instanceof DOMException ? cause.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "Para mandar audios, dale permiso al micrófono en tu navegador (el candadito junto a la dirección).";
  if (name === "NotFoundError") return "No encontré un micrófono en este dispositivo.";
  if (name === "NotReadableError") return "El micrófono lo está usando otra app. Ciérrala y vuelve a intentar.";
  return "No se pudo empezar a grabar. Intenta otra vez.";
}

export const clock = (seconds: number) => {
  const total = Math.max(0, Math.round(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
};

// Sube el audio (una sola vez: si el mensaje falla y se reintenta, se reusa la ruta).
export async function uploadVoice(voice: VoiceNote): Promise<string> {
  if (voice.path) return voice.path;
  const response = await fetch("/api/backend/chat/audio/upload", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ audio_type: voice.type }),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.upload_url) throw new Error(payload?.detail ?? "No se pudo preparar el envío del audio.");
  const upload = await fetch(payload.upload_url, {
    method: "PUT",
    headers: { "Content-Type": voice.type.split(";")[0], "x-upsert": "false" },
    body: voice.blob,
  }).catch(() => null);
  if (!upload?.ok) throw new Error("Tu audio no alcanzó a subir. Revisa tu conexión e intenta otra vez.");
  voice.path = payload.path;
  return payload.path;
}
