import { ImageStoreError, type ImageStore } from "@/lib/images/image-store";
import type { ImageType } from "@/lib/images/image-type";

/** The shared stand-in for ImageStore: it records each call, and refuses when built with `refuse`. */
export class FakeImageStore implements ImageStore {
  readonly calls: { pathname: string; bytes: Uint8Array; contentType: ImageType }[] = [];
  readonly refusal: unknown;

  constructor(options: { refuse?: unknown } = {}) {
    this.refusal = options.refuse;
  }

  async savePublicImage(pathname: string, bytes: Uint8Array, contentType: ImageType) {
    this.calls.push({ pathname, bytes, contentType });
    if (this.refusal !== undefined) {
      throw new ImageStoreError("The image store did not accept the upload.", { cause: this.refusal });
    }
    return { url: `https://images.test/${pathname}` };
  }
}
