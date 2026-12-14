#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/0b97c8d202e7d0462414da46bd00d33b92fc9f7a9bc539500a2ee80fcf3af4a7/contract';
import startContract from '../../snapshots/0b97c8d202e7d0462414da46bd00d33b92fc9f7a9bc539500a2ee80fcf3af4a7/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/491744a68a7eebab84066704f0a42631482d6838786c5113b9978eae8ebcc409/contract';
import endContract from '../../snapshots/491744a68a7eebab84066704f0a42631482d6838786c5113b9978eae8ebcc409/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.dropConstraint({
        schema: 'public',
        table: 'Asset',
        constraint: 'Asset_chatId_userId_fkey',
        kind: 'foreignKey',
      }),
      this.dropConstraint({
        schema: 'public',
        table: 'Generation',
        constraint: 'Generation_chatId_userId_fkey',
        kind: 'foreignKey',
      }),
      this.dropConstraint({
        schema: 'public',
        table: 'Message',
        constraint: 'Message_chatId_userId_fkey',
        kind: 'foreignKey',
      }),
      this.dropConstraint({
        schema: 'public',
        table: 'Generation',
        constraint: 'Generation_userId_idempotencyKey_key',
      }),
      this.dropIndex({
        schema: 'public',
        table: 'Asset',
        index: 'Asset_chatId_userId_idx_78a5fc80',
      }),
      this.dropIndex({
        schema: 'public',
        table: 'Generation',
        index: 'Generation_chatId_userId_idx_78a5fc80',
      }),
      this.dropIndex({
        schema: 'public',
        table: 'Message',
        index: 'Message_chatId_userId_idx_78a5fc80',
      }),
      this.addColumn({
        schema: 'public',
        table: 'Chat',
        column: col('organizationId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.addUnique({
        schema: 'public',
        table: 'Generation',
        constraint: 'Generation_chatId_idempotencyKey_key',
        columns: ['chatId', 'idempotencyKey'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Asset',
        index: 'Asset_chatId_idx_53965835',
        columns: ['chatId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Chat',
        index: 'Chat_organizationId_lastActivityAt_id_idx_3ba48544',
        columns: ['organizationId', 'lastActivityAt', 'id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Generation',
        index: 'Generation_chatId_idx_53965835',
        columns: ['chatId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Message',
        index: 'Message_chatId_idx_53965835',
        columns: ['chatId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Asset',
        foreignKey: {
          name: 'Asset_chatId_fkey',
          columns: ['chatId'],
          references: { schema: 'public', table: 'Chat', columns: ['id'] },
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Generation',
        foreignKey: {
          name: 'Generation_chatId_fkey',
          columns: ['chatId'],
          references: { schema: 'public', table: 'Chat', columns: ['id'] },
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Message',
        foreignKey: {
          name: 'Message_chatId_fkey',
          columns: ['chatId'],
          references: { schema: 'public', table: 'Chat', columns: ['id'] },
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
