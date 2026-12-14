import { randomUUID } from "node:crypto";
import { adminDenial } from "@/lib/admin/guard";
import { ImageStoreError, type ImageStore } from "./image-store";
import { IMAGE_EXTENSIONS, sniffImageType } from "./image-type";

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

function refuse(status: number, error: string): Response {
  return Response.json({ error }, { status });
}

/** POST /api/upload: the admin adds one product image. */
export async function handleImageUpload(
  request: Request,
  images: ImageStore,
  now: number = Date.now(),
): Promise<Response> {
  const denied = adminDenial(request);
  if (denied) return denied;

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return refuse(400, "Invalid form data");
  }

  const file = formData.get("file");
  if (!(file instanceof File)) return refuse(400, "No file provided");
  if (file.size === 0) return refuse(400, "File is empty");
  if (file.size > MAX_IMAGE_BYTES) {
    return refuse(400, `File too large. Maximum size is ${MAX_IMAGE_BYTES / 1024 / 1024}MB`);
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffImageType(bytes);
  if (!type) return refuse(400, "Not a JPEG, PNG, GIF, WebP or AVIF image. SVG is not accepted.");

  // The extension comes from the checked type, never from the uploaded name.
  const pathname = `products/${now}-${randomUUID().slice(0, 8)}.${IMAGE_EXTENSIONS[type]}`;
  try {
    const { url } = await images.savePublicImage(pathname, bytes, type);
    return Response.json({ url });
  } catch (error) {
    if (!(error instanceof ImageStoreError)) throw error;
    console.error("[upload] the image store refused an upload:", error.cause);
    return refuse(502, "The image could not be stored. Try again.");
  }
}
