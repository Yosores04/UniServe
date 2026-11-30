import { createHash } from "node:crypto";
import sharp from "sharp";
import { z } from "zod";
import { prisma } from "../db/prisma.js";

export const imageInput = z.string().max(90000).regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/).nullish();
export async function thumbnail(input: string | null | undefined) {
  if (input == null) return input;
  const source = Buffer.from(input.slice(input.indexOf(",") + 1), "base64");
  let bytes: Buffer;
  try {
    const pipeline = sharp(source, { limitInputPixels: 16000000, failOn: "warning" });
    const meta = await pipeline.metadata();
    if (!["jpeg","png","webp"].includes(meta.format ?? "")) throw new Error();
    bytes = await pipeline.rotate().resize(160,160,{fit:"inside",withoutEnlargement:true}).webp({quality:80}).toBuffer();
  } catch { throw new InputError("Choose a valid JPEG, PNG or WebP image."); }
  const id = createHash("sha256").update(bytes).digest("hex");
  await prisma.thumbnail.upsert({ where:{id}, create:{id, bytes:new Uint8Array(bytes)}, update:{} });
  return id;
}

export class InputError extends Error {}
