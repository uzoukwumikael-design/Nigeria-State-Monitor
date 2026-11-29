import { MAX_PHOTO_INPUT_BYTES } from "@/lib/community/rules";

export class PhotoError extends Error {}

const MAX_EDGE = 1280;
const MAX_OUTPUT_BYTES = 450_000;
const ALLOWED_FORMATS = new Set(["jpeg", "png", "webp"]);

/**
 * Turns an uploaded image into a safe JPEG: confirms it really is an image, applies its rotation,
 * drops all metadata (including GPS location), shrinks it, and re-encodes it. Anything that is not a
 * plain JPEG, PNG or WebP photo is rejected.
 */
export async function processPhoto(input: Buffer): Promise<{ bytes: Buffer; width: number; height: number }> {
  if (input.length === 0) throw new PhotoError("The photo is empty.");
  if (input.length > MAX_PHOTO_INPUT_BYTES) {
    throw new PhotoError("That photo is too large. Choose one under 4 MB.");
  }
  const { default: sharp } = await import("sharp");
  try {
    const probe = sharp(input, { limitInputPixels: 40_000_000, failOn: "error", animated: false });
    const meta = await probe.metadata();
    if (!meta.format || !ALLOWED_FORMATS.has(meta.format)) {
      throw new PhotoError("Only JPEG, PNG or WebP photos are accepted.");
    }
    if ((meta.pages ?? 1) > 1) throw new PhotoError("Animated images are not accepted.");
    for (const quality of [74, 62, 50]) {
      const { data, info } = await sharp(input, { limitInputPixels: 40_000_000, failOn: "error" })
        .rotate()
        .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: "inside", withoutEnlargement: true })
        .flatten({ background: "#ffffff" })
        .jpeg({ quality, mozjpeg: true })
        .toBuffer({ resolveWithObject: true });
      if (data.length <= MAX_OUTPUT_BYTES || quality === 50) {
        if (data.length > 600_000) throw new PhotoError("That photo is too detailed to store. Try a smaller one.");
        return { bytes: data, width: info.width, height: info.height };
      }
    }
    throw new PhotoError("That photo could not be processed.");
  } catch (error) {
    if (error instanceof PhotoError) throw error;
    throw new PhotoError("That file is not a readable photo.");
  }
}
