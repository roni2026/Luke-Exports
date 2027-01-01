import { test } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { expiryBand, fileId, signature } from "../src/staff-media.ts";
import { makePortrait } from "../src/app/roster/portrait.ts";

test("detects supported file signatures without trusting the file name or MIME header", () => {
  assert.deepEqual(signature(Buffer.from("%PDF-1.7")), { mime: "application/pdf", ext: "pdf" });
  assert.deepEqual(signature(Uint8Array.of(255,216,255,219)), { mime: "image/jpeg", ext: "jpg" });
  assert.deepEqual(signature(Uint8Array.of(137,80,78,71,13,10,26,10)), { mime: "image/png", ext: "png" });
  assert.deepEqual(signature(Buffer.from("RIFF1234WEBP")), { mime: "image/webp", ext: "webp" });
  assert.equal(signature(Buffer.from("<svg>")), null);
  assert.equal(signature(Buffer.from("empty.pdf")), null);
});

test("classifies inclusive India-local expiry day offsets and accepts only UUID references", () => {
  assert.deepEqual([-1, 0, 30, 31, 60, 61, 90, 91].map(expiryBand),
    ["Expired", "0–30 days", "0–30 days", "31–60 days", "31–60 days", "61–90 days", "61–90 days", "Later"]);
  assert.equal(fileId("00000000-0000-4000-8000-000000000005"), true);
  assert.equal(fileId("../photos/file.jpg"), false);
});

test("portrait re-encoding applies orientation, strips EXIF and limits both output sizes", async () => {
  const input = await sharp({ create: { width: 2400, height: 1200, channels: 3, background: "#124b4b" } })
    .jpeg().withMetadata({ orientation: 6 }).toBuffer();
  const [full, thumb] = await makePortrait(input);
  const large = await sharp(full).metadata(), small = await sharp(thumb).metadata();
  assert.equal(large.format, "jpeg");
  assert.deepEqual([large.width, large.height], [1000, 2000]);
  assert.deepEqual([small.width, small.height], [80, 160]);
  assert.equal(large.exif, undefined);
  assert.equal(small.exif, undefined);
  assert.ok(full.length < 2_000_000);
});
