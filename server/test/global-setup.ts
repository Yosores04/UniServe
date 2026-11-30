import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { execFileSync } from "node:child_process";

export default async function setup() {
  const directory = await mkdtemp(join(tmpdir(), "uniserve-test-"));
  if (dirname(resolve(directory)) !== resolve(tmpdir()) || !basename(directory).startsWith("uniserve-test-")) throw new Error("Unsafe temporary database directory");
  const cleanup = async () => {
    if (resolve(directory) === resolve("prisma") || resolve(join(directory, "test.db")) === resolve("prisma/dev.db")) throw new Error("Refusing to remove a live database");
    await rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  };
  process.env.DATABASE_URL = `file:${join(directory, "test.db").replaceAll("\\", "/")}`;
  // Synthetic test coordinates and campus names for the isolated SQLite fixtures.
  process.env.CAMPUS_AREA_JSON = JSON.stringify({
    ring:[[124.9,7.9],[125.3,7.9],[125.3,8.3],[124.9,8.3],[124.9,7.9]],
    landmarks:["Main Canteen","College of Technologies","Library Annex","Student Center","Business Building","Gym","Hall","Library","COT","Shop lobby"].map((name,i)=>({name,latitude:8.1+i/1000,longitude:125.1}))
  });
  await writeFile(join(directory, "test.db"), "");
  try {
    execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], { env: process.env, stdio: "pipe" });
    execFileSync(process.execPath, ["--import", "tsx", "prisma/seed.ts"], { env: process.env, stdio: "pipe" });
  } catch (error) {
    await cleanup();
    throw error;
  }
  return cleanup;
}
