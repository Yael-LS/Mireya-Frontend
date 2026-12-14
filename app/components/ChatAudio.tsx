"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Pause, Play, Trash2, X } from "lucide-react";
import { MAX_AUDIO_SECONDS, clock, micError, recorderFor } from "../lib/audio";
import type { VoiceNote } from "../lib/audio";

// Grabar: pide el micrófono, cuenta el tiempo y se detiene solo a los 5 minutos.
export function useVoiceRecorder(onDone: (voice: VoiceNote) => void, onError: (message: string) => void) {
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const startedAt = useRef(0);
  const discard = useRef(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const release = useCallback(() => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    recorder.current = null;
    setRecording(false);
  }, []);

  const stop = useCallback(() => {
    if (recorder.current?.state === "recording") recorder.current.stop();
  }, []);

  const cancel = useCallback(() => {
    discard.current = true;
    stop();
  }, [stop]);

  const start = useCallback(async () => {
    if (recorder.current) return;
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (cause) {
      release();
      return onError(micError(cause));
    }
    const media = recorderFor(stream.current);
    recorder.current = media;
    chunks.current = [];
    discard.current = false;
    media.ondataavailable = (event) => {
      if (event.data.size) chunks.current.push(event.data);
    };
    media.onstop = () => {
      const seconds = Math.min(MAX_AUDIO_SECONDS, (performance.now() - startedAt.current) / 1000);
      const type = media.mimeType || "audio/webm";
      release();
      // Un toque sin querer (menos de un segundo) no cuenta como audio.
      if (discard.current || seconds < 1 || !chunks.current.length) return;
      const blob = new Blob(chunks.current, { type });
      onDone({ blob, url: URL.createObjectURL(blob), seconds, type });
    };
    startedAt.current = performance.now();
    setElapsed(0);
    media.start(1000);
    setRecording(true);
    timer.current = setInterval(() => {
      const seconds = (performance.now() - startedAt.current) / 1000;
      setElapsed(seconds);
      if (seconds >= MAX_AUDIO_SECONDS) stop();
    }, 250);
  }, [onDone, onError, release, stop]);

  // Si se sale del chat a media grabación, se apaga el micrófono.
  useEffect(() => () => {
    discard.current = true;
    if (recorder.current?.state === "recording") recorder.current.stop();
    release();
  }, [release]);

  return { recording, elapsed, start, stop, cancel };
}

// Mientras graba: ocupa el lugar de la caja de texto.
export function RecordingBar({ elapsed, onCancel, onStop }: { elapsed: number; onCancel: () => void; onStop: () => void }) {
  const left = MAX_AUDIO_SECONDS - elapsed;
  return (
    <div className="voice-recording" role="status" aria-live="off">
      <button type="button" onClick={onCancel} aria-label="Cancelar el audio" className="voice-recording-cancel">
        <X size={18} />
      </button>
      <span aria-hidden="true" className="voice-dot" />
      <span className="min-w-0 flex-1 truncate text-sm text-[#5c2338]">
        grabando <b className="font-semibold tabular-nums">{clock(elapsed)}</b>
        <span className={`ml-1.5 text-xs ${left <= 30 ? "text-[#be4d69]" : "text-[#9a6a79]"}`}>{left <= 30 ? `quedan ${clock(left)}` : `de ${clock(MAX_AUDIO_SECONDS)}`}</span>
      </span>
      <button type="button" onClick={onStop} aria-label="Terminar de grabar" className="voice-recording-done">
        <Check size={17} strokeWidth={2.4} />
      </button>
    </div>
  );
}

// Barritas fijas por audio, para que cada uno tenga su "forma".
function bars(seed: number, count: number) {
  let value = Math.floor(seed * 1000) || 7;
  return Array.from({ length: count }, (_, i) => {
    value = (value * 9301 + 49297) % 233280;
    const wave = Math.sin(i / 2.3) * 0.25 + 0.55;
    return Math.max(0.18, Math.min(1, wave + (value / 233280 - 0.5) * 0.6));
  });
}

// Escuchar un audio: en la burbuja (tone "dark") o en la bandeja antes de mandarlo ("light").
export function VoicePlayer({ src, seconds, tone = "dark", onBroken }: { src: string; seconds: number; tone?: "dark" | "light"; onBroken?: () => void }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const shape = useMemo(() => bars(seconds, 26), [seconds]);
  // El WebM que graba Chrome no trae su duración: se usa la que se midió al grabar.
  const total = Math.max(1, seconds);
  const progress = Math.min(1, at / total);

  useEffect(() => {
    // Solo suena un audio a la vez.
    const onPlay = (event: Event) => {
      if (event.target !== audio.current) audio.current?.pause();
    };
    document.addEventListener("play", onPlay, true);
    return () => document.removeEventListener("play", onPlay, true);
  }, []);

  const toggle = () => {
    const element = audio.current;
    if (!element) return;
    if (element.paused) void element.play().catch(() => onBroken?.());
    else element.pause();
  };

  const seek = (ratio: number) => {
    const element = audio.current;
    if (!element) return;
    element.currentTime = Math.max(0, Math.min(total, ratio * total));
    setAt(element.currentTime);
  };

  return (
    <div className={`voice-player is-${tone}`}>
      <audio
        ref={audio}
        src={src}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setAt(0);
        }}
        onTimeUpdate={(event) => setAt(event.currentTarget.currentTime)}
        onError={onBroken}
      />
      <button type="button" onClick={toggle} aria-label={playing ? "Pausar el audio" : "Escuchar el audio"} className="voice-play">
        {playing ? <Pause size={17} fill="currentColor" strokeWidth={0} /> : <Play size={17} fill="currentColor" strokeWidth={0} className="ml-0.5" />}
      </button>
      <div
        className="voice-wave"
        role="slider"
        tabIndex={0}
        aria-label="Avance del audio"
        aria-valuemin={0}
        aria-valuemax={Math.round(total)}
        aria-valuenow={Math.round(at)}
        aria-valuetext={`${clock(at)} de ${clock(total)}`}
        onClick={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          seek((event.clientX - box.left) / box.width);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowRight") seek((at + 5) / total);
          if (event.key === "ArrowLeft") seek((at - 5) / total);
        }}
      >
        {shape.map((height, i) => (
          <i key={i} className={(i + 0.5) / shape.length <= progress ? "is-on" : ""} style={{ height: `${Math.round(height * 100)}%` }} />
        ))}
      </div>
      <span className="voice-time">{clock(playing || at > 0 ? at : total)}</span>
    </div>
  );
}

// El audio grabado, antes de mandarlo: se escucha o se borra.
export function VoiceDraft({ voice, onRemove }: { voice: VoiceNote; onRemove: () => void }) {
  return (
    <div className="chat-tray voice-draft bubble-in">
      <div className="flex items-center justify-between px-0.5">
        <span className="font-hand text-[18px] leading-none text-[#9e3b56]">tu audio</span>
        <button type="button" onClick={onRemove} className="voice-draft-remove">
          <Trash2 size={14} /> borrar
        </button>
      </div>
      <div className="mt-2">
        <VoicePlayer src={voice.url} seconds={voice.seconds} tone="light" />
      </div>
    </div>
  );
}
