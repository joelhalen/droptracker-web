/**
 * Event banners: the picture above an event page, which is also the cover of
 * its Discord event. Both are 5:2, so the browser crops and shrinks the picture
 * first. The organiser sees exactly what will be used, and the upload is small.
 */
export const BANNER_WIDTH = 1600;
export const BANNER_HEIGHT = 640;
/** Below this the picture would look blurred on Discord. */
export const BANNER_MIN_WIDTH = 400;

/** The centred 5:2 part of a picture (mirrors utils/event_banner.py). */
export function bannerCrop(width: number, height: number) {
  if (width * 2 > height * 5) {
    const w = Math.floor((height * 5) / 2);
    return { x: Math.floor((width - w) / 2), y: 0, width: w, height };
  }
  const h = Math.floor((width * 2) / 5);
  return { x: 0, y: Math.floor((height - h) / 2), width, height: h };
}

export type PreparedBanner = { blob: Blob; preview: string };

/** Crop and shrink in the browser. Throws "unreadable" or "small". */
export async function prepareBanner(file: File): Promise<PreparedBanner> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error("unreadable");
  });
  const crop = bannerCrop(bitmap.width, bitmap.height);
  if (crop.width < BANNER_MIN_WIDTH) throw new Error("small");
  const width = Math.min(crop.width, BANNER_WIDTH);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = Math.round((width * 2) / 5);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("unreadable");
  ctx.fillStyle = "#181410";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(
    bitmap, crop.x, crop.y, crop.width, crop.height, 0, 0, canvas.width, canvas.height,
  );
  bitmap.close();
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.9));
  if (!blob) throw new Error("unreadable");
  return { blob, preview: canvas.toDataURL("image/jpeg", 0.9) };
}

export function bannerForm(banner: PreparedBanner): FormData {
  const form = new FormData();
  form.set("file", new File([banner.blob], "banner.jpg", { type: "image/jpeg" }));
  return form;
}
