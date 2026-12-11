"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { KIND_LABELS } from "../acompana/types";
import { useDebounced } from "../acompana/shared";
import { Dice, Portada } from "./Extra";
import type { Api, Extra } from "./muro";

type Song = { spotify_id: string; title: string; artist: string; cover_url: string | null };
type Show = { tmdb_id: number; title: string; year: string | null; poster_url: string | null; kind: string };
type Searchable = "song" | "series";
export type Kind = Extra["type"];

// La misma búsqueda de la Playlist: canciones en Spotify, series en TMDB.
async function search(api: Api, kind: Searchable, query: string): Promise<Extra[]> {
  const q = encodeURIComponent(query);
  if (kind === "song") return (await api<Song[]>(`acompana/spotify?q=${q}`)).map(({ spotify_id, title, artist, cover_url }) => ({ type: "song", spotify_id, title, artist, cover_url }));
  return (await api<Show[]>(`acompana/tmdb/search?q=${q}`)).map((show) => ({
    type: "series",
    tmdb_id: show.tmdb_id,
    title: show.title,
    detail: [KIND_LABELS[show.kind], show.year].filter(Boolean).join(" · "),
    poster_url: show.poster_url,
  }));
}

/** La dirección completa, o null si no parece un enlace. */
function asUrl(text: string): string | null {
  const value = text.trim();
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(value) ? value : `https://${value}`);
    return /^https?:$/.test(url.protocol) && url.hostname.includes(".") ? url.href : null;
  } catch {
    return null;
  }
}

function Enlace({ onPick }: { onPick: (extra: Extra) => void }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState(false);
  const put = (event: FormEvent) => {
    event.preventDefault();
    const url = asUrl(value);
    if (url) onPick({ type: "link", url });
    else setError(true);
  };
  return (
    <form className="mu-buscador" onSubmit={put}>
      <div className="mu-busca-fila">
        <input
          autoFocus
          inputMode="url"
          autoCapitalize="none"
          autoCorrect="off"
          value={value}
          maxLength={2000}
          onChange={(event) => {
            setValue(event.target.value);
            setError(false);
          }}
          placeholder="pega aquí el enlace…"
          aria-label="Pegar un enlace"
        />
        <button type="submit" className="mu-poner" disabled={!value.trim()}>
          Poner
        </button>
      </div>
      {error && <p role="status">eso no parece un enlace</p>}
    </form>
  );
}

function Lista({ api, kind, onPick }: { api: Api; kind: Searchable; onPick: (extra: Extra) => void }) {
  const [query, setQuery] = useState("");
  const typed = query.trim();
  const debounced = useDebounced(typed, 400);
  // Se guarda con la búsqueda a la que responde: lo viejo no se confunde con lo nuevo.
  const [answer, setAnswer] = useState<{ query: string; found: Extra[]; error: string } | null>(null);

  useEffect(() => {
    if (!debounced) return;
    let gone = false;
    search(api, kind, debounced)
      .then((found) => !gone && setAnswer({ query: debounced, found, error: "" }))
      .catch((cause) => !gone && setAnswer({ query: debounced, found: [], error: cause instanceof Error ? cause.message : "No se pudo buscar." }));
    return () => {
      gone = true;
    };
  }, [api, kind, debounced]);

  const ready = answer !== null && typed !== "" && answer.query === typed;
  const note = !typed ? "escribe y aparecen aquí" : !ready ? "buscando…" : answer.error || (answer.found.length ? "" : "no encontré nada con eso");
  return (
    <div className="mu-buscador">
      <input
        autoFocus
        enterKeyHint="search"
        maxLength={120}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={kind === "song" ? "canción o artista, como en Spotify…" : "busca una serie…"}
        aria-label={kind === "song" ? "Buscar una canción" : "Buscar una serie"}
      />
      {note && <p role="status">{note}</p>}
      {ready && answer.found.length > 0 && (
        <ul>
          {answer.found.map((extra, index) => (
            <li key={index}>
              <button type="button" onClick={() => onPick(extra)}>
                <Portada extra={extra} />
                <Dice extra={extra} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function Buscador({ api, kind, onPick }: { api: Api; kind: Kind; onPick: (extra: Extra) => void }) {
  return kind === "link" ? <Enlace onPick={onPick} /> : <Lista key={kind} api={api} kind={kind} onPick={onPick} />;
}
