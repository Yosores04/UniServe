import type { OrderStatus } from "@prisma/client";
import { z } from "zod";
import { campusArea } from "./campus.js";
import { withinCampus } from "./campusGeometry.js";

const coordinate = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

export const pin = coordinate.refine(point => withinCampus(campusArea().ring, point), "Select a location inside the approved BukSU service area.");

export function shopPinFields(value: z.infer<typeof pin> | null | undefined) {
  if (value === undefined) return {};
  return value ?? { latitude: null, longitude: null };
}

export const activeDeliveryStatuses: OrderStatus[] = ["ACCEPTED", "PICKED_UP", "ON_THE_WAY"];
export const locationReadLifetimeMs = 10 * 60_000;
export const courierFix = coordinate.extend({
  recordedAt: z.iso.datetime({ offset: true }).transform(value => new Date(value)).refine(value => {
    const age = Date.now() - value.getTime();
    return age >= -15_000 && age <= 120_000;
  }, "Send a recent GPS reading."),
});
