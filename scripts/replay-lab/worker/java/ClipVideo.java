package se.sandr.killcam;

import java.awt.*;
import java.awt.image.*;
import java.io.*;
import java.net.*;
import java.nio.*;
import java.util.*;
import java.util.List;
import java.util.function.ObjIntConsumer;
import java.util.zip.GZIPInputStream;

/**
 * A prepared clip (.bundle.gz) as an MP4, or one moment of it as a JPEG, without a browser.
 *
 * <pre>
 * ClipVideo video clip.bundle.gz out.mp4 from-ms max-bytes   (0 = no limit)
 * ClipVideo still clip.bundle.gz out.jpg at-ms max-bytes
 * </pre>
 *
 * Draws the same as the page (see {@link ClipScreen}) and picks the same size and frame rate (its makeVideo). Frames go
 * straight into ffmpeg, so the video is encoded once, and x264 is told how much may fit.
 * Prints one line of numbers; nothing from inside the clip.
 */
public final class ClipVideo {
  private static final int RATE = 30, LARGEST = 1920 * 1080;
  /** Seconds of video that a busy moment may borrow bits from. */
  private static final double BUFFER = Double.parseDouble(System.getProperty("buffer", "2"));

  public static void main(String[] a) throws Exception {
    System.setProperty("java.awt.headless", "true");
    javax.imageio.ImageIO.setUseCache(false);
    long began = System.nanoTime();
    byte[] data;
    try (InputStream in = new GZIPInputStream(new FileInputStream(a[1]), 1 << 16)) { data = in.readAllBytes(); }
    int duration = BrowserViewer.load(data);
    ClipScreen screen = new ClipScreen();
    int at = Integer.parseInt(a[3]), limit = Integer.parseInt(a[4]);
    if (a[0].equals("still")) still(screen, new File(a[2]), Math.max(0, Math.min(duration, at)), limit);
    else video(data, screen, new File(a[2]), at, duration, limit, began);
    System.exit(0);
  }

  private static BufferedImage drawn;
  private static int[] drawnFrom;

  /** One frame on the sheet, at the sheet's size. */
  private static void paint(ClipScreen screen, double moment, BufferedImage sheet, Graphics2D g) {
    double time = screen.held(moment);
    int[] rgb = BrowserViewer.frame((int) time);
    int W = sheet.getWidth(), H = sheet.getHeight();
    int[] v = screen.window(time), to = ((DataBufferInt) sheet.getRaster().getDataBuffer()).getData();
    double kx = W / (double) v[0], ky = H / (double) v[1];
    int x = (int) Math.round(v[2] * kx), y = (int) Math.round(v[3] * ky), w = (int) Math.round(v[4] * kx), h = (int) Math.round(v[5] * ky);
    int pw = BrowserViewer.width(), ph = BrowserViewer.height();
    if (x > 0 || y > 0 || x + w < W || y + h < H) Arrays.fill(to, 0);
    if (w == pw && h == ph) {
      int l = Math.max(0, -x), n = Math.min(W, x + w) - Math.max(0, x);
      for (int j = Math.max(0, -y); n > 0 && j < ph && y + j < H; j++) System.arraycopy(rgb, j * pw + l, to, (y + j) * W + Math.max(0, x), n);
    } else {
      if (drawnFrom != rgb) {
        drawnFrom = rgb;
        drawn = new BufferedImage(new DirectColorModel(24, 0xff0000, 0xff00, 0xff), Raster.createPackedRaster(new DataBufferInt(rgb, rgb.length), pw, ph, pw, new int[] {0xff0000, 0xff00, 0xff}, null), false, null);
      }
      g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
      g.drawImage(drawn, x, y, w, h, null);
    }
    screen.overlay(g, time, v, W, H);
  }

  private static ObjIntConsumer<BufferedImage> lane(ClipScreen screen, int start, int fps) {
    return (sheet, i) -> {
      Graphics2D g = sheet.createGraphics();
      paint(screen, start + i * 1000. / fps, sheet, g);
      g.dispose();
    };
  }

  /** The engine keeps its clip in static fields, so each further lane gets its own copy of the classes. */
  @SuppressWarnings("unchecked")
  private static ObjIntConsumer<BufferedImage> another(byte[] data, int width, int height, int start, int fps) throws Exception {
    List<URL> path = new ArrayList<>();
    for (String p : System.getProperty("java.class.path").split(File.pathSeparator)) path.add(new File(p).toURI().toURL());
    Class<?> own = new URLClassLoader(path.toArray(new URL[0]), ClassLoader.getPlatformClassLoader()).loadClass(ClipVideo.class.getName());
    return (ObjIntConsumer<BufferedImage>) own.getMethod("open", byte[].class, int.class, int.class, int.class, int.class).invoke(null, data, width, height, start, fps);
  }
  public static ObjIntConsumer<BufferedImage> open(byte[] data, int width, int height, int start, int fps) throws Exception {
    BrowserViewer.load(data);
    size(width, height);
    return lane(new ClipScreen(), start, fps);
  }

  /** Draws the open clip at exactly this size. The viewer itself only takes a number of pixels, and would load the clip again. */
  private static void size(int width, int height) throws ReflectiveOperationException {
    ReplayRaster.WIDTH = Math.max(2, width);
    ReplayRaster.HEIGHT = Math.max(2, height);
    var raster = BrowserViewer.class.getDeclaredField("raster");
    raster.setAccessible(true);
    raster.set(null, new ReplayRaster());
  }

  private static BufferedImage sheet(int w, int h) { return new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB); }

  private static void video(byte[] data, ClipScreen screen, File out, int start, int duration, int limit, long began) throws Exception {
    double seconds = Math.max(.001, (duration - start) / 1000.);
    int[] v = screen.window(screen.held(start));
    double game = v[0] * (double) v[1], fit = Math.min(1, Math.sqrt(LARGEST / game));
    // What the limit leaves for each second, in bits.
    double spare = limit > 0 ? limit * 8. * .9 / Math.max(1, seconds) : Double.POSITIVE_INFINITY;
    // A small game window is shown at twice its size, with the 3D picture drawn that large.
    if (game * 4 <= LARGEST * 1.1 && spare >= game * 4 * 1.2) fit = 2;
    // With too few bits for its pixels a smaller picture looks better. Never under 720p.
    else if (spare < game * fit * fit * .9) fit = Math.min(fit, Math.sqrt(Math.max(1280 * 720, spare / .9) / game));
    // H.264 wants even sizes.
    int W = Math.max(2, (int) Math.round(v[0] * fit / 2) * 2), H = Math.max(2, (int) Math.round(v[1] * fit / 2) * 2);
    // Twice the frames need about half as many bits again to look as good.
    int fps = Integer.getInteger("fps", spare >= W * (double) H * 2.9 ? 60 : RATE);
    int frames = Math.max(1, (int) Math.round(seconds * fps));
    // A long clip gets a little less detail, or a machine making four at once would not finish in time.
    int w = (int) Math.round(v[4] * (W / (double) v[0])), h = (int) Math.round(v[5] * (H / (double) v[1]));
    double less = Math.min(1, Math.sqrt(4.5e9 / frames / (w * (double) h)));
    size(less < 1 ? (int) (w * less) : w, less < 1 ? (int) (h * less) : h);

    File wav = new File(out.getPath() + ".wav");
    boolean sound = ClipSound.write(wav, start, duration);
    long ready = System.nanoTime();
    List<String> line = new ArrayList<>(List.of("ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr0", "-s", W + "x" + H, "-r", "" + fps, "-i", "-"));
    // Of few bits, the sound takes few.
    int voice = !sound ? 0 : spare > 1_200_000 ? 128_000 : spare > 400_000 ? 96_000 : 48_000;
    if (sound) line.addAll(List.of("-i", wav.getPath(), "-c:a", "aac", "-b:a", "" + voice));
    line.addAll(List.of("-c:v", "libx264", "-preset", System.getProperty("preset", "medium"), "-crf", System.getProperty("crf", "18"), "-threads", System.getProperty("threads", "2")));
    if (limit > 0) {
      // As good as the eye can tell, but never more than the limit holds: x264 may run ahead of this rate by the buffer
      // at most. So one pass is enough, where trying sizes took two or three.
      int rate = (int) ((limit * 8. * .97 - voice * seconds - 200_000) / (seconds + .9 * BUFFER));
      if (rate < 150_000) throw new IllegalStateException("too long for the size limit");
      line.addAll(List.of("-maxrate", "" + rate, "-bufsize", "" + (int) (rate * BUFFER)));
    }
    line.addAll(List.of("-pix_fmt", "yuv420p", "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "iec61966-2-1", "-color_range", "tv", "-movflags", "+faststart", out.getPath()));
    Process ff = new ProcessBuilder(line).redirectErrorStream(true).redirectOutput(ProcessBuilder.Redirect.DISCARD).start();
    // Frames are drawn by several lanes at once and written in order.
    int lanes = Math.max(1, Integer.getInteger("lanes", 1)), ahead = lanes + 2;
    BufferedImage[] sheets = new BufferedImage[ahead];
    boolean[] full = new boolean[ahead];
    for (int i = 0; i < ahead; i++) sheets[i] = sheet(W, H);
    int[] turn = {0, 0}; // The next frame to draw, and the next to write.
    Throwable[] failed = {null};
    Object lock = new Object();
    int pw = BrowserViewer.width(), ph = BrowserViewer.height(), rate = fps;
    List<Thread> threads = new ArrayList<>();
    for (int n = 0; n < lanes; n++) {
      boolean first = n == 0;
      Thread t = new Thread(() -> {
        try {
          ObjIntConsumer<BufferedImage> lane = first ? lane(screen, start, rate) : another(data, pw, ph, start, rate);
          while (true) {
            int i;
            synchronized (lock) {
              if (failed[0] != null || turn[0] >= frames) return;
              i = turn[0]++;
              while (i >= turn[1] + ahead && failed[0] == null) lock.wait();
              if (failed[0] != null) return;
            }
            lane.accept(sheets[i % ahead], i);
            synchronized (lock) { full[i % ahead] = true; lock.notifyAll(); }
          }
        } catch (Throwable e) { synchronized (lock) { if (failed[0] == null) failed[0] = e; lock.notifyAll(); } }
      }, "lane " + n);
      threads.add(t);
      t.start();
    }
    byte[] row = new byte[W * H * 4];
    IntBuffer ints = ByteBuffer.wrap(row).order(ByteOrder.LITTLE_ENDIAN).asIntBuffer();
    try (OutputStream to = ff.getOutputStream()) {
      for (int i = 0; i < frames; i++) {
        synchronized (lock) { while (!full[i % ahead] && failed[0] == null) lock.wait(); if (failed[0] != null) break; }
        ints.clear();
        ints.put(((DataBufferInt) sheets[i % ahead].getRaster().getDataBuffer()).getData());
        synchronized (lock) { full[i % ahead] = false; turn[1] = i + 1; lock.notifyAll(); }
        to.write(row);
      }
    } catch (IOException e) { synchronized (lock) { if (failed[0] == null) failed[0] = e; lock.notifyAll(); } }
    for (Thread t : threads) t.join();
    boolean bad = ff.waitFor() != 0;
    wav.delete();
    for (Throwable e = failed[0]; e != null; e = e.getCause()) if (e instanceof OutOfMemoryError) throw (OutOfMemoryError) e;
    if (bad || failed[0] != null) throw new IllegalStateException(failed[0] == null || failed[0] instanceof IOException ? "ffmpeg failed" : "drawing failed: " + failed[0].getClass().getSimpleName());
    System.out.printf(Locale.ROOT, "video %dx%d, %d fps, %d frames, %.1f s, %s, %d bytes; %d at once, ready after %.1f s, all %.1f s%n", W, H, fps, frames, seconds,
        sound ? "sound" : "no sound", out.length(), lanes, (ready - began) / 1e9, (System.nanoTime() - began) / 1e9);
  }

  /** A preview picture, no larger than 640 by 360. */
  private static void still(ClipScreen screen, File out, int at, int limit) throws Exception {
    int[] v = screen.window(screen.held(at));
    BufferedImage b = sheet(v[0], v[1]);
    Graphics2D g = b.createGraphics();
    if (!Boolean.getBoolean("full")) size(v[4], v[5]);
    paint(screen, at, b, g);
    g.dispose();
    if (Boolean.getBoolean("full")) { javax.imageio.ImageIO.write(b, "png", out); return; } // For comparing with the page.
    double fit = Math.min(1, Math.min(640. / v[0], 360. / v[1]));
    int w = Math.max(1, (int) Math.round(v[0] * fit)), h = Math.max(1, (int) Math.round(v[1] * fit));
    // Halving first: straight to a small size would skip pixels.
    while (b.getWidth() >= w * 2 && b.getHeight() >= h * 2) b = scaled(b, b.getWidth() / 2, b.getHeight() / 2);
    b = scaled(b, w, h);
    var jpeg = javax.imageio.ImageIO.getImageWritersByFormatName("jpeg").next();
    byte[] made = null;
    for (float quality = .8f; quality > .1f && (made == null || limit > 0 && made.length > limit); quality -= .2f) {
      var bytes = new ByteArrayOutputStream();
      var how = jpeg.getDefaultWriteParam();
      how.setCompressionMode(javax.imageio.ImageWriteParam.MODE_EXPLICIT);
      how.setCompressionQuality(quality);
      try (var to = javax.imageio.ImageIO.createImageOutputStream(bytes)) { jpeg.setOutput(to); jpeg.write(null, new javax.imageio.IIOImage(b, null, null), how); }
      made = bytes.toByteArray();
    }
    try (OutputStream to = new FileOutputStream(out)) { to.write(made); }
    System.out.printf("still %dx%d, %d bytes%n", w, h, made.length);
  }

  private static BufferedImage scaled(BufferedImage b, int w, int h) {
    BufferedImage to = sheet(w, h);
    Graphics2D g = to.createGraphics();
    g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
    g.drawImage(b, 0, 0, w, h, null);
    g.dispose();
    return to;
  }
}
