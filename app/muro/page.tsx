"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDownUp, CalendarDays } from "lucide-react";
import { SKIP_CURTAIN_KEY } from "../components/WelcomeCurtain";
import Barra from "./Barra";
import { Cosita, Detalle } from "./Cosita";
import Jardin from "./Jardin";
import { dayLabel, dayOf, daysBefore, isYesterday, sendJson, tulipFor, wallLight } from "./muro";
import type { Counts, Post } from "./muro";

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
  const [oldestFirst, setOldestFirst] = useState(false);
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

  // ---------- Darle la vuelta al hilo ----------

  const [turning, setTurning] = useState(false);

  const turn = async () => {
    if (oldestFirst) return setOldestFirst(false);
    const first = Object.keys(counts).sort()[0];
    setTurning(true);
    setError("");
    try {
      // Para empezar por lo primero hay que tenerlo todo.
      let pending = more && Boolean(first);
      let cursor = postsRef.current.at(-1);
      while (pending && cursor) {
        const wall = await api<{ posts: Post[] }>(page({ since: first, before: cursor.created_at }));
        setPosts((current) => merge(current ?? [], wall.posts));
        cursor = wall.posts.at(-1);
        // Supabase entrega a lo más mil por tanda.
        pending = wall.posts.length >= 1000;
      }
      setMore(false);
      setOldestFirst(true);
    } catch (cause) {
      if (!(cause instanceof LockedError)) setError("No pude darle la vuelta. Intenta otra vez.");
    } finally {
      setTurning(false);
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
    setOldestFirst(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const saveText = async (post: Post, text: string) => {
    const updated = await api<Post>(`muro/${post.id}`, sendJson("PATCH", { text }));
    setPosts((current) => merge(current ?? [], [updated]));
  };

  const remove = async (post: Post) => {
    await api(`muro/${post.id}`, { method: "DELETE" });
    hide();
    setPosts((current) => (current ?? []).filter((item) => item.id !== post.id));
    bump(post.day, -1);
  };

  // ---------- Pintar ----------

  const sections = useMemo(() => {
    const days = new Map<string, Post[]>();
    const ordered = oldestFirst ? [...(posts ?? [])].reverse() : (posts ?? []);
    for (const post of ordered) days.set(post.day, [...(days.get(post.day) ?? []), post]);
    return [...days];
  }, [posts, oldestFirst]);

  const light = now ? wallLight(now) : "dia";
  const opened = overlay?.kind === "cosita" ? posts?.find((post) => post.id === overlay.id) : undefined;
  const titleOf = (day: string) => {
    const label = dayLabel(day, today);
    return day === today ? `Hoy, ${label}` : isYesterday(day, today) ? `Ayer, ${label}` : label;
  };

  return (
    <main className={`mu is-${light}`}>
      <div className="mu-hoja">
        <div className="mu-lado">
          <header className="mu-cabeza">
            <div>
              <h1>Nadie me preguntó</h1>
              <p>mi vida, mientras sucede</p>
            </div>
            {!wide && (
              <button type="button" className="mu-cal" onClick={() => show({ kind: "jardin" })} aria-label="Ver el jardín del mes">
                <CalendarDays size={25} strokeWidth={1.7} />
              </button>
            )}
          </header>
          <div className="mu-pegada">
            <Barra api={api} onPosted={posted} />
          </div>
          {wide && (
            <div className="mu-lado-jardin">
              <Jardin counts={counts} today={today} onPick={(day) => void travel(day)} />
              {Object.keys(counts).length > 1 && (
                <button type="button" className="mu-boton" onClick={anyDay}>
                  Un día al azar
                </button>
              )}
            </div>
          )}
        </div>

        <div className="mu-muro">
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
          {sections.length > 0 && (
            <>
              <button type="button" className="mu-orden" onClick={() => void turn()} disabled={turning}>
                <ArrowDownUp size={18} aria-hidden="true" />
                {oldestFirst ? "Lo primero arriba" : "Lo más nuevo arriba"}
              </button>
              <div className="mu-hilo">
                {sections.map(([day, all]) => (
                  <section key={day} id={`dia-${day}`}>
                    <h2>
                      <span>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={tulipFor(counts[day] ?? all.length)} alt="" />
                        {titleOf(day)}
                      </span>
                    </h2>
                    {all.map((post) => (
                      <Cosita key={post.id} post={post} now={now} onOpen={() => show({ kind: "cosita", id: post.id })} />
                    ))}
                  </section>
                ))}
              </div>
            </>
          )}
          {more && posts && <div ref={sentinel} key={posts.length} className="mu-fin" />}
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
      {opened && <Detalle key={opened.id} post={opened} today={today} onClose={hide} onSave={(text) => saveText(opened, text)} onDelete={() => remove(opened)} />}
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
