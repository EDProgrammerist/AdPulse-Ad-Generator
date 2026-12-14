import { z } from "zod";
import { ratios, type Ratio } from "@/lib/data/studio/types";

export const maxHeadlineLength = 80;
export const previewRatio = z.enum(["Portrait", ...ratios]);
export const imageDimension = z.int().positive();
export const dimensions = z.object({ width: imageDimension, height: imageDimension });
export type Dimensions = z.infer<typeof dimensions>;

const headline = z.string().trim().max(maxHeadlineLength).regex(/^[^\p{Cc}]*$/u);
export const headlineChange = z.object({ headline });
export const savedHeadline = z.object({ headline: headline.nullable() });
export const fillRequest = z.object({ requestId: z.uuid(), retryId: z.uuid().optional() });
export type FillRequest = z.infer<typeof fillRequest>;

export const fillStatus = z.discriminatedUnion("status", [
  z.object({ status: z.literal("available") }),
  z.object({ status: z.literal("unrequested") }),
  z.object({ status: z.literal("queued") }),
  z.object({ status: z.literal("running") }),
  z.object({ status: z.literal("failed"), attemptId: z.uuid(), error: z.string() }),
]);
export type FillStatus = z.infer<typeof fillStatus>;
export const previewDetails = dimensions.extend({ headline: headline.nullable(), fill: fillStatus });

const ratioUnits = {
  "1:1": [1, 1],
  "4:5": [4, 5],
  "16:9": [16, 9],
} satisfies Record<Exclude<Ratio, "Portrait">, readonly [number, number]>;

export function isLandscape({ width, height }: Dimensions) {
  return width * 9 === height * 16;
}

export function fillSize({ width, height }: Dimensions): Dimensions {
  const scale = Math.min(120, Math.ceil(Math.max(width / 16, height / 9)));
  return { width: scale * 16, height: scale * 9 };
}

export function previewSize(image: Dimensions, ratio: Ratio): Dimensions {
  if (ratio === "Portrait" || ratio === "16:9") return image;
  const [width, height] = ratioUnits[ratio];
  const scale = Math.max(1, Math.floor(Math.min(image.width / width, image.height / height)));
  return { width: width * scale, height: height * scale };
}

export const downloadFilename = z.string().regex(/^[a-z0-9-]+\.png$/).max(80);

export function previewFilename(title: string, ratio: Ratio) {
  const name = title.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-/, "").slice(0, 60).replace(/-$/, "");
  return `${name || "adpulse-ad"}-${ratio.toLowerCase().replace(":", "x")}.png`;
}
