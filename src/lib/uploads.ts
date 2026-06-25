import { put } from "@vercel/blob";
import sharp from "sharp";

const MAX_SIZE = 1024;

export async function uploadImage(file: File, folder = "uploads") {
  if (!file.type.startsWith("image/")) {
    throw new Error("Only image uploads are supported");
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const optimized = await sharp(buffer)
    .rotate()
    .resize(MAX_SIZE, MAX_SIZE, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer();

  const safeName = file.name.replace(/\.[^.]+$/, "").replace(/[^a-z0-9-]+/gi, "-").toLowerCase();
  const pathname = `${folder}/${Date.now()}-${safeName || "image"}.webp`;
  const blob = await put(pathname, optimized, {
    access: "public",
    contentType: "image/webp",
  });

  return { url: blob.url, pathname, contentType: "image/webp" };
}
