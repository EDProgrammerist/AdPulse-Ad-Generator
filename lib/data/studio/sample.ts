import amber from "./artwork/lumiere-amber.webp";
import silk from "./artwork/lumiere-silk.webp";
import lumiere from "./artwork/lumiere.webp";
import lumiereThumbnail from "./artwork/lumiere-thumb.webp";
import sneakerAd from "./artwork/sneaker-ad.webp";
import headphonesAd from "./artwork/headphones-ad.webp";
import skincareAd from "./artwork/skincare-ad.webp";
import coffeeAd from "./artwork/coffee-ad.webp";
import type { Generation, Variation } from "./types";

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
const productVariations = new Map<string, readonly Variation[]>([
  ["sneaker.webp", [sneakerVariation]],
  ["headphones.webp", [headphonesVariation]],
  ["skincare.webp", [{ id: "skincare-mint", label: "Skincare in mint", src: skincareAd, alt: "Lumière skincare jar with white lilies" }]],
  ["coffee.webp", [{ id: "coffee-mint", label: "Coffee in mint", src: coffeeAd, alt: "Lumière coffee cup with lilies and coffee beans" }]],
]);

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

export async function generateSample(job: Generation, publish: (state: Generation) => void, signal: AbortSignal) {
  await wait(900, signal);
  publish({ id: job.id, brief: job.brief, status: "running" });
  await wait(1800, signal);
  const results = productVariations.get(job.brief.photo.name) ?? variations;
  publish({ id: job.id, brief: job.brief, status: "succeeded",
    variations: results.map(variation => ({ ...variation, id: `${job.id}-${variation.id}` })) });
}
