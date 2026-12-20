/**
 * The /tools directory: tools and communities The DropTracker uses or points
 * players to. Listings live in the database (web146a) and are edited on the
 * page itself: staff manage everything, and a listing's maintainers can edit
 * its content. See `web_api/routes/community_listings.py`.
 *
 * Dependency-free (only `zod`) so server code and client components can both
 * import it. Visible copy follows the site style: short, plain, no em-dashes.
 */
import { z } from "zod";
import { msg } from "@/lib/i18n";

// i18n-area: account

/** A heading listings sit under. Staff add, rename, reorder and remove them
 * from the page (web190a, `community_listing_sections`). Listings point at a
 * section by its `slug`, which never changes. */
export const ToolSectionSchema = z.object({
  id: z.number().int(),
  slug: z.string(),
  title: z.string(),
  blurb: z.string().nullable(),
  sort_order: z.number().int(),
});
export type ToolSectionRow = z.infer<typeof ToolSectionSchema>;
/** A section's slug. */
export type ToolSection = string;

export type ToolSectionInput = { title: string; blurb: string | null; sort_order?: number };

/** The original four sections, used only while the Web API predates web190a
 * (it sends no `sections`). Titles are translated where they match. */
export const LEGACY_TOOL_SECTIONS: ToolSectionRow[] = [
  { id: -1, slug: "events", title: msg("Running an event"), blurb: msg("Tools for planning and running clan events."), sort_order: 10 },
  { id: -2, slug: "progress", title: msg("Tracking progress"), blurb: msg("See how you and your clan are doing over time."), sort_order: 20 },
  { id: -3, slug: "clans", title: msg("Finding a clan"), blurb: msg("Places to find a clan, meet other players, or get involved."), sort_order: 30 },
  { id: -4, slug: "foundations", title: msg("What we build on"), blurb: msg("Projects The DropTracker relies on every day."), sort_order: 40 },
];

export const ToolLinkSchema = z.object({ label: z.string(), href: z.string() });
export type ToolLink = z.infer<typeof ToolLinkSchema>;

export const ToolMaintainerSchema = z.object({ user_id: z.number().int(), username: z.string() });
export type ToolMaintainer = z.infer<typeof ToolMaintainerSchema>;

export const ToolListingSchema = z.object({
  id: z.number().int(),
  slug: z.string(),
  name: z.string(),
  section: z.string(),
  summary: z.string(),
  details: z.string().nullable(),
  fit_label: z.string().nullable(),
  fit_note: z.string().nullable(),
  tags: z.string().array(),
  links: ToolLinkSchema.array(),
  logo_url: z.string().nullable(),
  accent: z.string().nullable(),
  sort_order: z.number().int(),
  visible: z.boolean(),
  can_edit: z.boolean(),
  updated_at: z.string().nullable(),
  /** Only sent when the viewer can edit this listing. */
  maintainers: ToolMaintainerSchema.array().optional(),
});
export type ToolListing = z.infer<typeof ToolListingSchema>;

export const ToolDirectorySchema = z.object({
  listings: ToolListingSchema.array(),
  sections: ToolSectionSchema.array().optional(),
  can_admin: z.boolean(),
});
export type ToolDirectory = z.infer<typeof ToolDirectorySchema>;

/** What the editor sends. Maintainers may only send the content fields. */
export type ToolListingInput = {
  name: string;
  summary: string;
  details: string | null;
  tags: string[];
  links: ToolLink[];
  logo_url: string | null;
  accent: string | null;
  // Staff only:
  slug?: string;
  section?: ToolSection;
  fit_label?: string | null;
  fit_note?: string | null;
  sort_order?: number;
  visible?: boolean;
};

export const MAINTAINER_FIELDS = [
  "name",
  "summary",
  "details",
  "tags",
  "links",
  "logo_url",
  "accent",
] as const;

/** Our own projects, pinned above the directory. Static on purpose: they are
 * ours, not community listings, so they are not edited from the page. */
export type FeaturedTool = {
  slug: string;
  name: string;
  href: string;
  logo: string;
  kicker: string;
  summary: string;
  note: string;
  features: string[];
  cta: string;
};

export const FEATURED_TOOLS: FeaturedTool[] = [
  {
    slug: "guildtracker",
    name: "GuildTracker",
    href: "https://guildtracker.app",
    logo: "/tools/guildtracker.png",
    kicker: msg("New from our team"),
    summary: msg(
      "One Discord bot for running your clan's server, set up from a web dashboard instead of a pile of commands.",
    ),
    note: msg("Every feature is free for every server."),
    features: [
      msg("Moderation"),
      msg("Auto moderation"),
      msg("Levels"),
      msg("Tickets"),
      msg("Role menus"),
      msg("Giveaways"),
      msg("Logging"),
      msg("Server stats"),
      msg("Temp voice"),
      msg("Birthdays"),
    ],
    cta: msg("Visit guildtracker.app"),
  },
];
