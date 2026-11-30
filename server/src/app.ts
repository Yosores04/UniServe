import { chatRouter } from "./modules/chat.js";
import cookieParser from "cookie-parser";
import { AccountError } from "./modules/auth/eligibility.js";
import express from "express";
import { campusArea } from "./modules/campus.js";
import { InputError } from "./modules/media.js";
import { printRouter, printFileLimit, printTotalLimit } from "./modules/printing.js";
import { authenticate } from "./middleware/authenticate.js";
import { authorize } from "./middleware/authorize.js";
import { prisma } from "./db/prisma.js";
import { authRouter } from "./modules/auth/auth.routes.js";
import { customerRouter } from "./modules/customer/customer.routes.js";
import { riderRouter } from "./modules/rider/rider.routes.js";
import { shopRouter } from "./modules/shop/shop.routes.js";
import { adminRouter } from "./modules/admin/admin.routes.js";
import { workspaceRouter } from "./modules/workspace.routes.js";

export function createApp(webRoot?: string) {
  const app = express();

  app.get("/api/campus", (_req,res) => res.json(campusArea()));
  app.get("/api/thumbnails/:id", async (req,res) => {
    const thumbnail = /^[a-f0-9]{64}$/.test(req.params.id) && await prisma.thumbnail.findUnique({where:{id:req.params.id}});
    if (!thumbnail) { res.sendStatus(404); return; }
    res.set({"Cache-Control":"public, max-age=31536000, immutable","X-Content-Type-Options":"nosniff"}).type("image/webp").send(Buffer.from(thumbnail.bytes));
  });
  app.use(cookieParser());
  app.post("/api/customer/orders",authenticate,authorize("CUSTOMER"),express.json({limit:Math.ceil(printTotalLimit*4/3)+65536}));
  app.use(express.json());
  app.get("/api/print-limits",(_req,res)=>res.json({file:printFileLimit,total:printTotalLimit}));
  app.use("/api/print-orders",printRouter);

  app.use("/api/auth", authRouter);
  app.use("/api/customer", customerRouter);
  app.use("/api/rider", riderRouter);
  app.use("/api/shop", shopRouter);
  app.use("/api/admin", adminRouter);
  app.use("/api/chat", chatRouter);
  app.use("/api", workspaceRouter);

  app.get("/api/health", (_request, response) => {
    response.json({ status: "ok", service: "uniserve-api" });
  });

  app.use("/api", (_request, response) => {
    response.status(404).json({ error: "NOT_FOUND", message: "API route not found." });
  });

  if (webRoot) {
    app.use(express.static(webRoot));
    app.get(["/admin", "/customer", "/rider", "/shop"], (_request, response) => {
      response.sendFile("index.html", { root: webRoot });
    });
  }

  app.use((error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
    if (error instanceof InputError) { response.status(400).json({message:error.message}); return; }
    if (error instanceof Error && "status" in error && error.status === 413) { response.status(413).json({message:"The upload exceeds the allowed size."}); return; }
    if (error instanceof AccountError) { response.status(error.status).json({ error: error.code, message: error.message }); return; }
    if (error instanceof Error && error.name === "ZodError") {
      response.status(400).json({ error: "VALIDATION_ERROR", message: "The request data is invalid." });
      return;
    }
    if (error instanceof Error && "code" in error && error.code === "P2002") {
      response.status(409).json({ error: "CONFLICT", message: "The requested record already exists." });
      return;
    }
    if (error instanceof Error && "code" in error && error.code === "P2025") {
      response.status(404).json({ error: "NOT_FOUND", message: "Record not found." });
      return;
    }
    console.error(error);
    response.status(500).json({ error: "INTERNAL_ERROR", message: "An unexpected server error occurred." });
  });

  return app;
}
