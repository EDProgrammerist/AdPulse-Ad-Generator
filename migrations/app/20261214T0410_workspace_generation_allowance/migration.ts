#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/491744a68a7eebab84066704f0a42631482d6838786c5113b9978eae8ebcc409/contract';
import startContract from '../../snapshots/491744a68a7eebab84066704f0a42631482d6838786c5113b9978eae8ebcc409/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/efcc942bcd40dcd5f6eb0a05664bdd6948839b2bf0df5c2904d4b3b712453d1f/contract';
import endContract from '../../snapshots/efcc942bcd40dcd5f6eb0a05664bdd6948839b2bf0df5c2904d4b3b712453d1f/contract.json' with { type: 'json' };
import { Migration, MigrationCLI, col } from '@prisma/orm-postgres/migration';
import postgres from '@prisma/orm-postgres/runtime';
import { contractFromJson } from '@prisma/orm-postgres/static';

const migrationDb = postgres({ contract: contractFromJson<End>(endContract) });

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      ...this.renameColumn({
        schema: 'public',
        table: 'MonthlyUsage',
        column: 'userId',
        to: 'payerId',
      }),
      this.dropConstraint({
        schema: 'public',
        table: 'CreditEntry',
        constraint: 'CreditEntry_userId_month_fkey',
        kind: 'foreignKey',
      }),
      this.dropConstraint({
        schema: 'public',
        table: 'MonthlyUsage',
        constraint: 'MonthlyUsage_userId_fkey',
        kind: 'foreignKey',
      }),
      this.dropIndex({
        schema: 'public',
        table: 'CreditEntry',
        index: 'CreditEntry_userId_month_idx_3048d3ae',
      }),
      this.dropIndex({
        schema: 'public',
        table: 'MonthlyUsage',
        index: 'MonthlyUsage_userId_idx_a489d58a',
      }),
      this.addColumn({
        schema: 'public',
        table: 'CreditEntry',
        column: col('payerId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
      }),
      this.dataTransform(migrationDb.contract, 'backfill-CreditEntry-payerId', {
        backfillsColumn: { schema: 'public', table: 'CreditEntry', column: 'payerId' },
        check: () => migrationDb.sql.public.CreditEntry.select('id').where((f, sql) => sql.eq(f.payerId, null)).limit(1),
        run: () => migrationDb.raw.sql`UPDATE "CreditEntry" SET "payerId" = "userId" WHERE "payerId" IS NULL`
          .affectedCount().build(),
      }),
      this.setNotNull({ schema: 'public', table: 'CreditEntry', column: 'payerId' }),
      this.createIndex({
        schema: 'public',
        table: 'CreditEntry',
        index: 'CreditEntry_payerId_month_idx_dbfc57ab',
        columns: ['payerId', 'month'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'CreditEntry',
        foreignKey: {
          name: 'CreditEntry_payerId_month_fkey',
          columns: ['payerId', 'month'],
          references: { schema: 'public', table: 'MonthlyUsage', columns: ['payerId', 'month'] },
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
