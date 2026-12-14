#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/8502fcf260a9aad169e7ec33d7407c98b0c691ce1a0e6d2342b759d2781da85f/contract';
import endContract from '../../snapshots/8502fcf260a9aad169e7ec33d7407c98b0c691ce1a0e6d2342b759d2781da85f/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/efcc942bcd40dcd5f6eb0a05664bdd6948839b2bf0df5c2904d4b3b712453d1f/contract';
import startContract from '../../snapshots/efcc942bcd40dcd5f6eb0a05664bdd6948839b2bf0df5c2904d4b3b712453d1f/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col, primaryKey, sql } from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'AccountDeletion',
        columns: [
          col('databasePurgedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('expiresAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'DeletionImage',
        columns: [
          col('assetId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('publicId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('removedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('target', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['target', 'publicId'])],
      }),
      this.addColumn({
        schema: 'public',
        table: 'Chat',
        column: col('deletionRequestedAt', 'timestamptz(3)', {
          codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'Generation',
        column: col('providerWriteUntil', 'timestamptz(3)', {
          codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
        }),
      }),
      this.addColumn({
        schema: 'public',
        table: 'User',
        column: col('personalUploadExpiresAt', 'timestamptz(3)', {
          codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
        }),
      }),
      this.dropNotNull({ schema: 'public', table: 'Chat', column: 'userId' }),
      this.addCheckConstraint({
        schema: 'public',
        table: 'Chat',
        constraint: 'personal_chat_owner_required_b0908e79',
        expression: sql`"organizationId" IS NOT NULL OR "userId" IS NOT NULL`,
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
