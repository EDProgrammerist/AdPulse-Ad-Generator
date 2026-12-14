# AdPulse data model

AdPulse saves conversations, images, jobs, and credit history in Postgres. Clerk owns identity, team membership, subscriptions, and plan feature grants. Cloudinary owns the image files.

## 1 · What the app remembers

| What | Where | Rule |
|---|---|---|
| Identity and sessions | Clerk | AdPulse creates a local `User` with the Clerk ID on the first saved action. |
| Active Personal or Team plan and features | Clerk Billing | Read the verified workspace's subscription for plan-sensitive requests. `lib/plans.ts` defines generation quotas. |
| Conversations | `Chat` | Keep the creator, owning context, title, latest submission time, and selected image. |
| Submitted prompts, paid actions, and substantive replies | `Message` | Read in order and show each sender in team chats. Derive progress text from job status. |
| Uploaded photos, generated ads, and edited images | `Asset` and Cloudinary | Keep storage IDs, image metadata, and ancestry in Postgres. Keep pixels in Cloudinary. |
| Work in progress and its outcome | `Generation` | Track one job per image, including its exact input, status, and recovery details. |
| Credit charges and refunds | `CreditEntry` | Append one entry per event and retain its job reference through operational cleanup. |
| Net credits used in a UTC month | `MonthlyUsage` | Maintain a counter in the same transaction as each credit entry. |

Derive preview and download URLs when needed. Square and 4:5 crops, download formats, and headline rendering use a signed transformation of a saved image. Store the headline text on the asset. Save a 16:9 generative fill as its own image. Unsubmitted prompts and crop previews stay in the current editor session by default.

## 2 · Diagram

```mermaid
erDiagram
  User ||--o{ Chat : creates
  Chat ||--o{ Message : contains
  Chat ||--o{ Asset : contains
  Chat ||--o{ Generation : contains
  Asset |o--o| Chat : selected_by
  Message |o--o{ Generation : requests
  Asset ||--o{ Generation : is_input_to
  Generation |o--o| Asset : produces
  Asset |o--o{ Asset : is_parent_of
  MonthlyUsage ||--o{ CreditEntry : totals
  Generation |o..o{ CreditEntry : correlates_by_job_id

  User {
    text id PK
  }
  Chat {
    uuid id PK
    text userId FK
    text organizationId
    uuid selectedAssetId FK
  }
  Message {
    uuid id PK
    uuid chatId FK
    text userId
  }
  Asset {
    uuid id PK
    uuid chatId FK
    text userId
    uuid parentId FK
    uuid generationId FK
  }
  Generation {
    uuid id PK
    uuid chatId FK
    text userId
    uuid messageId FK
    uuid sourceAssetId FK
  }
  MonthlyUsage {
    text payerId PK
    date month PK
    int used
  }
  CreditEntry {
    uuid id PK
    text userId
    text payerId FK
    date month FK
    uuid generationId
    CreditKind kind
    int amount
  }
```

`CreditEntry.generationId` is a historical job reference. The diagram shows it as a dotted association. Entries remain readable after the corresponding job is removed.

## 3 · Tables and rules

Use UUIDs for app-generated IDs, text for Clerk IDs, and `timestamptz` for event times. All columns are required unless marked nullable. The authenticated Clerk session supplies the active context. Personal queries use the caller's `userId` and a null `organizationId`. Team queries use the active organization ID. The same 404 covers missing and inaccessible chats and resources.

### User

| Column | Type | Rule |
|---|---|---|
| `id` | text, primary key | Clerk user ID. Create the row in the transaction that first saves the user's data. |

The user row anchors ownership without duplicating account details. Its Personal upload expiry tracks when the newest signed Cloudinary upload can no longer create an image.

### Chat

| Column | Type | Rule |
|---|---|---|
| `id` | UUID, primary key | Identifies the conversation. |
| `userId` | text, foreign key | Creator in `User` and owner when the chat is Personal. |
| `organizationId` | text, nullable | Owning Clerk organization. Null identifies a Personal chat. |
| `title` | text | Default to the first prompt, shortened for the sidebar. |
| `selectedAssetId` | UUID, nullable | Selected result in this chat. |
| `createdAt` | timestamptz | Set when the first prompt is saved. |
| `lastActivityAt` | timestamptz | Set when a user submission is accepted. Use it to order recent chats. |

Create the chat and its first message in the same transaction. Opening New Chat starts a draft. Order the sidebar by the latest user submission and index `(userId, lastActivityAt, id)` and `(organizationId, lastActivityAt, id)` for its two contexts.

### Message

| Column | Type | Rule |
|---|---|---|
| `id` | UUID, primary key | Identifies one transcript entry. |
| `chatId` | UUID, foreign key | The chat that owns this transcript entry. |
| `userId` | text | The Clerk ID of the contributor. Look up the team's prompt author labels in Clerk. |
| `role` | enum | `user` or `assistant`. Store an assistant row when the app produces substantive text. |
| `action` | enum, nullable | `generate`, `edit`, `background`, or `remove` for user requests. Null for assistant text. |
| `text` | text, nullable | A submitted user prompt is trimmed and capped at 500 characters. Generate and Edit require text. An action with fixed behavior may omit it. Assistant text must be nonempty. |
| `photoAssetId`, `sourceAssetId` | UUID, nullable | Photo supplied with the request and ad being edited, respectively. Either reference must point to the same chat. Generate requires a photo. Edit, Background, and Remove require a source ad. |
| `idempotencyKey` | text, nullable | Required for a user request and unique per user when present. Retain the key when resending the same request. |
| `createdAt` | timestamptz | Index `(chatId, createdAt, id)` for a stable transcript order. |

One Generate message groups the jobs for its variations. A retry uses that same message and creates a fresh job with its own request key. A retry of a preview-only job stays in the preview.

### Asset

| Column | Type | Rule |
|---|---|---|
| `id` | UUID, primary key | AdPulse image reference. |
| `chatId` | UUID, foreign key | The chat that owns this image. |
| `userId` | text | The user who uploaded the image or initiated its generation. |
| `kind` | enum | `upload` or `result`. |
| `parentId` | UUID, nullable | Source image in the same chat. Required for a result. |
| `generationId` | UUID, nullable, unique | Job that produced the result. Required for a result and must belong to the same chat. |
| `cloudinaryAssetId`, `publicId` | text, unique | Verified provider identifiers. Generated results use `generations/<generationId>`. |
| `width`, `height`, `bytes` | positive integers | Confirmed image dimensions and size. Uploads are limited to 10 MB. |
| `format` | text | Confirmed image format. Accept JPG, PNG, and WebP uploads. |
| `headline` | text, nullable | Editable presentation text on an ad result. Render it with a signed transformation. |
| `createdAt` | timestamptz | Time the confirmed image was saved. |

Create uploads with both `parentId` and `generationId` null. Create results with both populated. Store authenticated assets and sign URLs for authorized reads. Keep image identifiers and pixels immutable once the asset is saved.

### Generation

| Column | Type | Rule |
|---|---|---|
| `id` | UUID, primary key | Identifies one attempt to produce one image. |
| `chatId` | UUID, foreign key | The chat that owns this job and its result. |
| `userId` | text | The user who started this attempt. Its charge records the payer separately. |
| `messageId` | UUID, nullable | The originating message in the same chat. Preview-only jobs can omit it. |
| `action` | enum | `generate`, `edit`, `background`, `remove`, or `fill`. |
| `sourceAssetId` | UUID | The exact input image in the same chat. |
| `providerInput` | text | The prompt or transformation instructions fixed when the job is queued. |
| `status` | enum | `queued`, `running`, `succeeded`, or `failed`. |
| `idempotencyKey` | text | Unique per chat. Attempt keys identify the message, action or slot, and attempt number. Teammates retrying the same failed attempt resolve to one successor. |
| `providerTaskId` | text, nullable | Provider's task ID when available. |
| `error` | text, nullable | Short, safe reason for a failed job. |
| `createdAt`, `startedAt`, `finishedAt` | timestamptz | Start and finish are nullable until their transitions. Terminal jobs have a finish time. |

Claim a queued job only when it still has the expected status. Save the result and transition the job to succeeded in one transaction. Keep a partial unique index on `(sourceAssetId, action)` for the 16:9 fill when status is queued, running, or succeeded. A failed fill can be retried. Index jobs by message for polling and active jobs by time for recovery. [PostgreSQL partial indexes](https://www.postgresql.org/docs/current/indexes-partial.html)

### CreditEntry

| Column | Type | Rule |
|---|---|---|
| `id` | UUID, primary key | Identifies one credit event. |
| `userId` | text | The actor who requested the generation attempt. |
| `payerId`, `month` | text, date | Reference the relevant `MonthlyUsage` row together. |
| `generationId` | UUID | Stable reference recorded at charge time. It can outlive the job row. |
| `kind` | enum | `charge` or `refund`. |
| `amount` | positive integer | Use the original charge amount for a refund. |
| `createdAt` | timestamptz | When the event occurred, even if `month` is earlier. |

Enforce one charge and at most one refund per job with `UNIQUE (generationId, kind)`. To refund, read the original charge and copy its actor, payer, month, and amount. Keep entries append-only during normal operation. Index `(payerId, month)` for audits. Charges written before workspace billing continue to use the original Personal payer, including jobs submitted in a team at the time.

### MonthlyUsage

| Column | Type | Rule |
|---|---|---|
| `payerId` | text | The verified Clerk user ID for Personal or organization ID for Team. Part of the primary key. |
| `month` | date | First day of the UTC calendar month. Part of the primary key. |
| `used` | nonnegative integer | Sum of charges minus refunds in `CreditEntry` for this payer and month. |

For each paid request, conditionally increment `used` only if the resulting total fits the active workspace's limit from `lib/plans.ts`. A single guarded update serializes requests from different chats or team members against the same payer row. An upgrade or downgrade changes the ceiling for that month and preserves its usage. Each generated variation, edit, background change, removal, or new 16:9 fill costs one. Stored fills, ordinary crops, headlines, and downloads use no generations. [PostgreSQL transaction isolation](https://www.postgresql.org/docs/17/transaction-iso.html#XACT-READ-COMMITTED)

### Same-chat references

- `Message`, `Asset`, and `Generation` reference `Chat.id` and inherit access through that parent.
- `Chat` references its selection by `(selectedAssetId, id)` against `Asset(id, chatId)`. Validate that the selection is a result.
- `Message` references its photo and its source ad by `(assetId, chatId)`. `Asset.parentId` and `Generation.sourceAssetId` use the same rule.
- `Generation` references its message by `(messageId, chatId)`. `Asset` references its producing job by `(generationId, chatId)`.
- Declare the matching unique keys on referenced column pairs. Keep nullable references optional with PostgreSQL's default matching behavior. [PostgreSQL foreign keys](https://www.postgresql.org/docs/current/ddl-constraints.html#DDL-CONSTRAINTS-FK)

## 4 · Main flows

### Submit a prompt or paid action

1. **Network** — Authenticate the user and check the session's active context against the referenced chat and images. Confirm any new upload against the uploader and active context, the provider's image metadata, and the input limits.
2. **Transaction** — Ensure the local user exists. Create the chat and upload record if needed. Save a message for a new transcript entry or reuse the original on retry. Preview-only work can queue directly. Insert the queued jobs, conditionally increase the monthly counter, and append one charge entry per accepted job. Update the chat's activity time for an accepted user submission.
3. If the counter update exceeds the payer's limit, roll back the entire submission. An existing request key resolves to the original submission or attempt within the active context. An upload confirmed before the transaction can be left unreferenced if the write rolls back.

### Run or recover a job

1. **Transaction** — Move `queued` to `running` if the job can still be claimed.
2. **Network** — Start the provider operation after commit. If the start result is uncertain, look for the deterministic result ID until the deadline. Only send one paid start per job. Persist the provider task ID in its own write when it arrives.
3. **Transaction** — On success, save the confirmed result and mark the job succeeded. For a new ad or edit, auto-select the result only if the chat has no selection or still selects the job's input image. A preview-only fill is displayed as a rendition of its source ad.
4. **Transaction** — On failure, transition the job to failed once, append a refund against its original charge, and decrement that original month's counter. A December charge refunded in January adjusts December. A new January retry uses January's allowance.

### Display the Studio

Read chats in the active context, then load their messages, jobs, and images. Team transcript prompts display their authors. Derive result and failure cards from job state. Cheap crops, downloads, and headline changes use the existing asset and cost zero credits.

## 5 · Versions

**Proposed** — Generative edits form a tree through `Asset.parentId`. Editing the same image twice creates siblings. Keep an original upload available so the first variation and any later versions can be traced back to their input. A 16:9 fill of a selected ad is a child asset and belongs in that ad's preview. Derive version labels from the parent and action. The timeline and selection behavior for switching among branches still need review.

## 6 · Deleting an account

Studio lets the owner delete a Personal chat. The chat is marked for deletion before cleanup, so existing jobs can settle and new writes to that chat are rejected. Cloudinary cleanup uses the asset list and deterministic job results. After cleanup, Postgres removes the messages, assets, jobs and chat together. Its credit entries and monthly usage remain in the ledger.

Account deletion checks all Clerk team memberships and requires another active admin in each team the user administers. A Postgres guard prevents competing account deletions from removing both admins and blocks new Studio writes by a departing user. Existing jobs settle through the ordinary credit and refund flow. The account waits for outstanding Personal upload signatures to expire and includes unsubmitted uploads under the user's Personal prefix.

`DeletionImage` retains the verified Cloudinary asset ID and progress until the database purge commits. `AccountDeletion` keeps a digest of the user ID and the committed cleanup stage. Cleanup removes app-managed Personal images and backups first, then Personal chats, the Personal credit ledger and usage, and the thin `User` row. Team chats clear the departing creator's local `User` reference and keep their messages, images, actor attribution and team-payer credits. A Personal chat always has an owner. Clerk identity deletion runs after the Postgres cleanup commits, and a retry resumes from the recorded stage. Clerk's own self-deletion setting must be switched off so users take the AdPulse cleanup path.

## 7 · Decisions and trade-offs

| Decision | Benefit and cost |
|---|---|
| Thin `User` row created with the first write | Ownership is explicit and Clerk stays authoritative. The first write must ensure the owner exists. |
| Chat saved on the first prompt | The sidebar reflects submitted work. Draft recovery across sessions is outside this default. |
| Chat ownership and same-chat references | Clerk authorizes a Personal or team context. Postgres rejects cross-chat links, while several users can contribute to the same chat. |
| One asset table for uploads and results | The same fields and lineage can represent every image. Rules depend on asset kind. |
| Separate `Generation`, `CreditEntry`, and `MonthlyUsage` | Job cleanup cannot erase a charge or refund, and concurrent submissions can enforce one monthly limit. Each charge or refund must update all three records atomically. |

## 8 · Before implementation

- Confirm chat draft behavior and how users navigate branches and saved renditions.
- Decide how long an unreferenced upload can stay in Cloudinary and how cleanup accounts for submissions still in progress.
- HD downloads currently deliver the full available rendition without upscaling.
- When approving this model, reconcile the project note that currently describes `Generation` as the credit ledger.
- With the installed Prisma 8 versions, confirm the contract expresses the composite and partial constraints. Review the planned migration before applying it.
- Test ownership and same-chat failures, repeated submits, two submissions racing for the last credit, a mixed-success batch, and a refund across midnight UTC at the month boundary. Audit that each counter equals its ledger total and remains explainable after job cleanup.
