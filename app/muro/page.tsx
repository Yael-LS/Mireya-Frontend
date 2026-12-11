"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays } from "lucide-react";
import { SKIP_CURTAIN_KEY } from "../components/WelcomeCurtain";
import { Chispa } from "./Adornos";
import Barra from "./Barra";
import { Cosita, Detalle } from "./Cosita";
import Jardin from "./Jardin";
import { dayLabel, dayOf, daysBefore, isYesterday, sendJson, tulipFor, wallLight } from "./muro";
import type { Counts, Doodle, Post } from "./muro";

type Entry = "florece" | "se-abre" | "listo";
type Overlay = { kind: "jardin" } | { kind: "cosita"; id: string };

// Lo que dura el viaje a otro día, aunque ya esté cargado.
const TRAVEL_MS = 950;
// La flor con la que se entra: lo que dura al menos, y lo más que espera al muro.
const BLOOM_MS = 1500;
const MAX_BLOOM_MS = 6000;
const FADE_MS = 600;
// Las fotos vienen con enlaces que caducan a la hora.
const FRESH_MS = 50 * 60_000;

// La orilla rasgada del papel.
const TORN = "M0 26L0 18L8 20L16 14L24 21L32 15L40 17L48 21L56 15L64 22L72 16L80 21L88 21L96 16L104 11L112 20L120 19L128 14L136 10L144 14L152 17L160 9L168 21L176 11L184 18L192 20L200 20L208 18L216 11L224 20L232 14L240 14L248 17L256 15L264 21L272 21L280 19L288 13L296 16L304 18L312 14L320 16L328 18L336 12L344 13L352 19L360 15L368 15L376 11L384 13L392 18L400 9L408 20L416 17L424 12L432 20L440 16L448 21L456 13L464 12L472 15L480 11L488 18L496 13L504 14L512 14L520 16L528 11L536 10L544 16L552 13L560 21L568 13L576 14L584 9L592 11L600 18L608 17L616 13L624 22L632 16L640 20L648 20L656 21L664 12L672 20L680 19L688 17L696 11L704 21L712 16L720 15L728 11L736 11L744 11L752 18L760 17L768 17L776 11L784 10L792 20L800 20L808 19L816 19L824 16L832 14L840 19L848 22L856 17L864 17L872 15L880 10L888 13L896 15L904 14L912 13L920 21L928 10L936 12L944 11L952 12L960 17L968 17L976 21L984 14L992 21L1000 21L1008 19L1016 20L1024 18L1032 21L1040 22L1048 20L1056 21L1064 17L1072 22L1080 11L1088 14L1096 20L1104 19L1112 17L1120 17L1128 20L1136 11L1144 9L1152 16L1160 16L1168 21L1176 21L1184 18L1192 19L1200 11L1208 20L1216 22L1224 10L1232 15L1240 20L1248 15L1256 22L1264 15L1272 9L1280 11L1288 13L1296 19L1304 17L1312 20L1320 12L1328 15L1336 12L1344 18L1352 19L1360 11L1368 9L1376 11L1384 12L1392 11L1400 12L1408 19L1416 15L1424 17L1432 22L1440 22L1440 26Z";

class LockedError extends Error {}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const page = (params: Record<string, string>) => `muro?${new URLSearchParams(params)}`;

// Lo nuevo encima de lo que ya estaba, sin repetir.
function merge(current: Post[], incoming: Post[]): Post[] {
  const known = new Set(incoming.map((post) => post.id));
  return [...current.filter((post) => !known.has(post.id)), ...incoming].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
}

export default function MuroPage() {
  const router = useRouter();
  const [entry, setEntry] = useState<Entry>("florece");
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [more, setMore] = useState(false);
  const [counts, setCounts] = useState<Counts>({});
  const [error, setError] = useState("");
  const [now, setNow] = useState(0);
  const [wide, setWide] = useState(false);
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  // Lo guardado con la estrella, mientras solo se ve eso.
  const [favorites, setFavorites] = useState<Post[] | null>(null);
  const [loadingFavorites, setLoadingFavorites] = useState(false);
  const [traveling, setTraveling] = useState<string | null>(null);

  const postsRef = useRef<Post[]>([]);
  postsRef.current = posts ?? [];
  const loadedAt = useRef(0);
  const loadingMore = useRef(false);

  const api = useCallback(async <T,>(path: string, options?: RequestInit): Promise<T> => {
    const response = await fetch(`/api/backend/${path}`, { cache: "no-store", ...options });
    if (response.status === 204) return undefined as T;
    const body = await response.json().catch(() => null);
    if (response.status === 401) {
      // Caducó la clave del sitio: se pide en la entrada.
      router.replace("/");
      throw new LockedError();
    }
    if (!response.ok) throw new Error(typeof body?.detail === "string" ? body.detail : "Algo falló. Intenta otra vez en un momento.");
    return body as T;
  }, [router]);

  // ---------- Abrir ----------

  const load = useCallback(async () => {
    setError("");
    try {
      const [wall, days] = await Promise.all([api<{ posts: Post[]; more: boolean }>(page({ limit: "40" })), api<Counts>("muro/dias")]);
      setPosts(wall.posts);
      setMore(wall.more);
      setCounts(days);
      loadedAt.current = Date.now();
    } catch (cause) {
      if (!(cause instanceof LockedError)) setError(cause instanceof Error ? cause.message : "No pude abrir tu muro.");
    }
  }, [api]);

  // Se entra con el tulipán floreciendo mientras el muro se prepara detrás.
  useEffect(() => {
    try {
      // Al regresar al chat con el «atrás» no se repite el telón.
      sessionStorage.setItem(SKIP_CURTAIN_KEY, "1");
    } catch {
      // Solo se repetiría el telón.
    }
    let gone = false;
    void (async () => {
      await Promise.all([wait(BLOOM_MS), Promise.race([load(), wait(MAX_BLOOM_MS)])]);
      if (gone) return;
      setEntry("se-abre");
      await wait(FADE_MS);
      if (!gone) setEntry("listo");
    })();
    return () => {
      gone = true;
    };
  }, [load]);

  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = setInterval(tick, 30_000);
    const media = window.matchMedia("(min-width: 1024px)");
    const onWidth = () => setWide(media.matches);
    onWidth();
    media.addEventListener("change", onWidth);
    return () => {
      clearInterval(timer);
      media.removeEventListener("change", onWidth);
    };
  }, []);

  // ---------- Bajar por el muro ----------

  const loadMore = useCallback(async () => {
    const oldest = postsRef.current.at(-1);
    if (loadingMore.current || !oldest) return;
    loadingMore.current = true;
    try {
      const wall = await api<{ posts: Post[]; more: boolean }>(page({ limit: "40", before: oldest.created_at }));
      setPosts((current) => merge(current ?? [], wall.posts));
      setMore(wall.more);
    } catch (cause) {
      // Se detiene para no insistir sin fin; al volver a entrar se recarga.
      setMore(false);
      if (!(cause instanceof LockedError)) setError("No pude traer lo de más abajo. Vuelve a entrar en un ratito.");
    } finally {
      loadingMore.current = false;
    }
  }, [api]);

  const sentinel = useCallback(
    (element: HTMLDivElement | null) => {
      if (!element) return;
      const observer = new IntersectionObserver((entries) => entries[0].isIntersecting && void loadMore(), { rootMargin: "800px" });
      observer.observe(element);
      return () => observer.disconnect();
    },
    [loadMore]
  );

  // Al volver después de un rato, los enlaces de las fotos ya caducaron.
  useEffect(() => {
    const onVisible = () => {
      const oldest = postsRef.current.at(-1);
      if (document.hidden) return;
      setNow(Date.now());
      if (!oldest || Date.now() - loadedAt.current < FRESH_MS) return;
      loadedAt.current = Date.now();
      setFavorites(null);
      api<{ posts: Post[] }>(page({ since: oldest.day }))
        .then((wall) => setPosts((current) => merge(current ?? [], wall.posts)))
        .catch(() => (loadedAt.current = 0));
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [api]);

  // ---------- Lo que se abre encima (el «atrás» del celular lo cierra) ----------

  const overlayOpen = useRef(false);
  const closing = useRef(false);

  const show = (next: Overlay) => {
    if (overlayOpen.current) return;
    overlayOpen.current = true;
    history.pushState(null, "");
    setOverlay(next);
  };

  const hide = useCallback(() => {
    if (!overlayOpen.current || closing.current) return;
    closing.current = true;
    history.back();
  }, []);

  useEffect(() => {
    const onPop = () => {
      overlayOpen.current = false;
      closing.current = false;
      setOverlay(null);
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && hide();
    window.addEventListener("popstate", onPop);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("keydown", onKey);
    };
  }, [hide]);

  useEffect(() => {
    if (!overlay && !traveling && entry === "listo") return;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, [overlay, traveling, entry]);

  // ---------- Viajar a otro día ----------

  const today = dayOf(now || Date.now());

  const travel = async (day: string) => {
    if (traveling) return;
    hide();
    setFavorites(null);
    setTraveling(dayLabel(day, today));
    setError("");
    try {
      const oldest = postsRef.current.at(-1);
      // Unos días de más: si la página terminara justo ahí, no alcanzaría a bajar hasta el día.
      const from = daysBefore(day, 14);
      const missing = more && oldest && oldest.day >= from;
      const [wall] = await Promise.all([missing ? api<{ posts: Post[] }>(page({ since: from, before: oldest.created_at })) : null, wait(TRAVEL_MS)]);
      if (wall) {
        setPosts((current) => merge(current ?? [], wall.posts));
        setMore(Object.keys(counts).some((other) => other < from));
      }
      // Dos cuadros: uno para que se pinte lo recién cargado y otro para medirlo.
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      document.getElementById(`dia-${day}`)?.scrollIntoView({ behavior: "instant", block: "start" });
    } catch (cause) {
      if (!(cause instanceof LockedError)) setError("No pude llegar a ese día. Intenta otra vez.");
    } finally {
      setTraveling(null);
    }
  };

  const anyDay = () => {
    const days = Object.keys(counts);
    if (days.length) void travel(days[Math.floor(Math.random() * days.length)]);
  };

  // ---------- Solo las favoritas ----------

  const toggleFavorites = async () => {
    if (favorites) return setFavorites(null);
    setFavorites([]);
    setLoadingFavorites(true);
    setError("");
    try {
      let all: Post[] = [];
      let pending = true;
      while (pending) {
        const oldest = all.at(-1);
        const wall = await api<{ posts: Post[]; more: boolean }>(page({ favorites: "true", limit: "100", ...(oldest && { before: oldest.created_at }) }));
        all = [...all, ...wall.posts];
        pending = wall.more && wall.posts.length > 0;
      }
      // Si ya se salió de favoritas mientras cargaba, no se regresa sola.
      setFavorites((current) => current && all);
    } catch (cause) {
      setFavorites(null);
      if (!(cause instanceof LockedError)) setError("No pude traer tus favoritas. Intenta otra vez.");
    } finally {
      setLoadingFavorites(false);
    }
  };

  // ---------- Subir, cambiar y quitar ----------

  const bump = (day: string, by: number) =>
    setCounts(({ [day]: count = 0, ...rest }) => (count + by > 0 ? { ...rest, [day]: count + by } : rest));

  const posted = (post: Post) => {
    setNow(Date.now());
    setPosts((current) => merge(current ?? [], [post]));
    bump(post.day, 1);
    // Que siempre vea llegar lo que acaba de subir.
    setFavorites(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const put = (id: string, fresh: Partial<Post>) => {
    const swap = (current: Post[] | null) => current && current.map((item) => (item.id === id ? { ...item, ...fresh } : item));
    setPosts(swap);
    setFavorites(swap);
  };

  const change = async (post: Post, changes: { text?: string; favorite?: boolean; doodle?: Doodle }) =>
    put(post.id, await api<Post>(`muro/${post.id}`, sendJson("PATCH", changes)));

  // La estrella responde al toque; si no se pudo guardar, regresa a como estaba.
  const star = async (post: Post) => {
    put(post.id, { favorite: !post.favorite });
    setError("");
    try {
      await change(post, { favorite: !post.favorite });
    } catch (cause) {
      put(post.id, { favorite: post.favorite });
      if (!(cause instanceof LockedError)) setError("No pude guardar la estrella. Intenta otra vez.");
    }
  };

  const remove = async (post: Post) => {
    await api(`muro/${post.id}`, { method: "DELETE" });
    hide();
    const without = (current: Post[] | null) => current && current.filter((item) => item.id !== post.id);
    setPosts(without);
    setFavorites(without);
    bump(post.day, -1);
  };

  // ---------- Pintar ----------

  const sections = useMemo(() => {
    const days = new Map<string, Post[]>();
    for (const post of favorites ?? posts ?? []) days.set(post.day, [...(days.get(post.day) ?? []), post]);
    return [...days];
  }, [posts, favorites]);

  const light = now ? wallLight(now) : "dia";
  const opened = overlay?.kind === "cosita" ? (favorites ?? posts)?.find((post) => post.id === overlay.id) : undefined;
  const titleOf = (day: string) => {
    const label = dayLabel(day, today);
    return day === today ? `Hoy, ${label}` : isYesterday(day, today) ? `Ayer, ${label}` : label;
  };

  return (
    <main className={`mu is-${light}`}>
      <header className="mu-cielo mu-papel">
        {/* eslint-disable @next/next/no-img-element */}
        <img src="/muro/ramo.svg" alt="" className="mu-ramo" />
        <img src={wide ? "/muro/ramo.svg" : "/muro/flor.svg"} alt="" className="mu-ramo is-der" />
        {/* eslint-enable @next/next/no-img-element */}
        <Chispa size={17} className="is-1" />
        <Chispa size={13} className="is-2" />
        <Chispa size={12} className="is-3" />
        <div className="mu-titulo">
          <h1>Nadie me preguntó</h1>
          <p>mi vida, mientras sucede ♡</p>
        </div>
        {!wide && (
          <button type="button" className="mu-cal" onClick={() => show({ kind: "jardin" })} aria-label="Ver el jardín del mes">
            <CalendarDays size={25} strokeWidth={1.7} />
          </button>
        )}
        <svg className="mu-rasgado" aria-hidden="true" width="1440" height="26" viewBox="0 0 1440 26" preserveAspectRatio="none">
          <path d={TORN} className="is-orilla" />
          <path d={TORN} />
        </svg>
      </header>
      <div className="mu-hoja">
        {wide && (
          <aside className="mu-lado-jardin">
            <Jardin counts={counts} today={today} onPick={(day) => void travel(day)} />
            {Object.keys(counts).length > 1 && (
              <button type="button" className="mu-boton" onClick={anyDay}>
                Un día al azar
              </button>
            )}
          </aside>
        )}

        <div className="mu-columna">
          <Barra api={api} onPosted={posted} onlyFavorites={favorites !== null} onFavorites={() => void toggleFavorites()} />
          {error && (
            <p className="mu-aviso" role="alert">
              {error}{" "}
              {!posts && (
                <button type="button" onClick={() => void load()}>
                  Intentar otra vez
                </button>
              )}
            </p>
          )}
          {!posts && !error && <p className="mu-aviso">Abriendo tu muro…</p>}
          {posts?.length === 0 && (
            <div className="mu-vacio">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={tulipFor(1)} alt="" />
              <p>Aquí todavía no hay nada. Nadie ha preguntado, así que empieza con lo que sea.</p>
            </div>
          )}
          {favorites && (
            <>
              <h2 className="mu-favoritas">mis favoritas</h2>
              {!favorites.length && <p className="mu-aviso">{loadingFavorites ? "Buscándolas…" : "Toca la estrella de algo y lo guardo aquí."}</p>}
            </>
          )}
          {sections.map(([day, all]) => (
            <section key={day} id={`dia-${day}`} className="mu-seccion">
              <h2>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={tulipFor(counts[day] ?? all.length)} alt="" />
                {titleOf(day)}
              </h2>
              {all.map((post) => (
                <Cosita key={post.id} post={post} now={now} onOpen={() => show({ kind: "cosita", id: post.id })} onStar={() => void star(post)} />
              ))}
            </section>
          ))}
          {more && posts && !favorites && <div ref={sentinel} key={posts.length} className="mu-fin" />}
        </div>
      </div>

      {overlay?.kind === "jardin" && (
        <div className="mu-capa mu-capa-jardin" role="dialog" aria-modal="true" aria-label="El jardín del mes">
          <div>
            <Jardin counts={counts} today={today} onPick={(day) => void travel(day)} />
            <p className="mu-capa-nota">Toca un tulipán y te lleva a ese día</p>
            <div className="mu-acciones">
              {Object.keys(counts).length > 1 && (
                <button type="button" className="is-fuerte" onClick={anyDay}>
                  Un día al azar
                </button>
              )}
              <button type="button" onClick={hide}>
                Volver al muro
              </button>
            </div>
          </div>
        </div>
      )}
      {opened && <Detalle key={opened.id} post={opened} today={today} onClose={hide} onSave={(text) => change(opened, { text })} onDoodle={(doodle) => change(opened, { doodle })} onDelete={() => remove(opened)} />}
      {entry !== "listo" && (
        <div className={`mu-viaje mu-entrada ${entry === "se-abre" ? "is-fuera" : ""}`} role="status">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={tulipFor(3)} alt="" />
          <p>
            <b>Nadie me preguntó</b>
            mi vida, mientras sucede
          </p>
        </div>
      )}
      {traveling && (
        <div className="mu-viaje" role="status">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={tulipFor(3)} alt="" />
          <p>
            Vámonos al <b>{traveling}</b>
          </p>
        </div>
      )}
    </main>
  );
}
