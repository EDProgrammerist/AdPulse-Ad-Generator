import amber from "./artwork/lumiere-amber.webp";
import silk from "./artwork/lumiere-silk.webp";
import lumiere from "./artwork/lumiere.webp";
import lumiereThumbnail from "./artwork/lumiere-thumb.webp";
import perfume from "./artwork/perfume.webp";
import sneaker from "./artwork/sneaker.webp";
import sneakerAd from "./artwork/sneaker-ad.webp";
import headphones from "./artwork/headphones.webp";
import headphonesAd from "./artwork/headphones-ad.webp";
import skincare from "./artwork/skincare.webp";
import skincareAd from "./artwork/skincare-ad.webp";
import coffee from "./artwork/coffee.webp";
import coffeeAd from "./artwork/coffee-ad.webp";
import { exportImage } from "./export-image";
import type { Chat, Generation, ProductPhoto, StudioData, Variation } from "./types";

const variations: readonly Variation[] = [
  { id: "lumiere", label: "Lumière in mint", src: lumiere, thumbnail: lumiereThumbnail,
    alt: "Lumière perfume with white lilies and a mint backdrop" },
  { id: "amber", label: "Lumière in amber", src: amber, alt: "Lumière perfume with gold petals on an amber backdrop" },
  { id: "silk", label: "Lumière in silk", src: silk, alt: "Lumière perfume framed by lilies and soft green silk" },
];

const sneakerVariation: Variation = {
  id: "sneaker-mint", label: "Sneaker in mint", src: sneakerAd, alt: "White and green sneaker with lilies",
};
const headphonesVariation: Variation = {
  id: "headphones-mint", label: "Headphones in mint", src: headphonesAd, alt: "Cream and mint headphones with lilies",
};
const productVariations = new Map<ProductPhoto["src"], readonly Variation[]>([
  [sneaker, [sneakerVariation]],
  [headphones, [headphonesVariation]],
  [skincare, [{ id: "skincare-mint", label: "Skincare in mint", src: skincareAd, alt: "Lumière skincare jar with white lilies" }]],
  [coffee, [{ id: "coffee-mint", label: "Coffee in mint", src: coffeeAd, alt: "Lumière coffee cup with lilies and coffee beans" }]],
]);

const perfumePhoto = { name: "perfume.webp", src: perfume, alt: "Lumière perfume bottle" };
const perfumeBrief = {
  prompt: "Luxurious, modern, minimal. Use soft light, flower elements, and an elegant headline.",
  photo: perfumePhoto,
};

function sampleChat(
  id: string,
  title: string,
  time: string,
  photo: ProductPhoto,
  prompt: string,
  status: "queued" | "running" | "failed",
): Chat {
  const brief = { prompt, photo };
  const sampleVariations = productVariations.get(photo.src);
  const previousResult: Generation | undefined = status !== "failed" && sampleVariations
    ? { id: `${id}-previous`, status: "succeeded", brief, variations: sampleVariations }
    : undefined;
  return {
    id, title, time, photo,
    messages: [
      { id: `${id}-prompt`, role: "user", time, text: prompt },
      ...(previousResult ? [{ id: previousResult.id, role: "assistant" as const, time,
        text: "Here’s an earlier concept from this chat.", generation: previousResult }] : []),
      { id: `${id}-result`, role: "assistant", time, text: "",
        generation: { id: `${id}-sample`, status, brief } },
    ],
  };
}

const initialChats: readonly Chat[] = [
  {
    id: "perfume", title: "Perfume Campaign", time: "10:24", photo: perfumePhoto,
    messages: [
      { id: "perfume-1", role: "user", text: "Create a luxury perfume campaign\nfor our new fragrance.", time: "10:24" },
      { id: "perfume-2", role: "assistant", text: "Got it. I’ll generate a high-end\nproduct ad with a refined, editorial look.\n\nPrefer any specific style or mood?", time: "10:24" },
      { id: "perfume-3", role: "user", text: perfumeBrief.prompt, time: "10:25" },
      { id: "perfume-4", role: "assistant", text: "Perfect. Here are 3 ad concepts\nfor your perfume.", time: "10:25",
        generation: { id: "perfume-sample", status: "succeeded", brief: perfumeBrief, variations } },
    ],
  },
  sampleChat("sneaker", "Sneaker Launch", "Oct 26", { name: "sneaker.webp", src: sneaker, alt: "Black and white sneaker" },
    "Create a clean launch ad for this sneaker.", "queued"),
  sampleChat("headphones", "Headphone Ad", "Oct 25", { name: "headphones.webp", src: headphones, alt: "Black over-ear headphones" },
    "Make a minimal ad for these headphones.", "running"),
  sampleChat("skincare", "Skincare Product", "Oct 24", { name: "skincare.webp", src: skincare, alt: "Skincare jar" },
    "Create a skincare ad with warm morning light.", "failed"),
  {
    id: "coffee", title: "Coffee Brand", time: "Oct 22",
    photo: { name: "coffee.webp", src: coffee, alt: "Brown travel mug with a white lid" },
    messages: [], draftPrompt: "Create a warm product ad for our coffee.",
  },
];

function wait(delay: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const timer = window.setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, delay);

    function abort() {
      window.clearTimeout(timer);
      reject(signal.reason);
    }

    signal.addEventListener("abort", abort, { once: true });
  });
}

export const sampleStudioData: StudioData = {
  initialChats,
  initialChatId: "perfume",
  demo: true,
  async generate(job: Generation, publish, signal) {
    await wait(900, signal);
    publish({ id: job.id, brief: job.brief, status: "running" });
    await wait(1800, signal);
    const results = productVariations.get(job.brief.photo.src) ?? variations;
    publish({ id: job.id, brief: job.brief, status: "succeeded",
      variations: results.map(variation => ({ ...variation, id: `${job.id}-${variation.id}` })) });
  },
  exportImage,
};
