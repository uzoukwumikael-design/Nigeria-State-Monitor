// @vitest-environment node

import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { PhotoError, processPhoto } from "@/lib/community/photo";

async function image(width: number, height: number, format: "jpeg" | "png" | "webp" = "jpeg", exif = false) {
  let pipeline = sharp({
    create: { width, height, channels: 3, background: { r: 200, g: 80, b: 40 }, noise: { type: "gaussian", mean: 128, sigma: 30 } },
  });
  if (exif) pipeline = pipeline.withExif({ IFD0: { Copyright: "secret-owner", Software: "gps-camera" } });
  return pipeline.toFormat(format).toBuffer();
}

describe("processPhoto", () => {
  it("shrinks large photos, converts to JPEG and strips metadata", async () => {
    const original = await image(3000, 2000, "jpeg", true);
    expect((await sharp(original).metadata()).exif).toBeTruthy();
    const result = await processPhoto(original);
    expect(Math.max(result.width, result.height)).toBeLessThanOrEqual(1280);
    expect(result.bytes.length).toBeLessThan(600_000);
    const meta = await sharp(result.bytes).metadata();
    expect(meta.format).toBe("jpeg");
    expect(meta.exif).toBeUndefined();
    expect(result.bytes.toString("latin1")).not.toContain("secret-owner");
  });

  it("accepts PNG and WebP and returns JPEG", async () => {
    for (const format of ["png", "webp"] as const) {
      const result = await processPhoto(await image(400, 300, format));
      expect((await sharp(result.bytes).metadata()).format).toBe("jpeg");
    }
  });

  it("does not enlarge small photos", async () => {
    const result = await processPhoto(await image(200, 100));
    expect(result).toMatchObject({ width: 200, height: 100 });
  });

  it("rejects files that are not photos", async () => {
    await expect(processPhoto(Buffer.from("hello, I am not an image"))).rejects.toBeInstanceOf(PhotoError);
    await expect(processPhoto(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'))).rejects.toBeInstanceOf(PhotoError);
    await expect(processPhoto(Buffer.alloc(0))).rejects.toBeInstanceOf(PhotoError);
  });

  it("rejects truncated or corrupt images", async () => {
    const good = await image(300, 300);
    await expect(processPhoto(good.subarray(0, 200))).rejects.toBeInstanceOf(PhotoError);
  });

  it("rejects oversized uploads before decoding", async () => {
    await expect(processPhoto(Buffer.alloc(7 * 1024 * 1024))).rejects.toThrow(/too large/);
  });
});
