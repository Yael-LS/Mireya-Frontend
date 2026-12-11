"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { dayLabel, monthName, tulipFor } from "./muro";
import type { Counts } from "./muro";

const shift = (month: string, by: number) => {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number - 1 + by, 1)).toISOString().slice(0, 7);
};

// El mes como un jardín: cada día que subió algo tiene su tulipán.
export default function Jardin({ counts, today, onPick }: { counts: Counts; today: string; onPick: (day: string) => void }) {
  const [month, setMonth] = useState(today.slice(0, 7));
  const thisMonth = today.slice(0, 7);
  const first = Object.keys(counts).sort()[0]?.slice(0, 7) ?? thisMonth;
  const [year, number] = month.split("-").map(Number);
  const blanks = new Date(Date.UTC(year, number - 1, 1)).getUTCDay();
  const length = new Date(Date.UTC(year, number, 0)).getUTCDate();

  return (
    <div className="mu-jardin">
      <div className="mu-mes">
        <button type="button" onClick={() => setMonth(shift(month, -1))} disabled={month <= first} aria-label="Mes anterior">
          <ChevronLeft size={22} />
        </button>
        <h2>
          {monthName(month)}
          {month.slice(0, 4) !== thisMonth.slice(0, 4) && ` ${month.slice(0, 4)}`}
        </h2>
        <button type="button" onClick={() => setMonth(shift(month, 1))} disabled={month >= thisMonth} aria-label="Mes siguiente">
          <ChevronRight size={22} />
        </button>
      </div>
      <div className="mu-dias">
        {["D", "L", "M", "M", "J", "V", "S"].map((letter, index) => (
          <span key={index} className="mu-dow" aria-hidden="true">
            {letter}
          </span>
        ))}
        {Array.from({ length: blanks }, (_, index) => (
          <span key={`b${index}`} />
        ))}
        {Array.from({ length }, (_, index) => {
          const day = `${month}-${String(index + 1).padStart(2, "0")}`;
          const count = counts[day] ?? 0;
          return (
            <button
              key={day}
              type="button"
              className={`mu-dia ${day === today ? "is-hoy" : ""} ${day > today ? "is-futuro" : ""}`}
              disabled={!count}
              onClick={() => onPick(day)}
              aria-label={count ? `Ir al ${dayLabel(day, today)}` : `${dayLabel(day, today)}, sin nada`}
            >
              <span className="mu-flor">
                {count > 0 && (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={tulipFor(count)} alt="" />
                    <i />
                  </>
                )}
              </span>
              <b>{index + 1}</b>
            </button>
          );
        })}
      </div>
    </div>
  );
}
