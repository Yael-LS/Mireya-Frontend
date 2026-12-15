// Videos del chat: el celular los comprime (un video de 40 MB queda en ~6) y los
// sube DIRECTO al bucket privado con un permiso firmado. Todo pasa mientras se
// escribe el mensaje; al mandarlo solo viajan la ruta y una portada.

export const MAX_VIDEO_SECONDS = 30;
const SHORT_SIDE = 720;
const VIDEO_BITRATE = 1_800_000;
// Si ya viene ligero (por ejemplo, de WhatsApp) se manda tal cual.
const LIGHT_BYTES = 8 * 1024 * 1024;
const MAX_BYTES = 14 * 1024 * 1024;
// De la vuelta completa del círculo, cuánto es comprimir; lo demás es subir.
const COMPRESS_SHARE = 0.75;

// Errores con un mensaje para ella; cualquier otro se muestra con uno general.
class VideoError extends Error {
  // canRetry=false: con ese archivo nunca va a funcionar (muy largo, no es video).
  constructor(message: string, readonly canRetry = true) {
    super(message);
  }
}

export type VideoState = { status: "working" | "ready" | "failed"; progress: number; poster: string | null; seconds: number; error: string; canRetry: boolean };
export type SentVideo = { path: string; seconds: number; poster_base64?: string };

export const isVideo = (file: File) => file.type.startsWith("video/") || /\.(mp4|mov|webm|mkv|3gp)$/i.test(file.name);

// La portada y la duración, con el propio reproductor del navegador.
function readPoster(url: string): Promise<{ poster: string | null; seconds: number }> {
  return new Promise((resolve) => {
    const video = document.createElement("video");
    let seconds = 0;
    const finish = (poster: string | null) => {
      clearTimeout(timer);
      video.onloadeddata = video.onseeked = video.onerror = null;
      video.removeAttribute("src");
      video.load();
      resolve({ poster, seconds });
    };
    const timer = setTimeout(() => finish(null), 8000);
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.onloadeddata = () => {
      seconds = Number.isFinite(video.duration) ? video.duration : 0;
      video.currentTime = Math.min(0.3, seconds / 2);
    };
    video.onseeked = () => {
      try {
        const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
        canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
        canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
        finish(canvas.toDataURL("image/jpeg", 0.8));
      } catch {
        finish(null);
      }
    };
    video.onerror = () => finish(null);
    video.src = url;
  });
}

async function compress(file: File, signal: AbortSignal, onProgress: (value: number) => void): Promise<{ blob: Blob; seconds: number }> {
  // La librería pesa: solo se descarga cuando hay un video que comprimir.
  const M = await import("mediabunny");
  signal.throwIfAborted();
  const input = new M.Input({ source: new M.BlobSource(file), formats: M.ALL_FORMATS });
  try {
    const video = await input.getPrimaryVideoTrack().catch(() => null);
    if (!video) throw new VideoError("Ese archivo no es un video que se pueda leer.", false);
    const sound = await input.getPrimaryAudioTrack();
    const seconds = await input.computeDuration();
    if (seconds > MAX_VIDEO_SECONDS + 1) throw new VideoError(`El video puede durar hasta ${MAX_VIDEO_SECONDS} segundos.`, false);

    const [codec, soundCodec] = [await video.getCodec(), sound ? await sound.getCodec() : null];
    const light = file.type === "video/mp4" && file.size <= LIGHT_BYTES && codec === "avc" && (!sound || soundCodec === "aac");
    if (light) return { blob: file, seconds };
    if (!("VideoEncoder" in window)) throw new VideoError("Tu navegador no puede preparar videos. Actualiza Chrome e intenta otra vez.");

    const [w, h] = [await video.getDisplayWidth(), await video.getDisplayHeight()];
    const scale = Math.min(1, SHORT_SIDE / Math.min(w, h));
    const width = Math.round((w * scale) / 2) * 2;
    const height = Math.round((h * scale) / 2) * 2;
    const canDraw = (name: "avc" | "vp9") => M.canEncodeVideo(name, { width, height, bitrate: VIDEO_BITRATE });
    const mp4 = await canDraw("avc");
    const videoCodec = mp4 ? "avc" : (await canDraw("vp9")) ? "vp9" : "vp8";
    // No todos los equipos aceptan AAC a tan baja calidad, y si no se puede la
    // librería quita el sonido sin avisar: se busca la primera que sirva.
    let soundOut: "aac" | "opus" = "opus";
    let soundRate = 64_000;
    if (mp4 && sound) {
      for (const bitrate of [64_000, 96_000, 128_000]) {
        if (await M.canEncodeAudio("aac", { numberOfChannels: 1, sampleRate: 48_000, bitrate })) {
          soundOut = "aac";
          soundRate = bitrate;
          break;
        }
      }
    }
    const { averagePacketRate } = await video.computePacketStats(120);
    const target = new M.BufferTarget();
    const output = new M.Output({ format: mp4 ? new M.Mp4OutputFormat() : new M.WebMOutputFormat(), target });
    signal.throwIfAborted();
    const conversion = await M.Conversion.init({
      input,
      output,
      video: (track) =>
        track.id === video.id
          ? { width, height, fit: "contain", codec: videoCodec, bitrate: VIDEO_BITRATE, forceTranscode: true, allowTransformationMetadata: false, ...(averagePacketRate > 31 ? { frameRate: 30 } : {}) }
          : { discard: true },
      audio: (track) =>
        sound && track.id === sound.id
          ? { codec: soundOut, bitrate: soundRate, numberOfChannels: 1, sampleRate: 48_000, forceTranscode: true }
          : { discard: true },
    });
    if (!conversion.isValid || !conversion.utilizedTracks.some((track) => track.type === "video")) throw new VideoError("Tu celular no pudo leer el formato de este video.");
    if (sound && !conversion.utilizedTracks.some((track) => track.type === "audio")) throw new VideoError("Tu celular no pudo preparar el sonido de este video.");
    conversion.onProgress = onProgress;
    const cancel = () => void conversion.cancel();
    signal.addEventListener("abort", cancel, { once: true });
    try {
      signal.throwIfAborted();
      await conversion.execute();
    } finally {
      signal.removeEventListener("abort", cancel);
    }
    return { blob: new Blob([target.buffer as ArrayBuffer], { type: mp4 ? "video/mp4" : "video/webm" }), seconds };
  } finally {
    input.dispose();
  }
}

// XMLHttpRequest y no fetch: es el que avisa cuánto lleva subido.
function put(url: string, blob: Blob, signal: AbortSignal, onProgress: (value: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const failed = () => reject(new VideoError("Tu video no alcanzó a subir. Revisa tu conexión e intenta otra vez."));
    const upload = new XMLHttpRequest();
    upload.open("PUT", url);
    upload.setRequestHeader("Content-Type", blob.type);
    upload.setRequestHeader("x-upsert", "false");
    upload.upload.onprogress = (event) => event.lengthComputable && onProgress(event.loaded / event.total);
    upload.onload = () => (upload.status >= 200 && upload.status < 300 ? resolve() : failed());
    upload.onerror = failed;
    upload.onabort = () => reject(new DOMException("Cancelado", "AbortError"));
    signal.addEventListener("abort", () => upload.abort(), { once: true });
    upload.send(blob);
  });
}

const backend = (path: string, body: unknown) =>
  fetch(`/api/backend/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

// Un video elegido. Vive fuera de los componentes porque primero lo sigue la
// bandeja y, si se manda antes de estar listo, la burbuja.
export class VideoJob {
  readonly url: string;
  private state: VideoState = { status: "working", progress: 0, poster: null, seconds: 0, error: "", canRetry: true };
  private listeners = new Set<() => void>();
  private abort = new AbortController();
  private blob: Blob | null = null;
  private path: string | null = null;

  constructor(private file: File) {
    this.url = URL.createObjectURL(file);
    void readPoster(this.url).then(({ poster, seconds }) => this.set({ poster, seconds: this.state.seconds || seconds }));
    void this.run();
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  snapshot = () => this.state;

  private set(change: Partial<VideoState>) {
    this.state = { ...this.state, ...change };
    this.listeners.forEach((listener) => listener());
  }

  private async run() {
    const { signal } = this.abort;
    const share = this.blob ? 0 : COMPRESS_SHARE;
    this.set({ status: "working", progress: 0, error: "" });
    // Con la pantalla apagada Chrome pausa la compresión.
    const awake = await navigator.wakeLock?.request("screen").catch(() => null);
    try {
      if (!this.blob) {
        const { blob, seconds } = await compress(this.file, signal, (value) => this.set({ progress: value * share }));
        if (blob.size > MAX_BYTES) throw new VideoError("El video pesa demasiado, aun comprimido. Prueba con uno más corto.", false);
        this.blob = blob;
        this.set({ seconds });
      }
      const response = await backend("chat/video/upload", { video_type: this.blob.type });
      const permit = await response.json().catch(() => null);
      if (!response.ok || !permit?.upload_url) throw new VideoError(typeof permit?.detail === "string" ? permit.detail : "No se pudo preparar el envío del video.");
      signal.throwIfAborted();
      await put(permit.upload_url, this.blob, signal, (value) => this.set({ progress: share + value * (1 - share) }));
      this.path = permit.path;
      if (signal.aborted) return this.forgetUpload();
      this.set({ status: "ready", progress: 1 });
    } catch (cause) {
      if (signal.aborted) return;
      console.error("No se pudo preparar el video", cause);
      this.set({ status: "failed", error: cause instanceof VideoError ? cause.message : "No se pudo preparar el video", canRetry: !(cause instanceof VideoError) || cause.canRetry });
    } finally {
      void awake?.release().catch(() => null);
    }
  }

  // Si ya estaba comprimido, solo se vuelve a subir.
  retry = () => void this.run();

  // El servidor borró el que se había subido (detuvo el envío o no se guardó).
  reupload() {
    this.path = null;
    void this.run();
  }

  // Espera a que esté listo; false si falló o si ella lo detuvo.
  settled(signal: AbortSignal): Promise<boolean> {
    return new Promise((resolve) => {
      const check = () => {
        if (this.state.status === "working" && !signal.aborted) return;
        stop();
        signal.removeEventListener("abort", check);
        resolve(this.state.status === "ready" && !signal.aborted);
      };
      const stop = this.subscribe(check);
      signal.addEventListener("abort", check);
      check();
    });
  }

  payload(): SentVideo {
    return { path: this.path ?? "", seconds: Math.max(1, this.state.seconds), ...(this.state.poster ? { poster_base64: this.state.poster } : {}) };
  }

  private forgetUpload() {
    if (this.path) void backend("chat/video/discard", { path: this.path }).catch(() => null);
    this.path = null;
  }

  // Lo quitó antes de mandarlo: se cancela y no se queda ocupando espacio.
  discard() {
    this.abort.abort();
    this.forgetUpload();
    URL.revokeObjectURL(this.url);
  }
}
