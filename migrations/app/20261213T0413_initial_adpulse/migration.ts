#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/0b97c8d202e7d0462414da46bd00d33b92fc9f7a9bc539500a2ee80fcf3af4a7/contract';
import endContract from '../../snapshots/0b97c8d202e7d0462414da46bd00d33b92fc9f7a9bc539500a2ee80fcf3af4a7/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  checkExpression,
  col,
  primaryKey,
  sql,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<never, End> {
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createSchema({ schema: 'public' }),
      this.createTable({
        schema: 'public',
        table: 'Asset',
        columns: [
          col('bytes', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('chatId', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('cloudinaryAssetId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('format', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('generationId', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('headline', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('height', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('kind', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('parentId', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('publicId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('userId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('width', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression('Asset_kind_check_23a405b2', sql`"kind" IN ('upload', 'result')`),
          checkExpression(
            'asset_kind_fields_800a316c',
            sql`(kind = 'upload' AND "parentId" IS NULL AND "generationId" IS NULL AND headline IS NULL AND bytes <= 10485760 AND format IN ('jpg', 'jpeg', 'png', 'webp')) OR (kind = 'result' AND "parentId" IS NOT NULL AND "generationId" IS NOT NULL AND "publicId" = 'generations/' || "generationId"::text)`,
          ),
          checkExpression(
            'asset_positive_dimensions_and_size_35c4a2f5',
            sql`width > 0 AND height > 0 AND bytes > 0`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'Chat',
        columns: [
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('lastActivityAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('selectedAssetId', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('title', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('userId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'CreditEntry',
        columns: [
          col('amount', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('generationId', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('kind', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('month', 'date', { notNull: true, codecRef: { codecId: 'pg/date-string@1' } }),
          col('userId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression('CreditEntry_kind_check_95439bf8', sql`"kind" IN ('charge', 'refund')`),
          checkExpression('credit_entry_positive_amount_2612d8b9', sql`amount > 0`),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'Generation',
        columns: [
          col('action', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('chatId', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('error', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('finishedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('idempotencyKey', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('messageId', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('providerInput', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('providerTaskId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('sourceAssetId', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('startedAt', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('status', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('userId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'Generation_action_check_b767a645',
            sql`"action" IN ('generate', 'edit', 'background', 'remove', 'fill')`,
          ),
          checkExpression(
            'Generation_status_check_d0e38641',
            sql`"status" IN ('queued', 'running', 'succeeded', 'failed')`,
          ),
          checkExpression(
            'generation_status_times_2702a6ac',
            sql`(status = 'queued' AND "startedAt" IS NULL AND "finishedAt" IS NULL) OR (status = 'running' AND "startedAt" IS NOT NULL AND "finishedAt" IS NULL) OR (status IN ('succeeded', 'failed') AND "startedAt" IS NOT NULL AND "finishedAt" IS NOT NULL)`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'Message',
        columns: [
          col('action', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('chatId', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('idempotencyKey', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('photoAssetId', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('role', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('sourceAssetId', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('text', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('userId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'Message_action_check_25aff48d',
            sql`"action" IN ('generate', 'edit', 'background', 'remove')`,
          ),
          checkExpression('Message_role_check_207dfd80', sql`"role" IN ('user', 'assistant')`),
          checkExpression(
            'message_input_required_f130e65f',
            sql`(action <> 'generate' OR "photoAssetId" IS NOT NULL) AND (action NOT IN ('edit', 'background', 'remove') OR "sourceAssetId" IS NOT NULL)`,
          ),
          checkExpression(
            'message_prompt_limits_cbbb987c',
            sql`role <> 'user' OR text IS NULL OR (char_length(text) <= 500 AND text !~ '^[[:space:]]|[[:space:]]$')`,
          ),
          checkExpression(
            'message_prompt_required_5f5eec2e',
            sql`action NOT IN ('generate', 'edit') OR (text IS NOT NULL AND text ~ '[^[:space:]]')`,
          ),
          checkExpression(
            'message_role_fields_4c5f6862',
            sql`(role = 'user' AND action IS NOT NULL AND "idempotencyKey" IS NOT NULL) OR (role = 'assistant' AND action IS NULL AND text IS NOT NULL AND text ~ '[^[:space:]]')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'MonthlyUsage',
        columns: [
          col('month', 'date', { notNull: true, codecRef: { codecId: 'pg/date-string@1' } }),
          col('used', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('userId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['userId', 'month']),
          checkExpression('monthly_usage_first_day_e3ce38e8', sql`EXTRACT(DAY FROM month) = 1`),
          checkExpression('monthly_usage_nonnegative_d36d1cc4', sql`used >= 0`),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'User',
        columns: [col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } })],
        constraints: [primaryKey(['id'])],
      }),
      this.addUnique({
        schema: 'public',
        table: 'Asset',
        constraint: 'Asset_cloudinaryAssetId_key',
        columns: ['cloudinaryAssetId'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'Asset',
        constraint: 'Asset_generationId_key',
        columns: ['generationId'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'Asset',
        constraint: 'Asset_id_chatId_key',
        columns: ['id', 'chatId'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'Asset',
        constraint: 'Asset_publicId_key',
        columns: ['publicId'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'Chat',
        constraint: 'Chat_id_userId_key',
        columns: ['id', 'userId'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'CreditEntry',
        constraint: 'CreditEntry_generationId_kind_key',
        columns: ['generationId', 'kind'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'Generation',
        constraint: 'Generation_id_chatId_key',
        columns: ['id', 'chatId'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'Generation',
        constraint: 'Generation_userId_idempotencyKey_key',
        columns: ['userId', 'idempotencyKey'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'Message',
        constraint: 'Message_id_chatId_key',
        columns: ['id', 'chatId'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'Message',
        constraint: 'Message_userId_idempotencyKey_key',
        columns: ['userId', 'idempotencyKey'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Asset',
        index: 'Asset_chatId_userId_idx_78a5fc80',
        columns: ['chatId', 'userId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Asset',
        index: 'Asset_generationId_chatId_idx_0e915260',
        columns: ['generationId', 'chatId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Asset',
        index: 'Asset_parentId_chatId_idx_8ae575da',
        columns: ['parentId', 'chatId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Chat',
        index: 'Chat_selectedAssetId_id_idx_ec52ee4b',
        columns: ['selectedAssetId', 'id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Chat',
        index: 'Chat_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Chat',
        index: 'Chat_userId_lastActivityAt_id_idx_86bdd9cb',
        columns: ['userId', 'lastActivityAt', 'id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'CreditEntry',
        index: 'CreditEntry_userId_month_idx_3048d3ae',
        columns: ['userId', 'month'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Generation',
        index: 'Generation_chatId_userId_idx_78a5fc80',
        columns: ['chatId', 'userId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Generation',
        index: 'Generation_messageId_chatId_idx_1f8952f4',
        columns: ['messageId', 'chatId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Generation',
        index: 'Generation_messageId_idx_3cdded8d',
        columns: ['messageId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Generation',
        index: 'Generation_sourceAssetId_chatId_idx_641bf39c',
        columns: ['sourceAssetId', 'chatId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Generation',
        index: 'generation_active_by_time_856e96bb',
        columns: ['createdAt', 'id'],
        extras: { where: sql`status IN ('queued', 'running')` },
      }),
      this.createIndex({
        schema: 'public',
        table: 'Generation',
        index: 'generation_fill_once_5679121e',
        columns: ['sourceAssetId', 'action'],
        extras: {
          where: sql`action = 'fill' AND status IN ('queued', 'running', 'succeeded')`,
          unique: true,
        },
      }),
      this.createIndex({
        schema: 'public',
        table: 'Message',
        index: 'Message_chatId_createdAt_id_idx_b3ce5307',
        columns: ['chatId', 'createdAt', 'id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Message',
        index: 'Message_chatId_userId_idx_78a5fc80',
        columns: ['chatId', 'userId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Message',
        index: 'Message_photoAssetId_chatId_idx_52488908',
        columns: ['photoAssetId', 'chatId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Message',
        index: 'Message_sourceAssetId_chatId_idx_641bf39c',
        columns: ['sourceAssetId', 'chatId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'MonthlyUsage',
        index: 'MonthlyUsage_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Asset',
        foreignKey: {
          name: 'Asset_chatId_userId_fkey',
          columns: ['chatId', 'userId'],
          references: { schema: 'public', table: 'Chat', columns: ['id', 'userId'] },
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Asset',
        foreignKey: {
          name: 'Asset_generationId_chatId_fkey',
          columns: ['generationId', 'chatId'],
          references: { schema: 'public', table: 'Generation', columns: ['id', 'chatId'] },
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Asset',
        foreignKey: {
          name: 'Asset_parentId_chatId_fkey',
          columns: ['parentId', 'chatId'],
          references: { schema: 'public', table: 'Asset', columns: ['id', 'chatId'] },
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Chat',
        foreignKey: {
          name: 'Chat_selectedAssetId_id_fkey',
          columns: ['selectedAssetId', 'id'],
          references: { schema: 'public', table: 'Asset', columns: ['id', 'chatId'] },
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Chat',
        foreignKey: {
          name: 'Chat_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'CreditEntry',
        foreignKey: {
          name: 'CreditEntry_userId_month_fkey',
          columns: ['userId', 'month'],
          references: { schema: 'public', table: 'MonthlyUsage', columns: ['userId', 'month'] },
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Generation',
        foreignKey: {
          name: 'Generation_chatId_userId_fkey',
          columns: ['chatId', 'userId'],
          references: { schema: 'public', table: 'Chat', columns: ['id', 'userId'] },
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Generation',
        foreignKey: {
          name: 'Generation_messageId_chatId_fkey',
          columns: ['messageId', 'chatId'],
          references: { schema: 'public', table: 'Message', columns: ['id', 'chatId'] },
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Generation',
        foreignKey: {
          name: 'Generation_sourceAssetId_chatId_fkey',
          columns: ['sourceAssetId', 'chatId'],
          references: { schema: 'public', table: 'Asset', columns: ['id', 'chatId'] },
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Message',
        foreignKey: {
          name: 'Message_chatId_userId_fkey',
          columns: ['chatId', 'userId'],
          references: { schema: 'public', table: 'Chat', columns: ['id', 'userId'] },
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Message',
        foreignKey: {
          name: 'Message_photoAssetId_chatId_fkey',
          columns: ['photoAssetId', 'chatId'],
          references: { schema: 'public', table: 'Asset', columns: ['id', 'chatId'] },
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Message',
        foreignKey: {
          name: 'Message_sourceAssetId_chatId_fkey',
          columns: ['sourceAssetId', 'chatId'],
          references: { schema: 'public', table: 'Asset', columns: ['id', 'chatId'] },
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'MonthlyUsage',
        foreignKey: {
          name: 'MonthlyUsage_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'User', columns: ['id'] },
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
