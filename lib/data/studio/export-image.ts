import type { Ratio, Variation } from "./types";

export const ratioDimensions: Record<Ratio, readonly [number, number]> = {
  Portrait: [429, 580],
  "1:1": [1, 1],
  "4:5": [4, 5],
  "16:9": [16, 9],
};

export async function exportImage(variation: Variation, ratio: Ratio): Promise<Blob> {
  const image = new Image();
  image.src = typeof variation.src === "string" ? variation.src : variation.src.src;
  await image.decode();
  const [horizontal, vertical] = ratioDimensions[ratio];
  const scale = Math.min(image.naturalWidth / horizontal, image.naturalHeight / vertical);
  const width = horizontal * scale;
  const height = vertical * scale;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.floor(scale)) * horizontal;
  canvas.height = Math.max(1, Math.floor(scale)) * vertical;
  if (ratio === "Portrait") {
    canvas.width = Math.round(width);
    canvas.height = Math.round(height);
  }
  const context = canvas.getContext("2d");
  if (!context) throw new Error("PNG export is unavailable");
  context.drawImage(image, (image.naturalWidth - width) / 2, (image.naturalHeight - height) / 2,
    width, height, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new Error("PNG export failed"));
    }, "image/png");
  });
}
