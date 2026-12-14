# 10 · Workspace billing and generation allowance

Status: done

**Request:**

> The Upgrade button opens Clerk's checkout, and limits and features come from the plan of whatever is open, Personal or a team, checked on the server every time. An unpaid team can invite people but not generate.
>
> Every paid action spends those monthly generations, gives them back when a job fails, and can never charge twice or go over the limit, even with a double click, a retry or five requests at once.
>
> Show the plan and generations left in the studio.

## Goal

A signed-in visitor can upgrade the appropriate workspace using Clerk checkout. Studio shows the current workspace's plan and remaining generations. Postgres charges that workspace once per accepted job and returns failed jobs' generations to the original allowance.

## Out of scope

Production activation or deployment, live payment tests, new dependencies, custom checkout, a local subscription mirror, per-member pricing, and AI upscaling. Keep the existing development-only Studio entry points and public pricing route.

## Decisions

- Personal uses Free or Pro from the pricing catalog. A team without a paid Team subscription can create the team and manage invitations with the existing Clerk role checks. It has zero generations and cannot start or retry generation, edits, background changes, removals, or new generative fill. A member's Personal plan never grants capacity or premium features to a team. An existing saved rendition can be viewed or exported under the workspace's current history and download limits.
- Team is one $49/month organization plan with a five-member cap and no per-seat fee. Configure the cap in Clerk. Check the documented treatment of an over-cap existing team in the development gateway. If it can subscribe with more than five active members, prevent new paid jobs until the membership is within the advertised cap, and show an explanatory status.
- Keep UTC calendar months from the existing ledger. A plan change changes the current month's ceiling without resetting usage. A downgrade below current usage shows zero remaining and denies new work. A refund always references the month and payer recorded on the original charge, even if the actor, active plan, or month has changed.
- Pro and Team can request two or four images per brief when they have enough remaining, with four selected initially if the remaining balance covers it. Free requests two. Preserve two as the default for requests from older clients, and preserve the stored variations on replay regardless of later plan changes. Each newly accepted variation, edit, background change, removal, or new 16:9 fill costs one generation. Cached fill, crop, headline, selection and download cost zero. A user-initiated retry after a refunded failure reserves one generation for the new attempt. A network retry or repeated click on that same request returns the same result without another charge.
- Free and unpaid teams can open the 10 most recently active chats. Preserve all saved chats and restore full access as soon as the active plan includes `full_history`. Restrict direct links to hidden chats and their assets on the server. Standard exports preserve the selected crop and headline and have a proposed 720 px longest-edge cap. HD exports use the full stored rendition when `hd_download` is present. Apply the standard cap to the result images delivered to Free viewers as well, so the browser does not receive an unrestricted original by using the preview or asset route. Use existing Cloudinary delivery and avoid enlarging the source.
- Keep the custom pricing cards. The Personal Pro button opens monthly user checkout for a signed-in Personal session. The Team button opens monthly organization checkout for an authorized billing admin in the selected team. Signed-out visitors can sign in and return to pricing. Personal users choosing Team can open the existing team setup flow. A member without billing permission can see the plan and ask a team admin to upgrade. Refresh the current workspace after checkout and let the next server read confirm the new subscription.

## Context

- [09 · Pricing page](09-pricing-page.md), [07 · Clerk teams](07-clerk-teams.md), [08 · Preview](08-preview-headline-resize-download.md), and [data model](../docs/data-model.md). Studio already checks context and has transactional reservations and refunds in `lib/data/studio/generations.ts`. Usage and ledger keys currently point at the submitting person, including jobs in a team. `lib/studio/variations.ts` currently recognizes exactly two slots.
- Installed Next.js 16.5.1, Clerk Next.js 7.15.0, Prisma CLI 8.0.0-rc.43 and PostgreSQL runtime 8.0.0-rc.28. Consulted Clerk billing and organization skills, the installed CheckoutButton and Billing API definitions, bundled Next.js `after()` guidance, and the Prisma 8 query and migration references.
- Read-only Clerk MCP inspection found that the connected AdPulse application has a development instance with both billing modes enabled. It currently has only the default Free User and Free Organization plans and no billing features. Configure the missing paid plans in development after approval. If the MCP configuration surface cannot set the seat cap or feature attachments, use the documented Clerk Dashboard controls in the development instance and verify the saved values before testing checkout. [Clerk checkout](https://clerk.com/docs/nextjs/reference/components/billing/checkout-button) · [Clerk seat limits](https://clerk.com/docs/guides/billing/seat-based-plans)

## Design

- **Principle** — Resolve the current payer and its entitlements on the server. Reserve generations and queue their jobs in one transaction.
- **Subscription resolution** — Derive the payer from the verified Studio session and the tab's expected context. For a plan-sensitive request, fetch the current payer's subscription via Clerk Backend with a timeout and validate payer, plan type, slug, status, period and feature slugs. Use one lookup per request when needed, with no cross-request cache for authorization. Clerk supplies the subscription and feature grants. Map recognized plan slugs to the numeric limits and pricing in `lib/plans.ts`. Check `four_variations`, `hd_download`, and `full_history` individually and attach them to both paid plans. Treat canceled plans as entitled through their reported period end and past-due or incomplete paid items as lacking paid access. On an unexpected Clerk failure, block new work and restricted access and show a recoverable error. Recognize a documented missing subscription or default free plan as Free Personal or unpaid Team. [Personal subscription reads](https://clerk.com/docs/reference/backend/billing/get-user-billing-subscription) · [Team subscription reads](https://clerk.com/docs/reference/backend/billing/get-organization-billing-subscription) · [Clerk lifecycle](https://clerk.com/docs/guides/development/webhooks/billing)
- **Data** — Plan the `workspace_generation_allowance` migration. Rename `MonthlyUsage.userId` to `payerId`, with Clerk's nonoverlapping user and organization IDs in the same `(payerId, month)` primary key. Drop the `User` foreign key on that column and its inverse relation since an organization payer is not a local user. Keep `CreditEntry.userId` as the actor. Add and backfill `CreditEntry.payerId` from its current `userId`, then use `(payerId, month)` for the foreign key and audit index. Preserve `UNIQUE (generationId, kind)`, the check against negative usage, and all existing amounts, months, and IDs. Historical team jobs used Personal allowances and stay on them, including refunds for jobs already in flight. New team jobs share the team row. `Generation.userId` stays the actor, including on retries, so membership attribution and worker ownership continue to work.
- **Reservation flow** — Authenticate and validate the selected context, payload and parent chat or asset. Resolve the plan and verify the input photo when needed [network calls]. Use the existing stable request IDs and retry attempt identifiers. In the existing transaction, resolve replays or collisions within the authorized context and attempt one conditional `INSERT … ON CONFLICT DO UPDATE … WHERE used + cost <= limit` on the payer and UTC month. Insert the whole accepted batch, its charges, and any new chat or transcript entries before committing. Recheck a scoped replay after a uniqueness conflict or quota race when the original request may have just committed. Reject reuse of a request ID for a changed input or variation count. The payer row serializes requests from different members and chats. [PostgreSQL 17 transaction isolation](https://www.postgresql.org/docs/17/transaction-iso.html#XACT-READ-COMMITTED)
- **Job flow** — Continue claiming jobs with a conditional status transition, starting Cloudinary after commit [network call], and recovering uncertain starts using the deterministic result ID. A failure transaction records a single refund and decrements the original payer and month from the charge row. A job that already succeeded or failed cannot transition or refund again. Already queued work still completes or refunds after an entitlement change. Keep the sweeper usable without a Clerk request session.
- **Studio display** — Use two existing Badge styles near the current workspace/account area for the plan name and lightning-icon generation count, with text such as “Pro” and “148 generations left”. On a phone, move the badges to a wrapping second header row. Use current paper, ink, mint, mono and spacing tokens, including `--surface-paper`, `--color-ink`, `--surface-mint`, `--font-label`, `--size-8` and `--size-12`. Show “Team unpaid” and “0 generations left” for an unsubscribed team. Use a small protected, context-bound, no-store usage read for initial state and updates after a successful submission, failed job, context change, checkout, and periodic refresh while the tab is visible for other team members' activity. Let the server report no balance while it is unavailable, and use the existing UI error states. Discard out-of-order responses from old contexts or earlier refreshes.
- **Invariants** — All resource access still starts from the verified chat scope. Preserve prompt authors and job actors while tracking the payer separately. A quota check, jobs and ledger entries commit together. Attempts move forward only. Distinct paid attempts cost once each, shared jobs do not re-start, assets remain immutable, and image transformations that generate new pixels stay on the existing job path. Verify all trust boundaries with the existing schemas.
- **Failure modes** — An unconfirmed plan starts no work. A denied or rolled-back reservation leaves no job or charge. Repeat or competing requests return the existing work or a quota response. An uncertain Cloudinary start is recovered by the existing lookup and deadline, and a terminal failure refunds once. History restrictions never delete data. Do not continue to checkout with an unknown plan ID, mismatched price or mismatched team context.
- **Trade-off** — The fresh Clerk read costs a server round trip for plan-sensitive requests. It lets the active workspace's entitlement change take effect without a local webhook mirror or relying on a previously rendered plan. The database serializes spend for the plan read on that request. If a plan downgrade occurs during work already authorized, preserve that reservation and use the current plan for later requests.

## Cost

Development Clerk test gateway only. Use real Postgres rows and simulated queue state transitions or Cloudinary requests the provider rejects before starting a job to exercise concurrency and refunds. Budget zero real generations and zero live charges. A standard export check may read an existing authorized sample through Cloudinary.

## Steps

- [x] 1. Configure and verify the Pro and Team plans and features in Clerk development. Resolve and validate both monthly checkout plan IDs and prices. Confirm fixed team price and five-member limit.
- [x] 2. Author and review the preserving migration. Wire shareable allowances and ledger-backed refunds into the existing transaction, and run migration and concurrency checks against a development database with representative legacy rows.
- [x] 3. Build checkout, per-request plan and feature checks, two/four variations, history and export gates, and the Studio meter. Exercise those entry points in Personal and multiple team contexts.
- [x] 4. Run the database and browser verification, compare the Studio header at desktop and phone widths, and update this plan, the index, and the data model documentation. Propose updating the old Personal-only billing decisions in AGENTS.md.

## Files

- Update `lib/plans.ts`, `lib/entitlements.ts`, the existing Studio routes and their corresponding modules in `lib/data/studio/` and `lib/studio/`, the billing action in `app/pricing/`, the Studio loader, controls and header, and the existing generation-check script. Reuse `lib/jobs/` recovery and Cloudinary delivery when possible.
- Create the protected usage read and a development ledger audit/check entry point where the existing scripts cannot cover the behavior. Update `prisma/contract.prisma` and its generated artifacts, add the migration, and update `docs/data-model.md`. Change `.env.example` only if the confirmed checkout design needs instance-specific configuration.

## Acceptance criteria

- Signed-out users can return from sign-in to pricing. Personal and authorized Team upgrades open the correct Clerk checkout drawer at $19 and $49 per month respectively, and Studio shows the verified plan and quota after checkout.
- Free Personal sees 10 monthly generations and two variations, Pro sees 200 and up to four, and Team sees 600 shared and up to four. A free organization can send invitations and cannot start or retry a paid action even if its active member has Personal Pro.
- Premium export and full history depend on the verified active plan and also hold when the endpoints are called directly. Switching Personal or team contexts does not expose another workspace's plan, data, or allowance.
- Concurrent requests, duplicate clicks, transport retries, and explicit retries of a failed job preserve both the monthly quota and the ledger. Job failure returns exactly one credit per failed job to its original payer and month.

## Verification

- Run `npm run lint`, `npm run typecheck`, `npm run build`, and `git diff --check`. Review the migration operations, verify legacy row counts, totals and relations, and check `npx prisma migration status` on the approved development target.
- Run the existing generation job checks plus a database ledger audit. With insufficient headroom for all jobs, race five distinct requests across different chats and two members of one team. Verify the exact accepted count, one charge per accepted attempt, no job for rejected work, and `used = charges - refunds`. Race identical requests at the quota boundary, race multiple retries of the same failed attempt, and race failure completion and duplicate failure calls. Verify a partial four-variation failure, a cross-month refund, month rollover, legacy in-flight refunds, and Personal/Team balances staying independent.
- Playwright at 1440 and 390 px. Visually check the badge layout, the signed-out and admin/member checkout paths in the development gateway, no generation through an unpaid team, stable tab context, the meter after submit/failure/scope switch, and direct history, export, and variation requests. Verify a recent Free chat is available, an older one returns the usual missing response, and it is restored on upgrade. Check actual downloaded dimensions with an existing larger asset. Check that a stale Personal Pro session cannot authorize Team work.

## Risks and open questions

- The approved 10-chat history window and 720 px standard export cap apply to Free Personal and unpaid teams. The migration preserves historical charges on their original payer, so a new team allowance starts at zero used.
- Only a development Clerk instance was found. Production checkout requires separate rollout approval and configured payment processing.

## Result

The custom pricing cards open Clerk checkout for the active payer. Studio shows the plan and remaining generations and enforces plan-sensitive operations server-side. The Team plan is fixed at $49 a month and inherits the development instance's existing five-member cap. The server also checks the active member count before allowing generation on a paid Team plan. The Clerk Backend subscription endpoints scope the lookup to the verified user or organization, and the resolver checks that returned items agree with Clerk's opaque billing payer ID.

The development migration preserved 14 usage rows, 36 charge rows, and 13 refund rows with a net total of 23. Prisma migration status reported up to date. The generation-job checks passed on the project's Node 24, including five-way concurrent requests across two teammates and five chats, rejection of excess reservations, duplicate retries, partial failure, and cross-month and legacy refunds. The ledger audit found no counter or refund mismatches.

Playwright verified the public sign-in return URL, the 1440 and 390 px Studio layouts, the unpaid team's invitation form and generation denial, and checkout permission for an admin versus a member. Pro and Team test payments completed and Studio showed 200 and 600 generations respectively. Two team members read the shared allowance. The meter moved from 600 to 599 to 600 on a reservation and refund made with the same job and credit code. Free requests for four variations and direct access to the eleventh chat were denied. After upgrade, four variations were offered and the older chat returned. An authenticated test sample exported at a 720 px longest edge under Free and at its original 1122 × 1402 resolution under Pro. No live payments or AI generations were used. The test fixture used one authenticated Cloudinary upload for export verification.

Lint passed with four existing Modernize hook warnings. Typecheck, production build, and whitespace checks passed. Studio and checkout verification ran against the development instance only.

One-pass request — Add Clerk checkout and verified Personal or Team plan access to AdPulse. Let unpaid teams invite people, charge the active workspace atomically per generation, refund failures once, and show the plan and remaining quota in Studio.

## What we learned

The actor belongs on the job and credit record for attribution. The payer and UTC month belong on the charge so the quota guard can serialize across a team's chats and failures can refund the exact original allowance. Keeping that reference on each ledger entry also preserves the meaning of charges written before shared team billing.
