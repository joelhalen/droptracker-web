"use client";

import { useEffect, useRef, useState } from "react";
import { compact, niceTicks } from "@/lib/api-usage-format";

/**
 * A single-series column chart for usage over time (requests per hour or per
 * minute). One series, so no legend: the heading names what is plotted.
 *
 * Specs from the dataviz method: bars capped at 24px with a 4px rounded top,
 * square at the baseline, 2px surface gap between neighbours; hairline solid
 * gridlines; one hue (#3987e5, validated against the card surface
 * #211a12); text in text tokens, never the bar colour. Every bar is its own
 * hover and keyboard-focus target, and the tooltip carries the extra lines
 * (errors, 429s, cost). A table view holds every value, so the tooltip never
 * gates anything.
 */

export type ColumnPoint = {
  /** Unix seconds at the start of the bucket. */
  t: number;
  value: number;
  /** Extra tooltip / table rows, e.g. ["Errors", 3]. */
  details?: [string, string][];
};

const BAR = "#3987e5";
const HEIGHT = 140;
const AXIS_W = 44;
const PAD_TOP = 8;
const PAD_BOTTOM = 20;

function timeLabel(t: number, granularity: "hour" | "minute"): string {
  const d = new Date(t * 1000);
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  if (granularity === "minute") return `${hh}:${mm}`;
  const month = d.toLocaleString("en-US", { month: "short", timeZone: "UTC" });
  return `${month} ${d.getUTCDate()} ${hh}:00`;
}

export function UsageColumnChart({
  title,
  points,
  granularity,
  valueLabel,
}: {
  title: string;
  points: ColumnPoint[];
  granularity: "hour" | "minute";
  valueLabel: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);
  // Rendered at the container's real pixel width so text and bars keep their
  // specified sizes instead of being stretched by a viewBox.
  const frame = useRef<HTMLDivElement>(null);
  const [frameW, setFrameW] = useState(640);
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setFrameW(Math.max(200, Math.floor(entry.contentRect.width)));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const max = Math.max(0, ...points.map((p) => p.value));
  const ticks = niceTicks(max);
  const top = ticks[ticks.length - 1] || 1;
  const n = Math.max(points.length, 1);
  const width = frameW;
  const plotW = width - AXIS_W;
  const slot = plotW / n;
  const gap = 2;
  const barW = Math.max(1, Math.min(24, slot - gap));
  const plotH = HEIGHT - PAD_TOP - PAD_BOTTOM;
  const y = (v: number) => PAD_TOP + plotH - (v / top) * plotH;

  // Sparse x labels: first, middle, last (just the ends when narrow).
  const labelAt = new Set(width < 360 ? [0, n - 1] : [0, Math.floor((n - 1) / 2), n - 1]);
  const activePoint = active != null ? points[active] : null;

  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <h3 className="text-osrs-parchment text-sm font-semibold">{title}</h3>
        <button
          type="button"
          onClick={() => setShowTable((v) => !v)}
          className="text-osrs-parchment-dark/60 hover:text-osrs-gold-bright text-xs underline"
        >
          {showTable ? "Hide table" : "Table"}
        </button>
      </div>

      {points.length === 0 ? (
        <p className="text-osrs-parchment-dark/60 text-xs">No traffic in this window.</p>
      ) : (
        <div className="relative" ref={frame}>
          <svg
            width={width}
            height={HEIGHT}
            viewBox={`0 0 ${width} ${HEIGHT}`}
            className="block max-w-full"
            role="img"
            aria-label={`${title}: ${points.length} ${granularity}s, peak ${compact(max)} ${valueLabel}`}
          >
            {ticks.map((tick) => (
              <g key={tick}>
                <line
                  x1={AXIS_W}
                  x2={width}
                  y1={y(tick)}
                  y2={y(tick)}
                  stroke="rgba(255,255,255,0.08)"
                  strokeWidth={1}
                />
                <text
                  x={AXIS_W - 6}
                  y={y(tick) + 3}
                  textAnchor="end"
                  className="fill-current text-[9px]"
                  style={{ color: "rgba(214, 199, 166, 0.55)" }}
                >
                  {compact(tick)}
                </text>
              </g>
            ))}
            {points.map((p, i) => {
              const x = AXIS_W + i * slot + (slot - barW) / 2;
              const h = Math.max(0, y(0) - y(p.value));
              const r = Math.min(4, barW / 2, h);
              const top0 = y(0) - h;
              // Rounded data-end, square at the baseline.
              const path =
                h <= 0
                  ? ""
                  : `M${x},${y(0)} V${top0 + r} Q${x},${top0} ${x + r},${top0} H${x + barW - r} Q${x + barW},${top0} ${x + barW},${top0 + r} V${y(0)} Z`;
              return (
                <g
                  key={p.t}
                  tabIndex={0}
                  role="button"
                  aria-label={`${timeLabel(p.t, granularity)}: ${p.value.toLocaleString("en-US")} ${valueLabel}`}
                  onPointerEnter={() => setActive(i)}
                  onPointerLeave={() => setActive((a) => (a === i ? null : a))}
                  onFocus={() => setActive(i)}
                  onBlur={() => setActive((a) => (a === i ? null : a))}
                  className="outline-none"
                >
                  {/* Hit target: the whole slot, full height. */}
                  <rect x={AXIS_W + i * slot} y={PAD_TOP} width={slot} height={plotH} fill="transparent" />
                  {path && (
                    <path d={path} fill={BAR} opacity={active == null || active === i ? 1 : 0.55} />
                  )}
                  {labelAt.has(i) && (
                    <text
                      x={AXIS_W + i * slot + slot / 2}
                      y={HEIGHT - 6}
                      textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"}
                      className="fill-current text-[9px]"
                      style={{ color: "rgba(214, 199, 166, 0.55)" }}
                    >
                      {timeLabel(p.t, granularity)}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
          {activePoint && (
            <div
              className="pointer-events-none absolute top-0 z-10 rounded border border-white/15 bg-black/90 px-2 py-1.5 text-xs shadow-lg"
              style={{
                left: `${Math.min(80, Math.max(0, (((active ?? 0) + 0.5) / n) * 100))}%`,
              }}
            >
              <div className="text-osrs-parchment font-semibold tabular-nums">
                {activePoint.value.toLocaleString("en-US")}{" "}
                <span className="text-osrs-parchment-dark/70 font-normal">{valueLabel}</span>
              </div>
              <div className="text-osrs-parchment-dark/70">{timeLabel(activePoint.t, granularity)}</div>
              {activePoint.details?.map(([label, value]) => (
                <div key={label} className="text-osrs-parchment-dark/80 tabular-nums">
                  <span className="text-osrs-parchment">{value}</span> {label}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {showTable && points.length > 0 && (
        <div className="mt-2 max-h-64 overflow-auto">
          <table className="w-full text-xs">
            <thead className="text-osrs-parchment-dark/60 text-left">
              <tr>
                <th className="py-1 pr-3 font-normal">{granularity === "hour" ? "Hour (UTC)" : "Minute (UTC)"}</th>
                <th className="py-1 pr-3 text-right font-normal">{valueLabel}</th>
                {points[0]?.details?.map(([label]) => (
                  <th key={label} className="py-1 pr-3 text-right font-normal">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {[...points].reverse().map((p) => (
                <tr key={p.t} className="border-t border-white/5">
                  <td className="py-1 pr-3">{timeLabel(p.t, granularity)}</td>
                  <td className="py-1 pr-3 text-right">{p.value.toLocaleString("en-US")}</td>
                  {p.details?.map(([label, value]) => (
                    <td key={label} className="py-1 pr-3 text-right">
                      {value}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
