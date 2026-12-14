import { createHash } from "node:crypto";
import { db } from "@/prisma/db";
import type { Transaction } from "./studio/generations";

export function accountDeletionId(userId: string) {
  return createHash("sha256").update(userId).digest("hex");
}

export function readAccountDeletion(userId: string) {
  return db.orm.public.AccountDeletion.where({ id: accountDeletionId(userId) }).first();
}

export async function lockDeletionKey(tx: Transaction, key: string) {
  await tx.execute(db.raw.sql`
    SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${key}::text, 0))
  `.affectedCount().build());
}

export async function lockStudioActor(tx: Transaction, userId: string) {
  const id = accountDeletionId(userId);
  await lockDeletionKey(tx, id);
  const deletion = await tx.orm.public.AccountDeletion.where({ id }).first();
  return !deletion || (deletion.expiresAt !== null && deletion.expiresAt <= new Date());
}
