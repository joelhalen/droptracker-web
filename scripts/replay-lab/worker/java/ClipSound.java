package se.sandr.killcam;

import java.io.*;
import java.nio.*;
import java.util.*;

/** Everything that sounded in the clip as one 48 kHz track, mixed as the page's soundtrack() has the browser do it. */
final class ClipSound {
  private static final int RATE = 48_000;
  private static final double STEP = 22_050. / RATE;

  /** Writes a WAV file of the clip between two moments. Returns whether there is anything to hear. */
  static boolean write(File to, int start, int duration) throws IOException {
    float[] mix = new float[(int) Math.ceil((duration - start) / 1000. * RATE)];
    boolean any = false;
    int[] sounds = BrowserViewer.sounds();
    for (int i = 0; i + 2 < sounds.length; i += 3) {
      byte[] raw = BrowserViewer.sound(sounds[i + 1]);
      if (sounds[i] <= start || sounds[i] > duration || raw.length == 0) continue;
      any = true;
      double gain = sounds[i + 2] / 127. * .6 / 128, from = (sounds[i] - start) / 1000. * RATE;
      int n = (int) Math.ceil(from);
      for (double at = (n - from) * STEP; n < mix.length && at < raw.length; n++, at += STEP) mix[n] += gain * sample(raw, at, false);
    }
    // Fountains, fires and machines: always running, louder up close, each change eased in over a tenth of a second.
    int[] f = BrowserViewer.table(14, 0);
    double ease = Math.exp(-1 / (.1 * RATE));
    for (int i = 0; i < f.length; i += 2 + f[i + 1] * 2) {
      byte[] raw = BrowserViewer.sound(f[i]);
      if (raw.length == 0) continue;
      any = true;
      double volume = 0, target = 0, at = 0;
      int next = i + 2, end = next + f[i + 1] * 2;
      for (int n = 0; n < mix.length; n++) {
        while (next < end && f[next] <= duration && Math.max(0, f[next] - start) / 1000. * RATE <= n) { target = f[next + 1] / 127. * .6 / 128; next += 2; }
        volume = target + (volume - target) * ease;
        if (volume > 1e-9) mix[n] += volume * sample(raw, at, true);
        if ((at += STEP) >= raw.length) at -= raw.length;
      }
    }
    if (!any) return false;
    ByteBuffer b = ByteBuffer.allocate(44 + mix.length * 2).order(ByteOrder.LITTLE_ENDIAN);
    b.put("RIFF".getBytes()).putInt(36 + mix.length * 2).put("WAVEfmt ".getBytes()).putInt(16).putShort((short) 1).putShort((short) 1)
        .putInt(RATE).putInt(RATE * 2).putShort((short) 2).putShort((short) 16).put("data".getBytes()).putInt(mix.length * 2);
    for (float v : mix) b.putShort((short) Math.max(-32768, Math.min(32767, Math.round(v * 32767))));
    try (OutputStream out = new FileOutputStream(to)) { out.write(b.array()); }
    return true;
  }

  private static double sample(byte[] raw, double at, boolean loop) {
    int i = (int) at;
    double t = at - i;
    int next = i + 1 < raw.length ? raw[i + 1] : loop ? raw[0] : 0;
    return raw[i] + (next - raw[i]) * t;
  }
}
