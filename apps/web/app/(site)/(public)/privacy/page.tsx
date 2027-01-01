import type { Metadata } from "next";
import { Markdown } from "@/components/markdown";
import { ScrollPanel } from "@/components/scroll-panel";
import { msg } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    title: t("Privacy Policy"),
    description: t(
      "How DropTracker collects, uses, shares and keeps data: Discord account details, RuneLite plugin submissions, clan chat, and data about other players.",
    ),
  };
}

// Legal text lives in the repo (not the docs CMS) so changes are code-reviewed
// and the URL is stable for Discord's developer-application requirements.
// Every claim here is meant to match the code: when a collector, a retention
// window or a third party changes, change this page in the same commit.
// One entry per section, so each translates (and goes stale) on its own.
const POLICY_SECTIONS = [
  msg(`# Privacy Policy

**Effective date: 1 January 2027**`),
  msg(`## Who we are

DropTracker is a loot- and achievement-tracking service for Old School
RuneScape. It consists of a RuneLite plugin, Discord bots and a Discord
Activity, and the website at [droptracker.io](https://www.droptracker.io).
This policy covers all of them.

DropTracker is run by a sole proprietor based in the United States, who is
responsible for your data (the "data controller"). "We" and "us" below means
DropTracker and its volunteer staff. You can reach the controller directly at
[privacy@droptracker.io](mailto:privacy@droptracker.io).

DropTracker is a third-party tool. It is not affiliated with Jagex Ltd or
Discord Inc.`),
  msg(`## Data we collect`),
  msg(`### Discord account data

When you sign in on the website or open the Discord Activity, Discord gives us
your Discord user ID, username and avatar. We use them to create and identify
your DropTracker account. We never see your Discord password.

For Discord servers that add a DropTracker bot, we store the server ID and the
channel, role and webhook settings that the server's admins configure.`),
  msg(`### Gameplay data from the RuneLite plugin

The plugin sends gameplay events from your Old School RuneScape account. Each
one includes your character name (RSN), an account identifier from the game
client (the "account hash"), the plugin version and the world type.

**How it is sent.** By default the plugin sends events through Discord
webhooks that DropTracker owns, and our servers collect them from there. If
you turn on the plugin's **Use API** option, events go straight to our servers
instead. Either way, Discord or our servers will see your IP address.

What the plugin sends, and the setting that controls it (all of these are on
by default):

- **Drops** (*Drops*): the item, quantity, value, source and kill count.
  Each drop also lists the names of players within about 20 tiles of you, or
  your raid party in a raid, so that split loot can be credited fairly (see
  *Other players* below). For player kills, the victim's name, the world and
  your location are sent.
- **Kill times and personal bests** (*Personal Bests*): the game's kill-time
  messages, the team size and the encounter. With *Send character model & gear*
  on, your worn equipment and inventory at the time of the kill are included.
- **Collection log, combat achievements, diaries, quests, pets, slayer tasks,
  level-ups and XP milestones**, each with its own setting. Your full skill
  levels and XP are also sent when you log in, log out or change world.
- **Deaths** (*Deaths*): what killed you (another player's name, for a
  PvP death), where you died (region and coordinates), and the items you were
  carrying and wearing.
- **Screenshots** (*Enable Screenshots*): a picture of your game client when one
  of these events happens. The screenshot shows whatever is on screen,
  including chat (private messages too) and nearby players, unless you set the
  plugin's *Privacy mode* to hide the chat.
- **Clan chat sync** (*Clan chat sync*): only if one of your groups' admins
  has turned on the clan chat bridge for your clan. The plugin then sends the
  messages and system broadcasts in your clan chat, including what your
  clanmates write. It never sends public, private, friends or group ironman
  chat.

Two things are sent with no setting to turn them off:

- **Adventure log**: when you open your own adventure log in your house, the
  boss times and the pets it lists.
- **Plugin settings**: soon after you log in or change a setting, the
  plugin's own settings and basic client details (RuneLite version, layout
  mode, and whether the Loot Tracker plugin is on), so we can diagnose
  problems. This never includes account names.

With **Use API** on, the plugin also sends:

- **Your 3D character model**: the shape and colours of your character's
  appearance, used to draw your character on the website (*Send character
  model & gear*).
- **An account snapshot**: your skills, quests, achievement diaries, combat
  achievements and collection log, about once an hour (*Sync account
  progress*). This never includes your bank, inventory or location.
- **Notification checks**: while you play, the plugin checks our servers every
  few seconds for in-game notifications, sending your RSN and clan name. This
  is also how we know you are online for the clan chat bridge
  (*Receive notifications*, *Show Discord messages in game*).

You can turn any of the settings above off at any time. Disabling or
uninstalling the plugin stops everything.`),
  msg(`### Recorder clips

Only if you turn on *Capture video clips* in the plugin's settings (off by
default), the plugin keeps a short recording of what the game shows around your
character and sends it to us when you get a drop or another achievement, or
when you make a clip yourself. It holds the scene around you, your game screen,
camera, mouse and game sounds, your RuneLite markers, and the names and gear of
players near you. What you type is never recorded, and neither is anything
players say, in the chat box, in private messages or above their heads. Only
the game's own messages stay in the chat box.

If a clip belongs to a notification in your clan's own Discord server, a video of
it is made and added to that post, unless your clan's admins turned video clips
off. That video does show the names of nearby players. We delete our
copy once it is posted; the one in Discord stays under that server's control.

The post also gets a button that opens the clip in our 3D viewer, unless your
clan's admins turned that button off. Anyone with that link can watch that one
clip without signing in. Names of other players and chat are left out there. The
link stops working when the clip is deleted.

A clip belongs to your DropTracker account. Apart from that link, only you can
watch it, on your My clips page, and names of other players are left out there and in the small
preview picture we keep with it. Our site administrators can open a clip, also
without those names, to fix problems or handle abuse; each time is logged. We keep your 200 newest automatic clips and
up to 25 you made yourself. You can delete a clip at any time, which erases it
from our servers at once, and removing your account erases them all.

Without a DropTracker account, clips are saved only while your character is in a
clan's group here. The plugin's *My clips* button opens them: it sends your
character's name and account hash, and gets a link that works once. The page then
stays open in that browser for 12 hours. If somebody claims the account later,
earlier clips are not handed to them.`),
  msg(`### Data about other players

Some of what we collect is about players who may not use DropTracker:

- **Nearby players and raid parties**: the names attached to drops (see
  above). We use them to work out loot splits between tracked players. They
  are not shown publicly. A sample of recent names is kept for up to 30 days
  so we can study which encounters are usually done in groups.
- **Player kills and PvP deaths**: the other player's name.
- **Clan chat and broadcasts**: in clans whose admins have enabled the
  bridge, the names and messages of everyone who speaks in clan chat, and the
  names in system broadcasts (for example, a clanmate receiving a drop). A
  broadcast may be used to credit an achievement to a clanmate who doesn't run
  the plugin.
- **Clan rosters**: groups import their member list from Wise Old Man, so a
  clan's members can appear on its boards before they install anything.
- **Official hiscores**: for every account we track, including roster-only
  ones, we look up the public OSRS hiscores (levels, XP, boss kill counts and
  activity scores) every few hours to few days to keep stats and event
  progress current.

All of this is public information inside the game, and we use it under our
legitimate interest in running fair clan leaderboards and events. If this is
you and you'd rather not be tracked, ask us (see *Your rights*). We can hide or
remove your account.`),
  msg(`### Message content on Discord

The DropTracker bot uses Discord's **message content** permission only for:

- **The clan chat bridge**: group admins can link their in-game clan chat to
  one Discord channel. In-game messages are posted into that channel, and
  messages written there are sent to clan members' game clients.
- **Support tickets**: messages in DropTracker ticket channels are saved as a
  transcript so you and our staff can look back at the conversation.
- **Our support assistant**: in the DropTracker Discord server only, messages
  in our public community channels and forums, and ticket transcripts, are
  indexed into a private search that our staff use to answer support
  questions. When staff ask it a question, relevant passages and account
  details from our database are sent to an outside AI provider to draft an
  answer. This index is never shown publicly. The provider processes this data
  to give us the answer and does not use it to train its models.

We do not read or store the content of Discord messages for anything else. We
never use message content for advertising or profiling, and we never sell it.`),
  msg(`### Payments

Group upgrades and supporter subscriptions are paid through Stripe, PayPal or
Patreon. Card and bank details go straight to them; we never receive or store
them. We keep your subscription status, tier and payment history (amounts and
dates) to run billing.`),
  msg(`### Technical data

- **Cookies**: the website uses one session cookie (\`dt_session\`) to keep
  you signed in. We use no advertising or cross-site tracking cookies.
- **Usage statistics**: to learn which pages and features are used and
  whether new clans stick around, the website can record which kind of page
  you opened (for example "a player profile", never which player) and which
  features you used. These are tied to your DropTracker account if you are
  signed in. If you are not, your browser keeps a random ID in its local
  storage (\`dt_aid\`) so visits can be counted, and nothing else about you is
  recorded. We do not store IP addresses, browser details or what you type,
  and we do not share these statistics. We also record when a group is
  created, how it was set up, and on which days it was active. You can clear
  the ID at any time by clearing this site's data in your browser.
- **Server logs**: our web servers record each request (IP address, browser,
  and the address requested, which for plugin requests includes your RSN and
  account hash). We keep them for 14 days for security and troubleshooting.
- **Intake records**: our network provider, Cloudflare, records the IP address
  and submission ID of each plugin submission so we can trace lost
  submissions and abuse.
- **Error reports**: when something crashes we send an error report to
  Sentry. Reports contain the technical details of the failure. We do not
  include request bodies, cookies or IP addresses.`),
  msg(`## How we use your data, and why we're allowed to

| What we do | Legal basis |
|---|---|
| Run your account, the plugin's features, leaderboards, profiles, events and Discord notifications you or your group asked for | Providing the service you signed up for |
| Credit loot splits, clan broadcasts and roster members; look up public hiscores | Legitimate interest in accurate, fair clan tracking |
| Clan chat bridge | Legitimate interest of the group that turned it on; members can turn off *Clan chat sync* |
| Support tickets and our support assistant | Legitimate interest in answering support questions |
| Usage statistics, to improve the site and the service | Legitimate interest in knowing which features are used |
| Detect spoofed submissions, rate-limit and keep systems secure | Legitimate interest in security and abuse prevention |
| Billing | Providing the service, and legal obligations (tax records) |

We don't sell your data, share it for advertising, or use it to make automated
decisions that significantly affect you.`),
  msg(`## What is public

DropTracker is a leaderboard service, so gameplay data tied to your RSN is
shown publicly on the website, in Discord posts by our bots, in group loot
boards and through our data API. This includes drops, personal bests (with the
gear and inventory used, when sent), collection log, combat achievements,
quests, diaries, stats and stat history, group memberships, screenshots, and
pictures of your 3D character. Your player settings let you hide parts of your
profile.

Your Discord details are not shown publicly, apart from your username where
you've linked it to a claimed RSN or used public features such as
suggestions.`),
  msg(`## Who we share data with

We use these providers to run DropTracker. Each handles data under its own
privacy policy:

- **Discord**: bots, sign-in, the Activity, and (by default) delivering
  plugin submissions to us.
- **Cloudflare**: website delivery and protection, and the front door for
  plugin submissions. Submissions may be held there briefly if our servers are
  down.
- **Backblaze B2**: storage for screenshots, character models, generated
  images, stat history archives and our nightly backups.
- **Fly.io**: prepares recorder clips for watching, and makes their preview
  pictures and videos. A clip is sent there only while that is done and is not
  kept.
- **Stripe, PayPal and Patreon**: payments.
- **An AI provider**: our support assistant (see above).
- **Sentry**: error reports.
- **Wise Old Man** ([wiseoldman.net](https://wiseoldman.net)): we send RSNs
  to fetch clan rosters, experience and boss data.
- **Jagex** (official OSRS hiscores) and the **OSRS Wiki** (WikiSync): we send
  RSNs to look up public account data.
- **GitHub**: the plugin downloads item lists and settings from our GitHub
  Pages site, which sees your IP address.

We may also disclose data if the law requires it.`),
  msg(`## Where your data is processed

DropTracker is run from the United States, and our servers and most of our
providers are in the United States. If you use DropTracker from elsewhere,
including the EU or UK, your data is transferred to and processed in the
United States. We rely on our providers' standard data-transfer safeguards
for this.`),
  msg(`## How long we keep it

| Data | How long |
|---|---|
| Gameplay records (drops, PBs, achievements and so on) | While the service runs, or until you ask us to remove them |
| Screenshots we store | Up to 30 days (5 days for lower-value drops), longer only while a recap or an event uses them. Copies posted to Discord stay in Discord |
| 3D character models | Your latest outfits, plus any linked to a PB or that you've pinned |
| Stat history | 90 days in full, then one reading per day, kept while the service runs |
| Nearby-player name samples | 30 days |
| Clan chat bridge | Game-to-Discord messages pass through our servers within seconds (copies kept for at most 3 minutes, to stop duplicates). Discord-to-game messages wait up to 24 hours for a member's client to collect them. Messages posted in a clan's Discord channel stay there under that server's control |
| Submissions that fail to process | Held in a capped error queue until we review and replay or discard them |
| Support tickets | Kept as support history. If your account is removed, they are kept as the record of the request, under "Removed user" |
| Server logs | 14 days |
| Usage statistics | 400 days. A removed group's statistics are erased with it |
| Nightly backups | 3 days |

**Removing an account or group.** When we approve a removal, a removed
account is hidden at once, and the data is kept for a 12-hour grace period so
a mistaken request can be cancelled. It is then erased: gameplay records,
screenshots, character models, stat history, cached data and support-assistant
copies. A private export is kept for 7 more days so the removal can be undone
if it was a mistake (screenshots and character models cannot be restored), and
the data can remain in our nightly backups for up to 4 days after that. Discord messages our
bots posted about a removed account are edited to read *Deleted user*, with
screenshots removed, so clan channel history still makes sense. Past events
keep their scores under an anonymous name. We keep the removal request itself
(what was asked, by which account, and when).

A removed account can come back if its plugin keeps sending data, or if a
tracked clan's Wise Old Man roster still lists it. If you want it to stay
gone, uninstall the plugin and tell us in your request; we can keep the name
hidden.`),
  msg(`## Your rights

Wherever you live, you can ask us to:

- give you a copy of the data we hold about you (in a portable format);
- correct it;
- delete it;
- stop or limit using it, including objecting to the processing we do under
  legitimate interest (for example, if you don't use DropTracker but appear in
  a clan roster or as a nearby player).

We answer requests within 30 days. We may need to confirm the account is
yours first: anyone can claim an unclaimed name, so we check before we hand
over or remove anything.

**Do it yourself:**

- **Plugin**: change what it sends in its settings; uninstalling stops it.
- **Claimed accounts**: unlink them, or use "Remove this account's data", in
  your [settings](https://www.droptracker.io/settings). Our staff then confirm
  ownership in a support ticket. See
  [Removing your data](https://www.droptracker.io/docs/data-removal).
- **Groups**: owners can request removal from the group's Roles & access
  page; the group's admins are asked to confirm. The clan chat bridge and
  notifications can be turned off by group admins at any time.

If you're in the EU or UK and unhappy with how we've handled your data, you
can complain to your local data protection authority. We'd appreciate the
chance to fix it first.`),
  msg(`## Security

Data travels over HTTPS and is stored on access-controlled servers. Payment
details never touch our systems. Staff access is limited to what running the
service needs. No online service can promise perfect security, but we take
reasonable steps to protect what we hold, and we'll tell affected users if a
breach puts their data at risk.`),
  msg(`## Children

DropTracker is not meant for children under 13, or under the minimum age of
digital consent where you live if that is higher (up to 16 in parts of the
EU). This matches Discord's own terms. We do not knowingly collect data from
children below that age. If you think we have, contact us and we'll delete it.`),
  msg(`## Changes to this policy

We'll update this page as DropTracker changes, and the effective date at the
top will always show the latest version. We'll announce material changes on
the website and in our Discord server before they take effect.`),
  msg(`## Contact

Questions or requests about your data:

- email [privacy@droptracker.io](mailto:privacy@droptracker.io) (no Discord account needed), or
- open a ticket in our Discord server at
  [droptracker.io/discord](https://www.droptracker.io/discord), or through the
  support ticket system on the website.`),
];

export default async function PrivacyPage() {
  const t = await getT();
  const [head, ...rest] = POLICY_SECTIONS.map((section) => t(section));
  const notice =
    t.locale === "en"
      ? []
      : [`*${t("This translation is provided for convenience; the English version is the one that applies.")}*`];
  const policy = [head, ...notice, ...rest].join("\n\n");
  return (
    <ScrollPanel>
      <Markdown tone="ink">{policy}</Markdown>
    </ScrollPanel>
  );
}
