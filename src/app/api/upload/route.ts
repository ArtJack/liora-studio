import { handleImageUpload } from "@/lib/images/upload-image";
import { imageStore } from "@/lib/wiring";

export async function POST(request: Request) {
  return handleImageUpload(request, imageStore());
}
