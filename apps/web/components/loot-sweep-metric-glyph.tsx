/** Stand-in icon for a Loot Sweep XP / kill-count entry, which has no item
 * art: a small "XP" / "KC" tile sized like an item icon. */
export function LootSweepMetricGlyph({
  source,
  size = 22,
  dim = false,
}: {
  source: "xp" | "kc";
  size?: number;
  dim?: boolean;
}) {
  return (
    <span
      aria-hidden
      style={{ width: size, height: size, fontSize: Math.max(8, Math.round(size * 0.38)) }}
      className={`border-osrs-gold/40 text-osrs-gold-bright inline-flex shrink-0 items-center justify-center rounded border font-semibold leading-none ${
        dim ? "opacity-30" : ""
      }`}
    >
      {source === "xp" ? "XP" : "KC"}
    </span>
  );
}
