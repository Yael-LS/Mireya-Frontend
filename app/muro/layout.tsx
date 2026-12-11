import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./muro.css";

export const metadata: Metadata = { title: "Nadie me preguntó" };
export const viewport: Viewport = { themeColor: "#22394f" };

export default function MuroLayout({ children }: { children: ReactNode }) {
  return children;
}
