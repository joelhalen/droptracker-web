/** Pure helpers behind the "Applications" tab (tested without a browser). */
import type { TicketPanel, PanelQuestion, PanelButton } from "@droptracker/api-types";

export const MAX_TYPES = 25;
export const MAX_PANELS = 25;
/** Discord's own limits for a pop-up; DMs only have ours. */
export const FORM_LIMITS = { questions: 5, label: 45 };
export const DM_LIMITS = { questions: 20, label: 250 };

export const limitsOf = (type: Pick<PanelButton, "ask_in">) =>
  type.ask_in === "dm" ? DM_LIMITS : FORM_LIMITS;

const ask = (label: string, extra: Partial<PanelQuestion> = {}): PanelQuestion => ({
  label,
  style: "short",
  required: true,
  ...extra,
});
/** A question about the applicant's account, answered for them if we can. */
const stat = (key: string, label: string) => ask(label, { stat: key });

export function blankType(over: Partial<PanelButton> = {}): PanelButton {
  return {
    label: "Open ticket",
    emoji: "🎫",
    description: "",
    style: "primary",
    destination: "review",
    review_channel_id: null,
    category_id: null,
    use_threads: false,
    staff_role_ids: [],
    view_role_ids: [],
    close_role_ids: [],
    ping_role_ids: [],
    ping_staff: true,
    opener_can_close: true,
    welcome_message: "Hi {user.mention}, staff will be with you shortly.",
    questions: [],
    name_template: "ticket-{number}",
    max_open_per_user: 1,
    transcript_channel_id: null,
    ask_in: "form",
    dm_wait_minutes: 60,
    decisions: false,
    accept_role_ids: [],
    accept_remove_role_ids: [],
    accept_message: "",
    deny_message: "",
    reapply_hours: 0,
    ...over,
  };
}

function blankPanel(over: Partial<TicketPanel> = {}): TicketPanel {
  return {
    channel_id: null,
    message_id: null,
    title: "Need help?",
    description: "Press a button below to reach our staff.",
    color: null,
    kind: "buttons",
    placeholder: "",
    types: [blankType()],
    ...over,
  };
}

const mentoring = (label: string, emoji: string, boss: string, kc: string) =>
  blankType({
    label,
    emoji,
    ask_in: "dm",
    name_template: "mentoring-{number}",
    questions: [
      stat(kc, `What is your ${boss} kill count?`),
      stat("combat_level", "What is your combat level?"),
      ask("What gear can you bring?"),
      ask("When can you play, and in which time zone?"),
    ],
  });

export const TEMPLATES = [
  {
    key: "join",
    label: "Join the clan",
    description: "Ask new members a few questions, then accept or deny them.",
  },
  {
    key: "rank",
    label: "Rank application",
    description: "Members ask for a higher rank, with their account's stats filled in.",
  },
  {
    key: "mentoring",
    label: "Mentoring",
    description: "One button per raid, each with its own mentors.",
  },
  { key: "blank", label: "Start from scratch", description: "An empty panel with one button." },
] as const;
export type TemplateKey = (typeof TEMPLATES)[number]["key"];

/** A new panel. Without account questions the same things are simply asked. */
export function fromTemplate(key: TemplateKey, accountQuestions: boolean): TicketPanel {
  const panel = templates[key]();
  if (accountQuestions) return panel;
  return {
    ...panel,
    types: panel.types.map((t) => ({
      ...t,
      questions: t.questions.map(({ stat: _stat, ...q }) => q),
    })),
  };
}

const templates: Record<TemplateKey, () => TicketPanel> = {
  join: () =>
    blankPanel({
      title: "Join our clan",
      description: "Press the button to apply. We'll ask you a few questions in a DM.",
      types: [
        blankType({
          label: "Apply",
          emoji: "📝",
          style: "success",
          ask_in: "dm",
          decisions: true,
          reapply_hours: 7 * 24,
          name_template: "apply-{number}",
          questions: [
            stat("total_level", "What is your total level?"),
            stat("ehb", "How many EHB do you have?"),
            stat("log_slots", "How many collection log slots do you have?"),
            ask("How did you find us?"),
            ask("Why would you like to join?", { style: "paragraph" }),
          ],
        }),
      ],
    }),
  rank: () =>
    blankPanel({
      title: "Apply for a rank",
      description: "Think you're ready for the next rank? Press the button to apply.",
      types: [
        blankType({
          label: "Apply for a rank",
          emoji: "⭐",
          ask_in: "dm",
          decisions: true,
          name_template: "rank-{number}",
          questions: [
            ask("Which rank are you applying for?"),
            stat("log_slots", "How many collection log slots do you have?"),
            stat("ehb", "How many EHB do you have?"),
            stat("ehp", "How many EHP do you have?"),
            stat("kc:chambers_of_xeric", "What is your Chambers of Xeric kill count?"),
            stat("kc:theatre_of_blood", "What is your Theatre of Blood kill count?"),
            stat("kc:tombs_of_amascut", "What is your Tombs of Amascut kill count?"),
          ],
        }),
      ],
    }),
  mentoring: () =>
    blankPanel({
      title: "Learn to raid",
      description: "Pick the raid you'd like to learn and one of our mentors will help you.",
      types: [
        mentoring("Chambers of Xeric", "🟢", "Chambers of Xeric", "kc:chambers_of_xeric"),
        mentoring("Theatre of Blood", "🔴", "Theatre of Blood", "kc:theatre_of_blood"),
        mentoring("Tombs of Amascut", "🟡", "Tombs of Amascut", "kc:tombs_of_amascut"),
      ],
    }),
  blank: () => blankPanel(),
};

export interface Problem {
  /** Which type it is in; null for the message itself. */
  type: number | null;
  message: string;
}

/** What would be refused on saving, in words for the person editing. The
 * server checks everything again. */
export function problemsOf(panel: TicketPanel): Problem[] {
  const out: Problem[] = [];
  const add = (type: number | null, message: string) => out.push({ type, message });
  if (!panel.channel_id) add(null, "Pick the channel to post it in.");
  if (!panel.title.trim()) add(null, "Give it a title.");
  if (!panel.description.trim()) add(null, "Write the text under the title.");
  panel.types.forEach((t, i) => {
    const max = limitsOf(t);
    if (!t.label.trim()) add(i, "Give it a name.");
    if (t.destination === "review" && !t.review_channel_id)
      add(i, "Pick the channel its requests are posted in.");
    if (!t.welcome_message.trim()) add(i, "Write a welcome message.");
    if (!t.name_template.includes("{number}")) add(i, "The ticket's name has to contain {number}.");
    if (t.questions.some((q) => !q.label.trim())) add(i, "Write every question, or remove it.");
    if (t.ask_in === "form" && t.questions.some((q) => q.stat))
      add(i, "Questions about their account only work when asked in DMs.");
    if (t.questions.length > max.questions || t.questions.some((q) => q.label.length > max.label))
      add(
        i,
        t.ask_in === "form"
          ? "A pop-up can have 5 questions of up to 45 characters. Shorten them, or ask in DMs."
          : "There are too many questions, or one is too long.",
      );
  });
  return out;
}

/** The channel every review type posts in: null when none is picked yet,
 * undefined when they differ (or none of them posts in a channel). */
export function sharedReviewChannel(panel: TicketPanel): string | null | undefined {
  const picked = new Set(
    panel.types.filter((t) => t.destination === "review").map((t) => t.review_channel_id),
  );
  return picked.size === 1 ? [...picked][0] : undefined;
}

export const setReviewChannel = (panel: TicketPanel, id: string | null): TicketPanel => ({
  ...panel,
  types: panel.types.map((t) =>
    t.destination === "review" ? { ...t, review_channel_id: id } : t,
  ),
});

/** Everything but what makes the type itself. */
export function copySettings(from: PanelButton, to: PanelButton): PanelButton {
  const { id, label, emoji, description } = to;
  return { ...structuredClone(from), id, label, emoji, description };
}

export function duplicateType(type: PanelButton): PanelButton {
  const { id: _id, ...rest } = structuredClone(type);
  return { ...rest, label: `${type.label} copy`.slice(0, 80) };
}

export function moved<T>(list: T[], from: number, by: -1 | 1): T[] {
  const to = from + by;
  if (to < 0 || to >= list.length) return list;
  const out = [...list];
  [out[from], out[to]] = [out[to]!, out[from]!];
  return out;
}
