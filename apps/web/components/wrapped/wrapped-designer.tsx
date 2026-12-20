"use client";

/**
 * The clan's Wrapped designer: which pages, in what order, the clan's own
 * words, entries swapped out, custom pages and the soundtrack, with the real
 * story playing beside it.
 *
 * Every edit is a pure function in lib/wrapped-design.ts; the preview is the
 * same WrappedStory the site and the video use, fed the draft through
 * `applyDesign`, so what a leader sees is what members get.
 */
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Alert, Badge, Button, Card, Input, Textarea, cn } from "@/components/ui";
import { useT } from "@/lib/i18n/areas/groups";
import {
  CUSTOM_LIMITS,
  CUSTOM_MAX,
  LIST_SHOWN,
  NO_MUSIC,
  PAGE_LISTS,
  TEXT_LIMITS,
  addCustomPage,
  applyDesign,
  effectiveOrder,
  emptyDesign,
  entryDetail,
  entryKey,
  listEntries,
  movePage,
  removeCustomPage,
  setCustomPage,
  setPageText,
  toggleEntry,
  togglePage,
  type DesignState,
  type EntryDetail,
  type ListName,
  type Track,
  type WrappedDesign,
} from "@/lib/wrapped-design";
import { mediaPending, type GroupWrapped, type WrappedMedia } from "@/lib/wrapped";
import { WrappedStory } from "./wrapped-story";
import { saveWrappedDesign } from "@/app/(site)/(admin)/groups/[id]/wrapped/actions";

const PAGE_LABELS: Record<string, string> = {
  total_loot: "Total loot",
  monthly: "Month by month",
  mvps: "Loot leaders",
  biggest_drops: "Biggest drops",
  moments: "Moments of the year",
  grind: "Earned the hard way",
  top_bosses: "Where the loot came from",
  clan_log: "Collection log",
  pets: "Pets",
  skills: "Experience",
  skill_leaders: "XP leaders",
  nines: "Level 99s",
  achievements: "Achievements",
  awards: "Awards",
  deaths: "Deaths",
  events: "Events overview",
  habits: "When the clan plays",
  persona: "The clan's persona",
};

function pageLabel(id: string, w: GroupWrapped, design: WrappedDesign): string {
  if (id.startsWith("event:")) {
    const ev = w.facts.events?.[Number(id.slice(6))];
    return ev?.name ? `Event: ${ev.name}` : "Event";
  }
  if (id.startsWith("custom:")) return design.custom[id]?.title || "Custom page";
  return PAGE_LABELS[id] ?? id;
}

const json = (d: WrappedDesign) => JSON.stringify(d);

export function WrappedDesigner({ groupId, year, initial }: { groupId: number; year: number; initial: DesignState }) {
  const t = useT();
  const story = initial.story;
  const [saved, setSaved] = useState<WrappedDesign>(initial.design ?? emptyDesign());
  const [draft, setDraft] = useState<WrappedDesign>(initial.design ?? emptyDesign());
  const [open, setOpen] = useState<string | null>(null);
  const [media, setMedia] = useState<WrappedMedia["media"]>(initial.media);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const dirty = json(draft) !== json(saved);

  const { order, hidden } = useMemo(() => effectiveOrder(draft, story), [draft, story]);
  const preview = useMemo(() => applyDesign(story, draft), [story, draft]);
  const tracks = initial.tracks;
  const trackSlug = draft.music === NO_MUSIC ? null : (draft.music ?? initial.default_track);
  const track = tracks.find((tr) => tr.slug === trackSlug) ?? null;

  // The preview jumps to the page being edited.
  const previewIndex = useMemo(() => {
    if (!open) return 0;
    const i = preview.slides.findIndex((s) =>
      open.startsWith("event:") ? s.kind === "event" && s.index === Number(open.slice(6))
      : open.startsWith("custom:") ? s.id === open : s.kind === open);
    return Math.max(0, i);
  }, [open, preview]);

  function edit(next: WrappedDesign) {
    setDraft(next);
    setNotice(null);
  }

  function save(render: boolean) {
    setError(null);
    start(async () => {
      const res = await saveWrappedDesign(groupId, year, draft, render);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setSaved(res.data.design);
      setDraft(res.data.design);
      setMedia(res.data.media);
      setNotice(render ? t("Saved. Your new video is being made; it takes a few minutes.") : t("Saved."));
    });
  }

  return (
    <div className="grid gap-6 pb-28 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="min-w-0 space-y-6">
        <Card className="p-5">
          <h1 className="font-display text-2xl">{t("{year} Wrapped", { year })}</h1>
          <p className="text-muted-foreground mt-1 text-sm">
            {t("Choose the pages your clan's Wrapped shows and their order, add your own words, swap out entries you'd rather not show, and pick the music for the video. The preview plays your changes as you make them.")}
          </p>
          <MediaLine media={media} />
        </Card>

        {error ? <Alert variant="error">{error}</Alert> : null}
        {notice ? <Alert variant="success">{notice}</Alert> : null}

        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="font-display text-lg">{t("Pages")}</h2>
            <Button
              size="sm"
              variant="secondary"
              disabled={Object.keys(draft.custom).length >= CUSTOM_MAX}
              onClick={() => {
                const { design, id } = addCustomPage(draft, story);
                edit(design);
                if (id) setOpen(id);
              }}
            >
              {t("Add your own page")}
            </Button>
          </div>
          <p className="text-muted-foreground mb-3 text-xs">
            {t("The intro always opens the story and the summary always closes it. Up to {n} pages of your own.", { n: CUSTOM_MAX })}
          </p>
          <ol className="space-y-2">
            {order.map((id, i) => {
              const off = hidden.has(id);
              const isOpen = open === id;
              const list = PAGE_LISTS[id];
              return (
                <li key={id} className={cn("rounded-lg border", off ? "border-border/50 opacity-60" : "border-border")}>
                  <div className="flex items-center gap-2 px-3 py-2">
                    <div className="flex flex-col">
                      <button type="button" aria-label={t("Move up")} disabled={i === 0}
                        className="px-1 text-xs disabled:opacity-30" onClick={() => edit(movePage(draft, story, id, -1))}>▲</button>
                      <button type="button" aria-label={t("Move down")} disabled={i === order.length - 1}
                        className="px-1 text-xs disabled:opacity-30" onClick={() => edit(movePage(draft, story, id, 1))}>▼</button>
                    </div>
                    <label className="flex items-center gap-2">
                      <input type="checkbox" checked={!off} onChange={() => edit(togglePage(draft, story, id))}
                        aria-label={off ? t("Show this page") : t("Hide this page")} />
                    </label>
                    <button type="button" className="min-w-0 flex-1 truncate text-left font-medium" onClick={() => setOpen(isOpen ? null : id)}>
                      {pageLabel(id, story, draft)}
                    </button>
                    {id.startsWith("custom:") ? <Badge>{t("Your page")}</Badge> : null}
                    {draft.text[id] ? <Badge>{t("Edited")}</Badge> : null}
                    {list && draft.exclude[list]?.length ? <Badge>{t("{n} swapped", { n: draft.exclude[list]!.length })}</Badge> : null}
                    <Button size="sm" variant="ghost" onClick={() => setOpen(isOpen ? null : id)}>
                      {isOpen ? t("Close") : t("Edit")}
                    </Button>
                  </div>
                  {isOpen ? (
                    <div className="border-border space-y-4 border-t px-4 py-4">
                      {id.startsWith("custom:") ? (
                        <CustomEditor draft={draft} id={id} edit={edit} onRemove={() => { edit(removeCustomPage(draft, id)); setOpen(null); }} />
                      ) : (
                        <TextEditor draft={draft} id={id} edit={edit} />
                      )}
                      {list ? <ListEditor story={story} draft={draft} list={list} edit={edit} /> : null}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </Card>

        <MusicPicker tracks={tracks} chosen={draft.music ?? null} defaultSlug={initial.default_track}
          onChoose={(slug) => edit({ ...draft, music: slug })} />
      </div>

      <div className="lg:sticky lg:top-20 lg:self-start">
        <div className="mx-auto w-[340px] overflow-hidden rounded-2xl border border-white/10 shadow-xl">
          <WrappedStory
            key={`${json(draft)}:${previewIndex}`}
            wrapped={preview}
            width={340}
            initialSlide={previewIndex}
            music={track?.url ?? null}
          />
        </div>
        <p className="text-muted-foreground mt-2 text-center text-xs">
          {t("Tap the right side to go forward, the left to go back. Tap \"Music off\" to hear the soundtrack.")}
        </p>
      </div>

      <div className="glass border-osrs-bronze/40 fixed inset-x-0 bottom-0 z-30 border-t">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <span className="text-sm">{dirty ? t("Unsaved changes") : t("All changes saved")}</span>
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" disabled={!dirty || pending} onClick={() => setDraft(saved)}>
              {t("Discard")}
            </Button>
            <Button size="sm" variant="secondary" disabled={!dirty || pending} loading={pending} onClick={() => save(false)}>
              {t("Save")}
            </Button>
            <Button size="sm" disabled={pending} loading={pending} onClick={() => save(true)}>
              {t("Save and make the video")}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function TextEditor({ draft, id, edit }: { draft: WrappedDesign; id: string; edit: (d: WrappedDesign) => void }) {
  const t = useT();
  const cur = draft.text[id] ?? {};
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm">
        <span className="mb-1 block font-medium">{t("Heading")}</span>
        <Input value={cur.kicker ?? ""} maxLength={TEXT_LIMITS.kicker} placeholder={t("Leave empty for the built-in heading")}
          onChange={(e) => edit(setPageText(draft, id, "kicker", e.target.value))} />
      </label>
      <label className="text-sm sm:col-span-2">
        <span className="mb-1 block font-medium">{t("A line of your own at the bottom")}</span>
        <Textarea rows={2} value={cur.note ?? ""} maxLength={TEXT_LIMITS.note} placeholder={t("Optional")}
          onChange={(e) => edit(setPageText(draft, id, "note", e.target.value))} />
      </label>
    </div>
  );
}

function CustomEditor({ draft, id, edit, onRemove }: { draft: WrappedDesign; id: string; edit: (d: WrappedDesign) => void; onRemove: () => void }) {
  const t = useT();
  const page = draft.custom[id];
  if (!page) return null;
  return (
    <div className="grid gap-3">
      <label className="text-sm">
        <span className="mb-1 block font-medium">{t("Small heading")}</span>
        <Input value={page.highlight} maxLength={CUSTOM_LIMITS.highlight} placeholder={t("Optional, e.g. A word from the leaders")}
          onChange={(e) => edit(setCustomPage(draft, id, "highlight", e.target.value))} />
      </label>
      <label className="text-sm">
        <span className="mb-1 block font-medium">{t("Title")}</span>
        <Input value={page.title} maxLength={CUSTOM_LIMITS.title}
          onChange={(e) => edit(setCustomPage(draft, id, "title", e.target.value))} />
      </label>
      <label className="text-sm">
        <span className="mb-1 block font-medium">{t("Text")}</span>
        <Textarea rows={5} value={page.body} maxLength={CUSTOM_LIMITS.body}
          onChange={(e) => edit(setCustomPage(draft, id, "body", e.target.value))} />
        <span className="text-muted-foreground text-xs">{page.body.length}/{CUSTOM_LIMITS.body}</span>
      </label>
      <div>
        <Button size="sm" variant="danger" onClick={onRemove}>{t("Delete this page")}</Button>
      </div>
    </div>
  );
}

function EntryRow({ detail }: { detail: EntryDetail }) {
  return (
    <>
      <div className="bg-muted/40 flex h-9 w-9 shrink-0 items-center justify-center rounded">
        {detail.icon ? (
          <img src={detail.icon} alt="" className="max-h-8 max-w-8 object-contain" style={{ imageRendering: "pixelated" }} loading="lazy" />
        ) : null}
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate">
          <span className="font-medium">{detail.title}</span>
          {detail.who ? <span className="text-muted-foreground"> · {detail.who}</span> : null}
        </div>
        {detail.facts.length ? (
          <div className="text-muted-foreground truncate text-xs" title={detail.facts.join(" · ")}>{detail.facts.join(" · ")}</div>
        ) : null}
      </div>
    </>
  );
}

function ListEditor({ story, draft, list, edit }: { story: GroupWrapped; draft: WrappedDesign; list: ListName; edit: (d: WrappedDesign) => void }) {
  const t = useT();
  const rows = listEntries(story, list);
  if (!rows.length) return null;
  const removed = new Set(draft.exclude[list] ?? []);
  let shown = 0;
  return (
    <div>
      <div className="mb-1 text-sm font-medium">{t("What this page shows")}</div>
      <p className="text-muted-foreground mb-2 text-xs">
        {t("Remove an entry and the next one in line takes its place. The page shows {n}.", { n: LIST_SHOWN[list] })}
      </p>
      <ul className="divide-border divide-y rounded-md border">
        {rows.map((e) => {
          const key = entryKey(list, e);
          const out = removed.has(key);
          const onPage = !out && shown < LIST_SHOWN[list];
          if (onPage) shown += 1;
          return (
            <li key={key} className={cn("flex items-center gap-3 px-3 py-2 text-sm", out && "opacity-50")}>
              <EntryRow detail={entryDetail(list, e)} />
              <span className={cn("shrink-0 text-xs", onPage ? "text-foreground" : "text-muted-foreground")}>
                {out ? t("Removed") : onPage ? t("On the page") : t("Next in line")}
              </span>
              <Button size="sm" variant="ghost" onClick={() => edit(toggleEntry(draft, list, key))}>
                {out ? t("Bring back") : t("Remove")}
              </Button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function MusicPicker({ tracks, chosen, defaultSlug, onChoose }: {
  tracks: Track[];
  chosen: string | null;
  defaultSlug: string;
  onChoose: (slug: string) => void;
}) {
  const t = useT();
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const current = chosen ?? defaultSlug;
  const moods = Array.from(new Set(tracks.map((tr) => tr.mood)));

  useEffect(() => () => audio.current?.pause(), []);

  function listen(tr: Track) {
    const a = audio.current;
    if (!a || !tr.url) return;
    if (playing === tr.slug) {
      a.pause();
      setPlaying(null);
      return;
    }
    a.src = tr.url;
    a.currentTime = 0;
    void a.play().catch(() => {});
    setPlaying(tr.slug);
  }

  return (
    <Card className="p-5">
      <h2 className="font-display text-lg">{t("Soundtrack")}</h2>
      <p className="text-muted-foreground mb-4 text-sm">
        {t("Plays under your video and on the story page. Every track is set to the same volume.")}
      </p>
      <audio ref={audio} onEnded={() => setPlaying(null)} />
      <div className="space-y-4">
        {moods.map((mood) => (
          <div key={mood}>
            <div className="text-muted-foreground mb-1 text-xs font-semibold uppercase tracking-wide">{mood}</div>
            <div className="grid gap-2 sm:grid-cols-2">
              {tracks.filter((tr) => tr.mood === mood).map((tr) => (
                <div key={tr.slug} className={cn("flex items-center gap-2 rounded-md border px-3 py-2",
                  current === tr.slug ? "border-osrs-gold bg-osrs-gold/10" : "border-border")}>
                  <button type="button" className="text-sm" aria-label={playing === tr.slug ? t("Stop") : t("Listen")}
                    onClick={() => listen(tr)}>
                    {playing === tr.slug ? "■" : "▶"}
                  </button>
                  <button type="button" className="min-w-0 flex-1 truncate text-left text-sm" onClick={() => onChoose(tr.slug)}>
                    {tr.name}
                    {tr.slug === defaultSlug ? <span className="text-muted-foreground"> {t("(default)")}</span> : null}
                  </button>
                  <input type="radio" name="wrapped-track" checked={current === tr.slug} onChange={() => onChoose(tr.slug)}
                    aria-label={tr.name} />
                </div>
              ))}
            </div>
          </div>
        ))}
        <label className={cn("flex items-center gap-2 rounded-md border px-3 py-2 text-sm",
          current === NO_MUSIC ? "border-osrs-gold bg-osrs-gold/10" : "border-border")}>
          <input type="radio" name="wrapped-track" checked={current === NO_MUSIC} onChange={() => onChoose(NO_MUSIC)} />
          {t("No music")}
        </label>
      </div>
    </Card>
  );
}

function MediaLine({ media }: { media: WrappedMedia["media"] }) {
  const t = useT();
  const v = media.video;
  if (!v) return null;
  return (
    <p className="mt-3 text-sm">
      {v.status === "done" && v.url ? (
        <a className="underline" href={v.url} target="_blank" rel="noreferrer">{t("Your video is ready")}</a>
      ) : v.status === "failed" ? (
        t("The last video could not be made. Save again to retry.")
      ) : mediaPending(media) ? (
        t("Your video is being made. This page shows it when it's ready.")
      ) : null}
    </p>
  );
}
