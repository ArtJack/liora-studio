import type { PutBlobResult, PutCommandOptions } from "@vercel/blob";
import type { ImageType } from "./image-type";

// Where uploaded product images are kept. The storefront shows them, so they
// are public. Built in src/lib/wiring.ts; tests use tests/fakes/image-store.ts.

export interface ImageStore {
  savePublicImage(pathname: string, bytes: Uint8Array, contentType: ImageType): Promise<{ url: string }>;
}

export class ImageStoreError extends Error {
  constructor(message: string, options: { cause: unknown }) {
    super(message, options);
    this.name = "ImageStoreError";
  }
}

/** The part of @vercel/blob's `put` this store uses. */
export type BlobPut = (pathname: string, body: Buffer, options: PutCommandOptions) => Promise<PutBlobResult>;

export function vercelBlobImageStore(put: BlobPut): ImageStore {
  return {
    async savePublicImage(pathname, bytes, contentType) {
      try {
        const blob = await put(pathname, Buffer.from(bytes), { access: "public", contentType });
        return { url: blob.url };
      } catch (cause) {
        throw new ImageStoreError("The image store did not accept the upload.", { cause });
      }
    },
  };
}
