import sharp from "sharp";
import { signature } from "../../staff-media.ts";

export const photoMax = 25_000_000;

// Decode and re-encode; never store the original or its EXIF metadata.
export async function makePortrait(bytes: Buffer) {
  if (bytes.length > photoMax) throw new Error("Choose a photo under 25 MB.");
  if (!signature(bytes)?.mime.startsWith("image/")) throw new Error("Choose a JPEG, PNG, or WebP photo.");
  try {
    const source = sharp(bytes, { limitInputPixels: 40_000_000, failOn: "error" }).rotate().flatten({ background: "#fff" });
    const base = source.clone().resize(2000, 2000, { fit: "inside", withoutEnlargement: true });
    let low = 1, high = 100, full: Buffer | undefined;
    while (low <= high) {
      const quality = Math.floor((low + high) / 2);
      const result = await base.clone().jpeg({ quality, mozjpeg: true }).toBuffer();
      if (result.length < 2_000_000) { full = result; low = quality + 1; }
      else high = quality - 1;
    }
    if (!full) throw new Error();
    return [full, await source.resize(160, 160, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 90 }).toBuffer()];
  } catch { throw new Error("Could not process the photo. Try a smaller JPEG or PNG."); }
}
