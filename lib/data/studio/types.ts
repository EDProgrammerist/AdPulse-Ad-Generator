import type { StaticImageData } from "next/image";

export type StudioImage = {
  src: StaticImageData | string;
  alt: string;
};

export type ProductPhoto = StudioImage & { name: string };

export type Variation = StudioImage & { id: string; label: string; thumbnail?: StudioImage["src"] };

export type Brief = { prompt: string; photo: ProductPhoto; variationId?: string };

export type Generation = { id: string; brief: Brief } & (
  | { status: "queued" | "running" | "failed" }
  | { status: "succeeded"; variations: readonly Variation[] }
);

export type Message = {
  id: string;
  role: "user" | "assistant";
  text: string;
  time: string;
  generation?: Generation;
};

export type Chat = {
  id: string;
  title: string;
  time: string;
  photo: ProductPhoto;
  messages: readonly Message[];
  draftPrompt?: string;
};

export type StudioData = {
  initialChats: readonly Chat[];
  initialChatId: string;
  demo: boolean;
  generate: (job: Generation, publish: (state: Generation) => void, signal: AbortSignal) => Promise<void>;
  exportImage: (image: Variation, ratio: Ratio) => Promise<Blob>;
};

export const ratios = ["1:1", "4:5", "16:9"] as const;
export type Ratio = "Portrait" | (typeof ratios)[number];
