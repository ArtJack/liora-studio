/**
 * Uploads are typed by their bytes, so a script cannot arrive as an "image"
 * (before the 2026-12 lock-down, SVG was allowed and the extension came
 * from the uploaded file name).
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { sniffImageType } from "@/lib/images/image-type";
import { AVIF, AVIF_COMPATIBLE, GIF, HEIC, HTML, JPEG, PNG, SVG, WEBP } from "./fixtures/images";

test("each accepted format is recognized by its first bytes", () => {
  assert.equal(sniffImageType(JPEG), "image/jpeg");
  assert.equal(sniffImageType(PNG), "image/png");
  assert.equal(sniffImageType(GIF), "image/gif");
  assert.equal(sniffImageType(WEBP), "image/webp");
  assert.equal(sniffImageType(AVIF), "image/avif");
  assert.equal(sniffImageType(AVIF_COMPATIBLE), "image/avif");
});

test("SVG, HTML, HEIC, empty and truncated files are not images", () => {
  assert.equal(sniffImageType(SVG), null);
  assert.equal(sniffImageType(HTML), null);
  assert.equal(sniffImageType(HEIC), null);
  assert.equal(sniffImageType(new Uint8Array()), null);
  assert.equal(sniffImageType(PNG.subarray(0, 7)), null);
  assert.equal(sniffImageType(JPEG.subarray(0, 2)), null);
  assert.equal(sniffImageType(WEBP.subarray(0, 11)), null);
});
