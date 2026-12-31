/**
 * Event settings search (the manager's Ctrl+K / "/" palette).
 *
 * The event manager's settings are hand-written JSX spread across a dozen
 * components, so unlike a schema-driven settings page there is nothing to
 * derive a search index from. This file IS that index: one entry per setting,
 * section, action or related page, each pointing at an element in the manager
 * marked `data-setting="<id>"` (or, for a collapsible section, opened through
 * its `revealKey`). test/event-settings-search.test.ts fails when an entry's
 * anchor is missing from the components, so the two can't silently drift.
 *
 * Titles and section names are the English UI text, marked with msg() and
 * translated where shown. `words` are extra English search terms: what people
 * type when they don't know our name for it ("webhook", "signup", "hide").
 *
 * Pure: no React, no DOM.
 */
import { isCompetitionKind } from "@/lib/competition";
import { msg } from "@/lib/i18n";

/** The manager's tabs, in bar order (web48a). */
export const MANAGER_TABS = [
  { key: "general", label: msg("General") },
  { key: "competition", label: msg("Competition") },
  { key: "luck_ladder", label: msg("Luck Ladder") },
  { key: "loot_rush", label: msg("Gold Rush") },
  { key: "tasks", label: msg("Tasks") },
  { key: "teams", label: msg("Teams") },
  { key: "board", label: msg("Board") },
  { key: "lightning", label: msg("Lightning rounds") },
  { key: "prizes", label: msg("Prize Pot") },
  { key: "points", label: msg("Clan Points") },
  { key: "discord", label: msg("Discord") },
  { key: "review", label: msg("Review") },
  { key: "audit", label: msg("Audit") },
] as const;
export type ManagerTab = (typeof MANAGER_TABS)[number]["key"];

export function isManagerTab(raw: unknown): raw is ManagerTab {
  return typeof raw === "string" && MANAGER_TABS.some((t) => t.key === raw);
}

/** What the index needs to know about the event being managed. */
export interface EventSearchContext {
  kind: string;
  status: "draft" | "active" | "past" | string;
  /** null in the staff /admin/events shell (a global event has no group). */
  groupId: number | null;
  /** formation_mode === "solo". */
  solo: boolean;
  /** A competition raced by individuals, not teams. */
  individualRace: boolean;
  /** An individual race every clan member is entered in: nothing to sign up
   * for and no teams, so no Participants tab. */
  wholeClan?: boolean;
  /** The event-site settings page, when this group may use it. */
  siteHref: string | null;
}

/** The tabs the manager shows for this event. Loot Sweep has no designable
 * board; competition kinds have no Tasks/Board but a Competition tab, which
 * every other kind hides; clan points need a clan to pay (no global events). */
export function visibleManagerTabs(
  ctx: Pick<EventSearchContext, "kind" | "groupId" | "wholeClan">,
): ManagerTab[] {
  const competition = isCompetitionKind(ctx.kind);
  return MANAGER_TABS.map((t) => t.key).filter(
    (key) =>
      (key !== "loot_rush" || ctx.kind === "loot_rush") &&
      (key !== "luck_ladder" || ctx.kind === "luck_ladder") &&
      !((ctx.kind === "loot_rush" || ctx.kind === "luck_ladder") && (key === "tasks" || key === "board")) &&
      !(key === "board" && ctx.kind === "loot_sweep") &&
      // No lightning rounds: the ladder ranks real loot values, least GP included.
      !(key === "lightning" && ctx.kind === "luck_ladder") &&
      !(key === "teams" && ctx.wholeClan) &&
      !(key === "points" && (ctx.groupId == null || ctx.kind === "luck_ladder")) &&
      (competition ? !["tasks", "board"].includes(key) : key !== "competition"),
  );
}

/** A tab's label as shown for this event (msg-marked English). */
export function managerTabLabel(
  key: ManagerTab,
  ctx: Pick<EventSearchContext, "kind" | "solo" | "individualRace">,
): string {
  if (key === "board" && ctx.kind === "board_game") return msg("Game board");
  if (key === "board" && ctx.kind === "conquest") return msg("Map");
  if (key === "teams" && (ctx.individualRace || ctx.solo)) return msg("Participants");
  return MANAGER_TABS.find((t) => t.key === key)!.label;
}

/** Things the manager does for an "action" entry beyond scrolling to it. */
export type EventSearchAction = "task-generator" | "task-import" | "task-library" | "task-new" | "task-order";

export type EventSearchEntryKind = "tab" | "section" | "setting" | "action" | "page";

export interface EventSettingDef {
  /** The anchor: the element carries `data-setting="<id>"`. */
  id: string;
  title: string;
  /** null = a link to another page (see `href`). */
  tab: ManagerTab | null;
  /** Shown as "Tab › Section" under the title. */
  section?: string;
  /** A collapsible section that must be opened before the anchor exists. */
  reveal?: string;
  /** Extra English search words, not shown. */
  words?: string;
  kind: EventSearchEntryKind;
  action?: EventSearchAction;
  href?: (eventId: number, ctx: EventSearchContext) => string | null;
  /** Only for some events (on top of its tab being visible). */
  when?: (ctx: EventSearchContext) => boolean;
}

const BOARD_KINDS = new Set(["bingo", "board_game", "conquest", "standard"]);
const isDraft = (c: EventSearchContext) => c.status === "draft";

// Discord sections (event-discord.tsx). Everything below "Server & channels"
// only renders once a server is picked; the jump then lands on the server field.
const D_CHANNELS = msg("Server & channels");
const D_TEAMS = msg("Team channels & roles");
const D_SCHEDULED = msg("Discord event");
const D_PINGS = msg("Announcements & pings");
const D_VERBOSITY = msg("Message verbosity");
const D_LIVE = msg("Live leaderboard");

/** Every searchable thing in the event manager. Order breaks score ties. */
export const EVENT_SETTINGS: readonly EventSettingDef[] = [
  // ---- Tabs ---------------------------------------------------------------
  ...MANAGER_TABS.map(
    (t): EventSettingDef => ({
      id: `tab-${t.key}`,
      title: t.label,
      tab: t.key,
      kind: "tab",
      words: {
        general: "details basics settings setup name dates privacy",
        luck_ladder: "boss bosses clues caskets kc quota targets richest driest highest lowest review gp",
        loot_rush: "boss bosses rotation schedule tracking loot rush sources jackpot gp",
        competition: "sotw botw skill boss race metric",
        tasks: "task list items requirements",
        teams: "team roster participants players members sign-ups signups",
        board: "bingo board game map tiles layout designer",
        lightning: "lightning round timed bonus surprise double triple points kills multiplier happy hour start now first team",
        prizes: "prize pot gp buy-in donations payout rewards",
        points: "clan points award payout",
        discord: "discord bot channels notifications messages server",
        review: "review queue approve deny confirm completions submissions",
        audit: "audit log history changes who changed",
      }[t.key],
    }),
  ),

  // ---- General ------------------------------------------------------------
  { id: "general-basics", title: msg("Basics"), tab: "general", kind: "section", words: "name description" },
  { id: "event-name", title: msg("Event name"), tab: "general", section: msg("Basics"), kind: "setting", words: "rename title" },
  { id: "event-description", title: msg("Description (optional)"), tab: "general", section: msg("Basics"), kind: "setting", words: "about blurb text" },
  { id: "event-banner", title: msg("Banner (optional)"), tab: "general", section: msg("Basics"), kind: "setting", words: "picture image cover header art discord event" },
  { id: "general-schedule", title: msg("Schedule"), tab: "general", kind: "section", words: "dates time when duration" },
  { id: "event-starts", title: msg("Starts"), tab: "general", section: msg("Schedule"), kind: "setting", words: "start date time begin launch" },
  { id: "event-ends", title: msg("Ends"), tab: "general", section: msg("Schedule"), kind: "setting", words: "end date time finish close deadline" },
  { id: "event-recurring", title: msg("Recurring scoring windows"), tab: "general", section: msg("Schedule"), kind: "setting", words: "repeat weekly weekends windows schedule recurring", when: (c) => !isCompetitionKind(c.kind) },
  { id: "general-signups", title: msg("Teams and sign-ups"), tab: "general", kind: "section", words: "signup signups join registration" },
  { id: "team-formation", title: msg("Team formation"), tab: "general", section: msg("Teams and sign-ups"), kind: "setting", words: "self join admin assign solo draft captains how teams are made", when: (c) => !c.individualRace },
  { id: "join-code", title: msg("Join code"), tab: "general", section: msg("Teams and sign-ups"), kind: "setting", words: "password code secret invite sign up", when: (c) => !c.individualRace },
  { id: "late-signups", title: msg("Keep sign-ups open after the event starts"), tab: "general", section: msg("Teams and sign-ups"), kind: "setting", words: "late latecomers join mid-event signups close" },
  { id: "team-chat-tags", title: msg("Show team tags in clan chat"), tab: "general", section: msg("Teams and sign-ups"), kind: "setting", words: "runelite plugin colour color tag name chat", when: (c) => !c.individualRace },
  { id: "team-leaders", title: msg("Teams have a leader"), tab: "general", section: msg("Team leadership"), kind: "setting", words: "captain leader leadership executive", when: (c) => !c.individualRace },
  { id: "co-leaders", title: msg("Allow a co-leader"), tab: "general", section: msg("Team leadership"), kind: "setting", words: "captain vice deputy co-captain", when: (c) => !c.individualRace },
  { id: "leader-selection", title: msg("How leaders are chosen"), tab: "general", section: msg("Team leadership"), kind: "setting", words: "election vote assign captain", when: (c) => !c.individualRace },
  { id: "general-submissions", title: msg("Submissions and review"), tab: "general", kind: "section", words: "proof screenshots approval" },
  { id: "submission-policy", title: msg("Submission policy"), tab: "general", section: msg("Submissions and review"), kind: "setting", words: "manual submissions screenshots proof plugin automatic" },
  { id: "require-confirmation", title: msg("Require manual confirmation for every completion"), tab: "general", section: msg("Submissions and review"), kind: "setting", words: "review approve verify confirm manual check" },
  { id: "live-edits", title: msg("Allow live edits after the event starts"), tab: "general", section: msg("Submissions and review"), kind: "setting", words: "edit board while running change locked", when: (c) => !isCompetitionKind(c.kind) },
  { id: "partial-points", title: msg("Give partial points for unfinished list tasks"), tab: "general", section: msg("Scoring"), kind: "setting", words: "partial credit scoring unfinished", when: (c) => c.kind === "standard" || c.kind === "bingo" },
  { id: "partial-points-display", title: msg("Show partial points separately while the event runs"), tab: "general", section: msg("Scoring"), kind: "setting", words: "partial standings display", when: (c) => c.kind === "standard" || c.kind === "bingo" },
  { id: "general-privacy", title: msg("Privacy and visibility"), tab: "general", kind: "section", words: "private hidden visibility secret" },
  { id: "hide-until-start", title: msg("Hide event until it starts"), tab: "general", section: msg("Privacy and visibility"), kind: "setting", words: "reveal hidden secret surprise invisible", when: isDraft },
  { id: "private-event", title: msg("Keep this event private"), tab: "general", section: msg("Privacy and visibility"), kind: "setting", words: "private hidden public list search unlisted members only" },
  { id: "hide-tasks", title: msg("Hide the board and tasks from participants"), tab: "general", section: msg("Privacy and visibility"), kind: "setting", words: "blind hidden board tasks secret reveal", when: (c) => !isCompetitionKind(c.kind) },
  { id: "ehe-private", title: msg("Keep EHE private to event managers"), tab: "general", section: msg("Privacy and visibility"), kind: "setting", words: "effort ehe hours private", when: (c) => !isCompetitionKind(c.kind) },

  // ---- Competition (SOTW/BOTW) -------------------------------------------
  { id: "competition-metric", title: msg("Which skill or boss?"), tab: "competition", kind: "setting", words: "metric skill boss sotw botw pick choose" },
  { id: "competition-where", title: msg("Where does it run?"), tab: "competition", kind: "setting", words: "wise old man wom runelite tracking source" },
  { id: "competition-rank", title: msg("Rank by"), tab: "competition", kind: "setting", words: "ranking xp gained kills kc ehb ehp sort order" },
  { id: "competition-group-content", title: msg("Group content"), tab: "competition", kind: "setting", words: "team size raids group kills split" },
  { id: "competition-bonus", title: msg("Bonus points"), tab: "competition", kind: "setting", words: "bonus pets fast kills milestones awards rules" },
  { id: "competition-format", title: msg("Individuals or teams?"), tab: "competition", kind: "setting", words: "solo team race format individuals" },
  { id: "competition-team-scoring", title: msg("How do teams score?"), tab: "competition", kind: "setting", words: "team scoring sum average total" },
  { id: "competition-who", title: msg("Who competes?"), tab: "competition", kind: "setting", words: "participants members roster eligible whole clan" },

  // ---- Tasks --------------------------------------------------------------
  { id: "tasks-new", title: msg("New task"), tab: "tasks", kind: "action", action: "task-new", words: "add create task" },
  { id: "tasks-generator", title: msg("Fill for me"), tab: "tasks", kind: "action", action: "task-generator", words: "generate generator auto random balanced tasks suggest" },
  { id: "tasks-import", title: msg("Import tasks from a spreadsheet (CSV)"), tab: "tasks", kind: "action", action: "task-import", words: "import csv excel sheets upload bulk" },
  { id: "tasks-export", title: msg("Export tasks as a spreadsheet (CSV)"), tab: "tasks", kind: "action", words: "export csv download excel sheets backup" },
  { id: "tasks-library", title: msg("Add tasks from the library"), tab: "tasks", kind: "action", action: "task-library", words: "library preset template copy shared saved" },
  { id: "tasks-set-order", title: msg("Reorder Loot Sweep sets"), tab: "tasks", kind: "action", action: "task-order", words: "order sort move arrange sets board position drag", when: (c) => c.kind === "loot_sweep" },
  { id: "task-tabs", title: msg("Task tabs"), tab: "tasks", kind: "setting", words: "difficulty easy medium hard elite tiers categories groups", when: (c) => c.kind !== "loot_sweep" },
  { id: "tasks-progress", title: msg("Progress"), tab: "tasks", kind: "section", words: "task progress completion status" },

  // ---- Teams --------------------------------------------------------------
  { id: "teams-add", title: msg("Add team"), tab: "teams", kind: "action", words: "create team new squad", when: (c) => !c.solo && !c.individualRace },
  { id: "teams-roster", title: msg("Team rosters"), tab: "teams", kind: "section", words: "members players move remove captain leader color colour", when: (c) => !c.solo && !c.individualRace },
  { id: "teams-randomize", title: msg("Randomly populate (testing)"), tab: "teams", kind: "action", words: "random fill test testing populate", when: (c) => !c.solo && !c.individualRace },
  { id: "signups-panel", title: msg("Sign-ups"), tab: "teams", kind: "section", words: "signup signups registrations applicants assign players draft" },
  { id: "signups-post", title: msg("Post sign-up to Discord"), tab: "teams", kind: "action", words: "signup button discord announce post" },
  { id: "participants-panel", title: msg("Participants"), tab: "teams", kind: "section", words: "players add remove roster entrants" },

  // ---- Board --------------------------------------------------------------
  { id: "board-designer", title: msg("Board designer"), tab: "board", kind: "section", words: "bingo board layout tiles grid size designer drag chute ladder once per team", when: (c) => BOARD_KINDS.has(c.kind) },
  { id: "board-team-mover", title: msg("Move a team on the board"), tab: "board", kind: "action", words: "position move team tile correct fix", when: (c) => c.kind === "board_game" },
  { id: "board-shop", title: msg("Shop configuration"), tab: "board", kind: "setting", words: "shop items store prices stock restock coins", when: (c) => c.kind === "board_game" },

  // ---- Lightning rounds ---------------------------------------------------
  { id: "lightning-plan", title: msg("Plan a lightning round"), tab: "lightning", kind: "action", words: "timed bonus surprise double triple points kills multiplier start now", when: (c) => c.status !== "past" },

  // ---- Prize pot ----------------------------------------------------------
  { id: "prize-enable", title: msg("Enable prize pot"), tab: "prizes", kind: "setting", words: "prize pot gp rewards turn on" },
  { id: "prize-config", title: msg("Prize pot configuration"), tab: "prizes", kind: "section", words: "split payout distribution places percent" },
  { id: "prize-split", title: msg("Split by place (%)"), tab: "prizes", section: msg("Configuration"), kind: "setting", words: "payout distribution percent first second third places" },
  { id: "prize-advertise", title: msg("Advertise the pot on Discord"), tab: "prizes", section: msg("Configuration"), kind: "setting", words: "discord post announce pot" },
  { id: "prize-contributors", title: msg("Show contributors publicly"), tab: "prizes", section: msg("Configuration"), kind: "setting", words: "donors public names" },
  { id: "prize-leaders-tick", title: msg("Let team leaders tick their own team"), tab: "prizes", section: msg("Configuration"), kind: "setting", words: "captains mark paid buy-in" },
  { id: "prize-only-participants", title: msg("Only pay members who took part"), tab: "prizes", section: msg("Configuration"), kind: "setting", words: "participation inactive payout eligible" },
  { id: "prize-count-in-bank", title: msg("Count buy-ins in the clan bank"), tab: "prizes", section: msg("Configuration"), kind: "setting", words: "coffer balance ledger gp held buyin" },
  { id: "prize-buyins", title: msg("Buy-ins"), tab: "prizes", kind: "section", words: "buy in entry fee paid gp" },
  { id: "prize-bank", title: msg("Add GP from the clan bank"), tab: "prizes", kind: "action", words: "fund allocate transfer bank coffer move gp", when: (c) => c.groupId != null && c.status !== "past" },
  { id: "prize-donations", title: msg("Donations"), tab: "prizes", kind: "section", words: "donate donor sponsor gp" },

  // ---- Clan points --------------------------------------------------------
  { id: "points-enable", title: msg("Award clan points for this event"), tab: "points", kind: "setting", words: "clan points enable turn on payout reward" },
  { id: "points-when", title: msg("When to award"), tab: "points", kind: "setting", words: "clan points award automatic end" },
  { id: "points-placement", title: msg("Placement points"), tab: "points", kind: "setting", words: "first second third place winners rewards" },
  { id: "points-participation", title: msg("Participation points"), tab: "points", kind: "setting", words: "participation ehe effort everyone" },

  // ---- Discord ------------------------------------------------------------
  { id: "discord-copy", title: msg("Copy from another event"), tab: "discord", kind: "action", words: "copy import reuse settings template discord" },
  { id: "discord-channels", title: D_CHANNELS, tab: "discord", reveal: "discord-channels", kind: "section", words: "server guild channel webhook where posts go" },
  { id: "discord-server", title: msg("Server"), tab: "discord", section: D_CHANNELS, reveal: "discord-channels", kind: "setting", words: "guild discord server id" },
  { id: "discord-channel-kinds", title: msg("Announcements, completions, leaderboard and admin channels"), tab: "discord", section: D_CHANNELS, reveal: "discord-channels", kind: "setting", words: "channel webhook announcements completions leaderboard admin review post" },
  { id: "discord-team-channels", title: D_TEAMS, tab: "discord", reveal: "discord-team-channels", kind: "section", words: "team roles channels private provision create", when: (c) => !c.individualRace },
  { id: "discord-team-roles", title: msg("Create team roles"), tab: "discord", section: D_TEAMS, reveal: "discord-team-channels", kind: "setting", words: "role mention ping team", when: (c) => !c.individualRace },
  { id: "discord-team-text", title: msg("Create team channels"), tab: "discord", section: D_TEAMS, reveal: "discord-team-channels", kind: "setting", words: "private channel category forum threads team", when: (c) => !c.individualRace },
  { id: "discord-team-voice", title: msg("Create team voice channels"), tab: "discord", section: D_TEAMS, reveal: "discord-team-channels", kind: "setting", words: "voice vc team", when: (c) => !c.individualRace },
  { id: "discord-team-cleanup", title: msg("After the event ends"), tab: "discord", section: D_TEAMS, reveal: "discord-team-channels", kind: "setting", words: "delete cleanup keep remove channels roles 48 hours", when: (c) => !c.individualRace },
  { id: "discord-captain-notifications", title: msg("Team captains can configure notifications"), tab: "discord", section: D_TEAMS, reveal: "discord-team-channels", kind: "setting", words: "leaders captains notifications team channel", when: (c) => !c.individualRace },
  { id: "discord-scheduled", title: msg("Discord scheduled event"), tab: "discord", section: D_SCHEDULED, reveal: "discord-scheduled", kind: "setting", words: "scheduled event calendar interested native" },
  { id: "discord-pings", title: msg("Role pings"), tab: "discord", section: D_PINGS, reveal: "discord-pings", kind: "setting", words: "ping mention role notify everyone here announcements" },
  { id: "discord-verbosity", title: D_VERBOSITY, tab: "discord", reveal: "discord-verbosity", kind: "section", words: "notifications messages spam quiet which posts toggle" },
  { id: "msg-started", title: msg("Event started announcement"), tab: "discord", section: D_VERBOSITY, reveal: "discord-verbosity", kind: "setting", words: "start announce" },
  { id: "msg-ended", title: msg("Event ended + final standings"), tab: "discord", section: D_VERBOSITY, reveal: "discord-verbosity", kind: "setting", words: "end results winners final" },
  { id: "msg-starting-soon", title: msg("Starting soon reminder"), tab: "discord", section: D_VERBOSITY, reveal: "discord-verbosity", kind: "setting", words: "reminder heads up countdown" },
  { id: "msg-ending-soon", title: msg("Ending soon reminder"), tab: "discord", section: D_VERBOSITY, reveal: "discord-verbosity", kind: "setting", words: "reminder heads up countdown last chance" },
  { id: "msg-lightning", title: msg("Lightning rounds"), tab: "discord", section: D_VERBOSITY, reveal: "discord-verbosity", kind: "setting", words: "timed bonus surprise announcement toggle" },
  { id: "msg-bonus", title: msg("Bonus awards"), tab: "discord", section: D_VERBOSITY, reveal: "discord-verbosity", kind: "setting", words: "bonus pets milestones", when: (c) => isCompetitionKind(c.kind) },
  { id: "msg-completions", title: msg("Task completions"), tab: "discord", section: D_VERBOSITY, reveal: "discord-verbosity", kind: "setting", words: "completion posts tile marked done", when: (c) => !isCompetitionKind(c.kind) },
  { id: "msg-item-details", title: msg("Item & contribution details"), tab: "discord", section: D_VERBOSITY, reveal: "discord-verbosity", kind: "setting", words: "item contributors detail", when: (c) => !isCompetitionKind(c.kind) },
  { id: "msg-progress", title: msg("Task progress updates"), tab: "discord", section: D_VERBOSITY, reveal: "discord-verbosity", kind: "setting", words: "progress updates frequency how often", when: (c) => !isCompetitionKind(c.kind) },
  { id: "msg-lines", title: msg("Line bonuses"), tab: "discord", section: D_VERBOSITY, reveal: "discord-verbosity", kind: "setting", words: "bingo line row column", when: (c) => c.kind === "bingo" },
  { id: "msg-blackout", title: msg("Blackout"), tab: "discord", section: D_VERBOSITY, reveal: "discord-verbosity", kind: "setting", words: "bingo full board", when: (c) => c.kind === "bingo" },
  { id: "msg-board", title: msg("Board-game posts (rolls, prompts, items)"), tab: "discord", section: D_VERBOSITY, reveal: "discord-verbosity", kind: "setting", words: "dice rolls roll prompts items attacks board game", when: (c) => c.kind === "board_game" },
  { id: "msg-conquest", title: msg("Map posts (tiles, regions, battles, news)"), tab: "discord", section: D_VERBOSITY, reveal: "discord-verbosity", kind: "setting", words: "conquest tiles taken regions dice battles map updates news attack alerts", when: (c) => c.kind === "conquest" },
  { id: "msg-lead-change", title: msg("Lead changes"), tab: "discord", section: D_VERBOSITY, reveal: "discord-verbosity", kind: "setting", words: "first place leader overtaken" },
  { id: "msg-pending", title: msg("Pending review alerts"), tab: "discord", section: D_VERBOSITY, reveal: "discord-verbosity", kind: "setting", words: "review admin queue alert" },
  { id: "msg-activation-failed", title: msg("Activation failure alerts"), tab: "discord", section: D_VERBOSITY, reveal: "discord-verbosity", kind: "setting", words: "error failed start", when: (c) => !isCompetitionKind(c.kind) },
  { id: "discord-live-board", title: msg("Post a live standings board"), tab: "discord", section: D_LIVE, reveal: "discord-live", kind: "setting", words: "leaderboard standings scoreboard live board image lootboard picture" },
  { id: "discord-layouts", title: msg("Message layouts"), tab: "discord", reveal: "discord-layouts", kind: "section", words: "embed layout design template components look message format" },

  // ---- Review / audit -----------------------------------------------------
  { id: "review-queue", title: msg("Review queue"), tab: "review", kind: "section", words: "pending approve deny reject confirm revoke completions submissions" },

  // ---- Lifecycle (the manager header) --------------------------------------
  { id: "edit-details", title: msg("Edit details"), tab: "general", kind: "action", words: "name dates sign-ups review privacy" },
  { id: "check-readiness", title: msg("Check readiness"), tab: null, kind: "action", words: "ready preflight checklist what's missing", when: isDraft },
  { id: "activate-event", title: msg("Activate"), tab: null, kind: "action", words: "start launch go live begin now", when: isDraft },
  { id: "end-event", title: msg("End event"), tab: null, kind: "action", words: "stop finish close end now", when: (c) => c.status === "active" },
  { id: "save-template", title: msg("Save as template"), tab: null, kind: "action", words: "template reuse copy duplicate clone", when: (c) => c.groupId != null },
  { id: "delete-event", title: msg("Delete event"), tab: null, kind: "action", words: "remove delete destroy" },

  // ---- Other pages --------------------------------------------------------
  {
    id: "page-guided-setup",
    title: msg("Guided setup"),
    tab: null,
    kind: "page",
    words: "wizard step by step walkthrough setup",
    when: isDraft,
    href: (id, c) => (c.groupId == null ? `/admin/events/new?event=${id}` : `/groups/${c.groupId}/events/new?event=${id}`),
  },
  {
    id: "page-effort",
    title: msg("Effort report"),
    tab: null,
    kind: "page",
    words: "effort ehe who is playing inactive quiet hours",
    when: (c) => c.groupId != null && c.status !== "draft",
    href: (id, c) => `/groups/${c.groupId}/events/${id}/effort`,
  },
  {
    id: "page-site",
    title: msg("Event site"),
    tab: null,
    kind: "page",
    words: "website page domain address custom site builder design",
    when: (c) => c.siteHref != null,
    href: (_id, c) => c.siteHref,
  },
  {
    id: "page-public",
    title: msg("View public page"),
    tab: null,
    kind: "page",
    words: "public page view share link preview",
    href: (id) => `/events/${id}`,
  },
];

/** One row of the palette: an index entry resolved for this event. */
export interface EventSearchEntry extends EventSettingDef {
  /** The tab's label as shown for this event (board → "Game board" etc). */
  tabLabel: string | null;
  /** Resolved `href` for a page entry. */
  url: string | null;
}

/** The entries that apply to this event (its visible tabs + `when`). */
export function buildEventSettingsIndex(eventId: number, ctx: EventSearchContext): EventSearchEntry[] {
  const tabs = new Set(visibleManagerTabs(ctx));
  const out: EventSearchEntry[] = [];
  for (const def of EVENT_SETTINGS) {
    if (def.tab != null && !tabs.has(def.tab)) continue;
    if (def.when && !def.when(ctx)) continue;
    const url = def.href ? def.href(eventId, ctx) : null;
    if (def.kind === "page" && !url) continue;
    out.push({ ...def, tabLabel: def.tab ? managerTabLabel(def.tab, ctx) : null, url });
  }
  return out;
}

/** Lower-case, with word-joining punctuation dropped so "signups", "sign-ups"
 * and "sign ups" all meet ("sign-ups" → "sign ups signups"). */
export function normalizeSearchText(s: string): string {
  const lower = s.toLowerCase().replace(/[’']/g, "");
  const spaced = lower.replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const joined = lower.replace(/[-/&+]+/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return joined === spaced ? spaced : `${spaced} ${joined}`;
}

const KIND_RANK: Record<EventSearchEntryKind, number> = {
  tab: 0,
  section: 0.2,
  setting: 0.4,
  action: 0.4,
  page: 0.6,
};

/**
 * Every query word must appear (as a substring) somewhere in the entry: its
 * title (shown and English), tab, section or keywords. Titles that start with
 * the query rank first, then titles containing it, then titles holding every
 * word, then keyword-only hits; ties keep index order.
 *
 * `translate` is the page's t(): the shown title must match in the visitor's
 * language, and the English stays searchable too.
 */
export function searchEventSettings(
  index: readonly EventSearchEntry[],
  query: string,
  translate: (s: string) => string = (s) => s,
  limit = 40,
): EventSearchEntry[] {
  const q = normalizeSearchText(query);
  if (!q) return [];
  const words = q.split(" ");
  const scored: { e: EventSearchEntry; score: number; i: number }[] = [];
  index.forEach((e, i) => {
    const shown = translate(e.title);
    const title = normalizeSearchText(shown === e.title ? shown : `${shown} ${e.title}`);
    const hay = normalizeSearchText(
      [
        shown,
        e.title,
        e.tabLabel ? translate(e.tabLabel) : "",
        e.tabLabel ?? "",
        e.section ? translate(e.section) : "",
        e.section ?? "",
        e.words ?? "",
      ].join(" "),
    );
    if (!words.every((w) => hay.includes(w))) return;
    const score =
      (title.startsWith(q) ? 0 : title.includes(q) ? 1 : words.every((w) => title.includes(w)) ? 2 : 3) +
      KIND_RANK[e.kind];
    scored.push({ e, score, i });
  });
  scored.sort((a, b) => a.score - b.score || a.i - b.i);
  return scored.slice(0, limit).map((s) => s.e);
}

/** The `#setting-<id>` hash a jump writes, and the id it carries. */
export const SETTING_HASH_PREFIX = "#setting-";
export function settingIdFromHash(hash: string): string | null {
  if (!hash.startsWith(SETTING_HASH_PREFIX)) return null;
  const id = decodeURIComponent(hash.slice(SETTING_HASH_PREFIX.length));
  return EVENT_SETTINGS.some((d) => d.id === id) ? id : null;
}
