import { z } from "zod";

export const variationSlots = [1, 2] as const;
export type VariationSlot = (typeof variationSlots)[number];

const base = { slot: z.literal(variationSlots), attemptId: z.uuid(), attempt: z.int().positive() };
const variation = z.discriminatedUnion("status", [
  z.object({ ...base, status: z.literal(["queued", "running"]) }),
  z.object({ ...base, status: z.literal("failed"), error: z.string() }),
  z.object({ ...base, status: z.literal("succeeded"), assetId: z.uuid() }),
]);

export const studioVariations = z.tuple([variation, variation]).refine(([first, second]) => first.slot === 1 && second.slot === 2);
export type StudioVariations = z.infer<typeof studioVariations>;
export type StudioVariation = StudioVariations[number];

export function isActiveVariation(variation: StudioVariation) {
  return variation.status === "queued" || variation.status === "running";
}

export function variationLabel(slot: VariationSlot) {
  return `Variation ${slot}`;
}
