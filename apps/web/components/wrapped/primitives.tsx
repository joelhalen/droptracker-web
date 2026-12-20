/**
 * The building blocks every Wrapped slide is drawn with, player and clan alike.
 * Sizes are in `cqw` (percent of the 9:16 frame's width) and every animation
 * is a pure function of the slide clock `t` (see `prog`), so a captured frame
 * matches the website exactly.
 */
import { createContext, useContext } from "react";
import { countUp, prog } from "@/lib/wrapped";

/** A clan's own heading for the slide being drawn (lib/wrapped-design.ts).
 *  The first Kicker on a slide shows it instead of the built-in one. */
export const SlideCopyContext = createContext<{ kicker?: string } | null>(null);

export const GOLD = "#f0c75e";
export const MUTED = "rgba(255,255,255,0.68)";


/** "Top 0%" reads as a mistake: the best players show as top 0.1%. */
export function topPercent(p: number | null | undefined): string {
  if (p == null) return "100";
  if (p < 0.1) return "0.1";
  return p < 10 ? String(Math.round(p * 10) / 10) : String(Math.round(p));
}

export function cq(n: number): string {
  return `${n}cqw`;
}

export function Rise({ t, at = 0, dur = 600, children, style }: {
  t: number;
  at?: number;
  dur?: number;
  children: React.ReactNode;
  style?: React.CSSProperties;
}) {
  const p = prog(t, at, dur);
  return (
    <div style={{ opacity: p, transform: `translateY(${(1 - p) * 4}cqw)`, ...style }}>
      {children}
    </div>
  );
}

export function Kicker({ children }: { children: React.ReactNode }) {
  const copy = useContext(SlideCopyContext);
  return (
    <div style={{ fontSize: cq(3.6), letterSpacing: "0.18em", textTransform: "uppercase", color: GOLD }}>
      {copy?.kicker || children}
    </div>
  );
}

export function Big({ children, size = 13 }: { children: React.ReactNode; size?: number }) {
  return (
    <div className="font-display" style={{ fontSize: cq(size), lineHeight: 1.05, fontWeight: 700 }}>
      {children}
    </div>
  );
}

export function Line({ children, size = 4.6, color = MUTED }: { children: React.ReactNode; size?: number; color?: string }) {
  return <div style={{ fontSize: cq(size), lineHeight: 1.35, color }}>{children}</div>;
}

export function Icon({ src, size = 14, t, at = 0 }: { src: string | null; size?: number; t: number; at?: number }) {
  if (!src) return null;
  const p = prog(t, at, 700);
  return (
    <img
      src={src}
      alt=""
      style={{
        width: cq(size),
        height: cq(size),
        objectFit: "contain",
        imageRendering: "pixelated",
        opacity: p,
        transform: `scale(${0.4 + 0.6 * p})`,
        filter: "drop-shadow(0 0.6cqw 1.2cqw rgba(0,0,0,0.6))",
      }}
    />
  );
}

export function StatGrid({ items, t, at = 400 }: { items: { label: string; value: number; note?: string | null }[]; t: number; at?: number }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: items.length > 1 ? "1fr 1fr" : "1fr", gap: cq(5), width: "100%", marginTop: cq(6) }}>
      {items.map((it, i) => (
        <Rise key={it.label} t={t} at={at + i * 400}>
          <Big size={11}>{countUp(it.value, prog(t, at + i * 400, 1000)).toLocaleString()}</Big>
          <Line size={3.8}>{it.label}</Line>
          {it.note ? <Line size={3}>{it.note}</Line> : null}
        </Rise>
      ))}
    </div>
  );
}

export function Center({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        // pointer-events none: taps fall through to the tap zones; only the
        // closing slide's controls take them back (see `extra`).
        position: "relative", zIndex: 1, height: "100%", display: "flex", flexDirection: "column",
        pointerEvents: "none",
        alignItems: "center", justifyContent: "center", textAlign: "center", padding: `${cq(14)} ${cq(8)} ${cq(10)}`,
      }}
    >
      {children}
    </div>
  );
}

/** 1 -> "1st", 22 -> "22nd", 13 -> "13th". */
export function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th"}`;
}

/** "1,234.5 hours" style, for efficient hours. */
export function hoursLabel(h: number): string {
  const v = h >= 100 ? Math.round(h) : Math.round(h * 10) / 10;
  return `${v.toLocaleString()} ${v === 1 ? "hour" : "hours"}`;
}

/** A small panel: a dark card the event and moment slides lay rows into. */
export function Panel({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <div
      style={{
        width: "100%", borderRadius: cq(2.6), padding: `${cq(3)} ${cq(3.6)}`, textAlign: "left",
        background: "rgba(0,0,0,0.38)", border: `${cq(0.25)} solid rgba(240,199,94,0.28)`,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

/** A row of item icons with counts, for "the drops that counted". */
export function ItemRow({ items, t, at = 0, size = 8 }: {
  items: { item_id?: number | null; name?: string | null; count?: number }[];
  t: number; at?: number; size?: number;
}) {
  return (
    <div style={{ display: "flex", gap: cq(2), alignItems: "center", flexWrap: "wrap" }}>
      {items.map((it, i) => (
        <div key={`${it.item_id ?? it.name}-${i}`} style={{ display: "flex", alignItems: "center", gap: cq(0.8) }}>
          <Icon src={it.item_id ? `/img/itemdb/${it.item_id}.png` : null} size={size} t={t} at={at + i * 150} />
          {it.count && it.count > 1 ? <span style={{ fontSize: cq(3), color: MUTED }}>x{it.count}</span> : null}
        </div>
      ))}
    </div>
  );
}
