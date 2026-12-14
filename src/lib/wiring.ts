import { put } from "@vercel/blob";
import { vercelBlobImageStore, type ImageStore } from "./images/image-store";

// The one place that builds real clients for the request handlers. Tests
// build the same handlers with the fakes in tests/fakes/.

let images: ImageStore | undefined;

export function imageStore(): ImageStore {
  images ??= vercelBlobImageStore(put);
  return images;
}
