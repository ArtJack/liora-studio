// The first bytes of each format, written out by hand from the format specs,
// plus files that only pretend to be images.

const bytes = (...values: number[]) => new Uint8Array(values);
const text = (value: string) => new TextEncoder().encode(value);
const join = (...parts: Uint8Array[]) => new Uint8Array(parts.flatMap((part) => [...part]));

export const JPEG = bytes(0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01);
export const PNG = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52);
export const GIF = text("GIF89a\x01\x00\x01\x00");
export const WEBP = join(text("RIFF"), bytes(0x24, 0x00, 0x00, 0x00), text("WEBPVP8 "));
export const AVIF = join(bytes(0x00, 0x00, 0x00, 0x1c), text("ftypavif"), bytes(0x00, 0x00, 0x00, 0x00));
/** AVIF from an encoder that writes the generic HEIF brand first and lists AVIF as compatible. */
export const AVIF_COMPATIBLE = join(bytes(0x00, 0x00, 0x00, 0x18), text("ftypmif1"), bytes(0x00, 0x00, 0x00, 0x00), text("miafavif"));
/** HEIC: the same container with no AVIF brand, which browsers do not show. */
export const HEIC = join(bytes(0x00, 0x00, 0x00, 0x18), text("ftypheic"), bytes(0x00, 0x00, 0x00, 0x00), text("mif1heic"));

export const SVG = text('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
export const HTML = text("<!doctype html><script>fetch('/api/products/x',{method:'DELETE'})</script>");
