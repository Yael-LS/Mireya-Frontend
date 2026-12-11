import type { Doodle } from "./muro";

const CHISPA = "M10 0Q11 9 20 10Q11 11 10 20Q9 11 0 10Q9 9 10 0Z";

export function Chispa({ size = 16, className = "" }: { size?: number; className?: string }) {
  return (
    <svg className={`mu-chispa ${className}`} aria-hidden="true" width={size} height={size} viewBox="-1 -1 22 22">
      <path d={CHISPA} />
    </svg>
  );
}

function Trazo({ kind }: { kind: "gato" | "mono" | "corazon" }) {
  if (kind === "gato")
    return (
      <svg aria-hidden="true" viewBox="0 0 132 72">
        <path d="M20 34L22 16L33 26Q40 24 47 26L58 16L60 34Q64 50 52 57Q40 62 28 57Q16 50 20 34Z" />
        <path d="M26 42q4 4 9 0M45 42q5 4 9 0M38 47h4l-2 2.5zM40 50q-3 4-6 1M40 50q3 4 6 1M18 44l-10-2M18 48l-10 2M62 44l10-2M62 48l10 2" />
        <path d="M60 30C84 12 126 18 126 48C126 64 106 66 84 66H30q-8 0-6-7M104 48q-12 2-12 14M84 66q-14 2-24-2" />
        <path d="M14 14h8l-8 8h8M4 4h6l-6 6h6" />
      </svg>
    );
  if (kind === "mono")
    return (
      <svg aria-hidden="true" viewBox="0 0 100 76">
        <path d="M50 30C30 8 8 10 12 28C15 42 36 40 50 30C70 8 92 10 88 28C85 42 64 40 50 30Z" />
        <path d="M46 27q4-4 8 0v7q-4 4-8 0zM47 36C42 50 36 60 26 70M53 36C58 50 64 60 74 70M22 22q10-2 20 6M78 22q-10-2-20 6" />
      </svg>
    );
  return (
    <svg aria-hidden="true" viewBox="0 0 50 48">
      <path d="M25 44C8 32 2 22 5 13C9 3 21 4 25 14C29 4 41 3 45 13C48 22 42 32 25 44Z" />
    </svg>
  );
}

/** Un dibujito de los que puso en su diseño. Es puro adorno: no se lee en voz alta. */
export function Dibujito({ kind }: { kind: Doodle }) {
  if (kind === "ninguno") return null;
  return (
    <span className={`mu-dibujo is-${kind}`} aria-hidden="true">
      {kind === "brillos" && <Chispa size={24} />}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {kind === "tulipan" && <img src="/muro/flor.svg" alt="" />}
      {(kind === "gato" || kind === "mono" || kind === "corazon") && <Trazo kind={kind} />}
      {kind !== "gato" && (
        <>
          <Chispa size={15} className="is-a" />
          <Chispa size={11} className="is-b" />
        </>
      )}
    </span>
  );
}
