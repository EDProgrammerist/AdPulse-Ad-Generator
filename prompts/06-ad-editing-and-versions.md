# 06 · Ad editing and versions

Status: done

**Request**

> Make the Edit, Background and Remove pills work on the selected ad using the cloudinary skills. Every edit saves a new version linked to the one it came from, so the user can go back to any version and keep editing from there.

## Goal

In the development Studio, select any saved ad, describe a change, and get a new version. Reopen the chat to see its original variations and all saved edits. Select any of them and continue editing from that version.

## Out of scope

Production Studio launch, deployment, new dependencies, schema changes, and changes to Generate, Resize, or Download behavior.

## Decisions

- **Edit** asks what to change. **Background** asks what should replace the background and requests preservation of the product and foreground. **Remove** asks which object or detail to remove and requests preservation of the rest of the ad. Each uses the existing composer and requires a trimmed prompt of 1 to 500 characters.
- Run all three as Cloudinary image-to-image jobs against the selected ad’s managed asset ID. Reuse the existing edit-capable model, square PNG settings, asynchronous task polling and authenticated result storage. Background and Remove use action-specific instructions in the provider prompt. This keeps a common start and recovery path and avoids billing AI transformations during preview or export. Current saved live ads are square. Older non-square saved assets remain usable and their new edits use the same square output settings. [Cloudinary Image Generation API](https://production.cloudinary.com/documentation/image_generation_api_reference)
- Use the existing private upload settings and write each result to `generations/<generationId>` with overwrite disabled. Render previews via the owner-checked image route. [Cloudinary signed uploads](https://cloudinary.com/documentation/authentication_signatures) · [Authenticated delivery](https://cloudinary.com/documentation/image_trans_flags_delivery_types)
- Use the existing Clerk monthly allowance. Selection and revisiting versions are free. An accepted edit reserves one credit and failure refunds it.

## Context

Build on [Studio](02-studio.md), [Private product photo uploads](04-private-product-photo-uploads.md), [Real ad generation](05-real-ad-generation.md), and the existing [data model](../docs/data-model.md). `prisma/contract.prisma` already has the three action values, same-chat source references, `Asset.parentId`, and `Chat.selectedAssetId`. `lib/data/studio/generations.ts` already saves the result and its parent atomically. The live attempt parser and sweep currently support Generate only. The composer Edit control currently only focuses the prompt field.

Reviewed the Cloudinary Upload and Next.js skills, Prisma 8 query guidance, Clerk Billing entitlements, and the installed Next.js 16.5.1 route-handler and `after()` docs. Cloudinary MCP tools were unavailable in this session. The app already uses Cloudinary REST endpoints and server-side signing.

## Design

- **Composer.** Keep Edit, Background and Remove beside the existing Studio actions. Use the existing secondary pill buttons with a visible and accessible selected state. The preview Edit button enters the same Edit mode and focuses the composer. Keep a clear way back to Generate mode. Show the selected source version and the action-specific prompt label. Mark the primary action with the current verb and use the existing yellow action token. Keep the product photo attachment available in Generate mode. Preserve prompts on failed submission and disable duplicate submits while saving.
- **Version history.** Reuse selectable result thumbnails in a Versions section within the preview, ordered by the original result and then its descendants. Show each version’s action and immediate parent with readable labels, including original variation labels. Keep all branches selectable and highlight the active version with the existing selected state. Retain edit progress and failure cards in the conversation. At wider widths the list sits below the preview. At 390 px the existing stacked panels and wrapping controls keep selections and actions within the viewport. Reuse existing spacing, text, color and radius tokens.
- **Submit.** Authenticate and validate `{ chatId, sourceAssetId, action, prompt, requestId }`. Check that the source is a saved result in the caller’s chat. In a transaction serialize edit submissions and retries for the same chat by locking the owned chat row before checking active jobs and reserving credits. Return the existing submission on an exact replay and conflict on a changed payload for the same request key. Allow one active job per source and action. Save the user message and one queued job, reserve one credit through the existing guarded usage update, append the charge, and update chat activity. Roll back the whole submission if the allowance is exhausted. [PostgreSQL row locks](https://www.postgresql.org/docs/17/explicit-locking.html#LOCKING-ROWS)
- **Run and recover.** After commit, claim once and start the Cloudinary task [network call]. Resolve the immutable input by owner, chat and asset ID. Persist the task ID, poll on the established interval and validate provider responses. Store the finished image [network call]. In one transaction, mark the running job succeeded and save the new result with `parentId` equal to the exact submitted source. A known task resumes polling after an interruption. An ambiguous start never starts again automatically. At the deadline, reconcile the deterministic authenticated asset before failing. Failed jobs refund the original charge month in the existing transaction. Include edit jobs in the existing sweep and recovery path.
- **Status and retry.** Expose one attempt per edit message in the owner-scoped status read and reuse existing status cards. Keep the previous selection visible during processing. A retry preserves its source, action and provider prompt and uses the same successor for repeated clicks on the same failed attempt. Only an accepted retry reserves one new credit. Preserve the two immutable Generate slots and legacy history results.
- **Selection.** Persist explicit version selection on the owned chat using a validated same-chat result ID. On completion, auto-select the new version only if the chat still selects its source. Establish the source as the default stored selection at edit submission if the chat has no stored selection and the displayed source is the submitted result. Apply polling updates without overriding newer manual choices. A user can select any saved result to start a sibling branch. Processing and asset lineage use the captured source ID even when the preview moves to another ad.
- **Invariants.** Every resource read and write is owner-scoped. Zod validates the request, status and provider boundaries. Credit reservation, refund and status transitions remain atomic. Cloudinary calls stay outside database transactions and use the existing timeouts. Source pixels stay immutable. Version selection updates presentation state only.

## Cost

Each action reserves one AdPulse credit. The live run used three Cloudinary starts using an existing saved ad, one per pill. The first edit reported seven Cloudinary credits, and the user approved the revised total budget of 21 before the remaining actions ran. Replays, races, retries and refunds were exercised without paid starts.

## Steps

- [x] Add action validation, message persistence and one-credit reservations. Check ownership, exact replay and active-job races in the database.
- [x] Extend the worker, status read, retry and sweeper to handle edits. Check lineage, private storage, timeout recovery and single refunds.
- [x] Wire the composer and version history, including persisted selection. Check that action, source and draft stay correct when switching versions or chats.
- [x] Run the checks below and record the evidence and actual spend.

## Files

- Extend `lib/studio/`, `lib/data/studio/`, `lib/jobs/`, and `scripts/sweep-generations.ts`. Keep Cloudinary request and storage logic in `lib/cloudinary/`.
- Add the authenticated development handlers for edit submission and saved selection. Extend the existing brief status and generation retry handlers to accept edit attempts.
- Update the Studio request client, state hook, composer, preview, and styles under `app/studio/_studio/`. Reuse the existing controls, status tiles and download flow.
- Extend the existing generation-job validation for edit-specific invariants. Update this plan and its index at close-out.

## Acceptance criteria

- Each pill runs the requested action on the selected saved ad. One accepted action produces one authenticated child asset and one charge.
- A chat reopened after refresh shows all successful versions. Selecting an earlier version and editing saves a child of that version and keeps all existing branches reachable.
- Switching to another result during processing leaves that selection in place when the pending edit succeeds.
- Unavailable or cross-owner assets use the same 404. Insufficient allowance leaves the draft intact and creates no message or charge. A provider failure leaves the source selectable and refunds once.

## Verification

- Run `npm run lint`, `npm run typecheck`, `npm run build`, and `npm run check:generation-jobs`. Check the same request concurrently, two distinct requests for the same active source and action, a retry race, and a one-time refund in the original UTC month.
- In the signed-in Studio, use an existing ad as the root. Edit it, apply Background to the edit, return to the root, and use Remove to create a sibling. Confirm the expected links in `Asset.parentId`, one charge per action, unique authenticated Cloudinary assets, and private delivery. Reopen the chat and select any branch. Use a second session to check the ownership boundary. During the Remove job, select a different version to verify completion preserves the user’s choice.
- Capture and compare screenshots at 1440 px and 390 px. Check the composer, active version, wrapped controls, pending state and error feedback. Check intermediate layouts at tablet and laptop widths.

## Risks and open questions

Background and Remove rely on the image model following instructions. Check that the product identity, branding and untargeted parts of the ad are preserved in the live run. Verify that the Cloudinary account accepts an authenticated generated result as a managed reference for chained edits. An ambiguous start can consume a Cloudinary credit even if the AdPulse charge is refunded.

## Result

The development Studio saves Edit, Background and Remove as authenticated images with immutable parent links. Versions persist across reloads and can be used as inputs to new edits. The preview controls sit above the version list so they stay close to the preview as the history grows.

Playwright verified an Edit from the original, Background from the Edit result and Remove as a sibling of the Edit result. Switching to the Background version while Remove was running preserved that selection through completion and reload. Both owner and cross-owner checks ran against the development server and real Cloudinary results. The images were inaccessible through unsigned Cloudinary URLs. The Edit and Background changes were visible in the test images. Remove saved a separate result, but the test used a generic removal prompt and did not establish that a particular object disappeared. Each result used one AdPulse credit and seven Cloudinary add-on credits, for totals of three and 21 respectively.

Lint, typecheck, production build and the database generation job checks passed. Lint reported four pre-existing warnings in the repository agent hook. Browser layout checks covered 390, 768, 1024 and 1440 px, with screenshots at the smallest and largest widths. An interrupted edit request displayed an error, preserved the prompt and re-enabled submission.

Suggested project memory entry for review: Studio edits save private child assets and use the selected ad version as their Cloudinary reference, so users can branch from any saved result.

## What we learned

Storing the source ID when the job is queued keeps edit lineage independent of the user’s later preview choices. Using one paid job and one private stored asset per edit lets the existing credit ledger and recovery flow handle all three actions.
