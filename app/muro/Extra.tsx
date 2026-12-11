"use client";

import { useState } from "react";
import { Link2, Music, Play, Tv } from "lucide-react";
import { siteOf } from "./muro";
import type { Extra } from "./muro";

const ICONS = { song: Music, series: Tv, link: Link2 };

export const extraTitle = (extra: Extra) => (extra.type === "link" ? siteOf(extra.url) : extra.title);
export const extraDetail = (extra: Extra) => (extra.type === "link" ? extra.url : extra.type === "song" ? extra.artist : extra.detail);

export function Portada({ extra }: { extra: Extra }) {
  const image = extra.type === "song" ? extra.cover_url : extra.type === "series" ? extra.poster_url : null;
  const Icon = ICONS[extra.type];
  return (
    <span className={`mu-portada is-${extra.type}`}>
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={image} alt="" loading="lazy" />
      ) : (
        <Icon size={22} strokeWidth={1.7} aria-hidden="true" />
      )}
    </span>
  );
}

export function Dice({ extra }: { extra: Extra }) {
  return (
    <span className="mu-extra-dice">
      <b>{extraTitle(extra)}</b>
      <span>{extraDetail(extra)}</span>
    </span>
  );
}

// La canción, la serie o el enlace que acompaña a una cosita.
export function Acompana({ extra }: { extra: Extra }) {
  const [playing, setPlaying] = useState(false);

  if (extra.type === "song") {
    // El reproductor se pide hasta que lo toca: muchos a la vez harían lento el muro.
    if (playing)
      return (
        <iframe
          className="mu-sonando"
          src={`https://open.spotify.com/embed/track/${extra.spotify_id}`}
          title={`Spotify: ${extra.title}, de ${extra.artist}`}
          height={80}
          allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
        />
      );
    return (
      <div className="mu-extra">
        <Portada extra={extra} />
        <Dice extra={extra} />
        <button type="button" className="mu-play" onClick={() => setPlaying(true)} aria-label={`Escuchar ${extra.title}`}>
          <Play size={18} fill="currentColor" />
        </button>
      </div>
    );
  }
  const href = extra.type === "link" ? extra.url : `https://www.themoviedb.org/tv/${extra.tmdb_id}`;
  return (
    <a className="mu-extra" href={href} target="_blank" rel="noopener noreferrer">
      <Portada extra={extra} />
      <Dice extra={extra} />
    </a>
  );
}
