import type { StudioScope } from "@/lib/studio/scope";
import { db } from "@/prisma/db";
import type { Transaction } from "./generations";

export function chatScope({ userId, organizationId }: StudioScope) {
  return organizationId ? { organizationId } : { userId, organizationId: null };
}

export function readOwnedChat(scope: StudioScope, id: string) {
  return db.orm.public.Chat.where({ ...chatScope(scope), id }).first();
}

export async function readMessageChat(scope: StudioScope, id: string) {
  const message = await db.orm.public.Message.where({ id }).select("chatId").first();
  return message ? readOwnedChat(scope, message.chatId) : null;
}

export async function lockStudioChat(tx: Transaction, scope: StudioScope, chatId: string) {
  const organization = scope.organizationId ?? "";
  const lock = await tx.execute(db.raw.sql`
    UPDATE "Chat" SET "lastActivityAt" = "lastActivityAt" WHERE "id" = ${chatId}::uuid
      AND "organizationId" IS NOT DISTINCT FROM NULLIF(${organization}::text, '')
      AND (${organization}::text <> '' OR "userId" = ${scope.userId})
  `.affectedCount().build());
  return lock.affectedRows === 1;
}
