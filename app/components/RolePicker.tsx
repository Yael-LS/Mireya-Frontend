"use client";

import { useEffect, useRef } from "react";
import { User } from "lucide-react";

export type ChatRole = "mireya" | "invitado";

type Props = {
  avatarUrl: string;
  onPick: (role: ChatRole) => void;
  onClose: () => void;
};

const CARD = "flex flex-col items-center gap-4 rounded-[1.4rem] px-2 pb-4 pt-6 transition hover:bg-[#fde9ee] focus-visible:bg-[#fde9ee] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#be4d69]";
const RING = "size-24 overflow-hidden rounded-full shadow-[0_0_0_4px_#fff,0_0_0_6px_rgba(240,202,213,.95),0_14px_24px_-12px_rgba(122,44,67,.6)]";

// Antes de abrir una conversación: quién escribe, para que el biógrafo sepa con quién platica.
export default function RolePicker({ avatarUrl, onPick, onClose }: Props) {
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => dialog.current?.focus(), []);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-[#381a24]/35 p-4" onClick={onClose}>
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="role-title"
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => event.key === "Escape" && onClose()}
        className="bubble-in relative w-full max-w-[430px] rounded-3xl border border-[#f0cad5] bg-[#fff8fa] px-6 pb-5 pt-9 text-center shadow-2xl outline-none"
      >
        <span aria-hidden="true" className="panel-tape -top-3 left-1/2 -translate-x-1/2 rotate-[-3deg]" />
        <h2 id="role-title" className="font-display text-[2.4rem] font-medium italic leading-none text-[#421f2b]">
          Una página en blanco
        </h2>
        <p className="mt-1.5 font-hand text-2xl leading-tight text-[#9e3b56]">¿quién la va a llenar hoy?</p>

        <div className="mt-5 grid grid-cols-2 gap-3">
          <button type="button" onClick={() => onPick("mireya")} className={CARD}>
            <span className={RING}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={avatarUrl} alt="" className="h-full w-full object-cover" />
            </span>
            <span className="font-hand text-[1.75rem] font-semibold leading-none text-[#522b37]">Mireya</span>
          </button>
          <button type="button" onClick={() => onPick("invitado")} className={CARD}>
            <span className={`${RING} grid place-items-center bg-gradient-to-br from-[#e98aa5] to-[#be4d69] text-white`}>
              <User size={42} strokeWidth={1.7} aria-hidden="true" />
            </span>
            <span className="font-hand text-[1.75rem] font-semibold leading-none text-[#522b37]">Invitado</span>
          </button>
        </div>

        <button type="button" onClick={onClose} className="mt-2 min-h-11 rounded-full px-5 text-sm text-[#733b4b] transition hover:bg-[#faebef]">
          Ahora no
        </button>
      </div>
    </div>
  );
}
