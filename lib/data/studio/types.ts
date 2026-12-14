import type { StaticImageData } from "next/image";
import type { StudioVariations } from "@/lib/studio/variations";
import type { EditStatus } from "@/lib/actions/ad-edits";

export type StudioImage = {
  src: StaticImageData | string;
  alt: string;
};

export type ProductPhoto = StudioImage & { name: string; id: string };

export type Variation = StudioImage & { id: string; label: string; thumbnail?: StudioImage["src"] };

export type Brief = { prompt: string; photo: ProductPhoto; variationId?: string };

export type Generation = { id: string; brief: Brief } & (
  | { status: "queued" | "running" | "failed" }
  | { status: "succeeded"; variations: readonly Variation[] }
);

export type Message = {
  id: string;
  role: "user" | "assistant";
  author?: string;
  text: string;
  time: string;
  photo?: ProductPhoto;
  generation?: Generation;
  variations?: StudioVariations;
  edit?: EditStatus;
};

export type Chat = {
  deletionPending?: boolean;
  id: string;
  title: string;
  time: string;
  photo?: ProductPhoto;
  messages: readonly Message[];
  selectedAssetId?: string;
};

export const ratios = ["1:1", "4:5", "16:9"] as const;
export type Ratio = "Portrait" | (typeof ratios)[number];
