"use client";

import { useState } from "react";
import type { CSSProperties } from "react";
import { MAX_TEXT, ago, clock, dayLabel, noteTone } from "./muro";
import type { Post } from "./muro";

function Photos({ post }: { post: Post }) {
  const n = post.photos.length;
  return (
    <span className={`mu-fotos is-${n}`}>
      {post.photo_urls.map((url, index) =>
        // eslint-disable-next-line @next/next/no-img-element
        url ? <img key={index} src={url} alt="" loading="lazy" /> : <span key={index} className="mu-sin-foto" />
      )}
    </span>
  );
}

// Lo que cuelga en el muro: las fotos, enmarcadas; lo escrito, en una notita del color de su hora.
export function Cosita({ post, now, onOpen }: { post: Post; now: number; onOpen: () => void }) {
  const time = <time dateTime={post.created_at}>{ago(post.created_at, now)}</time>;
  if (!post.photos.length)
    return (
      <button type="button" className={`mu-cosa mu-nota is-${noteTone(post.created_at)}`} onClick={onOpen}>
        <span className="mu-texto">{post.text}</span>
        {time}
      </button>
    );
  return (
    <button type="button" className="mu-cosa mu-cuadro" onClick={onOpen} aria-label={post.text || `Foto de las ${clock(post.created_at)}`}>
      <svg className="mu-hilo" viewBox="0 0 70 17" aria-hidden="true">
        <path d="M4 17L35 4L66 17" />
        <circle cx="35" cy="4" r="3.2" />
      </svg>
      <span className="mu-marco">
        <Photos post={post} />
        <span className="mu-pie">
          {post.text && <span className="mu-texto">{post.text}</span>}
          {time}
        </span>
      </span>
    </button>
  );
}

// Lo último que subió, en grande.
export function Ultimo({ post, now, today, onOpen }: { post: Post; now: number; today: string; onOpen: () => void }) {
  const [tallId, setTallId] = useState("");
  const alone = post.photos.length === 1;
  const side = alone && tallId === post.id && post.text !== "" && post.text.length < 260;
  return (
    <button type="button" id={`dia-${post.day}`} className={`mu-ultimo ${side ? "is-lado" : ""} ${post.photos.length ? "" : "is-texto"}`} onClick={onOpen}>
      {post.photos.length > 0 && (
        <span className="mu-ultimo-fotos">
          {post.photo_urls.map((url, index) =>
            url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={url} src={url} alt="" onLoad={({ currentTarget: image }) => image.naturalHeight > image.naturalWidth * 1.25 && setTallId(post.id)} />
            ) : (
              <span key={index} className="mu-sin-foto" />
            )
          )}
        </span>
      )}
      <span className="mu-ultimo-pie">
        <time dateTime={post.created_at}>{post.day === today ? ago(post.created_at, now) : `${dayLabel(post.day, today)}, ${clock(post.created_at)}`}</time>
        {post.text && <span className="mu-texto">{post.text}</span>}
      </span>
    </button>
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
      className={`mu-capa mu-detalle is-${noteTone(post.created_at)}`}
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
