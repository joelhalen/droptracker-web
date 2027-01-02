package se.sandr.killcam;

import com.google.gson.*;
import java.io.*;
import java.util.*;
import java.util.zip.*;

/**
 * The game's popup at the top of the screen: new collection log slots and finished combat tasks.
 *
 * <p>The plugin withholds its words, as it does for every panel not known to be safe. This one only ever holds the game's
 * own ("Collection Log", "New item:", "Combat Task Completed!", "Task Completed:"), so here they are always shown. And
 * plugins that draw a popup of their own hide the game's, which leaves a recording without either: then the game's is
 * put back. A recording that has the panel and its words is left as it is.
 *
 * <p>Runs in front of the converter: same arguments as {@link LabBake}.
 */
public final class ClipPopup {
  /** The parts of a recording that matter here. */
  static final class Recording { int pressed; int[][] rows, parts; String[] texts; Map<Integer, String> own; List<List<Object>> moments; }

  public static void main(String[] args) throws Exception {
    File fixed = null;
    try {
      StringBuilder text = new StringBuilder();
      try (Reader in = new InputStreamReader(new GZIPInputStream(new FileInputStream(args[2])), "UTF-8")) {
        char[] some = new char[1 << 16];
        // The converter refuses more than this by itself.
        for (int n; text.length() < 40_000_000 && (n = in.read(some)) > 0;) text.append(some, 0, n);
      }
      Gson gson = new GsonBuilder().disableHtmlEscaping().create();
      JsonObject all = gson.fromJson(text.toString(), JsonObject.class);
      Recording f = gson.fromJson(all, Recording.class);
      if (f.rows != null && f.parts != null && f.texts != null && f.parts.length == f.texts.length) {
        reveal(f.parts, f.texts, f.own);
        restore(f);
        all.add("rows", gson.toJsonTree(f.rows)); all.add("parts", gson.toJsonTree(f.parts)); all.add("texts", gson.toJsonTree(f.texts));
        fixed = new File(args[2] + ".popup.gz");
        try (Writer out = new OutputStreamWriter(new GZIPOutputStream(new FileOutputStream(fixed)), "UTF-8")) { gson.toJson(all, out); }
      }
    } catch (RuntimeException | IOException e) {
      // A popup is not worth a clip: the converter gets the recording as it came, and says what is wrong with it.
      System.out.println("popup not restored: " + e.getClass().getSimpleName());
      fixed = null;
    }
    String[] to = args.clone();
    if (fixed != null) to[2] = fixed.getPath();
    LabBake.main(to);
  }

  private static final int SCREEN = 14, VIEW = 10, PART = 24, ORANGE = 0xff981f;
  /** Width of the panel and its full height; how far it opens in a second; when it starts, before the moment; how long it is there. */
  private static final int WIDE = 178, TALL = 100, SPEED = 200, EARLY = 490, LAST = 5220, LEAST = 16;

  /** Whether this is a line of the popup: no other panel has text of this width in a frame of this width. */
  private static boolean words(int[] v) {
    return v.length >= 20 && v[0] == 4 && v[3] == 152 && v[7] - v[5] == 162 && v[1] == v[5] + 5 && (v[16] == 494 || v[16] == 496) && v[17] == 1;
  }

  static void reveal(int[][] parts, String[] texts, Map<Integer, String> own) {
    if (own != null) own.forEach((i, said) -> { if (i >= 0 && i < texts.length && i < parts.length && words(parts[i])) texts[i] = said; });
  }

  private final List<int[]> parts;
  private final List<String> texts;
  private final Map<List<Integer>, Integer> made = new HashMap<>();
  private final List<Show> shows = new ArrayList<>();
  private record Show(int from, String item) {
    /** How far it is open at a moment, in pixels; 0 when it is not there. */
    int height(int time) {
      int t = time - from;
      if (t < 0 || t >= LAST) return 0;
      int h = Math.min(TALL, Math.min(t, LAST - t) * SPEED / 1000) & ~1;
      return h < LEAST ? 0 : h;
    }
  }

  private ClipPopup(int[][] parts, String[] texts) { this.parts = new ArrayList<>(Arrays.asList(parts)); this.texts = new ArrayList<>(Arrays.asList(texts)); }

  /** moments: rows of kind, title, guid and milliseconds from pressed. Changes f where a popup was missing. */
  static void restore(Recording f) {
    if (f.moments == null || f.parts == null || f.texts == null || f.parts.length != f.texts.length) return;
    ClipPopup p = new ClipPopup(f.parts, f.texts);
    int free = Integer.MIN_VALUE;
    for (List<Object> m : f.moments) {
      if (m.size() < 4 || !"COLLECTION_LOG".equals(m.get(0)) || !(m.get(1) instanceof String) || !(m.get(3) instanceof Number)) continue;
      String item = ((String) m.get(1)).replaceFirst("^Collection Log: ", "").replaceAll("[<>]", "").trim();
      if (item.isEmpty() || item.length() > 80 || p.has(item)) continue;
      // Several at once come one after another, as in the game.
      int from = Math.max(free, f.pressed + ((Number) m.get(3)).intValue() - EARLY);
      p.shows.add(new Show(from, item));
      free = from + LAST;
    }
    if (p.shows.isEmpty()) return;
    f.rows = p.rows(f.rows);
    f.parts = p.parts.toArray(new int[0][]);
    f.texts = p.texts.toArray(new String[0]);
  }

  private boolean has(String item) {
    for (int i = 0; i < texts.size(); i++)
      if (texts.get(i) != null && words(parts.get(i)) && texts.get(i).replaceAll("<[^>]*>", "").endsWith(item)) return true;
    return false;
  }

  /** The recording's rows, with the popup in every list of what is on screen. */
  private int[][] rows(int[][] rows) {
    TreeSet<Integer> steps = new TreeSet<>();
    for (Show s : shows) for (int t = 0; t <= LAST; t += t < 520 || t >= LAST - 520 ? 20 : LAST - 1040) steps.add(s.from + Math.min(t, LAST));
    List<int[]> out = new ArrayList<>();
    int[] base = null, sent = {}, view = null;
    for (int[] r : rows) {
      while (base != null && !steps.isEmpty() && steps.first() < r[1]) sent = show(out, steps.pollFirst(), base, sent, view);
      if (r[0] == VIEW && r.length > 17) view = r;
      if (r[0] != SCREEN) { out.add(r); continue; }
      int[] was = base == null ? new int[0] : base;
      int head = Math.min(r[2], was.length), tail = Math.min(r[3], was.length), n = r.length - 4;
      base = new int[head + n + tail];
      System.arraycopy(was, 0, base, 0, head);
      System.arraycopy(r, 4, base, head, n);
      System.arraycopy(was, was.length - tail, base, head + n, tail);
      sent = show(out, r[1], base, sent, view);
    }
    while (base != null && !steps.isEmpty() && steps.first() <= rows[rows.length - 1][1]) sent = show(out, steps.pollFirst(), base, sent, view);
    return out.toArray(new int[0][]);
  }

  private int[] show(List<int[]> out, int time, int[] base, int[] sent, int[] view) {
    int[] now = base;
    for (Show s : shows) {
      int h = s.height(time);
      // An empty list is the bank PIN: nothing may be shown over it.
      if (h == 0 || base.length == 0 || view == null) continue;
      int[] mine = panel(view[14] + view[16] / 2, view[15] + 60 - h / 2, h, s.item);
      // Under an open menu and the words of the mouse's action, over the rest.
      int at = base.length;
      while (at > 0 && parts.get(base[at - 1])[0] >= 20) at--;
      now = new int[base.length + mine.length];
      System.arraycopy(base, 0, now, 0, at);
      System.arraycopy(mine, 0, now, at, mine.length);
      System.arraycopy(base, at, now, at + mine.length, base.length - at);
    }
    if (Arrays.equals(now, sent) && !out.isEmpty()) return sent;
    int max = Math.min(sent.length, now.length), head = 0, tail = 0;
    while (head < max && sent[head] == now[head]) head++;
    while (tail < max - head && sent[sent.length - 1 - tail] == now[now.length - 1 - tail]) tail++;
    int[] r = new int[4 + now.length - head - tail];
    r[0] = SCREEN; r[1] = time; r[2] = head; r[3] = tail;
    System.arraycopy(now, head, r, 4, now.length - head - tail);
    out.add(r);
    return now;
  }

  /** The panel's pieces as the game has them, open to this height. x is its middle, y its top. */
  private int[] panel(int x, int y, int h, String item) {
    int l = x - WIDE / 2, body = h - 36;
    int[] all = {l, y, x + WIDE / 2, y + h}, top = {l + 8, y + 8, l + 170, Math.min(y + 28, y + h)}, low = {l + 8, y + 28, l + 170, y + 28 + body};
    List<Integer> ids = new ArrayList<>();
    ids.add(part(5, l, y, WIDE, h, all, 897, 0, 0, null));
    ids.add(part(4, l + 13, y + 8, 152, 20, top, 496, ORANGE, 4, "Collection Log"));
    ids.add(part(3, l + 8, y + 8, 162, 20, top, -1, 0x0e0e0c, 0, null));
    ids.add(part(3, l + 9, y + 9, 160, 18, top, -1, 0x474745, 0, null));
    if (body > 2) {
      ids.add(part(4, l + 13, y + 28, 152, body, low, 494, ORANGE, 4, "New item:<br><br><col=ffffff>" + item + "</col>"));
      ids.add(part(3, l + 8, y + 28, 162, body, low, -1, 0x0e0e0c, 0, null));
      ids.add(part(3, l + 9, y + 29, 160, body - 2, low, -1, 0x474745, 0, null));
    }
    int[][] frame = {{824, l, y, 32, 32}, {825, l + 146, y, 32, 32}, {826, l, y + h - 32, 32, 32}, {827, l + 146, y + h - 32, 32, 32}, {820, l + 32, y - 13, 114, 32}, {822, l + 32, y + h - 20, 114, 32},
        {821, l - 13, y + 32, 32, h - 64}, {823, l + 158, y + 32, 32, h - 64}};
    for (int[] s : frame) if (s[4] > 0) ids.add(part(5, s[1], s[2], s[3], s[4], all, s[0], 0, 2, null));
    return ids.stream().mapToInt(i -> i).toArray();
  }

  /** face: a picture's number or a text's font. */
  private int part(int type, int x, int y, int w, int h, int[] clip, int face, int colour, int flags, String said) {
    int[] v = new int[PART];
    v[0] = type; v[1] = x; v[2] = y; v[3] = w; v[4] = h;
    System.arraycopy(clip, 0, v, 5, 4);
    v[9] = type == 5 ? face : -1; v[10] = -1; v[12] = 2; v[13] = colour; v[15] = flags; v[16] = type == 4 ? face : -1;
    if (type == 4) { v[17] = v[18] = 1; v[19] = face == 494 ? 12 : 0; }
    v[22] = 1; v[23] = -1;
    List<Integer> key = new ArrayList<>();
    for (int i : v) key.add(i);
    key.add(said == null ? 0 : said.hashCode());
    return made.computeIfAbsent(key, k -> { parts.add(v); texts.add(said == null ? "" : said); return parts.size() - 1; });
  }
}
