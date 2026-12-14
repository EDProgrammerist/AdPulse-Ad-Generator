const proCapabilities = {
  variationsPerRequest: 4,
  hdDownloads: true,
  fullChatHistory: true,
} as const;

export const planCurrency = "USD";
export const standardChatHistoryLimit = 10;
export const standardExportEdge = 720;
export const planFeatures = {
  fourVariations: "four_variations",
  hdDownloads: "hd_download",
  fullChatHistory: "full_history",
} as const;

export const plans = {
  free: {
    name: "Free",
    monthlyPriceCents: 0,
    monthlyGenerations: 10,
    variationsPerRequest: 2,
    hdDownloads: false,
    fullChatHistory: false,
  },
  pro: {
    name: "Pro",
    monthlyPriceCents: 1900,
    monthlyGenerations: 200,
    ...proCapabilities,
  },
  team: {
    name: "Team",
    monthlyPriceCents: 4900,
    monthlyGenerations: 600,
    maxPeople: 5,
    ...proCapabilities,
  },
} as const;

export type PlanId = keyof typeof plans;
