import { resolve } from "node:path";
import { createApp } from "./app.js";
import { env } from "./config/env.js";

import { purgePrintDocuments } from "./modules/printing.js";
const cleanup = () => void purgePrintDocuments().catch(error => console.error("Printing retention cleanup failed",error));
cleanup();
setInterval(cleanup, 3600000).unref();
const webRoot = env.nodeEnv === "production" ? resolve("dist") : undefined;
createApp(webRoot).listen(env.port, env.host, () => {
  console.log(`UniServe listening on http://${env.host}:${env.port}`);
});
