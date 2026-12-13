type SampleJob =
  | { status: "succeeded"; artwork: string }
  | { status: "queued" | "running" | "failed" };

type SampleMessage = { prompt: string; jobs?: readonly SampleJob[] } | { reply: string };

type SampleChat = {
  title: string;
  photo: string;
  createdAt: string;
  messages: readonly SampleMessage[];
};

export const studioSamples: readonly SampleChat[] = [
  {
    title: "Perfume Campaign",
    photo: "perfume.webp",
    createdAt: "2026-10-27T10:24:00Z",
    messages: [
      { prompt: "Create a luxury perfume campaign\nfor our new fragrance." },
      { reply: "Got it. I’ll generate a high-end\nproduct ad with a refined, editorial look.\n\nPrefer any specific style or mood?" },
      {
        prompt: "Luxurious, modern, minimal. Use soft light, flower elements, and an elegant headline.",
        jobs: [
          { status: "succeeded", artwork: "lumiere.webp" },
          { status: "succeeded", artwork: "lumiere-amber.webp" },
          { status: "succeeded", artwork: "lumiere-silk.webp" },
        ],
      },
      { reply: "Perfect. Here are 3 ad concepts\nfor your perfume." },
    ],
  },
  {
    title: "Sneaker Launch",
    photo: "sneaker.webp",
    createdAt: "2026-10-26T10:24:00Z",
    messages: [
      { prompt: "Create a clean launch ad for this sneaker.", jobs: [
        { status: "succeeded", artwork: "sneaker-ad.webp" },
        { status: "queued" },
      ] },
      { reply: "Here’s an earlier concept from this chat." },
    ],
  },
  {
    title: "Headphone Ad",
    photo: "headphones.webp",
    createdAt: "2026-10-25T10:24:00Z",
    messages: [
      { prompt: "Make a minimal ad for these headphones.", jobs: [
        { status: "succeeded", artwork: "headphones-ad.webp" },
        { status: "running" },
      ] },
      { reply: "Here’s an earlier concept from this chat." },
    ],
  },
  {
    title: "Skincare Product",
    photo: "skincare.webp",
    createdAt: "2026-10-24T10:24:00Z",
    messages: [
      { prompt: "Create a skincare ad with warm morning light.", jobs: [{ status: "failed" }] },
    ],
  },
];
