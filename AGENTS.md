<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->


# AdPulse

AI product ad studio. A signed in user uploads a product photo, describes the ad, gets 2 to 4 variations from Cloudinary, refines one by chatting, adds a headline, resizes it to square, 4 by 5 or 16 by 9, and downloads it. Every chat is saved. Free and Pro plans have monthly generation limits.

This file is the project's memory and holds every decision that is still true. Each lasting choice is one line here with its reason, and the full trade off stays in the plan that made it. Plans in `prompts/` are history, and `prompts/README.md` indexes them.

## Brand

- Look. Cream backgrounds, ink type, and yellow only for the main action. Once the design system exists, its tokens are the source of truth.
- Voice. Short, plain and confident. Never invent testimonials, logos or usage numbers.

## Commands

```bash
nvm use                                # Node 24 (.nvmrc), because Prisma 8 wants Node 22.18, 24.11 or 26
npm run dev                            # starts the app on localhost port 3000
npm run lint
npm run typecheck                      # tsc --noEmit (add the script if missing)
npm run build
npx prisma contract emit               # after any change to the contract
npx prisma migration plan --name <what>   # plan a migration from the contract, then commit it
npx prisma db migrate                  # apply the committed migrations
npx prisma migration status            # check what is applied
npx prisma@prev studio --url "$DATABASE_URL"   # browse the data, from a folder outside the project (Prisma 8 has no Studio)
npx tsx prisma/seed.ts                 # dev sample chats (added with the database)
npm run check:uploads                  # prove Cloudinary refuses unsigned access and access from another user (added with uploads)
npm run setup:cloudinary               # create or fix the results upload preset (added with the first real ads)
npm run check:provider                 # one real generation through the provider, and it asks first (added with the first real ads)
npm run check:credits                  # prove double clicks, retries and races never overcharge, on the database (added with billing)
npm run sweep                          # resolve stuck jobs (added with failure handling)
npm run audit:credits                  # check the credit invariant (added with failure handling)
```

## Docs first

Never assume a version. Read `package.json` and `npm ls`, then the docs for those versions.

- **Next.js.** Use the bundled docs in `node_modules/next/dist/docs/`. Next.js 16 uses `proxy.ts`, not `middleware.ts`.
- **Clerk.** Use the Clerk skills (`clerk`, `clerk-setup`, `clerk-nextjs-patterns`, `clerk-billing`) and the Clerk MCP.
- **Cloudinary.** Use the Cloudinary plugin's MCP servers and skills (`cloudinary-docs`, `cloudinary-transformations`, `cloudinary-upload`, `cloudinary-next`). For Image Generation read the API reference at https://cloudinary.com/documentation/image_generation_api_reference
- **Prisma and Postgres.** Prisma ORM 8, which is a release candidate. Pin one exact version, because Prisma promises no compatibility between release candidates. Never write version 7 code from memory (`PrismaClient`, `schema.prisma`, `prisma migrate`). Use the Prisma 8 docs, the `prisma-orm-setup` skill, the Prisma MCP, and the PostgreSQL docs for constraints, transactions and locking.
- **Browser.** Use the Playwright MCP for screenshots.
- When a skill and the installed package disagree, trust the package source.

## Who owns what

Each kind of data has one source of truth. Ask before moving a responsibility.

- **Identity.** Clerk owns users, sessions, and team membership and invitations. Organizations have optional membership so users can switch between Personal and teams. `proxy.ts` is the optimistic gate. `lib/auth.ts` checks sessions at protected entry points, and `requireStudioScope()` reads the verified active organization. Insert a thin `User` row on the first write. Resolve prompt author names from Clerk.
- **Plans.** Clerk Billing owns the personal `free` and `pro` plans and Pro features `four_variations`, `hd_download`, and `full_history`. `lib/entitlements.ts` checks the user's plan even in a team. Each paid job uses the submitting or retrying user's allowance.
- **Data.** Postgres through Prisma 8 owns relational data and credit transactions. The contract is `prisma/contract.prisma` and migrations are in `migrations/`. Applied migrations are immutable. The sole client is `prisma/db.ts`, data queries live in `lib/data/`, and the agreed model is `docs/data-model.md`. Change the model with owner approval and a migration.
- **Images.** Cloudinary makes and stores every pixel. All calls are in `lib/cloudinary/`, and jobs only call its start, check and find. There is no fake image provider.
- **Jobs.** `lib/jobs/` claims, starts, completes, fails and sweeps, and once billing is built it also reserves (the message first, then a conditional charge). The `Generation` table is the queue and the ledger. Jobs run in `after()` once the transaction commits and check Cloudinary every 2 s, and the studio polls a narrow route per message every 2 s.
- **Actions.** `lib/actions/` maps each pill to its provider call and credit cost.
- **UI.** Primitives are in `components/ui/` and tokens are in `app/globals.css` (`@theme`). No raw colors, fonts or radii anywhere else.

## Design invariants

Correctness rests on these. Never break one without asking. Every plan says which ones it touches.

1. **Ownership.** Scope Studio access through the parent chat. Personal chats have a null organization ID and belong to the signed-in user. Team chats belong to the session's active Clerk organization. Keep each prompt's author and job's payer. Missing and inaccessible resources return the same 404.
2. **Credits move only in a transaction**, together with the job rows they pay for. Use a conditional increment (`used + cost <= limit`), never read first and write later.
3. **Idempotency.** Every paid job has a unique `idempotencyKey`. A repeat returns the existing job (catch the unique violation, SQL state 23505) and charges nothing.
4. **Status moves forward only.** The order is queued, then running, then succeeded or failed. Each transition is a compare and set (`updateMany` with the expected status), and 0 rows means someone else did it. Failing refunds in the same transaction.
5. **No transaction across a network call.** Run a transaction, then the external call, then another transaction.
6. **Asset pixels are immutable.** Edits create a new `Asset` with `parentId`. Only cheap presentation data changes in place, which means `Chat.selectedAssetId` and an asset's headline.
7. **Derive cheap, store expensive.** Crops, headlines and formats are signed URLs. Generative fill and upscale run once as jobs and are stored, with at most one live job per source image and action.
8. **Deterministic public IDs.** Results live at `generations/<generationId>`, so a retry or the sweeper finds what already exists.
9. **Validate at every boundary** with zod. That covers actions, route handlers, provider responses and model output.
10. **Every external call has a timeout.** Retry only idempotent calls, and never send the start of a paid task again. An unknown start looks for its result until the deadline, then completes or refunds.

## Cost safety

- A **generation** is one image made by AI. Generate costs 1 per variation. Edit, Background and Remove cost 1 each. The 16 by 9 fill costs 1, once per asset. Headline, crop and download cost 0. The limits are counted per UTC calendar month, and they are 10 generations and 2 variations on Free, and 200 and 4 on Pro.
- Save every AI result as its own Cloudinary asset before doing anything else to it. Chained AI effects in one URL run again and bill again for every step.
- Strict transformations and restricted fetched URLs are on, and every image is `authenticated`, so the browser only gets URLs the server signed. A setting is only a claim until `npm run check:uploads` proves it.
- There is no fake image provider. Test credits, ownership and status changes straight against the database, and test failures with requests Cloudinary refuses, because those start nothing. Each plan states a small real budget, usually 2 to 4 generations, for one end to end check, and the agent asks before going over.

## Rules

- Secrets live in `.env` (ignored by git) and are named in `.env.example`. Only `NEXT_PUBLIC_` values reach the browser.
- Every protected server action and route handler starts with a session check, then validates input and scopes access. Studio uses `requireStudioScope()`. Send the tab's Clerk token and expected context for Studio fetches because tabs can have different active organizations. Server actions are public endpoints.
- Prompts can be up to 500 characters. Uploads can be JPG, PNG or WebP up to 10 MB.
- Raw SQL goes only through the `db.raw.sql` builder, and never from strings you join yourself.
- Ask before adding a dependency or service, changing a schema that holds data, deleting data, resetting the database or deploying.
- Whenever you need input, use the question panel with two to four options, the recommended one first, and batch the questions.
- Keep code plain and readable.

## Building from designs

Designs arrive as images attached to the prompt. Pages match them in layout, spacing, colors, type, radii, icons and copy.

- A UI plan describes the design well enough to build without the image. Map every value to a token and list the missing ones as proposed tokens.
- Icons come from the chosen library.
- For photos the design shows but the repo lacks (product shots, ad examples, avatars), ask in the question panel before building whether the user will provide them or you should use free stock images (Unsplash, Picsum) for now. Mark stock images as placeholders, list them in the plan, and allow their host in `next.config.ts`.
- Anything without a data source yet is a decision in the plan, and is never faked. Designs are desktop, so derive the phone layouts and list the choices.
- After building, screenshot at 1440 px and 390 px, compare, list the differences, fix them, and repeat.

## Known gotchas

- **Prisma 8.** The contract file must start with `// use prisma-8`, or `contract emit` skips it silently. Run `npx prisma contract emit` after every change. There is no `PrismaClient` and no driver adapter, and queries go through `db.orm`. The config file is `prisma.config.ts`, and it starts with `import "dotenv/config"`.
- **Prisma in dev.** Keep one client on `globalThis`, or hot reload opens new connections.
- **Migrations.** `migrate dev`, `migrate deploy`, `migrate reset` and `db push` do not exist in Prisma 8. Plan with `migration plan`, apply with `db migrate`, and trust `npx prisma migration status` for what is applied. `db update` changes the database straight from the contract without a migration file, so never use it.
- **Check constraints and partial indexes.** Write them in the contract (`@@check`, and `where` on `@@index`), then read the planned migration SQL to confirm they are there.
- **No increment.** Prisma 8 has no `{ increment: n }`, so the conditional charge (`used + cost <= limit`) is one raw SQL statement through `db.raw.sql`, inside the transaction.
- **Prisma errors.** There are no P2002 style codes. A unique violation has `error.sqlState` 23505. Foreign key (23503) and check (23514) are Postgres's own codes, so confirm they arrive the same way.
- **Seed and Studio.** Prisma 8 has no seed command and no Studio. Seed with a plain script that imports `db`, and browse data with Prisma 7's Studio from outside the project.
- **Prisma Postgres URLs.** Use `postgres://…`. The `prisma+postgres://accelerate…` URLs are retired on 1 Dec 2026. A database from `npx create-db` is deleted after 24 hours unless you claim it.
- **Cache Components and the clock.** Call `connection()` (from `next/server`) before `new Date()` or `randomUUID()` in a server render, inside a Suspense boundary.
- **Image Generation.** It uses `image_to_image`, `"async": true`, one image per request, takes 20 to 40 s, and refers to the photo by its `asset_id`. It ignores the preset's `type`, so results land as public `upload` and the job renames them to `authenticated`. A repeat start to the same public id bills again. A key without upload permission returns a temporary image, which counts as a failure. A 403 "no active subscription" means the add on was never activated.
- **Double billing.** An eager AI edit must match the delivered URL exactly, and saving results as new assets avoids this. `f_auto` and widths run the AI again on AI URLs.
- **Silent failures.** A failed AI transformation that runs on request only shows in `X-Cld-Error`. Give up after 90 s and refund.
- **Folders.** Check dynamic or fixed folder mode first. In fixed mode the folder is the public id's path, so there is no `asset_folder`, and the Admin API reports `folder`.
- **Uploads.** Server Actions reject bodies over 1 MB. The browser posts to Cloudinary with params the server chose and signed (never sign params the browser chose), and the server confirms the file with the Admin API before any row is saved. Strict transformations block the unsigned URLs that `CldImage` makes.
- **Cloudinary SDK timeout.** Its `timeout` option never aborts, so wrap calls in our own timeout.
- **Clerk Billing.** Dev uses Clerk's test gateway (card 4242 4242 4242 4242). Production needs your own Stripe, and only USD works.
- **Clerk theming.** Variables on `ClerkProvider` point at tokens (`var(--color-ink)`). Put `elements` classes on each component, because on the provider they leak into the profile modal. Clerk caps inputs at 36 px, so add `max-h-none`. The Clerk CLI writes keys to `.env.local`, so move them to `.env`.
- **Layout data after an action.** Call `refresh()` (from `next/cache`) before `redirect()`, or the header's usage pill keeps its old number.
- **Stale dev CSS.** Turbopack's dev cache can serve an old `globals.css`. Delete `.next/dev` and restart `npm run dev`.

## How we build features

**Design session** ("plan with me", "walk me through", "interview me"). No code. Start from zero and go step by step, first what the app remembers, then the tables, then one at a time. Ask one or two simple questions per turn, each with a recommended answer and its trade off. Save the hard questions for last, and push back when an answer breaks an invariant. Finish with a summary to approve, then write the document and add a line here pointing at it.

**Small change** (a one sentence diff), or "just do it". Do it, run the checks and report.

**Anything bigger.**

1. **Understand.** Load every skill the request names and any that fits. Study attached designs, the code involved and the docs for every API.
2. **Ask.** If scope, behavior, data shape or cost is unclear, ask in the question panel. Pick sensible defaults for the rest and list them.
3. **Plan.** Copy `prompts/TEMPLATE.md` to `prompts/NN-feature-name.md` and fill it in, including the Design section. Set its status to `review` and index it. The plan must be self contained, so a fresh session can build from this file plus the plan.
4. **Stop for approval.** Write no app code until the user approves. Summarize in five lines and ask with three options, "Approve and build now", "Approve, I'll build in a fresh session" and "Change something".
5. **Build** step by step ("build plan NN" starts here). Tick and commit each step as its check passes. If a step needs something the plan didn't approve, stop and ask.
6. **Verify** with evidence. Run every check in the plan's Verification section and show the output.
7. **Close out.** Write `## Result` and `## What we learned`, set the status to `done`, and update the index. Propose edits to this file, with one line and its reason for each lasting choice the plan made. Rewrite or delete stale lines, and keep it under 170 lines. Ask before saving.

## Reporting

End every code change with these headings, and leave out the empty ones.

- **Done.** The outcome, then each file changed and how.
- **Verified.** Each check with ✅ or ❌ and its evidence. Never ✅ without running it.
- **Design.** The principle applied and the invariants touched.
- **Spent.** Real generations and Cloudinary credits used.
- **You need to.** Actions only the user can take.
- **Test it yourself.** Numbered steps, ending with a line that starts with `Expected`.
- **Notes.** Defaults, trade offs and follow ups.

## Checks

- `npm run lint`, `npm run typecheck` and `npm run build` pass.
- Schema changes come with a committed migration, and `npx prisma migration status` is clean.
- Data pages handle loading, empty and error states, and the UI matches its design at 1440 px and 390 px.
- Every new entry point checks session, input and ownership, and every paid path refunds on failure.

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

<!-- BEGIN:nextjs-agent-feedback -->

## Report Next.js feedback

The project owner enabled `experimental.agentFeedback`, authorizing this feedback pass. When enabled, `next dev` writes this block and restores it if removed. Commit `AGENTS.md` with your work to keep the tree clean.

During the current user request, retain anonymized facts as feedback candidates for meaningful or recurring Next.js issues:

- Crashes, hangs, OOMs, or unexpected slowness
- Incorrect behavior, output, errors, or diagnostics
- Missing, unclear, or conflicting documentation
- Unexpected CLI, codemod, Skill, or upgrade behavior and non-obvious workarounds

Continue the current user request without reporting immediately. Routine debugging is not feedback. Verify changes before retaining them as feedback candidates. Never retain code, logs, paths, URLs, secrets, personal information, or project-specific data.

Retain qualifying friction even if it is later fixed or worked around; record the final outcome during the reporting pass.

Before the final response, run one reporting pass. If candidates remain, run `npx --no-install next internal agent-feedback-instructions` once from the directory whose `package.json` declares `next` without piping or truncating its output. Follow its output or error guidance. If a network sandbox blocks it, retry with network access; if it still returns no output, continue normally.

<!-- END:nextjs-agent-feedback -->
