"use client";

import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { ChevronLeft, ChevronRight, Heart, Plus, X } from "lucide-react";

export const MAX_PHOTOS = 4;

const ZONE = "America/Mexico_City";
export const stamp = (iso?: string) => {
  const date = iso ? new Date(iso) : new Date();
  const day = new Intl.DateTimeFormat("es-MX", { timeZone: ZONE, day: "numeric", month: "short" }).format(date).replace(".", "");
  const time = new Intl.DateTimeFormat("es-MX", { timeZone: ZONE, hour: "numeric", minute: "2-digit", hour12: true }).format(date).replace(/\s?([ap])\.?\s?m\.?/i, " $1m");
  return { short: `${day} · ${time}`, long: `${new Intl.DateTimeFormat("es-MX", { timeZone: ZONE, day: "numeric", month: "long" }).format(date)} · ${time}` };
};

// Una sola foto: la polaroid con su cinta y la fecha a mano.
function Polaroid({ src, createdAt, alone, onOpen, onBroken }: { src: string; createdAt?: string; alone: boolean; onOpen: () => void; onBroken?: () => void }) {
  return (
    <button type="button" onClick={onOpen} className={`chat-polaroid ${alone ? "is-alone" : ""}`} aria-label="Ver la foto en grande">
      <span aria-hidden="true" className="chat-polaroid-tape" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="Foto que compartiste" loading="lazy" onError={onBroken} />
      <span className="chat-polaroid-date">{stamp(createdAt).short}</span>
    </button>
  );
}

// 2 o 3 fotos se abanican; 4 forman un collage (como en el lienzo).
const LAYOUTS: Record<number, { box: [number, number]; size: number; at: [number, number, number][] }> = {
  2: { box: [226, 176], size: 128, at: [[0, 18, -6], [86, 4, 5]] },
  3: { box: [240, 196], size: 118, at: [[0, 22, -7], [54, 4, 2], [108, 20, 8]] },
  4: { box: [226, 214], size: 98, at: [[0, 0, -3], [114, 6, 3], [4, 108, 2], [116, 112, -3]] },
};

export function PhotoStack({ urls, createdAt, alone, onOpen, onBroken }: { urls: (string | null)[]; createdAt?: string; alone: boolean; onOpen: (index: number) => void; onBroken?: () => void }) {
  if (urls.length === 1) return <Polaroid src={urls[0] ?? ""} createdAt={createdAt} alone={alone} onOpen={() => onOpen(0)} onBroken={onBroken} />;
  const layout = LAYOUTS[Math.min(urls.length, 4)];
  return (
    <div className="chat-stack" style={{ width: layout.box[0], height: layout.box[1] }}>
      {urls.slice(0, 4).map((src, i) => (
        <button
          key={i}
          type="button"
          onClick={() => onOpen(i)}
          className="chat-stack-photo"
          style={{ left: layout.at[i][0], top: layout.at[i][1], zIndex: i + 1, transform: `rotate(${layout.at[i][2]}deg)` } as CSSProperties}
          aria-label={`Ver la foto ${i + 1} de ${urls.length} en grande`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src ?? ""} alt="" loading="lazy" onError={onBroken} style={{ width: layout.size, height: layout.size }} />
        </button>
      ))}
      {urls.length < 4 && <span aria-hidden="true" className="chat-stack-count">{urls.length} fotos</span>}
    </div>
  );
}

// Las fotos en grande: se pasa de una a otra (flechas, teclado o deslizando) y
// se guarda como momento del Refugio la que se está viendo.
export function PhotoViewer({ urls, start, createdAt, saved, canSave, onSave, onClose }: { urls: (string | null)[]; start: number; createdAt?: string; saved: boolean[]; canSave: boolean; onSave: (index: number) => Promise<void>; onClose: () => void }) {
  const [index, setIndex] = useState(Math.min(start, urls.length - 1));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const touchX = useRef<number | null>(null);
  const many = urls.length > 1;
  const go = (step: number) => {
    setError("");
    setIndex((current) => Math.min(urls.length - 1, Math.max(0, current + step)));
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowLeft") go(-1);
      if (event.key === "ArrowRight") go(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      await onSave(index);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo guardar en tu Refugio.");
    } finally {
      setBusy(false);
    }
  };

  const isSaved = Boolean(saved[index]);
  const stop = (event: { stopPropagation: () => void }) => event.stopPropagation();

  return (
    <div role="dialog" aria-modal="true" aria-label={many ? "Fotos en grande" : "Foto en grande"} className="chat-viewer" onClick={onClose}>
      <div className="flex items-center justify-between gap-3 px-5 pt-4" onClick={stop}>
        <div>
          <p className="font-hand text-xl leading-tight text-[#f7c6d4]">{stamp(createdAt).long}</p>
          {many && <p className="mt-0.5 text-xs text-[#e9bfcb]">{index + 1} de {urls.length} fotos</p>}
        </div>
        <button type="button" onClick={onClose} aria-label="Cerrar" className="grid size-11 place-items-center rounded-full bg-white/10 text-[#fff3f6] hover:bg-white/20">
          <X size={18} />
        </button>
      </div>
      <div
        className="relative grid min-h-0 flex-1 place-items-center px-14 py-4"
        onTouchStart={(event) => (touchX.current = event.touches[0].clientX)}
        onTouchEnd={(event) => {
          if (touchX.current === null) return;
          const dx = event.changedTouches[0].clientX - touchX.current;
          touchX.current = null;
          if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1);
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img key={index} src={urls[index] ?? ""} alt={`Foto ${index + 1}`} className="chat-viewer-img" onClick={stop} />
        {many && (
          <>
            <button type="button" onClick={(event) => (stop(event), go(-1))} disabled={index === 0} aria-label="Foto anterior" className="chat-viewer-arrow left-1.5">
              <ChevronLeft size={20} />
            </button>
            <button type="button" onClick={(event) => (stop(event), go(1))} disabled={index === urls.length - 1} aria-label="Foto siguiente" className="chat-viewer-arrow right-1.5">
              <ChevronRight size={20} />
            </button>
          </>
        )}
      </div>
      {many && (
        <div aria-hidden="true" className="flex justify-center gap-2 pb-3.5">
          {urls.map((_, i) => (
            <span key={i} className={`h-[7px] rounded-full transition-all ${i === index ? "w-[18px] bg-[#f7a8bf]" : "w-[7px] bg-white/30"}`} />
          ))}
        </div>
      )}
      {canSave && (
        <div className="mx-auto flex w-full max-w-md flex-col gap-2 px-5 pb-7" onClick={stop}>
          <button type="button" onClick={() => void save()} disabled={isSaved || busy} className={`chat-viewer-save ${isSaved ? "is-saved" : ""}`}>
            <Heart size={16} fill={isSaved ? "currentColor" : "none"} />
            {isSaved ? (many ? "esta foto ya está en tu Refugio" : "guardada en tu Refugio") : busy ? "guardando…" : many ? "guardar esta foto como momento del Refugio" : "guardarla como momento del Refugio"}
          </button>
          {error && <p className="text-center text-xs text-[#ffc2d3]">{error}</p>}
        </div>
      )}
    </div>
  );
}

// Las fotos elegidas, antes de enviarlas: cada una se puede quitar, y caben hasta 4.
export function PhotoTray({ previews, onRemove, onAdd }: { previews: string[]; onRemove: (index: number) => void; onAdd: () => void }) {
  const full = previews.length >= MAX_PHOTOS;
  return (
    <div className="chat-tray bubble-in">
      <div className="flex justify-end px-0.5">
        <span className="text-[11.5px] text-[#7d4a5a]">{full ? `${MAX_PHOTOS} de ${MAX_PHOTOS} · el máximo` : `${previews.length} de ${MAX_PHOTOS}`}</span>
      </div>
      <div className="mt-2.5 flex items-start gap-2.5">
        {previews.map((src, i) => (
          <span key={src} className="relative shrink-0">
            <span className="chat-tray-thumb" style={{ transform: `rotate(${[-4, 3, -2, 4][i]}deg)` }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt={`Foto ${i + 1} elegida`} />
            </span>
            <button type="button" onClick={() => onRemove(i)} aria-label={`Quitar la foto ${i + 1}`} className="chat-tray-remove">
              <span aria-hidden="true">
                <X size={11} strokeWidth={3} />
              </span>
            </button>
          </span>
        ))}
        {!full && (
          <button type="button" onClick={onAdd} aria-label="Añadir otra foto" className="chat-tray-add">
            <Plus size={18} />
            <span className="font-hand text-[15px] leading-none">otra</span>
          </button>
        )}
      </div>
    </div>
  );
}
