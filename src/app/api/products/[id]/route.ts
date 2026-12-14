import { adminDenial } from "@/lib/admin/guard";
import { prisma } from "@/lib/db";
import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const denied = adminDenial(request);
  if (denied) return denied;

  const { id } = await params;

  const product = await prisma.product.findUnique({ where: { id } });
  if (!product) {
    return NextResponse.json({ error: "Product not found" }, { status: 404 });
  }

  await prisma.product.delete({ where: { id } });

  revalidateTag("admin", "max");

  return NextResponse.json({ success: true });
}
