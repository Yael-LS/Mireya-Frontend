"use client";

import { useEffect, useState } from "react";
import { Heart, X } from "lucide-react";

const ZONE = "America/Mexico_City";
const stamp = (iso?: string) => {
  const date = iso ? new Date(iso) : new Date();
  const day = new Intl.DateTimeFormat("es-MX", { timeZone: ZONE, day: "numeric", month: "short" }).format(date).replace(".", "");
  const time = new Intl.DateTimeFormat("es-MX", { timeZone: ZONE, hour: "numeric", minute: "2-digit", hour12: true }).format(date).replace(/\s?([ap])\.?\s?m\.?/i, " $1m");
  return { short: `${day} · ${time}`, long: `${new Intl.DateTimeFormat("es-MX", { timeZone: ZONE, day: "numeric", month: "long" }).format(date)} · ${time}` };
};

// La foto dentro de la burbuja: una polaroid con su cinta y la fecha a mano.
export function PhotoPolaroid({ src, createdAt, alone, onOpen, onBroken }: { src: string; createdAt?: string; alone: boolean; onOpen: () => void; onBroken?: () => void }) {
  return (
    <button type="button" onClick={onOpen} className={`chat-polaroid ${alone ? "is-alone" : ""}`} aria-label="Ver la foto en grande">
      <span aria-hidden="true" className="chat-polaroid-tape" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="Foto que compartiste" loading="lazy" onError={onBroken} />
      <span className="chat-polaroid-date">{stamp(createdAt).short}</span>
    </button>
  );
}

// La foto en grande, con la opción de guardarla como momento del Refugio.
export function PhotoViewer({ src, createdAt, saved, canSave, onSave, onClose }: { src: string; createdAt?: string; saved: boolean; canSave: boolean; onSave: () => Promise<void>; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      await onSave();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo guardar en tu Refugio.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="Foto en grande" className="chat-viewer" onClick={onClose}>
      <div className="flex items-center justify-between gap-3 px-5 pt-4" onClick={(event) => event.stopPropagation()}>
        <span className="font-hand text-xl text-[#f7c6d4]">{stamp(createdAt).long}</span>
        <button type="button" onClick={onClose} aria-label="Cerrar la foto" className="grid size-11 place-items-center rounded-full bg-white/10 text-[#fff3f6] hover:bg-white/20">
          <X size={18} />
        </button>
      </div>
      <div className="grid min-h-0 flex-1 place-items-center p-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt="Foto que compartiste" className="chat-viewer-img" onClick={(event) => event.stopPropagation()} />
      </div>
      {canSave && (
        <div className="mx-auto flex w-full max-w-md flex-col gap-2 px-5 pb-7" onClick={(event) => event.stopPropagation()}>
          <button type="button" onClick={() => void save()} disabled={saved || busy} className={`chat-viewer-save ${saved ? "is-saved" : ""}`}>
            <Heart size={16} fill={saved ? "currentColor" : "none"} />
            {saved ? "guardada en tu Refugio" : busy ? "guardando…" : "guardarla como momento del Refugio"}
          </button>
          {error && <p className="text-center text-xs text-[#ffc2d3]">{error}</p>}
        </div>
      )}
    </div>
  );
}

// La foto elegida, antes de enviarla.
export function PhotoTray({ src, onRemove }: { src: string; onRemove: () => void }) {
  return (
    <div className="chat-tray bubble-in">
      <span className="chat-tray-thumb">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt="Foto elegida" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-hand text-xl leading-tight text-[#7a2c43]">la foto va con tu mensaje</p>
        <p className="mt-0.5 text-xs leading-snug text-[#7d4a5a]">el biógrafo la verá solo en este mensaje</p>
      </div>
      <button type="button" onClick={onRemove} aria-label="Quitar la foto" className="grid size-11 shrink-0 place-items-center rounded-full bg-white text-[#8f475a] shadow-[0_2px_6px_-2px_rgba(122,44,67,.4)] hover:bg-[#fff5f8]">
        <X size={16} />
      </button>
    </div>
  );
}
