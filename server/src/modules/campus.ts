import { z } from "zod";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { withinCampus, type CampusArea } from "./campusGeometry.js";
const position = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);
const mainCampus = readFileSync(resolve("prisma/fixtures/malaybalay-main-campus.json"), "utf8");

export function campusArea(): CampusArea {
  const configuration = process.env.CAMPUS_AREA_JSON?.trim() || mainCampus;
  const area = z.object({
    ring: z.array(position).min(4).max(5000),
    landmarks: z.array(z.object({ name: z.string().trim().min(1), latitude: z.number(), longitude: z.number() })).max(1000)
  }).parse(JSON.parse(configuration));
  if (String(area.ring[0]) !== String(area.ring.at(-1)) || !area.landmarks.every(p => withinCampus(area.ring,p))) throw new Error("Invalid approved campus area.");
  return area;
}
