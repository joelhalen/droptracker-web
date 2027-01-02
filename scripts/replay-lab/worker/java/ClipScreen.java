package se.sandr.killcam;

import java.awt.*;
import java.awt.geom.*;
import java.awt.image.BufferedImage;
import java.awt.image.DataBufferInt;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.List;
import java.util.regex.*;

/**
 * Everything over the 3D picture: markers, speech, the game's interface, clicks, pointer and keys.
 *
 * <p>This is the page's drawing (scripts/replay-lab/page/index.html, from readPlayer to overlay) in Java, function by
 * function and under the same names, for videos made without a browser. Change both together.
 */
final class ClipScreen {
  private static final int ITEM_MARK = 1 << 26, DOT = 1 << 25;
  private static final Map<String, String> WORD = Map.of("lt", "<", "gt", ">", "nbsp", " ", "br", "\n");
  private static final Map<String, String> HIGHLIGHTS = Map.of("red", "ef1020", "ora", "ef6b15", "pur", "a53fff", "mag", "e040c0", "gre", "20c040", "blu", "4080ff", "yel", "f0d020");
  private static final String[] KEYS = {"←", "→", "↑", "↓", "Shift", "Ctrl", "Alt", "Esc", "F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12"};
  private static final Pattern BIT = Pattern.compile("<[^<>]*>|[\\s\\S]"), TAG = Pattern.compile("^<([^=]*)=?(.*)>$"), NAMED = Pattern.compile("@mes_hl_([a-z]+)@", Pattern.CASE_INSENSITIVE);

  /** A picture being painted, not premultiplied, as the page's image32. */
  private static final class Sheet {
    final int w, h; final int[] px;
    Sheet(int w, int h) { this.w = w; this.h = h; px = new int[w * h]; }
    BufferedImage image() {
      BufferedImage b = new BufferedImage(Math.max(1, w), Math.max(1, h), BufferedImage.TYPE_INT_ARGB_PRE);
      int[] to = ((DataBufferInt) b.getRaster().getDataBuffer()).getData();
      for (int i = 0; i < px.length; i++) {
        int p = px[i], a = p >>> 24;
        to[i] = a == 255 ? p : a == 0 ? 0 : a << 24 | ((p >> 16 & 255) * a + 127) / 255 << 16 | ((p >> 8 & 255) * a + 127) / 255 << 8 | ((p & 255) * a + 127) / 255;
      }
      return b;
    }
  }
  private static final class Sprite { int w, h, x, y, fw, fh; int[] px; BufferedImage c; }
  private static final class Glyph { int advance, w, h, x, y; int[] px; }
  private static final class Font_ { int ascent, up, down; Glyph[] glyphs; }
  private static final class Run { Glyph g; int w, ink, shade; Sprite mark; }
  private static final class Line { final ArrayList<Run> runs = new ArrayList<>(); int width; }
  private static final class Layer { int[] live; String words; int[] ids; BufferedImage c; int x, y; BufferedImage ready; int readyX, readyY; double readyK; Glide glide; int top, bottom; }
  private record Cross(BufferedImage c, int x, int y) {}
  private record Shape_(int kind, int color, int fill, double wide, String text, int part, int[] at) {}

  private final List<Cross> crosses = new ArrayList<>();
  private final int[] clicks, says, icons, holds, parts, screens, dots;
  private final String[] texts, labels;
  private final Map<Integer, Sprite> sprites = new HashMap<>();
  private final Map<Integer, BufferedImage> maps = new HashMap<>();
  private final Map<Integer, Font_> fonts = new HashMap<>();
  private final int markFont;
  private final boolean own, marked;
  private final BufferedImage arrow;
  private List<int[]> changes = new ArrayList<>();
  private int[] listed = {};
  private int shown = -1;
  private List<Layer> layers = new ArrayList<>();
  private int layersW = -1, layersH;
  private final Map<Integer, List<int[]>> spans = new HashMap<>(); // Of a part: from and up to which change it glides, and as which.
  private final List<Glide> glides = new ArrayList<>();
  private final Map<String, BufferedImage> words = new HashMap<>(), speech = new HashMap<>();
  private List<Shape_> shapes = List.of();
  private double time;

  ClipScreen() throws Exception {
    own = BrowserViewer.own(true);
    marked = BrowserViewer.marks(true);
    clicks = BrowserViewer.clicks();
    int[] flat = BrowserViewer.crosses();
    for (int i = 0; i < flat.length;) {
      int w = flat[i], h = flat[i + 1], x = flat[i + 2], y = flat[i + 3];
      i += 4;
      Sheet s = new Sheet(w, h);
      for (int j = 0; j < w * h; j++) s.px[j] = (flat[i + j] & 0xffffff) != 0 ? 0xff000000 | flat[i + j] & 0xffffff : 0;
      crosses.add(new Cross(w > 0 && h > 0 ? s.image() : null, x, y));
      i += w * h;
    }
    parts = BrowserViewer.table(20, 0);
    byte[] said = BrowserViewer.texts();
    String[] all = said.length == 0 ? new String[0] : new com.google.gson.Gson().fromJson(new String(said, StandardCharsets.UTF_8), String[].class);
    for (int i = 0; i < all.length; i++) if (all[i] != null && all[i].indexOf('@') >= 0)
      all[i] = NAMED.matcher(all[i]).replaceAll(m -> { String c = HIGHLIGHTS.get(m.group(1).toLowerCase(Locale.ROOT)); return c == null ? "" : "<col=" + c + ">"; });
    texts = all;
    screens = BrowserViewer.table(22, 0);
    for (int i = 0; i < screens.length; i += 4 + screens[i + 3]) changes.add(Arrays.copyOfRange(screens, i, i + 4 + screens[i + 3]));
    follow();
    dots = BrowserViewer.table(18, 0);
    says = BrowserViewer.table(23, 0);
    holds = BrowserViewer.table(34, 0);
    icons = BrowserViewer.table(13, 0);
    int[] f = BrowserViewer.table(31, 0);
    List<String> names = new ArrayList<>();
    for (int i = 0; i < f.length; i += 1 + f[i]) { StringBuilder b = new StringBuilder(); for (int j = 1; j <= f[i]; j++) b.append((char) f[i + j]); names.add(b.toString()); }
    labels = names.toArray(new String[0]);
    f = BrowserViewer.table(30, 0);
    markFont = f.length > 0 && f[0] != 0 ? f[0] : 494;
    for (int n = 0; (f = BrowserViewer.table(17, n)).length > 0; n++) {
      Sprite s = new Sprite();
      s.w = f[1]; s.h = f[2]; s.x = f[3]; s.y = f[4]; s.fw = f[5]; s.fh = f[6]; s.px = Arrays.copyOfRange(f, 7, f.length);
      sprites.put(f[0], s);
    }
    for (int n = 0; (f = BrowserViewer.table(12, n)).length > 0; n++) {
      BufferedImage b = new BufferedImage(f[1], f[1], BufferedImage.TYPE_INT_RGB);
      b.setRGB(0, 0, f[1], f[1], f, 2, f[1]);
      maps.put(f[0], b);
    }
    for (int n = 0; (f = BrowserViewer.table(19, n)).length > 0; n++) {
      Font_ font = new Font_();
      font.ascent = f[1];
      font.glyphs = new Glyph[f[2]];
      int i = 3, top = 0, bottom = 0;
      for (int k = 0; k < f[2]; k++) {
        Glyph g = font.glyphs[k] = new Glyph();
        g.advance = f[i]; g.w = f[i + 1]; g.h = f[i + 2]; g.x = f[i + 3]; g.y = f[i + 4];
        i += 5;
        g.px = Arrays.copyOfRange(f, i, i += g.w * g.h);
        if (g.h != 0) { top = Math.min(top, g.y); bottom = Math.max(bottom, g.y + g.h); }
      }
      font.up = font.ascent - top;
      font.down = bottom - font.ascent;
      fonts.put(f[0], font);
    }
    arrow = javax.imageio.ImageIO.read(new ByteArrayInputStream(Base64.getDecoder().decode(ClipArrow.PNG)));
  }

  /** While the next area loaded, the game stood still. */
  double held(double time) {
    for (int i = 0; i + 1 < holds.length; i += 2) if (time >= holds[i] && time < holds[i + 1]) time = holds[i];
    return time;
  }

  /** The player's game window, and in it the 3D picture: w, h, x, y, w, h. */
  int[] window(double time) {
    int[] s = own ? BrowserViewer.screen((int) time) : new int[0];
    int w = s.length > 0 && s[0] != 0 ? s[0] : BrowserViewer.width(), h = s.length > 1 && s[1] != 0 ? s[1] : BrowserViewer.height();
    return own && s.length > 4 && s[4] != 0 ? new int[] {w, h, s[2], s[3], s[4], s[5]} : new int[] {w, h, 0, 0, w, h};
  }

  private static void put(Sheet to, int x, int y, int l, int t, int r, int b, int color, double a) {
    if (x < l || y < t || x >= r || y >= b || a <= 0) return;
    int i = y * to.w + x, old = to.px[i], under = old >>> 24;
    color &= 0xffffff;
    if (a >= 255 || under == 0) { to.px[i] = (int) Math.min(255, a) << 24 | color; return; }
    double rest = under * (255 - a) / 255, all = a + rest;
    to.px[i] = (int) all << 24 | (int) (((color >> 16) * a + (old >> 16 & 255) * rest) / all) << 16
        | (int) (((color >> 8 & 255) * a + (old >> 8 & 255) * rest) / all) << 8 | (int) (((color & 255) * a + (old & 255) * rest) / all);
  }
  private static void fill(Sheet to, int x, int y, int w, int h, int[] c, int color, double a) {
    int l = Math.max(x, c[0]), t = Math.max(y, c[1]), r = Math.min(x + w, c[2]), b = Math.min(y + h, c[3]);
    for (int j = t; j < b; j++) for (int i = l; i < r; i++) put(to, i, j, c[0], c[1], c[2], c[3], color, a);
  }
  private static void frame(Sheet to, int x, int y, int w, int h, int[] clip, int color, double a) {
    fill(to, x, y, w, 1, clip, color, a); fill(to, x, y + h - 1, w, 1, clip, color, a);
    fill(to, x, y + 1, 1, h - 2, clip, color, a); fill(to, x + w - 1, y + 1, 1, h - 2, clip, color, a);
  }
  /** A sprite's box is its full size; the pixels sit somewhere inside. */
  private static void stamp(Sheet to, Sprite s, int x, int y, int w, int h, int[] c, double a, int flags) {
    double kx = w / (double) s.fw, ky = h / (double) s.fh;
    boolean plain = w == s.fw && h == s.fh;
    int sx = (flags & 8) != 0 ? s.fw - s.x - s.w : s.x, sy = (flags & 16) != 0 ? s.fh - s.y - s.h : s.y;
    int l = x + (int) (sx * kx), t = y + (int) (sy * ky), W = plain ? s.w : (int) Math.ceil(s.w * kx), H = plain ? s.h : (int) Math.ceil(s.h * ky);
    for (int j = Math.max(0, c[1] - t); j < Math.min(H, c[3] - t); j++) for (int i = Math.max(0, c[0] - l); i < Math.min(W, c[2] - l); i++) {
      int u = plain ? i : Math.min(s.w - 1, (int) (i / kx)), v = plain ? j : Math.min(s.h - 1, (int) (j / ky));
      if ((flags & 8) != 0) u = s.w - 1 - u;
      if ((flags & 16) != 0) v = s.h - 1 - v;
      int p = s.px[v * s.w + u];
      if (p != 0) put(to, l + i, t + j, c[0], c[1], c[2], c[3], p, (p >>> 24 != 0 ? p >>> 24 : 255) * a / 255);
    }
  }

  private static int hex(String s) {
    int n = 0;
    for (int i = s.startsWith("0x") || s.startsWith("0X") ? 2 : 0, d; i < s.length() && (d = Character.digit(s.charAt(i), 16)) >= 0; i++) n = n << 4 | d;
    return n;
  }

  /** Splits text with the game's tags into lines of glyphs. */
  private final class Setter {
    final ArrayList<Line> lines = new ArrayList<>(List.of(new Line()));
    final int wide;
    int ink, shade, width, gap = -1, gapWidth;
    Setter(int wide, int ink, int shade) { this.wide = wide; this.ink = ink; this.shade = shade; }
    Line last() { return lines.get(lines.size() - 1); }
    void add(Glyph g, int w, Sprite mark) {
      Line line = last();
      if (wide != 0 && width + w > wide && gap >= 0) {
        Line rest = new Line();
        List<Run> tail = line.runs.subList(gap + 1, line.runs.size());
        rest.runs.addAll(tail);
        tail.clear();
        line.runs.remove(line.runs.size() - 1);
        line.width = gapWidth;
        lines.add(rest);
        width = 0;
        for (Run r : rest.runs) width += r.w;
        gap = -1;
      }
      Run r = new Run();
      r.g = g; r.w = w; r.ink = ink; r.shade = shade; r.mark = mark;
      last().runs.add(r);
      width += w;
      last().width = width;
    }
  }
  private List<Line> lay(String text, Font_ font, int wide, int color, int shadow) {
    Setter s = new Setter(wide, color, shadow);
    Matcher bits = BIT.matcher(text.replace("…", "..."));
    while (bits.find()) {
      String c = bits.group();
      if (c.length() > 1) {
        Matcher m = TAG.matcher(c);
        if (!m.matches()) continue;
        String tag = m.group(1), value = m.group(2);
        if (tag.equals("col")) s.ink = hex(value);
        else if (tag.equals("/col")) s.ink = color;
        else if (tag.equals("shad")) s.shade = value.isEmpty() ? 0 : hex(value);
        else if (tag.equals("/shad")) s.shade = shadow;
        else if (tag.equals("img") && value.matches("\\d{1,8}")) { Sprite mark = sprites.get(ITEM_MARK + Integer.parseInt(value)); if (mark != null) s.add(null, mark.fw, mark); }
        if ((c = WORD.get(tag)) == null) continue;
      }
      if (c.equals("\n")) { s.lines.add(new Line()); s.width = 0; s.gap = -1; continue; }
      int n = c.charAt(0);
      n = n == 160 ? 32 : n > 255 ? 63 : n;
      if (n >= font.glyphs.length) continue;
      Glyph g = font.glyphs[n];
      s.add(g, g.advance, null);
      if (c.equals(" ")) { s.gap = s.last().runs.size() - 1; s.gapWidth = s.width - g.advance; }
    }
    return s.lines;
  }
  /** One line, its baseline at y. */
  private static void write(Sheet to, Line line, Font_ font, int x, int y, int[] c, double a) {
    int start = x;
    for (Run r : line.runs) {
      Glyph g = r.g;
      if (r.mark != null) stamp(to, r.mark, x, y - font.ascent + (font.ascent - r.mark.fh >> 1), r.mark.fw, r.mark.fh, c, a, 0);
      else if (r.shade >= 0) for (int i = 0; i < g.px.length; i++) if (g.px[i] != 0) put(to, x + g.x + i % g.w + 1, y - font.ascent + g.y + i / g.w + 1, c[0], c[1], c[2], c[3], r.shade, a);
      x += r.w;
    }
    x = start;
    for (Run r : line.runs) {
      Glyph g = r.g;
      if (g != null) for (int i = 0; i < g.px.length; i++) if (g.px[i] != 0) put(to, x + g.x + i % g.w, y - font.ascent + g.y + i / g.w, c[0], c[1], c[2], c[3], r.ink, a);
      x += r.w;
    }
  }

  private void paint(Sheet to, int[] v, String said) {
    int type = v[0], x = v[1], y = v[2], w = v[3], h = v[4], flags = v[15], a = 255 - (v[14] & 255);
    int[] clip = {Math.max(0, v[5]), Math.max(0, v[6]), Math.min(to.w, v[7]), Math.min(to.h, v[8])};
    if (type == 3) { if ((flags & 1) != 0) fill(to, x, y, w, h, clip, v[13], a); else frame(to, x, y, w, h, clip, v[13], a); }
    else if (type == 9) {
      int n = Math.max(Math.max(Math.abs(w), Math.abs(h)), 1), thick = Math.max(1, v[19]);
      for (int i = 0; i <= n; i++) fill(to, (int) Math.round(x + w * (double) i / n), (int) Math.round(y + h * (double) i / n), w > h ? 1 : thick, w > h ? thick : 1, clip, v[13], a);
    } else if (type == 5) {
      Sprite s = sprites.get(v[9]);
      if (s != null && s.w != 0) {
        if ((flags & 2) != 0 && s.fw > 0 && s.fh > 0) {
          int[] in = {clip[0], clip[1], Math.min(clip[2], x + w), Math.min(clip[3], y + h)};
          for (int j = y; j < y + h; j += s.fh) for (int i = x; i < x + w; i += s.fw) stamp(to, s, i, j, s.fw, s.fh, in, a, flags);
        } else stamp(to, s, x, y, w, h, clip, a, flags);
      }
      Font_ font = fonts.get(494);
      if (v[10] >= 0 && v[12] == 1 && font != null) {
        int n = v[11];
        String t = n < 100_000 ? "" + n : n < 10_000_000 ? n / 1000 + "K" : n / 1_000_000 + "M";
        write(to, lay(t, font, 0, n < 100_000 ? 0xffff00 : n < 10_000_000 ? 0xffffff : 0x00ff80, 0).get(0), font, x, y + 9, clip, a);
      }
    } else if (type == 4 && said != null && !said.isEmpty()) {
      // Without a font the game draws nothing: these are timers it has not placed yet. (The page does show them.)
      Font_ font = v[16] < 0 ? null : fonts.getOrDefault(v[16], fonts.get(495));
      if (font == null) return;
      int step = v[19] != 0 ? v[19] : font.ascent, tall = font.up + font.down;
      boolean one = h < step + tall && h < step * 2;
      List<Line> lines = lay(said, font, one ? 0 : w, v[13], (flags & 4) != 0 ? 0 : -1);
      int spare = h - tall - step * (lines.size() - 1), top = y + font.up + (v[18] == 1 ? spare / 2 : v[18] == 2 ? spare : 0);
      for (Line line : lines) {
        int over = w - line.width;
        write(to, line, font, x + (v[17] == 1 ? over / 2 : v[17] == 2 ? over : 0), top, clip, a);
        top += step;
      }
    } else if (type == 21 && said != null && !said.isEmpty() && fonts.containsKey(496))
      write(to, lay(said, fonts.get(496), 0, 0xffffff, 0).get(0), fonts.get(496), v[1] + 4, v[2] + 15, clip, 255);
  }

  /**
   * A part that moves steadily, like an XP drop. The recorder looks at the interface about eight times a second, the
   * game moves it fifty times: its place in between comes from where it was seen.
   */
  private static final class Glide {
    final List<int[]> seen = new ArrayList<>(); // time, y, part, change
    int gone = Integer.MAX_VALUE; // The change that took the last one away.
    boolean stays; double a, b; boolean line;
    int[] last() { return seen.get(seen.size() - 1); }
    double speed() { int n = seen.size(); return n < 2 ? 0 : (last()[1] - seen.get(0)[1]) / (double) (last()[0] - seen.get(0)[0]); }
    /** One line through all of it where that fits: places are whole pixels, which would make the speed tremble. */
    void fit() {
      double n = seen.size(), t = 0, y = 0, tt = 0, ty = 0;
      int from = seen.get(0)[0];
      for (int[] p : seen) { double x = p[0] - from; t += x; y += p[1]; tt += x * x; ty += x * p[1]; }
      b = (n * ty - t * y) / (n * tt - t * t); a = (y - b * t) / n - b * from;
      line = true;
      for (int[] p : seen) line &= Math.abs(a + b * p[0] - p[1]) <= 2;
    }
    double at(double time) {
      if (stays && time >= last()[0]) return last()[1];
      if (line) return a + b * time;
      int i = 1;
      while (i < seen.size() - 1 && seen.get(i)[0] < time) i++;
      int[] p = seen.get(i - 1), q = seen.get(i);
      return p[1] + (q[1] - p[1]) * (time - p[0]) / (q[0] - p[0]);
    }
  }
  /** The same words or picture in the same column. */
  private boolean alike(int p, int q) {
    for (int i = 0; i < 24; i++) if (i != 2 && parts[p * 24 + i] != parts[q * 24 + i]) return false;
    return Objects.equals(p < texts.length ? texts[p] : null, q < texts.length ? texts[q] : null);
  }
  /** Finds what glides. Only what was seen moving the same way three times does: a chat line that jumps up still jumps. */
  private void follow() {
    int[] list = {};
    Map<Integer, Glide> there = new HashMap<>();
    List<Glide> all = new ArrayList<>();
    for (int c = 0; c < changes.size(); c++) {
      int[] s = changes.get(c);
      int head = Math.min(s[1], list.length), tail = Math.min(s[2], list.length), n = s[3];
      int[] next = new int[head + n + tail];
      System.arraycopy(list, 0, next, 0, head); System.arraycopy(s, 4, next, head, n); System.arraycopy(list, list.length - tail, next, head + n, tail);
      Set<Integer> gone = new LinkedHashSet<>(), come = new LinkedHashSet<>();
      for (int i = head; i < list.length - tail; i++) gone.add(list[i]);
      for (int i = head; i < head + n; i++) if (!gone.remove(next[i])) come.add(next[i]);
      Map<Integer, Glide> was = new HashMap<>();
      for (int p : gone) { Glide g = there.remove(p); if (g != null) was.put(p, g); }
      for (int q : come) {
        if (q < 0 || (q + 1) * 24 > parts.length || parts[q * 24] != 4 && parts[q * 24] != 5 || parts[q * 24 + 4] > 60) continue;
        int y = parts[q * 24 + 2], from = -1;
        double best = Double.MAX_VALUE;
        for (var e : was.entrySet()) {
          Glide g = e.getValue();
          int[] l = g.last();
          int time = s[0] - l[0], way = y - l[1];
          if (time <= 0 || time > 400 || way == 0 || Math.abs(way) > 40 || !alike(e.getKey(), q)) continue;
          double off = Math.abs(way - g.speed() * time);
          if (g.seen.size() > 1 && (g.speed() * way < 0 || off > Math.max(4, Math.abs(g.speed() * time) / 2))) continue;
          if (off < best) { best = off; from = e.getKey(); }
        }
        Glide g = from < 0 ? new Glide() : was.remove(from);
        if (from < 0) all.add(g);
        g.seen.add(new int[] {s[0], y, q, c});
        there.put(q, g);
      }
      for (Glide g : was.values()) { g.gone = c; g.stays = s[0] - g.last()[0] > 400; }
      list = next;
    }
    for (Glide g : there.values()) g.stays = true;
    for (Glide g : all) {
      if (g.seen.size() < 3) continue;
      g.fit();
      for (int i = 0; i < g.seen.size(); i++) spans.computeIfAbsent(g.seen.get(i)[2], k -> new ArrayList<>()).add(new int[] {g.seen.get(i)[3], i + 1 < g.seen.size() ? g.seen.get(i + 1)[3] : g.gone, glides.size()});
      glides.add(g);
    }
  }
  private Glide gliding(int id) {
    for (int[] s : spans.getOrDefault(id, List.of())) if (s[0] <= shown && shown < s[1]) return glides.get(s[2]);
    return null;
  }
  private static final int ROOM = 10; // Letters may hang out of their box.

  /** Brings the list of parts on screen to a moment. Returns whether it changed. */
  private boolean listAt(double now) {
    if (shown >= 0 && changes.get(shown)[0] > now) { shown = -1; listed = new int[0]; }
    boolean moved = false;
    while (shown + 1 < changes.size() && (changes.get(shown + 1)[0] <= now || shown < 0)) {
      int[] s = changes.get(++shown);
      int head = Math.min(s[1], listed.length), tail = Math.min(s[2], listed.length), n = s[3];
      int[] next = new int[head + n + tail];
      System.arraycopy(listed, 0, next, 0, head);
      System.arraycopy(s, 4, next, head, n);
      System.arraycopy(listed, listed.length - tail, next, head + n, tail);
      listed = next;
      moved = true;
    }
    return moved;
  }

  private void close(List<Layer> next, int[] ids, int n) {
    if (n == 0) return;
    Layer l = new Layer();
    l.ids = Arrays.copyOf(ids, n);
    next.add(l);
  }

  /** Repaints only the layers that changed. What moves with the camera sits between them. */
  private void interface_(double now, int w, int h, int[] port) {
    boolean same = layersW == w && layersH == h;
    if (!listAt(now) && !layers.isEmpty() && same) return;
    List<Layer> next = new ArrayList<>();
    int[] run = new int[listed.length];
    int n = 0;
    for (int id : listed) {
      int at = id * 24;
      if (id < 0 || at + 24 > parts.length) continue;
      if (parts[at + 21] == 1338 || parts[at + 21] == 1339 || parts[at] == 20) {
        close(next, run, n);
        n = 0;
        Layer live = new Layer();
        live.live = Arrays.copyOfRange(parts, at, at + 24);
        live.words = id < texts.length ? texts[id] : null;
        next.add(live);
        continue;
      }
      Glide glide = gliding(id);
      if (glide == null) { run[n++] = id; continue; }
      close(next, run, n);
      n = 0;
      Layer moving = null;
      if (same) for (Layer old : layers) if (old.glide == glide) moving = old;
      if (moving == null) {
        int[] v = Arrays.copyOfRange(parts, at, at + 24);
        int l = Math.max(0, v[5]), r = Math.min(w, v[7]);
        if (r <= l) continue;
        moving = new Layer();
        moving.glide = glide; moving.x = l; moving.top = Math.max(0, v[6]); moving.bottom = Math.min(h, v[8]);
        Sheet to = new Sheet(r - l, v[4] + 2 * ROOM);
        v[1] -= l; v[2] = ROOM; v[5] = v[6] = 0; v[7] = to.w; v[8] = to.h;
        paint(to, v, id < texts.length ? texts[id] : null);
        moving.c = to.image();
      }
      next.add(moving);
    }
    close(next, run, n);
    for (int i = 0; i < next.size(); i++) {
      Layer layer = next.get(i);
      if (layer.live != null || layer.glide != null) continue;
      boolean kept = false;
      if (same) for (Layer old : layers) if (old.ids != null && Arrays.equals(old.ids, layer.ids)) { next.set(i, old); kept = true; break; }
      if (kept) continue;
      int l = w, t = h, r = 0, b = 0;
      List<int[]> mine = new ArrayList<>();
      for (int id : layer.ids) {
        int[] v = Arrays.copyOfRange(parts, id * 24, id * 24 + 24);
        if (v[0] == 21) { v[1] = port[0]; v[2] = port[1]; v[5] = v[6] = 0; v[7] = w; v[8] = h; v[3] = w - port[0]; v[4] = 20; }
        mine.add(v);
        boolean loose = v[0] == 4 || v[0] == 9;
        l = Math.min(l, loose ? v[5] : Math.max(v[1], v[5])); t = Math.min(t, loose ? v[6] : Math.max(v[2], v[6]));
        r = Math.max(r, loose ? v[7] : Math.min(v[1] + v[3], v[7])); b = Math.max(b, loose ? v[8] : Math.min(v[2] + v[4], v[8]));
      }
      l = Math.max(0, l); t = Math.max(0, t); r = Math.min(w, r); b = Math.min(h, b);
      if (r <= l || b <= t) continue;
      Sheet to = new Sheet(r - l, b - t);
      for (int k = 0; k < mine.size(); k++) {
        int[] v = mine.get(k);
        v[1] -= l; v[2] -= t; v[5] -= l; v[7] -= l; v[6] -= t; v[8] -= t;
        paint(to, v, layer.ids[k] < texts.length ? texts[layer.ids[k]] : null);
      }
      layer.c = to.image(); layer.x = l; layer.y = t;
    }
    layers = next; layersW = w; layersH = h;
  }

  private BufferedImage picture(Sprite s) {
    if (s != null && s.c == null && s.w > 0 && s.h > 0) {
      Sheet d = new Sheet(s.w, s.h);
      for (int i = 0; i < d.px.length && i < s.px.length; i++) { int p = s.px[i]; if (p != 0) d.px[i] = (p >>> 24 != 0 ? p >>> 24 : 255) << 24 | p & 0xffffff; }
      s.c = d.image();
    }
    return s == null ? null : s.c;
  }

  private static Color css(int c) { return new Color(c, true); }
  private static Stroke line(double wide, boolean square) { return new BasicStroke((float) wide, square ? BasicStroke.CAP_SQUARE : BasicStroke.CAP_BUTT, BasicStroke.JOIN_MITER, 10); }

  private void circle(Graphics2D o, int[] v, java.util.function.Consumer<Graphics2D> draw) {
    Graphics2D g = (Graphics2D) o.create();
    g.clip(new Ellipse2D.Double(v[1], v[2], v[3], v[4]));
    g.translate(v[1] + v[3] / 2., v[2] + v[4] / 2.);
    draw.accept(g);
    g.dispose();
  }

  private void minimap(Graphics2D o, int[] v, double zoom, int yaw) {
    int[] p = BrowserViewer.places();
    int scene = p[0], west = p[1], south = p[2], px = p[3], py = p[4];
    BufferedImage map = maps.get(scene);
    circle(o, v, g -> {
      g.setColor(Color.BLACK); g.fillRect(-v[3], -v[4], 2 * v[3], 2 * v[4]);
      if (map == null) return;
      double k = zoom / 4, turn = yaw / 8192. * Math.PI, sin = Math.sin(turn), cos = Math.cos(turn);
      AffineTransform was = g.getTransform();
      g.rotate(turn); g.scale(k, k); g.translate(-px / 32., py / 32. - map.getHeight());
      if (g.getRenderingHint(RenderingHints.KEY_INTERPOLATION) == RenderingHints.VALUE_INTERPOLATION_BILINEAR) g.drawImage(map, 0, 0, null);
      else nearest(g, map, was, v[3], v[4]);
      g.setTransform(was);
      java.util.function.BiFunction<Double, Double, double[]> place = (x, y) -> {
        double dx = (x - west * 128. - px) / 32 * k, dy = (py - (y - south * 128.)) / 32 * k;
        return new double[] {dx * cos - dy * sin, dx * sin + dy * cos};
      };
      for (int i = 0; i + 3 < icons.length; i += 4) if (icons[i] == scene) spot(g, place.apply(icons[i + 1] * 128. + 64, icons[i + 2] * 128. + 64), icons[i + 3], true);
      int now = -1;
      for (int i = 0; i < dots.length; i += 2 + dots[i + 1] * 3) { if (dots[i] > time) break; now = i; }
      if (now >= 0) for (int j = 0, at = now + 2; j < dots[now + 1]; j++, at += 3) spot(g, place.apply((double) dots[at + 1], (double) dots[at + 2]), DOT + dots[at], false);
      for (Shape_ s : shapes) {
        if (s.kind == 2) {
          Path2D path = new Path2D.Double();
          for (int[] c : new int[][] {{0, 0}, {1, 0}, {1, 1}, {0, 1}}) { double[] q = place.apply((s.at[0] + c[0]) * 128., (s.at[1] + c[1]) * 128.); if (path.getCurrentPoint() == null) path.moveTo(q[0], q[1]); else path.lineTo(q[0], q[1]); }
          path.closePath();
          g.setStroke(line(1, false)); g.setColor(css(s.color)); g.draw(path);
        } else if (s.kind == 3) {
          double[] q = place.apply((double) s.at[0], (double) s.at[1]);
          long x = Math.round(q[0]), y = Math.round(q[1]);
          g.setColor(Color.BLACK); g.fill(new Ellipse2D.Double(x - 2, y - 1, 4, 4));
          g.setColor(css(s.color | 0xff000000)); g.fill(new Ellipse2D.Double(x - 2, y - 2, 4, 4));
          if (s.text != null) label(g, s.text, s.color, x, y, true);
        }
      }
      g.setColor(Color.WHITE); g.fillRect(-1, -1, 3, 3);
    });
  }
  /** The map's pixel under the middle of each pixel of ours, as browsers pick it. Java would round the place of the whole map. */
  private static void nearest(Graphics2D g, BufferedImage map, AffineTransform box, int w, int h) {
    AffineTransform back;
    try { back = g.getTransform().createInverse(); } catch (NoninvertibleTransformException e) { return; }
    Rectangle r = box.createTransformedShape(new Rectangle2D.Double(-w / 2., -h / 2., w, h)).getBounds();
    BufferedImage b = new BufferedImage(r.width, r.height, BufferedImage.TYPE_INT_ARGB_PRE);
    int[] to = ((DataBufferInt) b.getRaster().getDataBuffer()).getData(), from = ((DataBufferInt) map.getRaster().getDataBuffer()).getData();
    double a = back.getScaleX(), c = back.getShearX(), d = back.getShearY(), e = back.getScaleY();
    for (int y = 0; y < r.height; y++) for (int x = 0; x < r.width; x++) {
      double px = r.x + x + .4999, py = r.y + y + .4999; // On the line between two pixels browsers take the earlier one.
      int u = (int) Math.floor(px * a + py * c + back.getTranslateX()), q = (int) Math.floor(px * d + py * e + back.getTranslateY());
      if (u >= 0 && q >= 0 && u < map.getWidth() && q < map.getHeight()) to[y * r.width + x] = 0xff000000 | from[q * map.getWidth() + u];
    }
    g.setTransform(new AffineTransform());
    g.drawImage(b, r.x, r.y, null);
  }
  private void spot(Graphics2D g, double[] at, int id, boolean wide) {
    Sprite s = sprites.get(id);
    if (picture(s) == null) return;
    g.drawImage(s.c, (int) Math.round(at[0] - (wide ? s.w : s.fw) / 2. + (wide ? 0 : s.x)), (int) Math.round(at[1] - (wide ? s.h : s.fh) / 2. + (wide ? 0 : s.y)), null);
  }

  private void compass(Graphics2D o, int[] v, int yaw) {
    Sprite s = sprites.get(169);
    if (picture(s) != null) circle(o, v, g -> { g.rotate(yaw / 8192. * Math.PI); g.translate(s.x - s.fw / 2., s.y - s.fh / 2.); g.drawImage(s.c, 0, 0, null); });
  }

  private void menuBox(Graphics2D o, int[] v, String said, int mx, int my) {
    int x = v[1], y = v[2], w = v[3], h = v[4];
    Font_ font = fonts.get(496);
    if (font == null || w < 4 || h < 4) return;
    Sheet to = new Sheet(w, h);
    int[] all = {0, 0, w, h};
    fill(to, 0, 0, w, h, all, 0x5d5447, 255); fill(to, 1, 1, w - 2, 16, all, 0, 255); frame(to, 1, 18, w - 2, h - 19, all, 0, 255);
    write(to, lay("Choose Option", font, 0, 0x5d5447, -1).get(0), font, 3, 14, all, 255);
    String[] rows = (said == null ? "" : said).split("\n", -1);
    for (int i = 0; i < rows.length; i++) {
      int at = 31 + 15 * i;
      boolean over = mx > x && mx < x + w && my > y + at - 13 && my < y + at + 3;
      write(to, lay(rows[i], font, 0, over ? 0xffff00 : 0xffffff, 0).get(0), font, 3, at, all, 255);
    }
    o.drawImage(to.image(), x, y, null);
  }

  private BufferedImage worded(String text, Font_ font, int color) {
    Line line = lay(text, font, 0, color, 0).get(0);
    Sheet to = new Sheet(line.width + 2, font.up + font.down + 2);
    write(to, line, font, 0, font.up, new int[] {0, 0, to.w, to.h}, 255);
    return to.image();
  }
  /** Words in RuneLite's font, centred at x (or starting there) with their baseline at y. */
  private void label(Graphics2D o, String text, int color, double x, double y, boolean left) {
    Font_ font = fonts.get(markFont);
    if (font == null || text == null || text.isEmpty()) return;
    BufferedImage c = words.computeIfAbsent(color + text, k -> worded(text.replace("<", "<lt>"), font, color & 0xffffff));
    o.drawImage(c, (int) Math.round(left ? x : x - c.getWidth() / 2.), (int) Math.round(y - font.up), null);
  }

  private BufferedImage aside;
  /** Over the world, under the interface. */
  private void markers(Graphics2D screen, int[] port, int W, int H) {
    shapes = new ArrayList<>();
    if (!marked) return;
    int[] f = BrowserViewer.shapes();
    double k = port[2] / (double) BrowserViewer.width() / 16;
    for (int i = 0; i < f.length; i += 6 + f[i + 5])
      shapes.add(new Shape_(f[i], f[i + 1], f[i + 2], f[i + 3] / 100., f[i + 4] >= 0 && f[i + 4] < labels.length ? labels[f[i + 4]] : null, f[i + 4], Arrays.copyOfRange(f, i + 6, i + 6 + f[i + 5])));
    if (shapes.isEmpty()) return;
    // Whoever the player had in front of the markers is cut out of them, so then they need a sheet of their own.
    int[] cut = BrowserViewer.cut();
    Graphics2D o;
    if (cut.length == 0) o = (Graphics2D) screen.create();
    else {
      if (aside == null || aside.getWidth() != W || aside.getHeight() != H) aside = new BufferedImage(W, H, BufferedImage.TYPE_INT_ARGB_PRE);
      else Arrays.fill(((DataBufferInt) aside.getRaster().getDataBuffer()).getData(), 0);
      o = aside.createGraphics();
      o.setRenderingHints(screen.getRenderingHints());
      o.setTransform(screen.getTransform());
    }
    o.clipRect(port[0], port[1], port[2], port[3]);
    for (Shape_ s : shapes) {
      int[] at = s.at;
      if (s.kind == 0) {
        Path2D path = new Path2D.Double();
        for (int i = 0; i + 1 < at.length; i += 2) if (i == 0) path.moveTo(port[0] + at[i] * k, port[1] + at[i + 1] * k); else path.lineTo(port[0] + at[i] * k, port[1] + at[i + 1] * k);
        if (path.getCurrentPoint() == null) continue;
        path.closePath();
        o.setColor(css(s.fill)); o.fill(path);
        if (s.wide != 0) { o.setStroke(line(s.wide, false)); o.setColor(css(s.color)); o.draw(path); }
      } else if (s.kind == 1) label(o, s.text, s.color, port[0] + at[0] * k, port[1] + at[1] * k, false);
      else if (s.kind == 4) {
        double[][] p = new double[4][];
        for (int i = 0; i < 4; i++) p[i] = new double[] {port[0] + at[2 * i] * k, port[1] + at[2 * i + 1] * k};
        if (s.wide != 0) {
          o.setStroke(line(s.wide, true)); o.setColor(css(s.color));
          for (int i = 0; i < 4; i++) for (int to : new int[] {i + 1 & 3, i + 3 & 3})
            o.draw(new Line2D.Double(p[i][0], p[i][1], p[i][0] + (p[to][0] - p[i][0]) / s.part, p[i][1] + (p[to][1] - p[i][1]) / s.part));
        }
        Path2D path = new Path2D.Double();
        for (int i = 0; i < 4; i++) if (i == 0) path.moveTo(p[i][0], p[i][1]); else path.lineTo(p[i][0], p[i][1]);
        path.closePath();
        o.setColor(css(s.fill)); o.fill(path);
      } else if (s.kind == 5) {
        AffineTransform t = new AffineTransform(s.wide, 0, 0, s.wide * 32 / arrow.getHeight(), port[0] + at[0] * k - 21 * s.wide, port[1] + at[1] * k - 16);
        o.drawImage(arrow, t, null);
      }
    }
    if (cut.length > 0) {
      BufferedImage d = new BufferedImage(cut[2], cut[3], BufferedImage.TYPE_INT_ARGB_PRE);
      int[] px = ((DataBufferInt) d.getRaster().getDataBuffer()).getData();
      for (int i = 0; i < px.length; i++) if ((cut[4 + (i >> 5)] >> (i & 31) & 1) != 0) px[i] = 0xff000000;
      double j = 16 * k;
      o.setComposite(AlphaComposite.DstOut);
      o.drawImage(d, new AffineTransform(j, 0, 0, j, port[0] + cut[0] * j, port[1] + cut[1] * j), null);
      Graphics2D whole = (Graphics2D) screen.create();
      whole.setTransform(new AffineTransform());
      whole.drawImage(aside, 0, 0, null);
      whole.dispose();
    }
    o.dispose();
  }

  private void speak(Graphics2D o, int[] port, double scale) {
    Font_ font = fonts.get(496);
    if (says.length == 0 || font == null) return;
    Map<Integer, Integer> now = new LinkedHashMap<>();
    for (int i = 0; i + 2 < says.length; i += 3) if (says[i] <= time && time - says[i] < 3000) now.put(says[i + 1], says[i + 2]);
    if (now.isEmpty()) return;
    int[] p = BrowserViewer.places();
    for (var e : now.entrySet()) {
      int head = -1;
      for (int i = 5; i + 2 < p.length && head < 0; i += 3) if (p[i] == e.getKey()) head = i;
      String said = e.getValue() >= 0 && e.getValue() < texts.length ? texts[e.getValue()] : null;
      if (head < 0 || said == null || said.isEmpty()) continue;
      BufferedImage c = speech.computeIfAbsent(said, k -> worded(k, font, 0xffff00));
      o.drawImage(c, (int) Math.round(port[0] + p[head + 1] * scale - c.getWidth() / 2.), (int) Math.round(port[1] + p[head + 2] * scale - c.getHeight() - 6), null);
    }
  }

  /** A layer as it lands on the video's own pixels. Scaling it once, not for every frame, gives the same picture. */
  private void blit(Graphics2D o, Layer layer, double kx, double ky) {
    if (layer.ready == null || layer.readyK != kx) {
      int l = (int) Math.floor(layer.x * kx), t = (int) Math.floor(layer.y * ky);
      int r = (int) Math.ceil((layer.x + layer.c.getWidth()) * kx), b = (int) Math.ceil((layer.y + layer.c.getHeight()) * ky);
      layer.ready = new BufferedImage(r - l, b - t, BufferedImage.TYPE_INT_ARGB_PRE);
      Graphics2D g = layer.ready.createGraphics();
      g.setRenderingHints(o.getRenderingHints());
      g.drawImage(layer.c, new AffineTransform(kx, 0, 0, ky, layer.x * kx - l, layer.y * ky - t), null);
      g.dispose();
      layer.readyX = l; layer.readyY = t; layer.readyK = kx;
    }
    if (layer.glide != null) {
      // To the video's own pixel, which may be finer than the game's.
      int y = layer.readyY + (int) Math.round((layer.glide.at(time) - ROOM) * ky), top = (int) Math.round(layer.top * ky), bottom = (int) Math.round(layer.bottom * ky);
      Graphics2D g = (Graphics2D) o.create();
      g.setTransform(new AffineTransform());
      g.clipRect(0, top, Integer.MAX_VALUE / 2, bottom - top);
      g.drawImage(layer.ready, layer.readyX, y, null);
      g.dispose();
      return;
    }
    AffineTransform was = o.getTransform();
    o.setTransform(new AffineTransform());
    o.drawImage(layer.ready, layer.readyX, layer.readyY, null);
    o.setTransform(was);
  }

  /** Draws everything for the moment the viewer drew last, on a picture of the game window of W by H. */
  void overlay(Graphics2D screen, double time, int[] window, int W, int H) {
    this.time = time;
    int w = window[0], h = window[1];
    int[] port = Arrays.copyOfRange(window, 2, 6);
    double k = W / (double) w, ky = H / (double) h;
    Graphics2D o = (Graphics2D) screen.create();
    o.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
    o.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
    o.setRenderingHint(RenderingHints.KEY_STROKE_CONTROL, RenderingHints.VALUE_STROKE_PURE);
    // Whole steps keep the game's pixels square; anything else reads better smoothed.
    o.setRenderingHint(RenderingHints.KEY_INTERPOLATION, k % 1 != 0 ? RenderingHints.VALUE_INTERPOLATION_BILINEAR : RenderingHints.VALUE_INTERPOLATION_NEAREST_NEIGHBOR);
    o.scale(k, ky);
    if (!own) { markers(o, port, W, H); o.dispose(); return; }
    int[] s = BrowserViewer.screen((int) time);
    int mx = s[6], my = s[7], button = s[8], keys = s[9], zoom = s[10], yaw = s[11];
    markers(o, port, W, H);
    // As in the game: one mark at a time, four frames of 100 ms.
    int hit = -1;
    for (int i = 0; i + 3 < clicks.length; i += 4) if (clicks[i] <= time && time - clicks[i] < 400) hit = i;
    if (hit >= 0) {
      int at = (clicks[hit + 3] - 1) * 4 + (int) ((time - clicks[hit]) / 100);
      Cross c = at >= 0 && at < crosses.size() ? crosses.get(at) : null;
      if (c != null && c.c != null) o.drawImage(c.c, clicks[hit + 1] - 8 + c.x, clicks[hit + 2] - 8 + c.y, null);
    }
    speak(o, port, port[2] / (double) BrowserViewer.width());
    if (!changes.isEmpty()) {
      interface_(time, w, h, port);
      for (Layer layer : layers) {
        if (layer.c != null) blit(o, layer, k, ky);
        else if (layer.live != null && layer.live[21] == 1338) minimap(o, layer.live, zoom / 100., yaw);
        else if (layer.live != null && layer.live[21] == 1339) compass(o, layer.live, yaw);
        else if (layer.live != null) menuBox(o, layer.live, layer.words, mx, my);
      }
    }
    // The pointer keeps a readable size when a large game window is shown small.
    double z = Math.max(1, .8 / k);
    if (mx >= 0) {
      if (button != 0) { o.setStroke(line(2.5 * z, false)); o.setColor(new Color(button == 1 ? 0xffb83f : 0x6fc3ff)); o.draw(new Ellipse2D.Double(mx - 13 * z, my - 13 * z, 26 * z, 26 * z)); }
      Path2D hand = new Path2D.Double();
      hand.moveTo(0, 0);
      for (double[] p : new double[][] {{0, 16}, {3.7, 12.6}, {6.2, 18.4}, {8.6, 17.4}, {6.1, 11.7}, {11, 11.4}}) hand.lineTo(p[0], p[1]);
      hand.closePath();
      AffineTransform was = o.getTransform();
      o.translate(mx, my); o.scale(z, z);
      o.setColor(Color.WHITE); o.fill(hand); o.setStroke(line(1.1, false)); o.setColor(Color.BLACK); o.draw(hand);
      o.setTransform(was);
    }
    if (keys != 0) {
      o.setFont(new Font("DejaVu Sans", Font.BOLD, 1).deriveFont((float) (13 * z)));
      FontMetrics m = o.getFontMetrics();
      double x = 8 * z;
      for (int i = 0; i < KEYS.length; i++) {
        if ((keys >> i & 1) == 0) continue;
        double wide = m.getStringBounds(KEYS[i], o).getWidth() + 14 * z;
        o.setColor(new Color(0, 0, 0, 0xbb)); o.fill(new Rectangle2D.Double(x, h - 32 * z, wide, 24 * z));
        o.setColor(new Color(0xffb83f)); o.drawString(KEYS[i], (float) (x + 7 * z), (float) (h - 19.5 * z + (m.getAscent() - m.getDescent()) / 2.));
        x += wide + 5 * z;
      }
    }
    o.dispose();
  }
}
