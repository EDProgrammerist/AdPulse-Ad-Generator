import type { StudioScope } from "@/lib/studio/scope";
import { db } from "@/prisma/db";
import { lockStudioActor } from "../deletion-state";
import type { Transaction } from "./generations";

export function chatScope({ userId, organizationId }: StudioScope) {
  return organizationId ? { organizationId } : { userId, organizationId: null };
}

export function listStudioChats(scope: StudioScope, client: Pick<Transaction, "orm">) {
  const chats = client.orm.public.Chat.where(chatScope(scope)).orderBy([chat => chat.lastActivityAt.desc(), chat => chat.id.desc()]);
  return scope.historyLimit === undefined ? chats : chats.limit(scope.historyLimit);
}

export async function readOwnedChat(scope: StudioScope, id: string, client: Pick<Transaction, "orm"> = db) {
  if (scope.historyLimit !== undefined) {
    const recent = await listStudioChats(scope, client).all();
    return recent.find(chat => chat.id === id) ?? null;
  }
  return client.orm.public.Chat.where({ ...chatScope(scope), id }).first();
}

export async function readMessageChat(scope: StudioScope, id: string) {
  const message = await db.orm.public.Message.where({ id }).select("chatId").first();
  return message ? readOwnedChat(scope, message.chatId) : null;
}

export async function lockStudioChat(tx: Transaction, scope: StudioScope, chatId: string) {
  if (!await lockStudioActor(tx, scope.userId)) return false;
  if (scope.historyLimit !== undefined && !await readOwnedChat(scope, chatId, tx)) return false;
  const organization = scope.organizationId ?? "";
  const lock = await tx.execute(db.raw.sql`
    UPDATE "Chat" SET "lastActivityAt" = "lastActivityAt" WHERE "id" = ${chatId}::uuid
      AND "organizationId" IS NOT DISTINCT FROM NULLIF(${organization}::text, '')
      AND (${organization}::text <> '' OR "userId" = ${scope.userId})
      AND "deletionRequestedAt" IS NULL
  `.affectedCount().build());
  return lock.affectedRows === 1;
}
