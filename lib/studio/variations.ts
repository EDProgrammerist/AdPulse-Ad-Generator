import { z } from "zod";
import { plans } from "@/lib/plans";

export const variationSlots = [1, 2, 3, 4] as const;
export type VariationSlot = (typeof variationSlots)[number];
export const defaultVariationCount = plans.free.variationsPerRequest;
export const variationCount = z.literal([defaultVariationCount, plans.pro.variationsPerRequest]);
export type VariationCount = z.infer<typeof variationCount>;

const base = { slot: z.literal(variationSlots), attemptId: z.uuid(), attempt: z.int().positive() };
export const studioVariation = z.discriminatedUnion("status", [
  z.object({ ...base, status: z.literal(["queued", "running"]) }),
  z.object({ ...base, status: z.literal("failed"), error: z.string() }),
  z.object({ ...base, status: z.literal("succeeded"), assetId: z.uuid() }),
]);

export const studioVariations = z.union([
  z.tuple([studioVariation, studioVariation]),
  z.tuple([studioVariation, studioVariation, studioVariation, studioVariation]),
]).refine(variations => variations.every((variation, index) => variation.slot === variationSlots[index]));
export type StudioVariations = z.infer<typeof studioVariations>;
export type StudioVariation = StudioVariations[number];

export function isActiveVariation(variation: StudioVariation) {
  return variation.status === "queued" || variation.status === "running";
}

export function variationLabel(slot: VariationSlot) {
  return `Variation ${slot}`;
}
