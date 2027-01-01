/**
 * Pure shaping for the clan rank roles panel (components/rank-roles-card.tsx).
 * Unit-tested; keep React out of here.
 */
import type {
  RankRoleConfig,
  RankRoleEntry,
  RankRoleMode,
  RankRoleRank,
  RankRoles,
  RankRoleStatus,
  RankRoleSyncResult,
} from "@droptracker/api-types";
import type { Translator } from "@/lib/i18n";

// i18n-area: groups

/** One row of the editor: a rank, its members, and what it maps to. */
export interface RankRow extends RankRoleEntry {
  label: string;
  icon_url: string | null;
  members: number;
  linked_members: number;
}

/** The rank list the editor shows: the backend's order (saved order first,
 * then new ranks), each merged with its saved entry. */
export function buildRows(data: Pick<RankRoles, "ranks" | "config">): RankRow[] {
  const saved = new Map(data.config.ranks.map((e) => [e.rank, e]));
  return data.ranks.map((r: RankRoleRank) => {
    const entry = saved.get(r.rank);
    return {
      rank: r.rank,
      role_id: entry?.role_id ?? null,
      name: entry?.name || r.label,
      create: entry?.create ?? false,
      created: entry?.created ?? false,
      delete_when_empty: entry?.delete_when_empty ?? false,
      label: r.label,
      icon_url: r.icon_url,
      members: r.members,
      linked_members: r.linked_members,
    };
  });
}

/** New ranks and counts from the backend, with unsaved edits and order kept.
 * Ranks the editor hasn't seen go above the no-rank "member" row. */
export function mergeRows(prev: readonly RankRow[], next: readonly RankRow[]): RankRow[] {
  const fresh = new Map(next.map((r) => [r.rank, r]));
  const kept = prev.map((r) => {
    const f = fresh.get(r.rank);
    return f
      ? { ...r, members: f.members, linked_members: f.linked_members }
      : { ...r, members: 0, linked_members: 0 };
  });
  const known = new Set(prev.map((r) => r.rank));
  const added = next.filter((r) => !known.has(r.rank));
  const memberAt = kept.findIndex((r) => r.rank === "member");
  const at = memberAt < 0 ? kept.length : memberAt;
  return [...kept.slice(0, at), ...added, ...kept.slice(at)];
}

/** Rows back to the config the API stores; row order is rank priority. */
export function toConfig(
  base: Pick<RankRoleConfig, "enabled" | "mode" | "create_roles" | "exempt_role_id">,
  rows: readonly RankRow[],
): RankRoleConfig {
  return {
    enabled: base.enabled,
    mode: base.mode,
    create_roles: base.create_roles,
    exempt_role_id: base.exempt_role_id || null,
    ranks: rows.map((r) => ({
      rank: r.rank,
      role_id: r.role_id,
      name: r.name.trim() || r.label,
      create: base.create_roles && !r.role_id && r.create,
      created: r.created,
      delete_when_empty: r.delete_when_empty && (r.created || (!r.role_id && r.create)),
    })),
  };
}

export const CREATE_CHOICE = "__create__";

/** The role picker's value for a row: a role id, "create", or "" for none. */
export function roleChoice(row: Pick<RankRow, "role_id" | "create">): string {
  if (row.role_id) return row.role_id;
  return row.create ? CREATE_CHOICE : "";
}

/** Apply a picker choice to a row. Picking a role drops the "created" mark
 * unless it is the role we made. */
export function applyRoleChoice<T extends RankRow>(row: T, choice: string): T {
  if (choice === CREATE_CHOICE) return { ...row, role_id: null, create: true, created: false };
  if (!choice)
    return { ...row, role_id: null, create: false, created: false, delete_when_empty: false };
  const keepCreated = row.created && row.role_id === choice;
  return {
    ...row,
    role_id: choice,
    create: false,
    created: keepCreated,
    delete_when_empty: keepCreated ? row.delete_when_empty : false,
  };
}

const hasRole = (r: Pick<RankRow, "role_id" | "create">) => Boolean(r.role_id || r.create);

/** Whether the list shows a row. A rank nobody holds is left out: clans retire
 * ranks, and WiseOldMan never says so. The exception is an empty rank whose
 * role still goes to members of a rank above it, which the leader has to be
 * able to change. Hidden rows stay in the saved map, so the bot can still take
 * a retired rank's role off whoever has it, and the setting is back if the
 * rank is. */
export function isRowShown(rows: readonly RankRow[], index: number, mode: RankRoleMode): boolean {
  const row = rows[index]!;
  if (row.members > 0) return true;
  if (mode === "exact" || !hasRole(row)) return false;
  for (let i = index - 1; i >= 0; i--) {
    const above = rows[i]!;
    if (mode === "cumulative") {
      if (above.members > 0) return true;
      continue;
    }
    if (hasRole(above)) return false;
    if (above.members > 0) return true;
  }
  return false;
}

/** The rows to save. A hidden row gives up its role when a shown rank or the
 * exempt setting now uses it, or when the role can't be synced any more: the
 * save would be refused over a rank the leader can't see. */
export function rowsToSave(
  rows: readonly RankRow[],
  shown: readonly boolean[],
  exemptRoleId: string | null,
  roles: RankRoles["roles"],
): RankRow[] {
  const taken = new Set(rows.filter((_, i) => shown[i]).map((r) => r.role_id));
  const usable = new Set(roles.filter((r) => !r.blocked).map((r) => r.id));
  return rows.map((row, i) => {
    if (shown[i] || !row.role_id) return row;
    const keep =
      !taken.has(row.role_id) &&
      row.role_id !== exemptRoleId &&
      (roles.length === 0 || usable.has(row.role_id));
    return keep ? row : applyRoleChoice(row, "");
  });
}

/** Move a shown row past the next shown one, skipping hidden rows. */
export function moveShownRow<T>(
  rows: readonly T[],
  shown: readonly boolean[],
  index: number,
  delta: -1 | 1,
): T[] {
  let to = index + delta;
  while (to >= 0 && to < rows.length && !shown[to]) to += delta;
  if (to < 0 || to >= rows.length) return [...rows];
  const next = [...rows];
  const [row] = next.splice(index, 1);
  next.splice(to, 0, row as T);
  return next;
}

/** Which rank's role a row's members fall back to when it has none. */
export function fallbackLabel(rows: readonly RankRow[], index: number): string | null {
  for (let i = index + 1; i < rows.length; i++) {
    const r = rows[i]!;
    if (r.role_id || r.create) return r.label;
  }
  return null;
}

/** Plain-language summary of the last pass. */
export function statusSummary(status: RankRoleStatus | null, t?: Translator): {
  tone: "ok" | "warn" | "error";
  text: string;
} {
  if (t) return statusSummaryIn(status, t);
  if (!status)
    return {
      tone: "warn",
      text: "The bot hasn't run a sync yet. It runs within a minute of saving.",
    };
  switch (status.state) {
    case "ok":
      return { tone: "ok", text: syncCounts(status) };
    case "problems":
      return { tone: "warn", text: `${syncCounts(status)} Some ranks need attention.` };
    case "held_back":
    case "waiting_for_ranks":
    case "conflict":
    case "no_guild":
    case "missing_permission":
      return { tone: "warn", text: status.message || "The last sync couldn't run." };
    case "disabled":
      return { tone: "warn", text: "Rank roles are off." };
    default:
      return {
        tone: "error",
        text: status.message || "The last sync failed. It will try again shortly.",
      };
  }
}

function statusSummaryIn(status: RankRoleStatus | null, t: Translator): { tone: "ok" | "warn" | "error"; text: string } {
  if (!status) return { tone: "warn", text: t("The bot hasn't run a sync yet. It runs within a minute of saving.") };
  switch (status.state) {
    case "ok":
      return { tone: "ok", text: syncCountsIn(status, t) };
    case "problems":
      return { tone: "warn", text: t("{summary} Some ranks need attention.", { summary: syncCountsIn(status, t) }) };
    case "held_back":
    case "waiting_for_ranks":
    case "conflict":
    case "no_guild":
    case "missing_permission":
      return { tone: "warn", text: status.message || t("The last sync couldn't run.") };
    case "disabled":
      return { tone: "warn", text: t("Rank roles are off.") };
    default:
      return { tone: "error", text: status.message || t("The last sync failed. It will try again shortly.") };
  }
}

function syncCountsIn(s: RankRoleStatus, t: Translator): string {
  const members = t.plural(s.checked, "{count} member", "{count} members");
  const added = t.plural(s.added, "{count} role", "{count} roles");
  const removed = t.plural(s.removed, "{count} role", "{count} roles");
  let text =
    s.added && s.removed
      ? t("Checked {members}, gave {added}, took {removed} off.", { members, added, removed })
      : s.added
        ? t("Checked {members}, gave {added}.", { members, added })
        : s.removed
          ? t("Checked {members}, took {removed} off.", { members, removed })
          : t("Checked {members}.", { members });
  if (s.not_in_server) {
    text +=
      " " +
      t.plural(s.not_in_server, "{count} linked member isn't in your server.", "{count} linked members aren't in your server.");
  }
  if (s.created.length) text += " " + t("Created: {names}.", { names: s.created.join(", ") });
  if (s.deleted.length) text += " " + t("Deleted (empty): {names}.", { names: s.deleted.join(", ") });
  return text;
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function syncCounts(s: RankRoleStatus): string {
  const parts = [`Checked ${plural(s.checked, "member")}`];
  if (s.added) parts.push(`gave ${plural(s.added, "role")}`);
  if (s.removed) parts.push(`took ${plural(s.removed, "role")} off`);
  let text = parts.join(", ") + ".";
  if (s.not_in_server) {
    text += ` ${plural(s.not_in_server, "linked member")} ${s.not_in_server === 1 ? "isn't" : "aren't"} in your server.`;
  }
  if (s.created.length) text += ` Created: ${s.created.join(", ")}.`;
  if (s.deleted.length) text += ` Deleted (empty): ${s.deleted.join(", ")}.`;
  return text;
}

/** What "Sync now" did, in the leader's terms. */
export function syncResultMessage(
  result: Pick<RankRoleSyncResult, "refreshed" | "ranks_changed">,
  t: Translator,
): string {
  if (!result.refreshed) {
    return t("WiseOldMan didn't answer, so the bot will use the ranks we already have. Try again in a few minutes.");
  }
  if (result.ranks_changed > 0) {
    return t.plural(
      result.ranks_changed,
      "{count} member's rank changed on WiseOldMan. The list below is up to date, and the bot will update roles within a minute or two.",
      "{count} members' ranks changed on WiseOldMan. The list below is up to date, and the bot will update roles within a minute or two.",
    );
  }
  return t("Ranks are up to date with WiseOldMan. The bot will run a full sync within a minute.");
}

/** "A, B, C and 4 more": long lists stay one line; the Members tab has them all. */
export function nameList(names: string[], t: Translator, max = 10): string {
  const shown = names.slice(0, max).join(", ");
  const rest = names.length - max;
  return rest > 0 ? t("{names} and {count} more", { names: shown, count: rest }) : shown;
}
