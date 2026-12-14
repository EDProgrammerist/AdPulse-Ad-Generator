# 07 · Clerk teams

Status: done

**Request**

> Add teams with Clerk Organizations using the clerk skills. From the account menu a user can create a team, invite people, accept invitations and switch between Personal and their teams.
>
> Everything they make belongs to whichever one is open in their session, teammates see and continue the team's chats with each prompt showing who sent it, and chats from anywhere else are not found. Keep everyone's existing chats as their Personal ones.

## Goal

AdPulse users can open Teams from the Studio account menu, create a team, invite and accept members through Clerk, and switch between Personal and a team. Each context has its own chat history, uploads, results, and selected versions. Teammates can open and continue the same chat and identify who sent each prompt. Existing chats, their assets, and outstanding jobs stay accessible in their creators' Personal accounts.

## Out of scope

- Shared subscriptions or credit balances, transferring chats, public chat links, live updates between teammates, and production rollout of the development-only Studio.

## Decisions

- Clerk owns team identity, roles, invitations, and membership. AdPulse development has Organizations enabled with membership optional and automatic team creation off. Clerk's existing admin role can invite, and regular members can work in team chats.
- The current account menu links to a Teams page and offers Manage team when a team is active. Creation and member management use Clerk's dialogs. The Teams list uses the Clerk SDK for memberships, switching, and accepting invitations.
- The signed-in teammate who submits or retries a paid action uses their existing personal generation allowance. The output belongs to the chat. Use Clerk's explicit `user:pro` lookup so selecting a team does not change the user's entitlement.
- Teammates see saved changes when they load or revisit Studio. Existing generation status polling remains available to any member in the chat's team.

## Context

- Plans [03](03-clerk-auth.md), [04](04-private-product-photo-uploads.md), [05](05-real-ad-generation.md), and [06](06-ad-editing-and-versions.md) cover the current Studio flows. See [the current data model](../docs/data-model.md) and `prisma/contract.prisma`.
- Versions checked with `npm ls`. Clerk Next.js 7.15.0, Next.js 16.5.1, Prisma ORM Postgres 8.0.0-rc.28, and Prisma CLI 8.0.0-rc.43.
- Clerk skills used for planning include `clerk`, `clerk-orgs` with its Next.js and invitation references, `clerk-nextjs-patterns`, and `clerk-billing`. Use `clerk-testing` for the browser checks. Read the Prisma 8 contract and migration references and the bundled Next.js authentication, Cache Components, and Route Handler guides before implementation.
- Clerk MCP confirmed the AdPulse development instance configuration. The implementation uses the installed Clerk SDK types and the documented team flows. [Configure Organizations](https://clerk.com/docs/guides/organizations/configure) · [UserButton menu items](https://clerk.com/docs/customization/user-button) · [Organization list hook](https://clerk.com/docs/nextjs/reference/hooks/use-organization-list) · [Organization invitations](https://clerk.com/docs/guides/organizations/add-members/invitations) · [User invitation acceptance](https://clerk.com/docs/guides/development/custom-flows/organizations/manage-user-org-invitations) · [Active Organizations in multiple tabs](https://clerk.com/docs/guides/organizations/overview#how-active-organizations-work-in-multiple-browser-tabs) · [Clerk user lookup](https://clerk.com/docs/reference/backend/user/get-user-list).

## Design

**Principle.** The session determines which chats a caller can access. The chat determines which messages, images, and jobs those permissions cover.

**Interface.** Keep the existing Studio shell, cream and ink colors, tokens, and account button. Show the active context as `Personal` or the team's name beside the account controls. Make the account entry reachable from the Studio header at phone widths. Add `Teams` to the account menu and open a protected `/studio/teams` page with a link back to Studio. Use `useOrganizationList` for team choices and pending invitations, `setActive` for Personal and team choices, and the invitation object's `accept()` for in-app acceptance. Open Clerk's creation dialog from `Create team`, and use a `Manage team` menu action for the active team's Clerk profile and its Members tab. Retain Clerk's emailed invitation flow. Keep the Teams panel within the viewport and test long team names, loading, empty states, and switching errors. Place the sender's name above each user prompt with the existing UI type and ink tokens. Label the viewer `You` and keep the assistant's AdPulse attribution. Resolve other display names from Clerk by batching the distinct author IDs found in scoped team history. Send only display labels to the client. Derive a stable team-specific label for a missing or unavailable display name so different authors can still be distinguished. Never persist names or use email addresses as labels.

**Data.** Add nullable `Chat.organizationId` and an index on `[organizationId, lastActivityAt, id]`. Keep the Personal history index. A null organization ID identifies a Personal chat whose owner is `Chat.userId`. In team chats `Chat.userId` records the creator, and `Message.userId` records the actual prompt author. Change the Message, Asset, and Generation foreign keys to `Chat.id` so teammates can contribute without rewriting authorship. Preserve the existing same-chat compound foreign keys for selected images, source images, parent assets, and jobs. Key generation attempts by `[chatId, idempotencyKey]` so two teammates retrying the same failed attempt share one reservation. Keep prompt idempotency per author and verify the matched chat is in the active context before returning a replay. Leave credit tables keyed to the paying user. Use `prisma contract emit` and a new `clerk_teams` migration. Existing chats naturally get a null organization ID. Expect zero row rewrites, unchanged counts and IDs, and empty team histories immediately after the migration.

**Flow.**

1. Read Clerk auth at each Studio entry point. Personal reads constrain both the user ID and null organization ID. Team reads constrain the active Clerk organization ID. Resolve child resources through their scoped parent chat before loading content, returning status, streaming media, or modifying state. Use a generic 404 for wrong-context IDs and missing IDs.
2. Clerk sets the active organization [network call]. Refresh Studio in the new context and remount its local state by user and organization. Abort prior requests and reset drafts, polling, selections, and preview. For Studio fetches, attach the tab's Clerk session token and compare an expected context with the server-verified session as a consistency check. Apply the same consistency check to cookie-authenticated media URLs where a browser cannot attach a token. A mismatch returns a generic 404 before data access. Keep the Studio page request-scoped under Suspense and keep private responses uncached.
3. Sign a pending upload for the current user and context. Keep the existing Personal upload path for pending Personal uploads and use a separate team-and-uploader namespace for pending team uploads. Verify new uploads through Cloudinary [network call]. Once saved, authorize image reads through the parent chat and keep stored public IDs usable.
4. Validate prompt and source, apply the scoped chat and source predicates again when writing, and record the submitting Clerk user as author. Insert a thin User row for a teammate's first write. Create the chat or update the shared chat, attach the asset, add the prompt, and reserve credits and jobs [transaction]. Take the scoped chat lock for shared edits and retries so duplicate attempts resolve across teammates. The retry uses the paying actor from the winning reservation.
5. Dispatch committed jobs by stored job identity and actor. Start and settle via Cloudinary [network calls]. Finish or refund [transaction] using the job's stored payer and chat. Use chat membership for user-triggered status or retry and use persisted ownership for background jobs, including when the initiating teammate switches context or leaves. Preserve the compare-and-set on shared selection so a finishing edit respects a newer selection.

**Invariants.** Change the ownership rule with this plan's approval. Every user-facing data operation must be scoped to the verified Personal or active team context, and every job transition uses the stored job identity and payer. Preserve atomic credit reservation/refund, compare-and-set states, same-chat constraints, immutable result pixels, deterministic Cloudinary IDs, Zod boundary validation, and bounded external requests.

**Failure modes.** Clerk reports team creation and invitation errors in its UI. Denied or outdated context fails before querying tenant data. A migration failure rolls back using Prisma's Postgres migration runner. Cloudinary failure and unknown job starts follow existing recovery and refund logic. If two members retry the same result at once, the existing attempt is returned and only one payer is charged. If a teammate loses access, recheck it through Clerk on subsequent authenticated requests once the session refreshes. Accepted members see history saved before they joined.

**Trade-offs.** Put ownership on the chat because every Studio resource already has a chat foreign key. That avoids duplicating organization IDs and eliminates a data backfill. Use Clerk session context with the existing Studio route so switching does not require organization slugs or a route redesign.

## Cost

Team creation, invitations, switching, and access checks use zero Cloudinary generations. Existing generate and edit costs apply. Budget at most three real generations for one end-to-end path with two variations and one teammate edit. Use fixtures and database checks for isolation and retry races.

## Steps

- [x] 1. Add the account menu team controls and verify creating, inviting, accepting, and switching with two development identities.
- [x] 2. Emit the updated data contract and review the migration. Verify it on a database containing existing Personal chats before applying it to the AdPulse development database.
- [x] 3. Add the shared Studio scope check and apply it to history, upload signing and lookup, briefs, edit writes, selection, polling, retry, and image delivery. Verify wrong-context requests produce the same 404 as unknown IDs.
- [x] 4. Bind sender labels, browser requests, and Studio state to the active context. Verify two tabs, distinct upload scopes, and rejection of an upload request from a stale context.
- [x] 5. Verify teammate continuation, per-user charging, retry deduplication and recovery, and the mobile and desktop layouts.

## Files

- Create the protected Studio Teams page, the account team menu component, the shared Studio authorization scope, and the generated migration package.
- Change `lib/auth.ts`, `lib/entitlements.ts`, the Prisma contract and generated artifacts, Studio page/state/navigation/transcript, Studio route handlers and request helpers, Studio data queries, job dispatch and source lookup, and Cloudinary upload owner resolution. Update the existing smoke scripts and seed only where the ownership changes require it.
- Bring [the data model](../docs/data-model.md) in line with the approved design and update this plan and its index at close-out. Project instructions are updated after owner review.

## Acceptance criteria

- WHEN a signed-in user opens Teams from their account menu, THE APP SHALL let them create a team, accept a pending invitation, and select Personal or a team. WHEN an admin manages the active team, THE APP SHALL let them invite a teammate through Clerk.
- WHEN two members select the same team, THE APP SHALL show both the team's chats and let both continue them with the existing photos and results. Every user prompt shows its sender.
- WHEN either member selects Personal or a different team, THE APP SHALL list only chats from that context. Requests for chat descendants, mutations, or pending photos from outside the active context return the same 404 as a missing ID.
- WHEN the migration runs, THE APP SHALL continue serving all existing chats, assets, and jobs in Personal under their original ownership.
- WHEN teammates concurrently retry the same failed generation, THE APP SHALL reserve a single retry and consistently charge or refund its payer.

## Verification

- Run `npm run lint`, `npm run typecheck`, and `npm run build`. Smoke-test Studio under `npm run dev` because Studio routes are development-only.
- Run `npx prisma contract emit`, `npx prisma migration plan --name clerk_teams`, `npx prisma migration show <migration-directory>`, and `npx prisma migration status`. Confirm existing chat and asset counts and IDs, Personal ownership, and retention of same-chat foreign keys on the migrated database.
- Use the existing upload/job check scripts where applicable. Check Personal, Team A, and Team B with an owner, a teammate, and an account outside Team A. Compare missing, forbidden, and valid requests across image/draft delivery, all writes, status, and retries. Check a mixed-context source and a cross-context replay. Confirm that concurrent retries reserve only one attempt and that failed jobs refund the stored payer.
- Verify in Clerk that invite acceptance creates a membership with the expected role. Verify Studio, the account menu, and Teams at 390 px and 1440 px with screenshots. Check a narrow mobile viewport, a tablet, and a laptop for scrolling, interaction, and focus. Verify that simultaneous tabs and switching during an in-flight request cannot mix drafts or save into the wrong context.

## Risks and open questions

- Cloudinary returned HTTP 402 before starting the live teammate edit. The database smoke check verifies successful edit settlement, and the live test verifies prompt persistence, attribution, and the refund. A rendered teammate edit awaits a Cloudinary account that can accept another generation.

## Result

The Studio account menu opens Teams, exposes management for the active team, and lets team admins send invitations. Teammates share chats, sources, results, and selection. The transcript displays the sender of each team prompt. Paid actions use each submitting teammate's personal allowance.

The migration passed on isolated Postgres with a legacy chat, then applied to the development database. All seven existing chats retained their Personal ownership, along with 14 messages, 19 assets, and 19 jobs. The generation smoke check passed for team isolation, authorship, selection, one payer for a concurrent retry, and refunds.

Playwright verified Clerk team creation, in-app invitation acceptance, workspace switching, and separate Personal and team tabs. Layout checks covered 390, 768, 1024, and 1440 px. The live test produced two shared ads and recorded a teammate's edit under their name. A member who switched to Personal received 404 for the team chat's media, status, selection, edit, continuation, and retry requests. The Personal upload privacy check also passed. Cloudinary reported six Image Generation add-on credits for each completed variation. The edit request received HTTP 402 and refunded the teammate once. Lint, typecheck, and build passed. Lint reported four existing warnings in the repository agent hook. Browser checks used a temporary server-process clock correction to account for local clock skew.

Short request: Add Clerk teams with account-menu management, session-scoped Studio ownership, and attributed shared chats. Keep legacy chats in Personal and keep generation allowances per person.

## What we learned

The chat is the access boundary for its messages, media, and jobs. Recording the author and payer independently lets teammates continue the same chat while the original account keeps its credit history.
