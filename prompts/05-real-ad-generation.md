# 05 · Real ad generation

Status: done

<!-- review → approved → done, or dropped. Only the user approves. -->

**Request**

> Generate real ads with Cloudinary's image generation using the cloudinary skills and the GPT Image 2.5 model.
>
> Whenever the user sends a prompt, in a new chat or in one they already have, make 2 variations from that chat's product photo, save each one as its own private image in Cloudinary, and show each one in the chat as it goes from waiting to generating to done or failed, with a way to retry the failed ones.

## Goal

Each accepted prompt in Studio produces two independent ad variations based on the verified product photo attached to that message. Users can follow both in the conversation, see each image as soon as it is ready, and retry a failed variation by itself. Jobs and results survive reloads.

## Out of scope

Production Studio launch and deployment, subscription checkout, four-variation generation, new editing actions, and automatic deletion of old assets.

## Decisions

- Build in the existing signed-in, development-only Studio. Each new or follow-up prompt requests two variations for both plans. Use the current product photo when sending a prompt, including an explicitly uploaded replacement. A retry uses the original message's source photo and prompt even if the user has since changed them. Existing messages and seeded examples remain readable.
- Pin Cloudinary's `gpt-image-2.5-flare-edit` model through `model.id` on `image_to_image`. Flare is the faster documented GPT Image 2.5 variant. Request square PNG at 1K and leave the seed unset so Cloudinary can vary each request. Pass the verified photo as a managed-asset reference by Cloudinary asset ID. [Cloudinary models for reference images](https://production.cloudinary.com/documentation/image_generation_addon#models_for_generating_images_from_reference_images)
- Save each result as `authenticated`. The existing project notes report that managed generation can ignore the preset's requested delivery type and create a public `upload` asset before rename. Request `target_type: temporary` and pass the validated temporary result URL to Cloudinary's authenticated Upload API with `overwrite=false`. Keep the provider URL out of browser responses and logs. Verify the final asset's delivery type and exact public ID before marking it Done. [Image Generation API](https://production.cloudinary.com/documentation/image_generation_api_reference) · [Authenticated Cloudinary media](https://cloudinary.com/documentation/control_access_to_media)
- Use the existing monthly ledger from the first provider call. Read the `pro` plan through Clerk's server-side `has()` and centralize limits as 10 Free and 200 Pro, per UTC calendar month. Keep the charge and refund path in scope and leave checkout and pricing changes for separate work. [Clerk Billing for Next.js](https://clerk.com/docs/nextjs/guides/billing/for-b2c)

## Context

- [Plan 04](04-private-product-photo-uploads.md) added photo verification and the authenticated image route. `lib/studio/save-brief.ts` verifies the photo before `lib/data/studio/write.ts` saves it and the user message. The brief route currently queues nothing. `history.ts` groups jobs by status, which would lose stable variation identity during partial failure.
- The existing Prisma contract has `Generation`, `Asset`, `CreditEntry`, and `MonthlyUsage`, with constraints for transitions, deterministic result IDs and unique idempotency keys. Next.js 16.5.1, Clerk 7.15.0, Prisma ORM Postgres 8.0.0-rc.28, and Zod 4.6.7 are installed. The Cloudinary Next and Upload skills, Prisma 8 query guidance, Clerk Billing skill, and bundled Next.js `after()` and route-handler docs were consulted. Cloudinary MCP tools were unavailable, so the provider contract was checked against Cloudinary's docs. The app already uses Cloudinary REST calls and signed delivery through its own image route.

## Design

- **Principle.** A variation owns its job, status and output, so the other variation can finish independently when one fails.
- **Data.** Reuse the existing contract. Use a server-derived job key of `generate:<messageId>:<slot>:<attempt>` for the two live slots and their successive attempts. Attempt 1 starts with the prompt. A retry for attempt N claims the same unique successor key for N+1 on every replay. Keep historical attempts immutable and render the latest attempt for each slot. Keep older records readable through their existing history representation. No migration or dependency is planned.
- **Submit.** Authenticate, validate the input and verify the owned photo [network call]. Within the existing brief-save [transaction], insert the user message, reserve two credits with one guarded monthly usage update, insert two queued jobs and record one charge per job. If capacity is insufficient, roll back the submission and preserve the draft. A repeat returns the same message ID and variation slots even after work has started. Independently claimed jobs run after the commit through Next.js `after()`. The response supplies both Waiting slots as soon as the accepted submission is saved.
- **Run.** Claim each queued job with an owner-scoped status compare-and-set [transaction]. Send a single async Cloudinary start per job [network call] and persist its task ID. Poll Cloudinary at two-second intervals while the job is active [network calls]. For a completed task, validate the model, PNG format, size, and same-environment temporary stream URL. Ask Cloudinary to fetch that URL into an authenticated PNG under `generations/<generationId>` [network call]. Reuse the cloud configuration and upload helper. Resolve concurrent finalization through the immutable public ID, verify the stored result, insert its row with `parentId` set to the source photo, and mark the job succeeded [transaction].
- **Recover.** A scoped status request can wake queued or interrupted work. Use a bounded sweep command for outstanding jobs when a browser is closed and the server stopped before `after()` finished. A known task resumes polling. An ambiguous start without a saved task ID waits for the recovery deadline and checks for the deterministic authenticated result before failing. A failed or timed-out job refunds only its original charge month [transaction]. Use one explicit deadline longer than the normal provider generation time and leave time to reconcile storage before expiring it. A provider start that was accepted but lost its response can still consume a Cloudinary credit, and an undiscovered temporary result expires on its own.
- **Retry.** Authenticate and check that the requested attempt is an owned failed live generation [transaction]. Return an existing successor if present. Otherwise reserve one credit and insert a queued successor with the same slot, source and provider input. A duplicate-key race resolves to that successor. A stale click on an older attempt can only replay its own successor. The other slot keeps its existing image and status. Use the same worker path after the retry commits.
- **Show.** Keep the existing conversation, composer and preview layout. Each prompt gets a two-tile reply immediately below it. Each tile has a stable label, `Variation 1` or `Variation 2`, plus `Waiting`, `Generating`, `Done`, or `Failed`. Use existing tile sizes, spacing, typography, loading and error treatments. Show a `Retry` button with the variation number in its accessible name. Use signed-in same-origin image paths and keep completed tiles selectable. At 1440 px, place the tiles side by side in the conversation column. At 390 px, stack tiles when the column cannot fit both at their usable minimum width. Show concise status announcements, handle polling errors inline, and keep polling message-scoped so switching chats or receiving a late response cannot apply another chat's results. Resume active messages on reload and stop polling terminal ones.
- **Invariants.** Owner checks apply to prompt, source photo, polling, retry and delivery. Endpoint and provider inputs are validated with Zod. Credit changes are atomic with their jobs and use a guarded counter update. Each job starts once, and terminal states are forward-only. Transactions end before external calls. Result pixels are immutable and stored under deterministic IDs. Provider calls have timeouts, and only idempotent reads and immutable uploads can be repeated automatically.
- **Trade-off.** A separate authenticated Cloudinary copy avoids publishing an intermediate managed asset and keeps image bytes out of the job runner. The existing queue plus a recovery sweep supports the current development Studio without a new worker service. Next.js `after()` itself stops when its process stops.

## Cost

Each prompt reserves two AdPulse credits and each explicit retry reserves one. Failed jobs refund their AdPulse charge. For live verification, cap the run at four Cloudinary generation starts, two for a new chat and two for a follow-up. Check the actual add-on credit cost before the live run and record Cloudinary credits separately from AdPulse credits. Use database fixtures and provider-rejected requests that start no generation for failure and retry races.

## Steps

- [x] 1. Implement guarded reservation and owner-scoped job persistence. Check concurrent submit and retry plus refund in the original UTC charge month.
- [x] 2. Implement async Cloudinary start, status, authenticated result storage, and recovery. Check accepted tasks, a rejected preflight, expired-job recovery and authenticated upload verification.
- [x] 3. Wire per-message status and failed-attempt retry into Studio. Check reload, independent result selection, and mixed status with direct database checks.
- [x] 4. Update `check:uploads` so a normal run uses only zero-generation checks, with saved-brief coverage available through an explicit budgeted live run that also verifies generation. Verify ordinary check invocations cannot trigger a paid start.
- [x] 5. Run the approved live smoke and record lint, typecheck, build, privacy checks, and screenshots.

## Files

- Extend `lib/cloudinary/`, `lib/data/studio/`, and `lib/studio/save-brief.ts`. Add job orchestration and credit reservation in `lib/jobs/` and the minimal plan lookup in `lib/entitlements.ts` and `lib/plans.ts`.
- Extend the development brief route and add development-only status and retry handlers. Reuse the Studio image route. Update Studio request helpers, hook, conversation, results, and styles as needed.
- Extend the existing upload smoke script and add the smallest recovery and credit check entry points needed by the verification steps. Register related commands in `package.json`.

## Acceptance criteria

- A valid prompt with an owned photo starts exactly two jobs for a new or existing chat. Concurrent repeats of a submission never add jobs or reserve more credits.
- Two stable variation tiles appear under the prompt. Each updates independently and displays its saved image on completion, including after reload. One failed tile can be retried without replacing the other or creating a new chat message.
- Both completed images have distinct Cloudinary asset IDs and authenticated delivery. The owner can load both in Studio. Unsigned Cloudinary access and another user's image, status or retry requests are refused.
- A failed attempt refunds once and only in its original charge month. A concurrent retry creates at most one new attempt. A job with an uncertain provider outcome is never automatically started twice.

## Verification

- Run `npm run lint`, `npm run typecheck`, and `npm run build`. Run zero-generation checks for privacy on existing uploads, reservation limits, duplicate submission and retry, refund and completion races, and interrupted-job recovery.
- With two distinct Clerk development sessions, verify invalid and cross-owner reads and retry requests. Compare signed owner delivery with unsigned and public Cloudinary URLs for each generated result. Check `Generation`, `Asset`, `CreditEntry`, and `MonthlyUsage` in the database and confirm two separate authenticated Cloudinary assets per accepted prompt.
- Use four approved starts to verify the new- and existing-chat paths and confirm the reported model. Capture 390 px and 1440 px Studio screenshots. Inspect Waiting, Generating, Done, and mixed success/failure with controlled development data. Verify retry in place and continuity after refresh and chat navigation.

## Risks and open questions

- The development smoke used the Free path. The Clerk Pro limit was checked in the entitlement code, with a live Pro session still unverified.
- Concurrent retry and refund behavior were verified directly against PostgreSQL. The paid smoke budget covered the initial and follow-up prompts, so retry was exercised without spending an additional provider generation. An ambiguous accepted start with no task ID was not induced against the live provider.

## Result

The development Studio generates two variations per prompt and displays each variation under the prompt with independent status and retry. Two real prompts in the same chat produced four distinct authenticated results with the same verified source. Cloudinary confirmed `gpt-image-2.5-flare-edit` on all four and reported six add-on credits per result, 24 total. The AdPulse ledger recorded four credits. Owner reads succeeded, cross-owner status and image reads and retries returned 404, and unsigned Cloudinary requests returned 401 or 404. The live smoke ran with `npm run check:uploads -- --live`. The default upload check starts zero generations.

`npm run check:generation-jobs` verified guarded monthly usage, exclusive claims, partial success, concurrent retries, and refunds in the original UTC month. `npm run sweep -- <clerkUserId>` is available to recover work for a specific owner. Lint, typecheck, and build passed, with four existing lint warnings. Browser screenshots verified the conversation at 390 px and 1440 px. Review moved the preview to square for new ads and removed the sample credit badge.

The live transfer showed that asking Cloudinary to copy its temporary output into authenticated storage was more reliable than relaying image bytes through the app. Signed app delivery now verifies the full byte count and retries the read once on a transient failure.

One-pass prompt. Generate exactly two private Cloudinary GPT Image 2.5 Flare ads from the owned product photo for every Studio prompt, and persist and retry each variation independently.

## What we learned

Each variation needs an independent persisted attempt for retry and partial success. Cloudinary's temporary output can be copied directly into authenticated storage, so a provider retry can look for the deterministic final asset without asking the model to generate it again.
