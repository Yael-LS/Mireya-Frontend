"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import { ArrowUp, Camera, Image as ImageIcon, Link2, Music, Star, Tv, X } from "lucide-react";
import { preparePhoto } from "../lib/photo";
import Buscador from "./Buscador";
import type { Kind } from "./Buscador";
import { Dice, Portada, extraTitle } from "./Extra";
import { MAX_PHOTOS, MAX_TEXT, sendJson } from "./muro";
import type { Api, Extra, Post } from "./muro";

// `path` se llena al subirla: si algo falla a la mitad, no se sube dos veces.
type Photo = { key: number; file: File; url: string; path?: string };

const DRAFT_KEY = "mireya-muro-borrador";
let nextKey = 0;

function saveDraft(text: string) {
  try {
    if (text) localStorage.setItem(DRAFT_KEY, text);
    else localStorage.removeItem(DRAFT_KEY);
  } catch {
    // Sin localStorage solo se pierde el borrador.
  }
}

const KINDS: { kind: Kind; label: string; Icon: typeof Music }[] = [
  { kind: "song", label: "Poner una canción", Icon: Music },
  { kind: "series", label: "Poner una serie", Icon: Tv },
  { kind: "link", label: "Poner un enlace", Icon: Link2 },
];

type Props = { api: Api; onPosted: (post: Post) => void; onlyFavorites: boolean; onFavorites: () => void };

// «Deja algo por aquí»: texto, fotos, una canción, una serie o un enlace; todo se sube junto.
export default function Barra({ api, onPosted, onlyFavorites, onFavorites }: Props) {
  const [extra, setExtra] = useState<Extra | null>(null);
  const [panel, setPanel] = useState<Kind | null>(null);
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const area = useRef<HTMLTextAreaElement>(null);
  const photosRef = useRef(photos);
  photosRef.current = photos;

  useEffect(() => {
    try {
      setText(localStorage.getItem(DRAFT_KEY) ?? "");
    } catch {
      // Empieza vacía.
    }
    return () => photosRef.current.forEach((photo) => URL.revokeObjectURL(photo.url));
  }, []);

  // Crece con lo que escribe.
  useEffect(() => {
    const element = area.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, 168)}px`;
  }, [text]);

  const write = (value: string) => {
    setText(value);
    saveDraft(value);
  };

  const addPhotos = (files: FileList | null) => {
    const picked = Array.from(files ?? []);
    const room = MAX_PHOTOS - photos.length;
    setError(picked.length > room ? `Caben hasta ${MAX_PHOTOS} fotos.` : "");
    setPhotos([...photos, ...picked.slice(0, room).map((file) => ({ key: nextKey++, file, url: URL.createObjectURL(file) }))]);
  };

  const removePhoto = (photo: Photo) => {
    URL.revokeObjectURL(photo.url);
    setPhotos((current) => current.filter((item) => item.key !== photo.key));
  };

  const ready = !busy && (text.trim() !== "" || photos.length > 0 || extra !== null);

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError("");
    try {
      for (const photo of photos) {
        photo.path ??= (await api<{ path: string }>("muro/fotos", sendJson("POST", await preparePhoto(photo.file)))).path;
      }
      const post = await api<Post>("muro", sendJson("POST", { text, photos: photos.map((photo) => photo.path), extra }));
      photos.forEach((photo) => URL.revokeObjectURL(photo.url));
      setPhotos([]);
      setExtra(null);
      setPanel(null);
      write("");
      onPosted(post);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo subir. Intenta otra vez.");
    } finally {
      setBusy(false);
    }
  };

  // Con teclado de verdad, Enter sube; en el celular hace un renglón nuevo.
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing || !window.matchMedia("(pointer: fine)").matches) return;
    event.preventDefault();
    void submit();
  };

  return (
    <>
    <div className="mu-pegada">
    <form className="mu-barra" onSubmit={submit} aria-busy={busy}>
      {photos.length > 0 && (
        <div className="mu-barra-fotos">
          {photos.map((photo) => (
            <span key={photo.key}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo.url} alt="Foto por subir" />
              <button type="button" onClick={() => removePhoto(photo)} disabled={busy} aria-label="Quitar esta foto">
                <X size={15} strokeWidth={2.4} />
              </button>
            </span>
          ))}
        </div>
      )}
      {extra && (
        <div className="mu-barra-extra">
          <Portada extra={extra} />
          <Dice extra={extra} />
          <button type="button" onClick={() => setExtra(null)} disabled={busy} aria-label={`Quitar ${extraTitle(extra)}`}>
            <X size={18} strokeWidth={2.2} />
          </button>
        </div>
      )}
      <div className="mu-barra-fila">
        <label className={`mu-camara ${busy || photos.length >= MAX_PHOTOS ? "is-off" : ""}`} title="Poner fotos">
          <Camera size={23} strokeWidth={1.8} />
          <input
            id="muro-fotos"
            type="file"
            accept="image/*"
            multiple
            aria-label="Poner fotos"
            disabled={busy || photos.length >= MAX_PHOTOS}
            onChange={(event) => {
              addPhotos(event.target.files);
              event.target.value = "";
            }}
          />
        </label>
        <textarea
          ref={area}
          id="muro-texto"
          rows={1}
          value={text}
          maxLength={MAX_TEXT}
          disabled={busy}
          onChange={(event) => write(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Deja algo por aquí…"
          aria-label="Deja algo por aquí"
        />
        <button type="submit" className="mu-subir" disabled={!ready} aria-label="Subirlo al muro">
          <ArrowUp size={23} strokeWidth={2} />
        </button>
      </div>
      {(busy || error) && (
        <p className={`mu-barra-aviso ${error ? "is-error" : ""}`} role="status">
          {error || "Colgándolo en tu muro…"}
        </p>
      )}
    </form>
    </div>
    <div className="mu-tira">
      <label htmlFor="muro-fotos" title="Poner fotos">
        <ImageIcon size={23} strokeWidth={1.7} aria-hidden="true" />
      </label>
      {KINDS.map(({ kind, label, Icon }) => (
        <button key={kind} type="button" title={label} aria-label={label} aria-expanded={panel === kind} className={panel === kind ? "is-on" : ""} disabled={busy} onClick={() => setPanel(panel === kind ? null : kind)}>
          <Icon size={23} strokeWidth={1.7} />
        </button>
      ))}
      <button type="button" title="Mis favoritas" aria-label="Ver solo mis favoritas" aria-pressed={onlyFavorites} className={onlyFavorites ? "is-on" : ""} onClick={onFavorites}>
        <Star size={23} strokeWidth={1.7} />
      </button>
    </div>
    {panel && (
      <Buscador
        api={api}
        kind={panel}
        onPick={(picked) => {
          setExtra(picked);
          setPanel(null);
          area.current?.focus();
        }}
      />
    )}
    </>
  );
}
