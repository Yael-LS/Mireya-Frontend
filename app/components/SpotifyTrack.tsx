"use client";

import { useEffect, useState } from "react";
import type { ReactNode } from "react";

type Checked = { id: string | null; title: string | null; artist: string | null };

// Una canción se verifica una sola vez aunque el mensaje se vuelva a pintar mientras llega.
const cache = new Map<string, Promise<Checked | null>>();
function check(id: string, label: string) {
  const query = new URLSearchParams({ id, label });
  const key = query.toString();
  if (!cache.has(key)) {
    cache.set(
      key,
      fetch(`/api/backend/acompana/spotify/track?${key}`)
        .then((r) => (r.ok ? (r.json() as Promise<Checked>) : null))
        .catch(() => null)
        .then((found) => {
          if (!found) cache.delete(key);
          return found;
        }),
    );
  }
  return cache.get(key)!;
}

// El reproductor de una canción del chat. El modelo a veces inventa el enlace de
// Spotify (salía «página no encontrada» y el título desaparecía del mensaje): el
// backend la verifica o encuentra la correcta, y si no hay, queda el título.
export default function SpotifyTrack({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  const [found, setFound] = useState<Checked | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    void check(id, label).then((result) => alive && setFound(result));
    return () => {
      alive = false;
    };
  }, [id, label]);

  if (found === undefined)
    return (
      <span className="my-3 flex h-20 items-center rounded-2xl border border-[#f3d3dc] bg-[#fff8fa] px-4 not-prose" aria-busy="true">
        <span className="truncate text-sm font-medium text-[#7a2c43] animate-pulse">♪ {children}</span>
      </span>
    );

  // Sin canción verificada: el título, para que la frase siga teniendo sentido.
  if (!found?.id) return <strong className="font-semibold text-[#7a2c43]">{children}</strong>;

  return (
    <span className="my-3 block not-prose">
      <iframe
        src={`https://open.spotify.com/embed/track/${found.id}`}
        title={`Spotify: ${found.title ?? label}${found.artist ? `, de ${found.artist}` : ""}`}
        width="100%"
        height={80}
        loading="lazy"
        className="rounded-2xl border-0 shadow-sm"
        allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
      />
    </span>
  );
}
