"use client";

import { useState } from "react";
import type { CSSProperties } from "react";
import { MAX_TEXT, ago, clock, dayLabel } from "./muro";
import type { Post } from "./muro";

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

// Una cosita colgada del hilo: su hora, lo que escribió y sus fotos, siempre sobre blanco.
export function Cosita({ post, now, onOpen }: { post: Post; now: number; onOpen: () => void }) {
  return (
    <div className="mu-nudo">
      <button type="button" className={`mu-cosa ${post.text && post.photos.length === 1 ? "is-lado" : ""}`} onClick={onOpen}>
        <span className="mu-dicho">
          <time dateTime={post.created_at}>{ago(post.created_at, now)}</time>
          {post.text && <span className="mu-texto">{post.text}</span>}
        </span>
        {post.photos.length > 0 && <Photos post={post} />}
      </button>
    </div>
  );
}

type DetailProps = { post: Post; today: string; onClose: () => void; onSave: (text: string) => Promise<void>; onDelete: () => Promise<void> };

// Una cosita a pantalla completa, donde también se puede cambiar o quitar.
export function Detalle({ post, today, onClose, onSave, onDelete }: DetailProps) {
  const [mode, setMode] = useState<"ver" | "editar" | "quitar">("ver");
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
        if (mode === "ver" && !busy && !(event.target as Element).closest("button, textarea, a")) onClose();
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
              <button type="button" onClick={() => setMode("quitar")}>
                Quitar
              </button>
              <button type="button" className="is-fuerte" onClick={onClose}>
                Cerrar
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
              <button type="button" className="is-fuerte" disabled={busy || (!text.trim() && !post.photos.length)} onClick={() => run(() => onSave(text).then(() => { setMode("ver"); setBusy(false); }))}>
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
