import { expect,it } from "vitest";
import request from "supertest";
import sharp from "sharp";
import * as cfb from "cfb";
import {createApp} from "../app.js";
import {verifiedAgent} from "../../test/verified-agent.js";
import {prisma} from "../db/prisma.js";
import {prepareDocuments,purgePrintDocuments} from "./printing.js";
import {withinCampus} from "./campusGeometry.js";

it("recognizes Office containers, JPEG and PNG printing documents", async()=>{
  for (const [extension,stream] of [["doc","WordDocument"],["ppt","PowerPoint Document"]]) {
    const container=cfb.utils.cfb_new();
    cfb.utils.cfb_add(container,stream,Buffer.alloc(512,1));
    const bytes=cfb.write(container,{type:"buffer",fileType:"cfb"}) as Buffer;
    expect(await prepareDocuments([{name:"slides."+extension,data:bytes.toString("base64")}])).toHaveLength(1);
  }
  for(const [extension,main,kind] of [["docx","word/document.xml","wordprocessingml.document"],["pptx","ppt/presentation.xml","presentationml.presentation"]]){
    const container=cfb.utils.cfb_new();
    cfb.utils.cfb_add(container,"[Content_Types].xml",Buffer.from('<Types><Override PartName="/'+main+'" ContentType="application/vnd.openxmlformats-officedocument.'+kind+'.main+xml"/></Types>'));
    cfb.utils.cfb_add(container,main,Buffer.from("<document/>"));
    const bytes=cfb.write(container,{type:"buffer",fileType:"zip"}) as Buffer;
    expect(await prepareDocuments([{name:"pages."+extension,data:bytes.toString("base64")}])).toHaveLength(1);
  }
  const image=sharp({create:{width:10,height:10,channels:3,background:"white"}});
  for(const extension of ["png","jpeg","jpg"]){
    const bytes=extension==="png" ? await image.png().toBuffer() : await image.jpeg().toBuffer();
    expect(await prepareDocuments([{name:"scan."+extension,data:bytes.toString("base64")}])).toHaveLength(1);
  }
});

it("handles campus edges and concave boundaries",()=>{
  const ring:[number,number][]=[[0,0],[0,2],[1,1],[2,2],[2,0],[0,0]];
  expect(withinCampus(ring,{latitude:1.5,longitude:1})).toBe(false);
  expect(withinCampus(ring,{latitude:1,longitude:1})).toBe(true);
  expect(withinCampus([],{latitude:1,longitude:1})).toBe(false);
});
it("saves normalized thumbnails, rejects invalid print files and restricts private downloads to the seller", async()=>{
  const app=createApp();
  const owner=await verifiedAgent(app,"SHOP"), buyer=await verifiedAgent(app,"CUSTOMER");
  const other=await verifiedAgent(app,"SHOP");
  const jpeg=await sharp({create:{width:180,height:180,channels:3,background:"red"}}).jpeg().toBuffer();
  const image="data:image/jpeg;base64,"+jpeg.toString("base64");
  const shop=(await owner.agent.post("/api/shop/profile").send({name:"Print service",category:"Printing",location:"Library",operatingHours:"All day",logo:image}).expect(201)).body.shop;
  await prisma.shop.update({where:{id:shop.id},data:{verification:"VERIFIED"}});
  const item=(await owner.agent.post("/api/shop/items").send({name:"Print pages",price:5,image}).expect(201)).body.item;
  expect(item.imageId).toBe(shop.logoId);
  const thumb=await request(app).get("/api/thumbnails/"+item.imageId).expect(200);
  expect((await sharp(thumb.body).metadata()).width).toBe(160);
  const input={shopId:shop.id,pickupPoint:"Library",dropoffPoint:"COT",serviceType:"Printing",paymentMethod:"COD",items:[{quantity:1,shopItemId:item.id}]};
  const pdf=Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF");
  const file={name:"lecture.pdf",data:pdf.toString("base64")};
  await buyer.agent.post("/api/customer/orders").send({...input,documents:[file,{name:"notes.pdf",data:jpeg.toString("base64")}]}).expect(400);
  await buyer.agent.post("/api/customer/orders").send({...input,dropoffPin:{latitude:0,longitude:0}}).expect(400);
  const order=(await buyer.agent.post("/api/customer/orders").send({...input,documents:[file],printOptions:{copies:2,paper:"A4",color:"Color",sides:"Single-sided"}}).expect(201)).body.order;
  expect(order.items[0].imageId).toBe(item.imageId);
  const path="/api/print-orders/"+order.id+"/documents";
  const docs=(await owner.agent.get(path).expect(200)).body.documents;
  expect(docs[0]).toMatchObject({name:file.name,size:pdf.length});
  expect(docs[0]).not.toHaveProperty("bytes");
  const download=path+"/"+docs[0].id;
  await request(app).get(download).expect(401);
  await other.agent.get(download).expect(404);
  expect((await owner.agent.get(download).expect(200)).body).toEqual(pdf);
  await owner.agent.patch("/api/shop/items/"+item.id).send({image:null}).expect(200);
  expect((await prisma.shopItem.findUniqueOrThrow({where:{id:item.id}})).imageId).toBeNull();
  await prisma.order.update({where:{id:order.id},data:{status:"CANCELLED",cancelledAt:new Date(0)}});
  await owner.agent.get(download).expect(404);
  await purgePrintDocuments();
  expect(await prisma.printDocument.count({where:{orderId:order.id}})).toBe(0);
});
