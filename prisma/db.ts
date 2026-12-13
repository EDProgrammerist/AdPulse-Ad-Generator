import postgres from "@prisma/orm-postgres/runtime";
import { contractFromJson } from "@prisma/orm-postgres/static";
import type { Contract } from "./contract.d";
import contractJson from "./contract.json" with { type: "json" };

const contract = contractFromJson<Contract>(contractJson);
const globalDatabase = globalThis as typeof globalThis & { adpulseDb?: ReturnType<typeof createDatabase> };

function createDatabase() {
  return postgres({
    contract,
    url: process.env.DATABASE_URL,
    poolOptions: { connectionTimeoutMillis: 8_000 },
  });
}

export const db = globalDatabase.adpulseDb ?? createDatabase();

if (process.env.NODE_ENV === "development") {
  globalDatabase.adpulseDb = db;
}
