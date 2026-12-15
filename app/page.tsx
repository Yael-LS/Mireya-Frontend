"use client";

import { FormEvent, KeyboardEvent, useCallback, useEffect, useRef, useState } from "react";
import type { ComponentProps, ComponentType, ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { BookHeart,
  ArrowUp,
  Camera,
  Check,
  ChevronLeft,
  Copy,
  Flower2,
  GraduationCap,
  Heart,
  Images,
  Lightbulb,
  Menu,
  MessageCircle,
  Mic,
  Music,
  Pencil,
  Plus,
  RefreshCw,
  Sparkles,
  Square,
  Trash2,
  Tv,
  User,
  X,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import confetti from "canvas-confetti";
import Swal from "sweetalert2";
import AvatarPicker, { DEFAULT_AVATAR } from "./components/AvatarPicker";
import IdeasBox from "./components/IdeasBox";
import TmdbCard, { tmdbRef } from "./components/TmdbCard";
import MemoriesBox, { MemoriesIcon } from "./components/MemoriesBox";
import RolePicker from "./components/RolePicker";
import type { ChatRole } from "./components/RolePicker";
import ScrapbookBackground from "./components/ScrapbookBackground";
import SpotifyTrack from "./components/SpotifyTrack";
import { MAX_PHOTOS, PhotoStack, PhotoTray, PhotoViewer } from "./components/ChatPhoto";
import { preparePhoto } from "./lib/photo";
import { RecordingBar, VoiceDraft, VoicePlayer, useVoiceRecorder } from "./components/ChatAudio";
import { VideoBubble, VideoDraft, VideoViewer, useVideoFailed } from "./components/ChatVideo";
import { canRecord, uploadVoice } from "./lib/audio";
import { VideoJob, isVideo } from "./lib/video";
import type { SentVideo } from "./lib/video";
import type { VoiceNote } from "./lib/audio";
import TulipIcon from "./components/TulipIcon";
import WelcomeCurtain from "./components/WelcomeCurtain";
import { RECALL_KEY } from "./components/refugio-types";
import type { RecallMoment } from "./components/refugio-types";

type Message = { id?: string; role: "user" | "assistant"; content: string; created_at?: string; hearted?: boolean; photo_urls?: (string | null)[]; photo_saved?: boolean[]; audio_url?: string | null; audio_seconds?: number | null; video_path?: string | null; video_url?: string | null; video_poster_url?: string | null; video_seconds?: number | null; video_job?: VideoJob };
type StreamEvent = { type: string; delta?: string; message?: string; user_message_id?: string; message_id?: string | null };
type ChatMode = "normal" | "invitado" | "mireya" | "nostalgia";
type Session = { id: string; title: string; created_at: string; updated_at: string; chat_mode?: ChatMode };
// `draft`: el texto se queda escrito sin enviarse, para que lo complete.
type Suggestion = { icon: ComponentType<{ size?: number; strokeWidth?: number; className?: string }>; title: string; label: string; draft?: boolean };

// Las de antes de elegir rol («normal») cuentan como de invitado.
const isMireya = (session?: Session) => session?.chat_mode === "mireya" || session?.chat_mode === "nostalgia";

const DRAFT_KEY = "mireya-draft-";

function readDraft(sessionId: string) {
  try {
    return localStorage.getItem(DRAFT_KEY + sessionId) ?? "";
  } catch {
    return "";
  }
}

function takeRecallMoment(): RecallMoment | null {
  try {
    const raw = sessionStorage.getItem(RECALL_KEY);
    sessionStorage.removeItem(RECALL_KEY);
    return raw ? (JSON.parse(raw) as RecallMoment) : null;
  } catch {
    return null;
  }
}

const guestSuggestions: Suggestion[] = [
  { icon: Music, title: "Su top de Taylor", label: "¿Cuáles son sus canciones favoritas de Taylor Swift y por qué?" },
  { icon: GraduationCap, title: "Momentos felices", label: "Cuéntame del día de su graduación." },
  { icon: Heart, title: "Su corazón", label: "¿Qué hace de Mireya una persona tan especial?" },
  { icon: Flower2, title: "Días grises", label: "¿Qué cosas la hacen sonreír en un día gris?" },
];

const mireyaSuggestions: Suggestion[] = [
  { icon: Music, title: "Mi canción de hoy", label: "Hoy traigo una canción pegada y te quiero contar por qué.", draft: true },
  { icon: Sparkles, title: "Nadie me preguntó", label: "Nadie me preguntó, pero quiero presumir algo.", draft: true },
  { icon: Tv, title: "¿Y ahora qué veo?", label: "Recomiéndame un k-drama según lo que ya vi." },
  { icon: TulipIcon, title: "Para no olvidar", label: "Recuérdame un momento bonito que ya te haya contado." },
];

// Frases en primera persona que suenan a un día gris. Solo cuenta lo que ella
// dice de sí misma: "¿qué canciones tristes le gustan?" no debe activarlo.
const SAD_MESSAGE = new RegExp(
  [
    "\\b(me siento|estoy|ando|me encuentro|me sent[ií])\\s+(muy |bien |un poco |algo |super |s[uú]per )?(triste|mal|sola|deprimida|desanimada|agobiada|ansiosa|rota|vac[ií]a|perdida|abrumada|apagada)",
    "\\b(tuve|tengo|fue) un (mal|p[eé]simo|horrible|feo) d[ií]a",
    "\\b(quiero|tengo ganas de|me dan ganas de|necesito) llorar",
    "\\bestoy llorando",
    "\\bno (me )?siento bien",
    "\\bno puedo m[aá]s",
    "\\bme siento fatal",
  ].join("|"),
  "i"
);

function parseSse(chunk: string, onDelta: (delta: string) => void, onEvent?: (event: StreamEvent) => void) {
  for (const block of chunk.split("\n\n")) {
    const data = block
      .split("\n")
      .filter((line) => line.startsWith("data: "))
      .map((line) => line.slice(6))
      .join("\n");
    if (!data) continue;
    try {
      const event: StreamEvent = JSON.parse(data);
      onEvent?.(event);
      if (event.type === "response.output_text.delta") onDelta(event.delta ?? "");
      if (event.type === "error") throw new Error(event.message ?? "El agente no pudo responder.");
    } catch (error) {
      if (error instanceof Error && error.message !== "Unexpected end of JSON input") throw error;
    }
  }
}

function groupLabel(date: string) {
  const days = Math.floor((Date.now() - new Date(date).getTime()) / 86_400_000);
  if (days <= 0) return "Hoy";
  if (days === 1) return "Ayer";
  if (days <= 7) return "Hace una semana";
  return "Anteriores";
}

function textFromChildren(children: ReactNode): string {
  if (typeof children === "string" || typeof children === "number") return String(children);
  if (Array.isArray(children)) return children.map(textFromChildren).join("");
  return "";
}

function spotifyEmbedUrl(url: URL): { src: string; height: number; track?: string } | null {
  if (!url.hostname.endsWith("spotify.com")) return null;
  const parts = url.pathname.split("/").filter(Boolean);
  if (parts[0]?.startsWith("intl-")) parts.shift();
  const [kind, id] = parts;
  if (!id || !["track", "album", "playlist"].includes(kind)) return null;
  return { src: `https://open.spotify.com/embed/${kind}/${id}`, height: kind === "track" ? 80 : 152, ...(kind === "track" ? { track: id } : {}) };
}

function youtubeEmbedUrl(url: URL): string | null {
  const host = url.hostname.replace(/^www\./, "");
  let id = "";
  if (host === "youtu.be") id = url.pathname.split("/").filter(Boolean)[0] ?? "";
  if (host === "youtube.com") {
    id = url.searchParams.get("v") ?? "";
    if (!id) id = url.pathname.match(/^\/(?:shorts|embed)\/([^/?]+)/)?.[1] ?? "";
  }
  return id ? `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}` : null;
}

function streamingPlatform(hostname: string) {
  const host = hostname.replace(/^www\./, "").toLowerCase();
  if (host.includes("netflix.com")) return "Netflix";
  if (host.includes("crunchyroll.com")) return "Crunchyroll";
  if (host === "max.com" || host.endsWith("max.com")) return "Max";
  if (host.includes("primevideo.com") || host.includes("amazon.com")) return "Prime Video";
  if (host.includes("disneyplus.com")) return "Disney+";
  if (host.includes("hulu.com")) return "Hulu";
  return null;
}

function MultimediaLink({ href, children, ...props }: ComponentProps<"a">) {
  const label = textFromChildren(children).trim() || "Abrir enlace";
  if (!href) return <a {...props} className="text-[#a45d6f] underline decoration-[#e4b5c0] underline-offset-2">{children}</a>;

  try {
    const url = new URL(href);
    const spotify = spotifyEmbedUrl(url);
    // Las canciones se verifican antes de pintar el reproductor (álbumes y playlists, no).
    if (spotify?.track)
      return (
        <SpotifyTrack id={spotify.track} label={label}>
          {children}
        </SpotifyTrack>
      );
    if (spotify) {
      return (
        <span className="my-3 block not-prose">
          <iframe
            src={spotify.src}
            title={`Spotify: ${label}`}
            width="100%"
            height={spotify.height}
            loading="lazy"
            className="rounded-2xl border-0 shadow-sm"
            allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
          />
        </span>
      );
    }

    const tmdb = tmdbRef(url);
    if (tmdb) {
      return (
        <TmdbCard href={href} tmdb={tmdb} label={label}>
          {children}
        </TmdbCard>
      );
    }

    // Un enlace de TMDB que no apunta a ninguna obra lo inventó el modelo: queda solo el texto.
    if (url.hostname.replace(/^www\./, "").endsWith("themoviedb.org")) return <>{children}</>;

    const youtube = youtubeEmbedUrl(url);
    if (youtube) {
      return (
        <span className="my-3 block not-prose overflow-hidden rounded-2xl border border-[#f3d3dc] bg-[#fff8fa] shadow-sm">
          <iframe
            src={youtube}
            title={`YouTube: ${label}`}
            width="100%"
            height="190"
            loading="lazy"
            className="block border-0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
          />
        </span>
      );
    }

    const platform = streamingPlatform(url.hostname);
    if (platform) {
      return (
        <span className="my-3 block not-prose rounded-2xl border border-[#f3d3dc] bg-[#fff8fa]/95 p-3.5 shadow-sm">
          <span className="flex items-center justify-between gap-3">
            <span className="min-w-0">
              <span className="mb-1 inline-block rounded-full bg-[#fae1e7] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[.12em] text-[#9e4c61]">
                {platform}
              </span>
              <span className="block truncate font-serif text-sm font-medium text-[#4a2e35]">
                {label}
              </span>
            </span>
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0 rounded-xl border border-[#eec5cf] bg-white px-3 py-2 text-xs font-medium text-[#7d3c4d] no-underline transition hover:bg-[#faebef]"
            >
              Ver en {platform}
            </a>
          </span>
        </span>
      );
    }
  } catch {
    // Renderizado estándar si la URL falla
  }

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      {...props}
      className="font-medium text-[#a45d6f] underline decoration-[#e4b5c0] decoration-1 underline-offset-2 transition hover:text-[#6e2b3c]"
    >
      {children}
    </a>
  );
}

export default function Home() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  // La foto elegida para el próximo mensaje, y la que se ve en grande.
  const [photos, setPhotos] = useState<{ file: File; preview: string }[]>([]);
  const [viewing, setViewing] = useState<{ message: Message; index: number } | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [isLoadingSession, setIsLoadingSession] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [error, setError] = useState("");
  // Un audio por mensaje: se graba, se puede escuchar o borrar, y se manda.
  const [voice, setVoice] = useState<VoiceNote | null>(null);
  const recorder = useVoiceRecorder(setVoice, setError);
  const [uploadingVoice, setUploadingVoice] = useState(false);
  // Un video por mensaje: se comprime y sube mientras ella escribe. Si lo manda
  // antes de que termine, waitingVideo mantiene el mensaje en espera en el chat.
  const [video, setVideo] = useState<VideoJob | null>(null);
  const videoFailed = useVideoFailed(video);
  const [waitingVideo, setWaitingVideo] = useState(false);
  const [watching, setWatching] = useState<{ src: string; poster?: string | null; createdAt?: string } | null>(null);
  // «Detener»: se puede en cuanto su mensaje quedó guardado y hasta que llega la respuesta.
  const stopper = useRef<AbortController | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  // Solo donde el navegador deja grabar (en http sin candado, no).
  const [micReady, setMicReady] = useState(false);
  useEffect(() => setMicReady(canRecord()), []);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  const reveal = useCallback(() => setRevealed(true), []);
  // El telón ya terminó: a partir de aquí se pinta la conversación y se enciende el vidrio.
  const [settled, setSettled] = useState(false);
  const settle = useCallback(() => setSettled(true), []);
  const [collageReady, setCollageReady] = useState(false);
  const markCollageReady = useCallback(() => setCollageReady(true), []);
  const [ideasOpen, setIdeasOpen] = useState(false);
  const [roleOpen, setRoleOpen] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState(DEFAULT_AVATAR);
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [poppedHeart, setPoppedHeart] = useState<string | null>(null);
  // Invitación al Refugio tras un mensaje triste: una sola vez por conversación.
  const [refugioHint, setRefugioHint] = useState(false);
  const hintedSessions = useRef<Set<string>>(new Set());
  const [unlocked, setUnlocked] = useState(false);
  const unlock = useCallback(() => setUnlocked(true), []);
  const endRef = useRef<HTMLDivElement>(null);
  // Al abrir una conversación se salta al final; el scroll suave es para lo que va llegando.
  const jumpToEnd = useRef(true);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (typeof window !== "undefined" && window.innerWidth >= 768) {
      setSidebarOpen(true);
    }
  }, []);

  const request = async <T,>(path: string, options?: RequestInit): Promise<T> => {
    const response = await fetch(`/api/backend/${path}`, { cache: "no-store", ...options });
    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      throw new Error(payload?.detail ?? "No se pudo completar la operación.");
    }
    if (response.status === 204) return undefined as T;
    return response.json() as Promise<T>;
  };

  const loadSessions = async () => {
    const data = await request<Session[]>("sessions");
    setSessions(data);
    return data;
  };

  const loadSession = async (id: string) => {
    if (isStreaming) return;
    setIsLoadingSession(true);
    setError("");
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      setSidebarOpen(false);
    }
    try {
      const data = await request<Message[]>(`sessions/${id}/messages`);
      jumpToEnd.current = true;
      setMessages(data);
      setRefugioHint(false);
      setCurrentSessionId(id);
      setInput(readDraft(id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo cargar la conversación.");
    } finally {
      setIsLoadingSession(false);
    }
  };

  const createSession = async (options: { title?: string; mode: ChatMode }) => {
    if (isStreaming) return;
    setIsLoadingSession(true);
    setError("");
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      setSidebarOpen(false);
    }
    try {
      const session = await request<Session>("sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(options),
      });
      setSessions((current) => [session, ...current]);
      setMessages([]);
      setRefugioHint(false);
      setCurrentSessionId(session.id);
      setInput("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo crear la conversación.");
    } finally {
      setIsLoadingSession(false);
      textareaRef.current?.focus();
    }
  };

  // No queda ninguna conversación abierta: se pregunta quién escribirá la próxima.
  const askRole = () => {
    setMessages([]);
    setCurrentSessionId(null);
    setInput("");
    setIsLoadingSession(false);
    setRoleOpen(true);
  };

  const startAs = (role: ChatRole) => {
    setRoleOpen(false);
    void createSession({ mode: role });
  };

  // Deja la sugerencia escrita, con el cursor al final, para que la complete.
  const draftSuggestion = (text: string) => {
    if (!currentSessionId) return setRoleOpen(true);
    setInput(`${text} `);
    requestAnimationFrame(() => {
      const box = textareaRef.current;
      if (!box) return;
      box.style.height = "auto";
      box.style.height = `${Math.min(box.scrollHeight, 140)}px`;
      box.focus();
      box.setSelectionRange(box.value.length, box.value.length);
    });
  };

  useEffect(() => {
    if (!unlocked) return;
    request<{ url: string | null }>("profile/photo")
      .then(({ url }) => url && setAvatarUrl(url))
      .catch(() => null);
    void (async () => {
      try {
        const data = await loadSessions();
        // Viene de su Refugio o su Playlist: charla nueva como Mireya (sin preguntar),
        // con el mensaje escrito pero sin enviar para que ella decida.
        const recall = takeRecallMoment();
        if (recall) {
          const nostalgia = (recall.mode ?? "nostalgia") === "nostalgia";
          await createSession({ title: `${nostalgia ? "Recordando" : "Platicando de"}: ${recall.title}`.slice(0, 100), mode: nostalgia ? "nostalgia" : "mireya" });
          setInput(recall.prompt ?? `Cuéntame otra vez de ${recall.title}…`);
        } else if (data[0]) await loadSession(data[0].id);
        else askRole();
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "No se pudo conectar con el historial.");
        setIsLoadingSession(false);
      }
    })();
  }, [unlocked]);

  // Solo se baja al final cuando la conversación crece (un mensaje nuevo o la
  // respuesta escribiéndose). Reaccionar con un corazón no mueve la vista.
  const lastSeen = useRef({ count: 0, text: "", streaming: false, settled });
  useEffect(() => {
    if (!endRef.current) return;
    const last = messages[messages.length - 1];
    const now = { count: messages.length, text: last?.content ?? "", streaming: isStreaming, settled };
    const before = lastSeen.current;
    lastSeen.current = now;
    const grew = now.count !== before.count || now.text !== before.text || now.streaming !== before.streaming || now.settled !== before.settled;
    if (!grew && !jumpToEnd.current) return;
    endRef.current.scrollIntoView({ behavior: jumpToEnd.current ? "auto" : "smooth", block: "end" });
    jumpToEnd.current = false;
  }, [messages, isStreaming, settled]);

  // Borrador por conversación: si se cierra la pestaña a medio mensaje, no se pierde.
  useEffect(() => {
    if (!currentSessionId) return;
    try {
      if (input) localStorage.setItem(DRAFT_KEY + currentSessionId, input);
      else localStorage.removeItem(DRAFT_KEY + currentSessionId);
    } catch {}
  }, [input, currentSessionId]);

  const sendMessage = async (prompt?: string) => {
    const question = (prompt ?? input).trim();
    // Una sugerencia (prompt) va sin las fotos ni el audio.
    const attached = prompt === undefined ? photos : [];
    const voiceNote = prompt === undefined ? voice : null;
    const clip = prompt === undefined ? video : null;
    if (clip?.snapshot().status === "failed") return;
    if ((!question && !attached.length && !voiceNote && !clip) || isStreaming || recorder.recording) return;
    if (!currentSessionId) return setRoleOpen(true);

    let prepared: { photo_base64: string; photo_type: string }[] = [];
    if (attached.length) {
      try {
        // Basta con 1280 px: el biógrafo las ve en resolución baja y así suben rápido.
        prepared = await Promise.all(attached.map((item) => preparePhoto(item.file, 1280)));
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "No se pudo preparar una de las fotos.");
        return;
      }
    }

    let audio: { path: string; seconds: number } | undefined;
    if (voiceNote) {
      setUploadingVoice(true);
      try {
        audio = { path: await uploadVoice(voiceNote), seconds: voiceNote.seconds };
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Tu audio no alcanzó a subir.");
        return;
      } finally {
        setUploadingVoice(false);
      }
    }

    if (/taylor|swift|bibble|fairytopia/i.test(question)) {
      confetti({
        particleCount: 45,
        spread: 80,
        colors: ["#F4A6B8", "#E8AEB7", "#D4AF37", "#E0BBE4"],
      });
    }

    const previews = attached.map((item) => item.preview);
    const heard = voiceNote ? { audio_url: voiceNote.url, audio_seconds: voiceNote.seconds } : {};
    const mine: Message = { role: "user", content: question, ...(previews.length ? { photo_urls: previews } : {}), ...heard, ...(clip ? { video_job: clip } : {}) };
    setMessages((current) => [...current, mine, ...(clip ? [] : [{ role: "assistant" as const, content: "" }])]);
    setInput("");
    if (attached.length) setPhotos([]);
    if (voiceNote) setVoice(null);
    if (textareaRef.current) textareaRef.current.style.height = "auto";

    const backToBox = () => {
      setInput((current) => current || question);
      requestAnimationFrame(() => {
        const box = textareaRef.current;
        if (!box) return;
        box.focus();
        box.style.height = "auto";
        box.style.height = `${Math.min(box.scrollHeight, 140)}px`;
      });
    };

    if (clip) {
      setVideo(null);
      setError("");
      const controller = new AbortController();
      stopper.current = controller;
      setIsStreaming(true);
      setWaitingVideo(true);
      const ready = await clip.settled(controller.signal);
      setWaitingVideo(false);
      if (!ready) {
        // Lo detuvo o el video falló: todo vuelve a la caja (el video sigue cargando ahí).
        stopper.current = null;
        setMessages((current) => current.slice(0, -1));
        setIsStreaming(false);
        setVideo(clip);
        backToBox();
        return;
      }
      setMessages((current) => [...current, { role: "assistant", content: "" }]);
    }
    const returnVideo = () => {
      if (!clip) return;
      // Se vuelve a subir: el servidor ya borró el anterior.
      clip.reupload();
      setVideo(clip);
    };

    const result = await streamReply(currentSessionId, { message: question, ...(prepared.length ? { photos: prepared } : {}), ...(audio ? { audio } : {}), ...(clip ? { video: clip.payload() } : {}) });
    if (result === "stopped") {
      // Su mensaje ya se quitó del servidor: vuelve a la caja para corregirlo.
      setMessages((current) => current.slice(0, -1));
      if (attached.length) setPhotos(attached);
      if (voiceNote) setVoice({ ...voiceNote, path: undefined });
      returnVideo();
      backToBox();
      return;
    }
    if (result === "lost") {
      // Su mensaje no alcanzó a guardarse: se le devuelve a la caja de texto
      // (con sus fotos) para que no tenga que escribirlo otra vez.
      setMessages((current) => current.slice(0, -1));
      setInput(question);
      if (attached.length) setPhotos(attached);
      // Se vuelve a subir: el servidor pudo haber borrado el que no se guardó.
      if (voiceNote) setVoice({ ...voiceNote, path: undefined });
      returnVideo();
    }

    // Tras la respuesta (no antes), una invitación suave a su Refugio.
    if (result === "ok" && SAD_MESSAGE.test(question) && !hintedSessions.current.has(currentSessionId)) {
      hintedSessions.current.add(currentSessionId);
      setRefugioHint(true);
    }
  };

  // Pide la respuesta del último mensaje que se quedó sin contestar, sin reenviarlo.
  const retryReply = async () => {
    if (isStreaming || !currentSessionId) return;
    setMessages((current) => [...current, { role: "assistant", content: "" }]);
    await streamReply(currentSessionId, { retry: true });
  };

  // Quita del servidor su último mensaje sin respuesta. Si la respuesta ya había
  // llegado, se recarga la conversación para mostrarla y se devuelve false.
  const pendingRef = useRef<string | null>(null);
  const withdraw = async (sessionId: string, messageId: string | null) => {
    if (!messageId) return false;
    try {
      await request(`sessions/${sessionId}/messages/${messageId}`, { method: "DELETE" });
      return true;
    } catch {
      void request<Message[]>(`sessions/${sessionId}/messages`).then(setMessages).catch(() => null);
      return false;
    }
  };

  const stopReply = () => stopper.current?.abort();

  // "ok": hubo respuesta. "saved": su mensaje está guardado pero sin respuesta.
  // "lost": su mensaje no llegó al servidor. "stopped": ella lo detuvo.
  const streamReply = async (sessionId: string, payload: { message?: string; retry?: boolean; photos?: { photo_base64: string; photo_type: string }[]; audio?: { path: string; seconds: number }; video?: SentVideo }): Promise<"ok" | "saved" | "lost" | "stopped"> => {
    setError("");
    setIsStreaming(true);
    const controller = new AbortController();
    stopper.current = controller;
    pendingRef.current = null;
    let saved = Boolean(payload.retry);
    let answered = false;

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: sessionId, stream: true, ...payload }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        const payload = await response.json().catch(() => null);
        throw new Error(payload?.detail ?? "El biógrafo está descansando un momento.");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      const appendDelta = (delta: string) =>
        setMessages((current) =>
          current.map((message, index) =>
            index === current.length - 1 ? { ...message, content: message.content + delta } : message
          )
        );

      // El servidor manda los ids de ambos mensajes para poder reaccionarles con corazón.
      const assignIds = (event: StreamEvent) => {
        if (event.type === "response.created" && event.user_message_id) {
          saved = true;
          const id = event.user_message_id;
          // Un reintento no se detiene: su texto ya no está en la caja para corregirlo.
          if (!payload.retry) {
            pendingRef.current = id;
            setPendingId(id);
          }
          setMessages((current) => current.map((message, index) => (index === current.length - 2 ? { ...message, id } : message)));
        }
        // La respuesta se cortó en el servidor y vuelve a empezar: se borra lo parcial.
        if (event.type === "response.output_text.reset") {
          setMessages((current) => current.map((message, index) => (index === current.length - 1 ? { ...message, content: "" } : message)));
        }
        if (event.type === "response.completed") {
          answered = true;
          setPendingId(null);
          if (event.message_id) {
            const id = event.message_id;
            setMessages((current) => current.map((message, index) => (index === current.length - 1 ? { ...message, id } : message)));
          }
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        buffer += decoder.decode(value, { stream: !done });
        const events = buffer.split("\n\n");
        buffer = events.pop() ?? "";
        events.forEach((event) => parseSse(event, appendDelta, assignIds));
        if (done) break;
      }

      if (buffer.trim()) parseSse(buffer, appendDelta, assignIds);
      void loadSessions();
      if (!answered) throw new Error("La respuesta se interrumpió antes de terminar.");
      return "ok";
    } catch (cause) {
      if (controller.signal.aborted) {
        setMessages((current) => current.slice(0, -1));
        // Se quita antes de soltar isStreaming, para que no asome «Pedir respuesta».
        // Si la respuesta le ganó, withdraw recarga la conversación con ella.
        return (await withdraw(sessionId, pendingRef.current)) ? "stopped" : "saved";
      }
      const msg = cause instanceof Error ? cause.message : "Ocurrió un pequeño imprevisto con la memoria.";
      setError(msg);
      // Lo que alcanzó a salir de la respuesta no se guardó: se quita para que
      // "Reintentar" la genere completa. El mensaje de ella se queda.
      setMessages((current) => current.slice(0, -1));
      return saved ? "saved" : "lost";
    } finally {
      stopper.current = null;
      setPendingId(null);
      setIsStreaming(false);
      textareaRef.current?.focus();
    }
  };

  // Caben hasta 4 fotos por mensaje; si eligió más, se toman las primeras.
  const pickPhotos = (files: FileList | null) => {
    const clip = Array.from(files ?? []).find(isVideo);
    if (clip) {
      // El video va en su propio mensaje.
      if (photos.length || voice || (files?.length ?? 0) > 1) return setError("El video va solo en su mensaje: manda las fotos o el audio aparte.");
      setError("");
      setVideo(new VideoJob(clip));
      textareaRef.current?.focus();
      return;
    }
    const room = MAX_PHOTOS - photos.length;
    const chosen = Array.from(files ?? []).slice(0, Math.max(0, room));
    if (!chosen.length) return;
    if ((files?.length ?? 0) > room) setError(`Caben hasta ${MAX_PHOTOS} fotos por mensaje: se agregaron las primeras ${room}.`);
    setPhotos((current) => [...current, ...chosen.map((file) => ({ file, preview: URL.createObjectURL(file) }))]);
    textareaRef.current?.focus();
  };

  const removePhoto = (index: number) => {
    setPhotos((current) => {
      URL.revokeObjectURL(current[index]?.preview ?? "");
      return current.filter((_, i) => i !== index);
    });
  };

  // Los enlaces firmados de las fotos caducan a la hora: si una no carga, se recarga la conversación.
  const refreshPhotos = useRef(0);
  const reloadPhotos = () => {
    if (!currentSessionId || Date.now() - refreshPhotos.current < 60_000) return;
    refreshPhotos.current = Date.now();
    void request<Message[]>(`sessions/${currentSessionId}/messages`)
      .then((data) =>
        setMessages((current) =>
          current.map((message) => {
            const fresh = data.find((d) => d.id === message.id);
            return { ...message, photo_urls: fresh?.photo_urls ?? message.photo_urls, audio_url: fresh?.audio_url ?? message.audio_url, video_url: fresh?.video_url ?? message.video_url, video_poster_url: fresh?.video_poster_url ?? message.video_poster_url };
          })
        )
      )
      .catch(() => null);
  };

  // Guarda como momento del Refugio la foto que está viendo.
  const saveAsMoment = async (message: Message, index: number) => {
    if (!message.id || !currentSessionId) return;
    await request<{ refugio_item_id: string }>(`sessions/${currentSessionId}/messages/${message.id}/moment?index=${index}`, { method: "POST" });
    const mark = (item: Message) => {
      const saved = [...(item.photo_saved ?? (item.photo_urls ?? []).map(() => false))];
      saved[index] = true;
      return { ...item, photo_saved: saved };
    };
    setMessages((current) => current.map((item) => (item.id === message.id ? mark(item) : item)));
    setViewing((current) => (current && current.message.id === message.id ? { ...current, message: mark(current.message) } : current));
  };

  const toggleHeart = async (message: Message) => {
    if (!message.id || !currentSessionId) return;
    const hearted = !message.hearted;
    const setHearted = (value: boolean) =>
      setMessages((current) => current.map((item) => (item.id === message.id ? { ...item, hearted: value } : item)));
    setHearted(hearted);
    if (hearted) setPoppedHeart(message.id);
    try {
      await request(`sessions/${currentSessionId}/messages/${message.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hearted }),
      });
    } catch {
      setHearted(!hearted);
    }
  };

  const renameSession = async (session: Session) => {
    const result = await Swal.fire({
      title: "Renombrar conversación",
      input: "text",
      inputValue: session.title,
      inputPlaceholder: "Escribe el nuevo nombre...",
      showCancelButton: true,
      confirmButtonText: "Guardar",
      cancelButtonText: "Cancelar",
      background: "#fff8fa",
      color: "#421f2b",
      backdrop: "rgba(56, 26, 36, 0.35)",
      customClass: {
        popup: "rounded-3xl border border-[#f0cad5] shadow-2xl p-6 font-sans",
        title: "font-serif text-xl sm:text-2xl text-[#421f2b] tracking-wide",
        input: "!rounded-2xl !border !border-[#f0cad5] !bg-white !px-3.5 !py-2.5 !text-sm !text-[#42222b] !shadow-xs focus:!border-[#a45d6f] focus:!ring-4 focus:!ring-[#fae6ec] !outline-none",
        confirmButton: "!rounded-xl !bg-[#522b37] !px-4 !py-2.5 !text-xs sm:!text-sm !font-medium !text-[#fff0f3] hover:!bg-[#3d1d27] !transition !shadow-sm",
        cancelButton: "!rounded-xl !border !border-[#f0cad5] !bg-white !px-4 !py-2.5 !text-xs sm:!text-sm !font-medium !text-[#733b4b] hover:!bg-[#faebef] !transition !shadow-xs",
        actions: "gap-2.5",
      },
      buttonsStyling: false,
    });

    const title = result.value?.trim();
    if (!result.isConfirmed || !title) return;

    try {
      const updated = await request<Session>(`sessions/${session.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title }),
      });
      setSessions((current) => current.map((item) => (item.id === updated.id ? updated : item)));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo renombrar.");
    }
  };

  const deleteSession = async (session: Session) => {
    const result = await Swal.fire({
      title: "¿Eliminar conversación?",
      html: `<span class="text-xs sm:text-sm text-[#733b4b] leading-relaxed">¿Deseas eliminar <b>“${session.title}”</b>? Esta acción no se puede deshacer.</span>`,
      imageUrl: "/bibble_asustado.jpeg",
      imageWidth: 80,
      imageHeight: 80,
      imageAlt: "Bibble asustado",
      showCancelButton: true,
      confirmButtonText: "Eliminar",
      cancelButtonText: "Cancelar",
      background: "#fff8fa",
      color: "#421f2b",
      backdrop: "rgba(56, 26, 36, 0.35)",
      customClass: {
        popup: "rounded-3xl border border-[#f0cad5] shadow-2xl p-6 font-sans",
        title: "font-serif text-xl sm:text-2xl text-[#421f2b] tracking-wide",
        image: "rounded-2xl object-cover border border-[#f3cad5] shadow-xs my-2",
        confirmButton: "!rounded-xl !bg-[#be4d69] !px-4 !py-2.5 !text-xs sm:!text-sm !font-medium !text-white hover:!bg-[#9e3b52] !transition !shadow-sm",
        cancelButton: "!rounded-xl !border !border-[#f0cad5] !bg-white !px-4 !py-2.5 !text-xs sm:!text-sm !font-medium !text-[#733b4b] hover:!bg-[#faebef] !transition !shadow-xs",
        actions: "gap-2.5",
      },
      buttonsStyling: false,
    });

    if (!result.isConfirmed) return;

    try {
      await request<void>(`sessions/${session.id}`, { method: "DELETE" });
      const remaining = sessions.filter((item) => item.id !== session.id);
      setSessions(remaining);
      if (session.id === currentSessionId) {
        if (remaining[0]) await loadSession(remaining[0].id);
        else askRole();
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo eliminar.");
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // En el celular, Enter es un salto de línea y se envía con el botón; en la
    // compu, Enter envía y Shift+Enter hace el salto.
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && !window.matchMedia("(hover: none) and (pointer: coarse)").matches) {
      event.preventDefault();
      void sendMessage();
    }
  };

  const withMireya = isMireya(sessions.find((session) => session.id === currentSessionId));
  const suggestions = withMireya ? mireyaSuggestions : guestSuggestions;

  const grouped = sessions.reduce<Record<string, Session[]>>((acc, session) => {
    const label = groupLabel(session.updated_at ?? session.created_at);
    (acc[label] ??= []).push(session);
    return acc;
  }, {});

  return (
    <main className="relative isolate min-h-dvh px-2 py-14 md:p-5">
      <ScrapbookBackground settled={settled} onReady={markCollageReady} />
      <WelcomeCurtain collageReady={collageReady} onUnlock={unlock} onOpen={reveal} onSettled={settle} />

      {/* En celular el collage ocupa la banda superior; en escritorio rodea el panel */}
      <div
        className={`relative z-10 mx-auto max-w-[1080px] transition duration-700 delay-700 ${
          revealed ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0"
        }`}
      >
      <span aria-hidden="true" className="panel-tape -top-3 left-8 -rotate-6 sm:left-14" />
      <span aria-hidden="true" className="panel-tape -top-3 right-8 rotate-[5deg] sm:right-14" />
      <div className={`glass-panel ${settled ? "is-settled" : ""} relative flex h-[calc(100dvh-7rem)] overflow-hidden rounded-[2rem] md:h-[94dvh]`}>

        {/* BACKDROP OSCURO EN MÓVIL AL ABRIR SIDEBAR */}
        {sidebarOpen && (
          <div
            onClick={() => setSidebarOpen(false)}
            className="fixed inset-0 z-30 bg-[#381a24]/20 backdrop-blur-[2px] md:hidden"
          />
        )}

        {/* SIDEBAR */}
        <aside
          className={`fixed inset-y-0 left-0 z-40 w-72 transform bg-[#fff4f7]/75 p-4 shadow-2xl backdrop-blur-xl transition-transform duration-300 ease-in-out md:static md:z-auto md:h-full md:bg-white/20 md:shadow-none md:backdrop-blur-none md:transition-all ${
            sidebarOpen ? "translate-x-0 md:w-72 md:p-4" : "-translate-x-full md:w-0 md:p-0 md:translate-x-0"
          } shrink-0 overflow-hidden border-r border-white/60`}
        >
          <div className="flex h-full w-64 flex-col">
            <div className="flex items-center justify-between px-1 pb-3">
              <span className="font-hand text-2xl leading-none text-[#9e3b56]">mis conversaciones</span>
              <button
                onClick={() => setSidebarOpen(false)}
                aria-label="Cerrar historial"
                className="rounded-full p-1.5 text-[#8f475a] hover:bg-white/60 md:hidden"
              >
                <X size={18} />
              </button>
            </div>

            <button
              onClick={() => setRoleOpen(true)}
              disabled={isStreaming}
              className="flex items-center justify-center gap-2 rounded-full bg-[#522b37] px-4 py-3 text-sm font-medium text-[#fff0f3] shadow-[0_10px_20px_-10px_rgba(82,43,55,.8)] transition hover:-translate-y-0.5 hover:bg-[#3d1d27] disabled:opacity-50"
            >
              <Plus size={17} />
              Nueva conversación
            </button>

            <button
              onClick={() => {
                setMemoryOpen(true);
                if (typeof window !== "undefined" && window.innerWidth < 768) setSidebarOpen(false);
              }}
              className="mt-2.5 flex items-center justify-center gap-2 rounded-full border border-white/80 bg-white/45 px-4 py-2.5 text-sm text-[#733b4b] transition hover:bg-white/75"
            >
              <MemoriesIcon size={18} className="text-[#d9567a]" />
              Recuerdos
            </button>

            <Link
              href="/refugio"
              className="mt-2.5 flex items-center justify-center gap-2 rounded-full border border-white/80 bg-[#fbe1e9]/60 px-4 py-2.5 text-sm text-[#7a2c43] transition hover:bg-[#fbe1e9]/90"
            >
              <TulipIcon size={17} className="text-[#d9567a]" />
              El Refugio
            </Link>

            <Link
              href="/diario"
              className="mt-2.5 flex items-center justify-center gap-2 rounded-full border border-white/80 bg-[#dcebfa]/70 px-4 py-2.5 text-sm text-[#3a6ea5] transition hover:bg-[#dcebfa]"
            >
              <BookHeart size={17} />
              Mi diario
            </Link>

            <Link
              href="/muro"
              className="mt-2.5 flex items-center justify-center gap-2 rounded-full border border-white/80 bg-[#d5e4ea]/80 px-4 py-2.5 text-sm text-[#1f4259] transition hover:bg-[#d5e4ea]"
            >
              <Images size={17} />
              Nadie me preguntó
            </Link>

            <Link
              href="/acompana"
              className="mt-2.5 flex items-center justify-center gap-2 rounded-full border border-white/80 bg-[#f3e6d8]/80 px-4 py-2.5 text-sm text-[#7a4a2c] transition hover:bg-[#f3e6d8]"
            >
              <Music size={17} />
              Playlist
            </Link>

            <button
              onClick={() => {
                setIdeasOpen(true);
                if (typeof window !== "undefined" && window.innerWidth < 768) setSidebarOpen(false);
              }}
              className="mt-2.5 flex items-center justify-center gap-2 rounded-full border border-white/80 bg-[#fff8f1]/70 px-4 py-2.5 text-sm text-[#7a2c43] transition hover:bg-[#fff8f1]"
            >
              <Lightbulb size={16} className="text-[#d9567a]" />
              Caja de ideas
            </button>

            <div className="scrollbar-soft mt-5 flex-1 overflow-y-auto pr-1">
              {Object.entries(grouped).map(([label, items]) => (
                <div key={label} className="mb-4">
                  <p className="px-2 pb-1 font-hand text-lg lowercase text-[#be4d69]">{label}</p>
                  {items.map((session) => (
                    <div
                      key={session.id}
                      className={`group mb-1 flex items-center gap-1 rounded-2xl p-1 transition ${
                        session.id === currentSessionId
                          ? "bg-white/75 shadow-[0_6px_16px_-10px_rgba(122,44,67,.6)]"
                          : "hover:bg-white/45"
                      }`}
                    >
                      <button
                        onClick={() => void loadSession(session.id)}
                        className="min-w-0 flex-1 truncate px-2 py-2 text-left text-[13px] text-[#4a2230]"
                      >
                        {/* Discreto: un corazón en las de Mireya, el globito en las del invitado. */}
                        {isMireya(session) ? (
                          <Heart className={`mr-2 inline size-3.5 ${session.id === currentSessionId ? "text-[#be4d69]" : "text-[#c98a9b]"}`} />
                        ) : (
                          <MessageCircle className={`mr-2 inline size-3.5 ${session.id === currentSessionId ? "text-[#be4d69]" : "text-[#c98a9b]"}`} />
                        )}
                        {session.title}
                      </button>
                      <button
                        onClick={() => void renameSession(session)}
                        aria-label="Renombrar"
                        className="rounded-full p-1.5 text-[#9e6776] hover:bg-white md:hidden md:group-hover:block"
                      >
                        <Pencil size={12} />
                      </button>
                      <button
                        onClick={() => void deleteSession(session)}
                        aria-label="Eliminar"
                        className="rounded-full p-1.5 text-[#be4d69] hover:bg-white md:hidden md:group-hover:block"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              ))}
            </div>

            <p className="border-t border-white/60 px-2 pt-3 text-[10px] leading-relaxed text-[#8a4a5c]">
              Las conversaciones son privadas y el biógrafo solo consulta el contexto relevante.
            </p>
          </div>
        </aside>

        {/* CHAT SECTION */}
        <section className="relative flex min-w-0 flex-1 flex-col">
          {/* HEADER */}
          <header className="flex items-center justify-between gap-2 border-b border-white/60 bg-white/15 px-3 py-3 sm:px-7 sm:py-4">
            <div className="flex min-w-0 items-center gap-2 sm:gap-3">
              <button
                onClick={() => setSidebarOpen(!sidebarOpen)}
                className="grid size-9 shrink-0 place-items-center rounded-full border border-white/80 bg-white/45 text-[#733b4b] transition hover:bg-white/75 sm:size-10"
                aria-label="Alternar historial"
              >
                {sidebarOpen ? <ChevronLeft size={18} /> : <Menu size={18} />}
              </button>

              <button
                type="button"
                onClick={() => setAvatarOpen(true)}
                className="avatar-edit relative size-9 shrink-0 overflow-hidden rounded-full shadow-[0_0_0_2px_#fff,0_0_0_4px_rgba(240,202,213,.9)] sm:size-11"
                aria-label="Cambiar foto de perfil"
                title="Cambiar foto"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={avatarUrl} alt="Mireya" className="h-full w-full object-cover" />
                <span aria-hidden="true" className="avatar-edit-overlay">
                  <Camera size={15} />
                </span>
              </button>

              <div>
                <h1 className="whitespace-nowrap font-display text-xl font-semibold leading-none text-[#421f2b] sm:text-2xl">
                  Mireya <span className="font-sans text-[10px] font-semibold uppercase tracking-[.2em] text-[#be4d69]">AI</span>
                </h1>
                <p className="mt-0.5 whitespace-nowrap font-hand text-[15px] leading-none text-[#9e3b56] sm:text-lg">su biografía viva</p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <Link
                href="/refugio"
                className="grid size-9 place-items-center rounded-full border border-white/80 bg-white/45 text-[#d9567a] transition hover:bg-white/75 sm:size-10"
                aria-label="Ir a El Refugio"
                title="El Refugio"
              >
                <TulipIcon size={19} />
              </Link>
              <button
                onClick={() => setMemoryOpen(true)}
                className="grid size-9 place-items-center rounded-full border border-white/80 bg-white/45 text-[#be4d69] transition hover:bg-white/75 sm:size-10"
                aria-label="Recuerdos"
                title="Recuerdos"
              >
                <MemoriesIcon size={18} />
              </button>
            </div>
          </header>

          {/* MAIN MESSAGES AREA */}
          <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">
            {isLoadingSession || !settled ? (
              <div className="grid h-full place-items-center text-sm text-[#9e6776]">
                <div className="flex items-center gap-3">
                  <div className="relative size-10 overflow-hidden rounded-2xl border border-[#f3d3dc] shadow-sm">
                    <Image src="/bibble_cargando.jpeg" alt="Bibble pensando" fill sizes="40px" className="object-cover animate-pulse" />
                  </div>
                  <span>Cargando conversación…</span>
                </div>
              </div>
            ) : messages.length === 0 ? (
              <div className="mx-auto flex max-w-2xl flex-col items-center py-4 text-center sm:py-12">
                <p className="font-hand text-xl text-[#be4d69] sm:text-2xl">{withMireya ? "qué bueno verte por aquí," : "te damos la bienvenida al scrapbook de"}</p>
                <h2 className="font-display text-5xl font-medium italic leading-[.95] text-[#421f2b] sm:text-6xl">Mireya</h2>
                <p className="mt-3 max-w-md text-sm leading-relaxed text-[#6e3a4a] sm:mt-4 sm:text-[15px]">
                  {withMireya
                    ? "Este es tu espacio. Cuéntame lo que quieras, aunque nadie te haya preguntado."
                    : "Pregúntale a su biógrafo por su música, sus proyectos o sus fijaciones favoritas, o cuéntale algo tuyo."}
                </p>

                <div className="mt-6 grid w-full gap-2.5 text-left sm:mt-9 sm:grid-cols-2 sm:gap-3">
                  {suggestions.map((suggestion) => (
                    <button
                      key={suggestion.label}
                      onClick={() => (suggestion.draft ? draftSuggestion(suggestion.label) : void sendMessage(suggestion.label))}
                      className="flex items-start gap-3 rounded-[1.25rem] border border-white/80 bg-white/50 p-3.5 text-left shadow-[0_8px_20px_-14px_rgba(122,44,67,.6)] transition hover:-translate-y-0.5 hover:bg-white/80 sm:p-4"
                    >
                      <suggestion.icon size={19} strokeWidth={1.7} className="mt-0.5 shrink-0 text-[#be4d69]" />
                      <span>
                        <span className="block text-[10px] font-semibold uppercase tracking-[.14em] text-[#9e3b56]">{suggestion.title}</span>
                        <span className="mt-1 block text-[13px] leading-snug text-[#4a2230] sm:text-sm">{suggestion.label}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="mx-auto flex max-w-3xl flex-col gap-5 sm:gap-6">
                {messages.map((message, index) => (
                  <div
                    key={message.id ?? `${message.role}-${index}`}
                    className={`${message.created_at ? "" : "bubble-in "}flex items-start gap-2.5 sm:gap-3 ${message.role === "user" ? "flex-row-reverse" : ""}`}
                  >
                    <div
                      className={`relative mt-6 grid size-8 shrink-0 place-items-center overflow-hidden rounded-full shadow-[0_0_0_2px_#fff,0_0_0_3.5px_rgba(240,202,213,.95)] sm:size-9 ${
                        message.role === "user" ? "bg-gradient-to-br from-[#e98aa5] to-[#be4d69] text-white" : ""
                      }`}
                    >
                      {message.role === "user" ? (
                        <User size={15} />
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={avatarUrl} alt="Mireya" className="h-full w-full object-cover" />
                      )}
                    </div>

                    <div className={`flex min-w-0 max-w-[86%] flex-col sm:max-w-[80%] ${message.role === "user" ? "items-end" : "items-start"}`}>
                      <span className="mb-1 px-2 font-hand text-[17px] leading-none text-[#9e3b56]">
                        {message.role === "user" ? "tú" : "el biógrafo"}
                      </span>

                      <div className={`msg-line flex max-w-full items-center gap-1.5 ${message.role === "user" ? "flex-row-reverse" : ""}`}>
                      <div
                        className={`group relative min-w-0 ${message.role === "user" ? `bubble-user ${message.video_job || message.video_path ? (message.content ? "has-photo" : "is-photo-only") : message.photo_urls?.length ? (message.content || message.audio_url ? "has-photo" : "is-photo-only") : message.audio_url ? "has-audio" : ""}` : "bubble-note"}`}
                        // Doble toque para reaccionar, como en WhatsApp.
                        onDoubleClick={() => void toggleHeart(message)}
                      >
                        {message.hearted && (
                          <span
                            className={`reaction-badge ${message.role === "user" ? "reaction-left" : "reaction-right"} ${poppedHeart === message.id ? "is-popping" : ""}`}
                            role="img"
                            aria-label="Le encantó"
                          >
                            <Heart size={13} fill="currentColor" strokeWidth={0} />
                          </span>
                        )}
                        {message.role === "user" ? (
                          <>
                            {Boolean(message.photo_urls?.length) && (
                              <PhotoStack urls={message.photo_urls ?? []} createdAt={message.created_at} alone={!message.content && !message.audio_url} onOpen={(index) => setViewing({ message, index })} onBroken={reloadPhotos} />
                            )}
                            {(message.video_job || message.video_path) && (
                              <VideoBubble
                                job={message.video_job}
                                poster={message.video_poster_url ?? null}
                                seconds={message.video_seconds ?? 0}
                                createdAt={message.created_at}
                                alone={!message.content}
                                onOpen={() => {
                                  const src = message.video_job?.url ?? message.video_url;
                                  if (src) setWatching({ src, poster: message.video_job?.snapshot().poster ?? message.video_poster_url, createdAt: message.created_at });
                                }}
                                onBroken={reloadPhotos}
                              />
                            )}
                            {message.audio_url && (
                              <div className={message.photo_urls?.length ? "mt-3 px-1" : ""}>
                                <VoicePlayer src={message.audio_url} seconds={message.audio_seconds ?? 0} onBroken={reloadPhotos} />
                              </div>
                            )}
                            {message.content && <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed sm:text-[15px]">{message.content}</p>}
                          </>
                        ) : message.content ? (
                          <>
                            <div className="prose prose-sm max-w-none text-[13.5px] sm:text-[15px]
                              prose-headings:font-display prose-headings:font-semibold prose-headings:text-[#421f2b]
                              prose-p:font-serif prose-p:text-[#3f1f2a] prose-p:leading-[1.7] prose-p:my-0 prose-p:mb-3
                              prose-strong:font-semibold prose-strong:text-[#7a2c43]
                              prose-em:text-[#9e3b56]
                              prose-ul:my-2 prose-ul:list-disc prose-ul:font-serif prose-ul:marker:text-[#be4d69]
                              prose-ol:my-2 prose-ol:list-decimal prose-ol:font-serif prose-ol:marker:text-[#be4d69]
                              prose-li:my-1 prose-li:text-[#3f1f2a]
                            ">
                              <ReactMarkdown remarkPlugins={[remarkGfm]} components={{ a: MultimediaLink }}>
                                {message.content}
                              </ReactMarkdown>
                            </div>
                            <button
                              onClick={() => {
                                void navigator.clipboard.writeText(message.content);
                                setCopiedIndex(index);
                                setTimeout(() => setCopiedIndex(null), 1500);
                              }}
                              aria-label="Copiar respuesta"
                              className="absolute -bottom-3.5 right-4 flex items-center gap-1 rounded-full border border-white bg-[#fff5f8]/95 px-2.5 py-1 font-hand text-[15px] leading-none text-[#9e3b56] shadow-[0_6px_14px_-8px_rgba(122,44,67,.7)] transition hover:text-[#522b37] md:opacity-0 md:group-hover:opacity-100"
                            >
                              {copiedIndex === index ? <Check size={12} /> : <Copy size={12} />}
                              {copiedIndex === index ? "copiado" : "copiar"}
                            </button>
                          </>
                        ) : (
                          <div className="flex items-center gap-3 py-0.5">
                            <div className="relative size-9 overflow-hidden rounded-full shadow-[0_0_0_2px_#fff,0_0_0_3.5px_rgba(240,202,213,.95)]">
                              <Image src="/bibble.png" alt="Bibble pensando" fill sizes="36px" className="object-cover" />
                            </div>
                            <span className="font-hand text-lg leading-tight text-[#9e3b56]">{messages[index - 1]?.video_job || messages[index - 1]?.video_path ? "Bibble está viendo tu video" : "Bibble está buscando en sus recuerdos"}</span>
                            <span className="typing-dots" aria-hidden="true"><i /><i /><i /></span>
                          </div>
                        )}
                      </div>
                      {message.id && message.content && (
                        <button
                          type="button"
                          onClick={() => void toggleHeart(message)}
                          className={`react-btn ${message.hearted ? "is-on" : ""}`}
                          aria-label={message.hearted ? "Quitar corazón" : "Reaccionar con corazón"}
                          aria-pressed={Boolean(message.hearted)}
                        >
                          <Heart size={16} fill={message.hearted ? "currentColor" : "none"} strokeWidth={1.8} />
                        </button>
                      )}
                      </div>
                    </div>
                  </div>
                ))}
                {waitingVideo && <p className="-mt-2 mr-12 text-right text-[12.5px] text-[#7d4a5a]" role="status">Se manda en cuanto esté listo</p>}
                {!isStreaming && !error && messages.at(-1)?.role === "user" && (
                  <div className="bubble-in ml-auto flex max-w-[86%] flex-wrap items-center justify-end gap-2 text-right sm:max-w-[80%]" role="note">
                    <p className="text-[11px] text-[#8f475a] sm:text-xs">Tu mensaje está guardado, pero el biógrafo no alcanzó a responderlo.</p>
                    <button
                      type="button"
                      onClick={() => void retryReply()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#522b37] px-3 py-1.5 text-xs font-medium text-white shadow-xs transition hover:bg-[#3d1d27]"
                    >
                      <RefreshCw size={12} /> Pedir respuesta
                    </button>
                  </div>
                )}
                {refugioHint && !isStreaming && (
                  <div className="refugio-hint bubble-in" role="note">
                    <span aria-hidden="true" className="washi washi-sm" />
                    <TulipIcon size={26} className="shrink-0 text-[#d9567a]" />
                    <div className="min-w-0 flex-1">
                      <p className="font-hand text-[22px] leading-tight text-[#5c2338]">si hoy es un día gris, tu Refugio te está esperando</p>
                      <Link href="/refugio" className="mt-2 inline-flex min-h-10 items-center gap-1.5 rounded-full bg-[#4a2230] px-4 text-[13px] font-medium text-[#fff3f6] transition hover:bg-[#3d1d27]">
                        Ir a mi Refugio
                      </Link>
                    </div>
                    <button type="button" onClick={() => setRefugioHint(false)} aria-label="Cerrar invitación al Refugio" className="self-start rounded-full p-1.5 text-[#b07d8d] hover:bg-white/70">
                      <X size={16} />
                    </button>
                  </div>
                )}
                <div ref={endRef} />
              </div>
            )}

            {/* TARJETA DE ERROR CON BIBBLE */}
            {error && (
              <div className="mx-auto mt-4 sm:mt-6 max-w-lg overflow-hidden rounded-2xl sm:rounded-3xl border border-[#f5b8c7] bg-white/95 p-4 sm:p-5 shadow-lg animate-in fade-in zoom-in-95">
                <div className="flex items-center gap-3.5">
                  <div className="relative size-12 sm:size-14 shrink-0 overflow-hidden rounded-2xl border border-[#f3cad5] shadow-xs">
                    <Image src="/bibble_error.png" alt="Bibble en shock" fill sizes="56px" className="object-cover" />
                  </div>
                  <div className="flex-1">
                    <h2 className="font-serif text-sm sm:text-base font-semibold text-[#6e2236]">
                      ¡Bibble se quedó sin aliento!
                    </h2>
                    <p className="mt-0.5 text-[11px] sm:text-xs text-[#8f475a] leading-relaxed">
                      {error.includes("503") || error.includes("429") || error.includes("demand")
                        ? "Hubo un pico de demanda en los servidores de IA. Dale un segundo a Bibble para respirar y volvemos."
                        : error}
                    </p>
                  </div>
                </div>
                <div className="mt-3 flex justify-end">
                  <button
                    onClick={() => {
                      setError("");
                      // Si su mensaje ya está guardado, se pide solo la respuesta.
                      void (messages.at(-1)?.role === "user" ? retryReply() : sendMessage());
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#522b37] px-3 py-1.5 text-xs font-medium text-white shadow-xs transition hover:bg-[#3d1d27]"
                  >
                    <RefreshCw size={12} /> Reintentar
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* INPUT BAR */}
          <footer className="border-t border-white/60 bg-white/15 p-3 sm:p-4">
            <form
              onSubmit={(event: FormEvent) => {
                event.preventDefault();
                void sendMessage();
              }}
              className="mx-auto max-w-3xl"
            >
              {voice && !recorder.recording && <VoiceDraft voice={voice} onRemove={() => setVoice(null)} />}
              {video && (
                <VideoDraft
                  job={video}
                  onRemove={() => {
                    video.discard();
                    setVideo(null);
                  }}
                  onOpen={() => setWatching({ src: video.url, poster: video.snapshot().poster })}
                />
              )}
              {photos.length > 0 && <PhotoTray previews={photos.map((item) => item.preview)} onRemove={removePhoto} onAdd={() => photoInput.current?.click()} />}
              <div className="flex items-end gap-2 rounded-[1.4rem] border border-white/90 bg-white/70 p-1.5 shadow-[0_10px_24px_-16px_rgba(122,44,67,.6)] transition focus-within:bg-white/90 focus-within:ring-4 focus-within:ring-white/50 sm:p-2">
                <input
                  ref={photoInput}
                  type="file"
                  accept="image/*,video/*"
                  multiple
                  className="hidden"
                  onChange={(event) => {
                    pickPhotos(event.target.files);
                    event.target.value = "";
                  }}
                />
                <button
                  type="button"
                  onClick={() => photoInput.current?.click()}
                  disabled={isStreaming || !currentSessionId || photos.length >= MAX_PHOTOS || Boolean(video)}
                  aria-label={photos.length >= MAX_PHOTOS ? `Ya son ${MAX_PHOTOS} fotos, el máximo` : video ? "Ya elegiste un video para este mensaje" : "Añadir una foto o un video"}
                  className={`grid size-9 shrink-0 place-items-center rounded-xl transition sm:size-10 disabled:opacity-50 ${photos.length || video ? "bg-[#fde9ee] text-[#be4d69]" : "text-[#9e3b56] hover:bg-white/80"}`}
                >
                  <Camera size={19} strokeWidth={1.8} />
                </button>
                {recorder.recording ? (
                  <RecordingBar elapsed={recorder.elapsed} onCancel={recorder.cancel} onStop={recorder.stop} />
                ) : (
                <textarea
                  ref={textareaRef}
                  value={input}
                  onChange={(event) => {
                    setInput(event.target.value);
                    event.currentTarget.style.height = "auto";
                    event.currentTarget.style.height = `${Math.min(event.currentTarget.scrollHeight, 140)}px`;
                  }}
                  onKeyDown={onKeyDown}
                  disabled={isStreaming || !currentSessionId}
                  rows={1}
                  maxLength={2000}
                  placeholder={withMireya ? "Cuéntame lo que quieras..." : "Pregúntale al biógrafo sobre Mireya..."}
                  className="max-h-36 min-h-[38px] sm:min-h-[42px] flex-1 resize-none bg-transparent px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs sm:text-sm text-[#42222b] placeholder-[#b07d8d] outline-none font-sans"
                />
                )}
                {!recorder.recording && micReady && (
                  <button
                    type="button"
                    onClick={() => {
                      setError("");
                      void recorder.start();
                    }}
                    disabled={isStreaming || uploadingVoice || !currentSessionId || Boolean(voice) || Boolean(video)}
                    aria-label={voice ? "Ya grabaste un audio para este mensaje" : "Grabar un audio"}
                    className={`grid size-9 shrink-0 place-items-center rounded-xl transition sm:size-10 disabled:opacity-50 ${voice ? "bg-[#fde9ee] text-[#be4d69]" : "text-[#9e3b56] hover:bg-white/80"}`}
                  >
                    <Mic size={19} strokeWidth={1.8} />
                  </button>
                )}
                {isStreaming && (pendingId || waitingVideo) ? (
                  // Con su propia key: si React reutiliza el botón de enviar, el mismo
                  // toque que detiene vuelve a mandar el mensaje.
                  <button
                    key="stop"
                    type="button"
                    onClick={stopReply}
                    aria-label="Detener y corregir el mensaje"
                    title="Detener y corregir el mensaje"
                    className="grid size-9 sm:size-10 place-items-center rounded-xl bg-[#522b37] text-[#fff0f3] transition hover:bg-[#3d1d27]"
                  >
                    <Square size={13} fill="currentColor" strokeWidth={0} />
                  </button>
                ) : (
                <button
                  key="send"
                  type="submit"
                  disabled={(!input.trim() && !photos.length && !voice && !video) || videoFailed || isStreaming || uploadingVoice || recorder.recording || !currentSessionId}
                  aria-label="Enviar"
                  className="grid size-9 sm:size-10 place-items-center rounded-xl bg-[#522b37] text-[#fff0f3] transition hover:bg-[#3d1d27] disabled:bg-[#edd0d7] disabled:text-white"
                >
                  {isStreaming || uploadingVoice ? <Sparkles size={16} className="animate-spin" /> : <ArrowUp size={16} />}
                </button>
                )}
              </div>
            </form>
          </footer>
        </section>
      </div>
      </div>

      {ideasOpen && <IdeasBox api={request} onClose={() => setIdeasOpen(false)} />}
      {roleOpen && settled && <RolePicker avatarUrl={avatarUrl} onPick={startAs} onClose={() => setRoleOpen(false)} />}
      {avatarOpen && (
        <AvatarPicker api={request} current={avatarUrl} onChange={setAvatarUrl} onClose={() => setAvatarOpen(false)} />
      )}

      {memoryOpen && <MemoriesBox api={request} onClose={() => setMemoryOpen(false)} />}
      {watching && <VideoViewer src={watching.src} poster={watching.poster} createdAt={watching.createdAt} onClose={() => setWatching(null)} />}
      {viewing && Boolean(viewing.message.photo_urls?.length) && (
        <PhotoViewer
          urls={viewing.message.photo_urls ?? []}
          start={viewing.index}
          createdAt={viewing.message.created_at}
          saved={viewing.message.photo_saved ?? []}
          canSave={Boolean(viewing.message.id)}
          onSave={(index) => saveAsMoment(viewing.message, index)}
          onClose={() => setViewing(null)}
        />
      )}
    </main>
  );
}