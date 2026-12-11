"use client";

import { useState } from "react";
import type { CSSProperties } from "react";
import { EllipsisVertical, Star } from "lucide-react";
import { Dibujito } from "./Adornos";
import { Acompana } from "./Extra";
import { DOODLES, MAX_TEXT, ago, clock, dayLabel, doodleOf, isOdd, paperOf } from "./muro";
import type { Doodle, Post } from "./muro";

const DOODLE_NAMES: Record<Doodle, string> = { gato: "gatito", mono: "moño", corazon: "corazón", brillos: "destellos", tulipan: "tulipán", ninguno: "ninguno" };

function Photos({ post }: { post: Post }) {
  const n = post.photos.length;
  return (
    <span className={`mu-fotos is-${n}`}>
      {post.photo_urls.map((url, index) =>
        // eslint-disable-next-line @next/next/no-img-element
        url ? <img key={index} src={url} alt={post.text ? "" : "Foto"} loading="lazy" /> : <span key={index} className="mu-sin-foto" />
      )}
    </span>
  );
}

// Una cosita: su hora, lo que escribió, lo que la acompaña y sus fotos.
export function Cosita({ post, now, onOpen, onStar }: { post: Post; now: number; onOpen: () => void; onStar: () => void }) {
  const paper = paperOf(post);
  const doodle = doodleOf(post);
  return (
    <article className={`mu-cosa mu-papel is-${paper}`}>
      {paper !== "crema" && <i className="mu-cinta" aria-hidden="true" />}
      <div className={`mu-dicho con-${doodle} ${post.text ? "" : "sin-texto"}`}>
        <div className="mu-cosa-alto">
          <time dateTime={post.created_at}>{ago(post.created_at, now)}</time>
          <button type="button" onClick={onStar} aria-pressed={Boolean(post.favorite)} aria-label="Guardar en mis favoritas" className={post.favorite ? "is-on" : ""}>
            <Star size={20} strokeWidth={1.6} />
          </button>
          <button type="button" className="mu-mas" onClick={onOpen} aria-label="Verla, cambiarla o quitarla">
            <EllipsisVertical size={21} />
          </button>
        </div>
        {post.text && <p className="mu-texto">{post.text}</p>}
        <Dibujito kind={doodle} />
      </div>
      {post.extra && <Acompana extra={post.extra} />}
      {post.photos.length > 0 && (
        <button type="button" className="mu-marco" onClick={onOpen} aria-label="Ver las fotos en grande">
          <i className={`mu-cinta ${isOdd(post) ? "kraft" : ""}`} aria-hidden="true" />
          <Photos post={post} />
        </button>
      )}
    </article>
  );
}

type DetailProps = { post: Post; today: string; onClose: () => void; onSave: (text: string) => Promise<void>; onDoodle: (doodle: Doodle) => Promise<void>; onDelete: () => Promise<void> };

// Una cosita a pantalla completa, donde también se puede cambiar o quitar.
export function Detalle({ post, today, onClose, onSave, onDoodle, onDelete }: DetailProps) {
  const [mode, setMode] = useState<"ver" | "editar" | "dibujo" | "quitar">("ver");
  const [text, setText] = useState(post.text);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo. Intenta otra vez.");
      setBusy(false);
    }
  };

  return (
    <div
      className="mu-capa mu-detalle"
      role="dialog"
      aria-modal="true"
      aria-label="Lo que subiste"
      onClick={(event) => {
        if (mode === "ver" && !busy && !(event.target as Element).closest("button, textarea, a, iframe")) onClose();
      }}
    >
      <div className="mu-detalle-caja">
        {post.photo_urls.map(
          (url, index) =>
            // eslint-disable-next-line @next/next/no-img-element
            url && <img key={index} src={url} alt={`Foto ${index + 1} de ${post.photos.length}`} style={{ "--i": index } as CSSProperties} />
        )}
        {mode === "editar" ? (
          <textarea className="mu-editar" value={text} maxLength={MAX_TEXT} rows={5} autoFocus disabled={busy} onChange={(event) => setText(event.target.value)} aria-label="Cambiar lo que escribiste" />
        ) : (
          post.text && <p className="mu-texto">{post.text}</p>
        )}
        {post.extra && <Acompana extra={post.extra} />}
        <time dateTime={post.created_at}>
          {dayLabel(post.day, today)}, {clock(post.created_at)}
        </time>
        {error && <p className="mu-error">{error}</p>}
        <div className="mu-acciones">
          {mode === "ver" && (
            <>
              <button type="button" onClick={() => setMode("editar")}>
                {post.text ? "Cambiar" : "Escribirle algo"}
              </button>
              <button type="button" onClick={() => setMode("dibujo")}>
                Dibujito
              </button>
              <button type="button" onClick={() => setMode("quitar")}>
                Quitar
              </button>
              <button type="button" className="is-fuerte" onClick={onClose}>
                Cerrar
              </button>
            </>
          )}
          {mode === "dibujo" && (
            <>
              <span>¿Cuál le pongo?</span>
              {DOODLES.map((kind) => (
                <button key={kind} type="button" className="mu-elige" disabled={busy} aria-pressed={doodleOf(post) === kind} onClick={() => run(() => onDoodle(kind).then(() => setBusy(false)))}>
                  <Dibujito kind={kind} />
                  {DOODLE_NAMES[kind]}
                </button>
              ))}
              <button type="button" className="is-fuerte" onClick={() => setMode("ver")}>
                Listo
              </button>
            </>
          )}
          {mode === "editar" && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setText(post.text);
                  setMode("ver");
                }}
              >
                Mejor no
              </button>
              <button type="button" className="is-fuerte" disabled={busy || (!text.trim() && !post.photos.length && !post.extra)} onClick={() => run(() => onSave(text).then(() => { setMode("ver"); setBusy(false); }))}>
                {busy ? "Guardando…" : "Guardar"}
              </button>
            </>
          )}
          {mode === "quitar" && (
            <>
              <span>¿La quito de tu muro?</span>
              <button type="button" disabled={busy} onClick={() => setMode("ver")}>
                Mejor no
              </button>
              <button type="button" className="is-fuerte" disabled={busy} onClick={() => run(onDelete)}>
                {busy ? "Quitando…" : "Sí, quitarla"}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
