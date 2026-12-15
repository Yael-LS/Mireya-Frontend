"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Play, X } from "lucide-react";
import { clock } from "../lib/audio";
import type { VideoJob } from "../lib/video";
import { stamp } from "./ChatPhoto";

const useJob = (job: VideoJob) => useSyncExternalStore(job.subscribe, job.snapshot, job.snapshot);

const never = () => () => {};
export const useVideoFailed = (job: VideoJob | null) =>
  useSyncExternalStore(job?.subscribe ?? never, () => job?.snapshot().status === "failed", () => false);

const RADIUS = 20;
const TURN = 2 * Math.PI * RADIUS;

function Ring({ progress }: { progress: number }) {
  return (
    <svg className="video-ring" viewBox="0 0 48 48" role="progressbar" aria-label="Preparando el video" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
      <circle cx="24" cy="24" r={RADIUS} />
      <circle className="is-done" cx="24" cy="24" r={RADIUS} strokeDasharray={TURN} strokeDashoffset={TURN * (1 - Math.max(0.03, progress))} />
    </svg>
  );
}

// La portada, con el círculo mientras carga o el botón de reproducir cuando ya está.
function Cover({ poster, progress, failed, onBroken }: { poster: string | null; progress: number; failed?: boolean; onBroken?: () => void }) {
  const loading = progress < 1;
  return (
    <span className={`video-cover ${loading || failed ? "is-dim" : ""}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {poster && <img src={poster} alt="" onError={onBroken} />}
      {failed ? null : loading ? (
        <Ring progress={progress} />
      ) : (
        <span className="video-play">
          <Play fill="currentColor" strokeWidth={0} />
        </span>
      )}
    </span>
  );
}

// El video elegido, encima de la caja de texto.
export function VideoDraft({ job, onRemove, onOpen }: { job: VideoJob; onRemove: () => void; onOpen: () => void }) {
  const { status, progress, poster, seconds, error, canRetry } = useJob(job);
  return (
    <div className="chat-tray video-draft bubble-in">
      <span className="relative shrink-0">
        <button type="button" onClick={onOpen} disabled={status !== "ready"} aria-label="Ver tu video" className="chat-tray-thumb video-thumb">
          <Cover poster={poster} progress={status === "ready" ? 1 : Math.min(progress, 0.99)} failed={status === "failed"} />
        </button>
        <button type="button" onClick={onRemove} aria-label="Quitar el video" className="chat-tray-remove">
          <span aria-hidden="true">
            <X size={11} strokeWidth={3} />
          </span>
        </button>
      </span>
      <div className="min-w-0" role="status">
        <p className="text-[14.5px] font-semibold leading-snug text-[#5c2338]">{status === "failed" ? error : status === "ready" ? "Tu video está listo" : "Preparando tu video"}</p>
        {status === "ready" && <p className="text-[13px] text-[#7d4a5a]">Dura {clock(seconds)}</p>}
        {status === "failed" && canRetry && (
          <button type="button" onClick={job.retry} className="min-h-11 text-[13.5px] font-semibold text-[#9e3b56] underline underline-offset-2">
            Intentar otra vez
          </button>
        )}
      </div>
    </div>
  );
}

type BubbleProps = { poster: string | null; seconds: number; progress: number; createdAt?: string; alone: boolean; onOpen: () => void; onBroken?: () => void };

function Polaroid({ poster, seconds, progress, createdAt, alone, onOpen, onBroken }: BubbleProps) {
  return (
    <button type="button" onClick={onOpen} disabled={progress < 1} className={`chat-polaroid video-polaroid ${alone ? "is-alone" : ""}`} aria-label="Ver el video">
      <span aria-hidden="true" className="chat-polaroid-tape" />
      <Cover poster={poster} progress={progress} onBroken={onBroken} />
      <span className="chat-polaroid-date">
        <span>{stamp(createdAt).short}</span>
        <span>{clock(seconds)}</span>
      </span>
    </button>
  );
}

function JobBubble({ job, ...rest }: Omit<BubbleProps, "poster" | "seconds" | "progress"> & { job: VideoJob }) {
  const { status, progress, poster, seconds } = useJob(job);
  return <Polaroid {...rest} poster={poster} seconds={seconds} progress={status === "ready" ? 1 : Math.min(progress, 0.99)} />;
}

// El video en la burbuja: recién mandado (job) o ya guardado.
export function VideoBubble({ job, poster, seconds, ...rest }: Omit<BubbleProps, "progress"> & { job?: VideoJob }) {
  return job ? <JobBubble job={job} {...rest} /> : <Polaroid poster={poster} seconds={seconds} progress={1} {...rest} />;
}

export function VideoViewer({ src, poster, createdAt, onClose }: { src: string; poster?: string | null; createdAt?: string; onClose: () => void }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div role="dialog" aria-modal="true" aria-label="Video en grande" className="chat-viewer" onClick={onClose}>
      <div className="flex items-center justify-between gap-3 px-5 pt-4" onClick={(event) => event.stopPropagation()}>
        <p className="font-hand text-xl leading-tight text-[#f7c6d4]">{stamp(createdAt).long}</p>
        <button type="button" onClick={onClose} aria-label="Cerrar" autoFocus className="grid size-11 place-items-center rounded-full bg-white/10 text-[#fff3f6] hover:bg-white/20">
          <X size={18} />
        </button>
      </div>
      <div className="grid min-h-0 flex-1 place-items-center p-4">
        <video src={src} poster={poster ?? undefined} controls autoPlay playsInline className="chat-viewer-video" onClick={(event) => event.stopPropagation()} />
      </div>
    </div>
  );
}
