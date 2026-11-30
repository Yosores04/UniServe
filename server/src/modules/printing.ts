import { extname } from "node:path";
import { Router } from "express";
import { z } from "zod";
import * as cfb from "cfb";
import yauzl from "yauzl";
import sharp from "sharp";
import { InputError } from "./media.js";
import { prisma } from "../db/prisma.js";
import { authenticate } from "../middleware/authenticate.js";
import { requireSellerAccess } from "./auth/eligibility.js";

function limit(name:string, fallback:number, max:number) {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isInteger(value) || value < 1 || value > max) throw new Error("Invalid " + name);
  return value;
}
export const printFileLimit = limit("PRINT_FILE_MAX_MB",5,20) * 1024 * 1024;
export const printTotalLimit = limit("PRINT_ORDER_MAX_MB",12,40) * 1024 * 1024;
const retention = limit("PRINT_RETENTION_DAYS",30,365);
export const printFields = {
  documents:z.array(z.object({name:z.string().trim().min(1).max(180).regex(/^[^\x00-\x1f\x7f<>:"/\\|?*]+$/), data:z.string().max(4*Math.ceil(printFileLimit/3)).regex(/^[A-Za-z0-9+/]+={0,2}$/)})).max(8).default([]),
  printOptions:z.object({copies:z.number().int().min(1).max(99), paper:z.enum(["A4","Letter","Legal"]), color:z.enum(["Black and white","Color"]), sides:z.enum(["Single-sided","Double-sided"])}).optional()
};

async function officeZip(bytes:Buffer, main:string) {
  if (bytes.readUInt32LE(0) !== 0x04034b50) return false;
  const zip = await yauzl.fromBufferPromise(bytes,{lazyEntries:true});
  try {
    if (zip.entryCount > 3000) return false;
    const names = new Set<string>();
    let contentTypes = "";
    let inflated = 0;
    for await (const entry of zip.eachEntry()) {
      inflated += entry.uncompressedSize;
      if (inflated > 200*1024*1024 || entry.isEncrypted() || /(?:vbaProject\.bin|\.(?:exe|dll|js|vbs|bat|cmd|scr)|embeddings\/.*)$/i.test(entry.fileName)) return false;
      if (names.has(entry.fileName)) return false;
      names.add(entry.fileName);
      if (entry.fileName === "[Content_Types].xml") {
        if (entry.uncompressedSize > 256 * 1024) return false;
        const stream = await zip.openReadStreamPromise(entry);
        const parts: Buffer[] = [];
        let length = 0;
        for await (const part of stream) {
          length += part.length;
          if (length > 256 * 1024) return false;
          parts.push(part);
        }
        contentTypes = Buffer.concat(parts).toString("utf8");
      }
    }
    const expected = main.startsWith("word/") ? "wordprocessingml.document" : "presentationml.presentation";
    return names.has(main) && contentTypes.includes("application/vnd.openxmlformats-officedocument."+expected+".main+xml") && !/macroEnabled|vbaProject/i.test(contentTypes);
  } finally { zip.close(); }
}
async function signature(bytes:Buffer,ext:string) {
  if (bytes.length < 12) return false;
  if (ext === ".pdf") return bytes.subarray(0,5).toString() === "%PDF-" && bytes.subarray(-1024).includes("%%EOF");
  if ([".png",".jpg",".jpeg"].includes(ext)) {
    const pipeline=sharp(bytes,{limitInputPixels:40000000,failOn:"warning"});
    const meta=await pipeline.metadata();
    if (meta.format !== (ext === ".png" ? "png" : "jpeg")) return false;
    await pipeline.resize(1,1).raw().toBuffer();
    return true;
  }
  if (ext === ".docx" || ext === ".pptx") return officeZip(bytes, ext === ".docx" ? "word/document.xml" : "ppt/presentation.xml");
  if ((ext === ".doc" || ext === ".ppt") && bytes.subarray(0,8).toString("hex")==="d0cf11e0a1b11ae1") {
    const doc=cfb.read(bytes,{type:"buffer"});
    if (doc.FullPaths.some(p=>/(?:^|\/)(?:VBA|Macros|ObjectPool|Ole10Native)(?:\/|$)/i.test(p))) return false;
    return Boolean(cfb.find(doc,ext === ".doc" ? "WordDocument" : "PowerPoint Document")?.size);
  }
  return false;
}

export async function prepareDocuments(files:{name:string;data:string}[]) {
  const result=[];
  let total=0;
  for(const file of files) {
    const bytes=Buffer.from(file.data,"base64");
    total+=bytes.length;
    if (bytes.length>printFileLimit || total>printTotalLimit) throw new InputError("The printing documents exceed the upload limit.");
    if (!await signature(bytes,extname(file.name).toLowerCase()).catch(()=>false)) throw new InputError("Unsupported or damaged printing document: "+file.name);
    result.push({name:file.name,size:bytes.length,bytes:new Uint8Array(bytes)});
  }
  return result;
}

function expiredOrders() {
  const cutoff=new Date(Date.now()-retention*86400000);
  return { OR:[{status:"CANCELLED" as const,cancelledAt:{lte:cutoff}},{status:"DELIVERED" as const,delivery:{deliveredAt:{lte:cutoff}}}] };
}
export function purgePrintDocuments() {return prisma.printDocument.deleteMany({where:{order:expiredOrders()}});}
export const printRouter=Router();
printRouter.use(authenticate,requireSellerAccess);
printRouter.get("/:id/documents",async(req,res)=>{
  const order=await prisma.order.findFirst({where:{id:req.params.id,shop:{ownerId:req.user!.id,verification:"VERIFIED"},NOT:expiredOrders()},select:{documents:{select:{id:true,name:true,size:true}}}});
  if (!order) {res.sendStatus(404);return;}
  res.set("Cache-Control","private, no-store").json(order);
});
printRouter.get("/:id/documents/:documentId",async(req,res)=>{
  const doc=await prisma.printDocument.findFirst({where:{id:req.params.documentId,order:{id:req.params.id,shop:{ownerId:req.user!.id,verification:"VERIFIED"},NOT:expiredOrders()}}});
  if (!doc) {res.sendStatus(404);return;}
  res.set({"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"});
  if(req.query.encoding==="base64"){res.json({data:Buffer.from(doc.bytes).toString("base64")});return;}
  res.attachment(doc.name).type("application/octet-stream").send(Buffer.from(doc.bytes));
});
