# 02 · AdPulse Studio

Status: done

**Request**

> [adpulse-studio.png](prompt-assets/adpulse-studio.png) built the studio from the attached design. Using only our design system components. Include that chat sidebar with new chat, a conversation with variations, the preview, resize, and download, and how an ad looks like while waiting, generating, done, or failed. The design shows one page, so build the empty state with product upload and prompt box from the same components and show me what you chose. Use sample data with a small data layer for now so we can swap in real database layer later without touching the components. And make it work on phones.

## Goal

Open the Studio and choose a sample conversation, preview and export a variation, or start a new chat with a local product photo and prompt. Use the same interface to inspect each generation state on desktop and phone.

## Out of scope

Clerk, billing, database migrations, Cloudinary upload and generation, and account and pricing pages are future work.

## Decisions

- Use `/studio` in development, following the gallery’s development-only routing convention. The sample data resets on reload. This lets the real studio route add Clerk and a server-backed data layer when those features exist.
- Open on Perfume Campaign to match the supplied composition. Sneaker Launch, Headphone Ad and Skincare Product show queued, running and failed states respectively. Coffee Brand opens a saved draft with an upload and prompt area. New Chat opens a blank draft and adds a recent chat once the first prompt is submitted.
- Reuse the source-provided perfume artwork and product thumbnails cropped from the studio PNG, plus the existing gallery avatar if it matches at the displayed size. Keep the cropped assets alongside the fixture source. They are sample artwork with the source resolution. Stock images and external image hosts are unnecessary.
- Keep the AdPulse name from the existing design system. Show the reference’s credit pill as sample data with an accessible sample label. Show only functional links or clearly unavailable account controls until the associated features exist. History entries select a chat. The ellipsis, if displayed, represents an unavailable chat management action.
- The sample data layer advances a submitted prompt through queued, running and succeeded. A preloaded failure stays visible until Retry, which creates a new attempt using the saved photo and prompt. Edit focuses the existing composer and submits a follow-up using the selected variation as context. Demo results use the supplied sample art and the UI identifies that behavior near generation feedback.
- Resize opens the shared ratio selector for 1:1, 4:5 and 16:9. The initial portrait shows the full source. A chosen ratio uses a centered crop, and Download exports a PNG of that crop at the available source resolution. Keep the original fixture image intact.

## Context

- Builds on [Plan 01](01-design-system.md), the [studio reference](../prompt-assets/adpulse-studio.png), `components/ui/controls.tsx`, `components/ui/presentation.tsx`, `components/ui/ui.module.css` and `app/globals.css`.
- Read the installed Next.js 16.5.1 App Router docs for Client Components and CSS Modules. Follow `app/design-system/page.dev.tsx` and `next.config.ts` for the demo route. Consulted the prototype skill for local sample state. The supplied composition and the requested single empty-state choice determine the design.

## Design

**Principle** — The page composes shared UI from typed view data and callbacks. A studio controller owns interaction state and reads and writes through a small data interface so a future server-backed adapter can be introduced without rewriting presentational components.

**Data and flow** — Define typed chat summaries, messages, image sources, generation states and output ratios. A client controller holds the current chat, draft inputs, selected result and ratio. A sample adapter supplies conversations, accepts prompt submissions and retries, and reports status scoped to the originating chat and attempt. Initial fixtures cover each stable view. A new prompt validates locally, appends a user message, creates a queued attempt, advances to running, then returns sample variations. A completed result is selectable from the conversation or preview strip. The same crop geometry feeds the preview and the local PNG export. A product photo stays in memory as a browser object URL. Release upload and download URLs and timer resources once unused. No database, migrations, transactions or network writes.

**Invariants and failures** — Exercise forward-only status, immutable source pixels and derived crops. Disable repeat submit while its attempt is active. A timer completion applies only to its originating chat and attempt. Local input validation accepts JPG, PNG and WebP up to 10 MB and trims prompts with a 500-character limit. Unreadable images and failed exports get actionable feedback. A failed generation keeps the submitted brief and offers Retry. The last successful image stays available in the conversation when a follow-up is in progress. Production auth, ownership, credits, job locking and provider boundaries belong to the future server implementation.

**Trade-off** — Fixed reference fixtures make every state reproducible and keep the data interface small. Browser memory is sufficient for the demo and clears drafts and sample edits on reload.

### Desktop layout

At 1440 px, use a cream canvas and a single outlined header about 24 px from the left and right edges and 20 px from the top. Put Brand at the left, Studio and Pricing in the middle, and the credit badge, bell and avatar at the right. Align three corner-framed panels approximately 32 px below the header, with 14–16 px gaps and widths in the reference’s proportions of 310, 576 and 490. Use fluid tracks and 16–24 px inset spacing.

- Left panel. Mint New Chat button with a plus, Recent label and five compact history rows. A row shows the product image, title and time, with a mint background for the active chat. Place the short barcode at the foot of the panel.
- Center panel. Start with the lightning badge “AI Product Ad Generator”. The sample transcript follows with round user or brand marks, slim outlined message bubbles, and timestamps. Render the three perfume variations below the final assistant message with a teal outline around the selected tile. Use a pill-shaped composer reading “Describe your next edit…” with a leading upload button and trailing send button. Follow with Generate, Edit, Resize and New Chat.
- Right panel. Show the large portrait crop with a narrow vertical barcode beside it. Put the same three variations underneath and align Edit, Resize and Download below them. Download uses the yellow action variant. Resize in either panel operates on the same selection.

### Empty state and generation states

- Empty. Keep the left history and center badge. Use an `ActionCard` reading “Upload a product photo” with “JPG, PNG or WebP up to 10 MB”. After a valid choice, show its thumbnail, filename and a remove control. Put “Describe your ad…” in the same composer used in the populated screen. Put Generate beneath it and enable it once the photo and prompt are valid. In the third panel, use the same framed portrait space with the text “Your ad will appear here”.
- Waiting (`queued`). Show “Waiting to generate” in the result area and preview, with a neutral placeholder and a status announcement.
- Generating (`running`). Show “Generating your ad…” and the shared loading motion in the same preview footprint. Respect reduced motion. Keep resize and download unavailable during the new attempt until a result is selected.
- Done (`succeeded`). Show selectable thumbnails, the large image, resize and download. Both thumbnail strips reflect the same selection.
- Failed (`failed`). Show “Couldn’t generate your ad” with a Retry button in the conversation and explanatory text in the preview. Preserve the submitted inputs and leave any earlier results selectable.

### Components and tokens

- Compose the page using `Brand`, `Panel`, `CornerFrame`, `Barcode`, `Badge`, `Button`, `IconButton`, `NavItem`, `ActionCard`, `Media`, `MediaPlaceholder`, `Field` and `ChoiceGroup`. Use Lucide icons and semantic text and layout wrappers. Extend existing shared primitives for an optional visually hidden heading in the framed panel, a multiline field, controlled ratio selection, browser upload images and status copy as needed. Keep gallery APIs working. Define selectable media and the selected focus outline as a shared media treatment used by both thumbnail strips.
- Map backgrounds to cream, paper and the paper surface, text to ink, active history to the mint surface, and the active variation to brand teal. Use the existing outline, rule, state-duration, focus, error and action tokens. Use UI text for messages and headings, label type for timestamps and compact controls, field radius for bubbles, panel radius for images, shell radius for header and panel shells, and pill radius for the composer.
- Reuse the existing 8–24 px insets, 32 px section gap, 44 px minimum interactive target, 48 px action height, 64 px recent thumbnail width, and 76 px header sizing base. Use existing 1280 and 768 px layout thresholds. Proposed studio-specific layout tokens are the three proportional desktop track widths (310:576:490), 3:4 initial portrait frame, and the 90 px desktop header minimum where 76 px plus existing padding cannot recreate the reference. Use the smaller gallery button height for desktop action rows where the reference fits it.

### Phone and tablet

- At tablet widths, collapse chat history into a Chats disclosure and retain two work columns while both fit. Below 768 px, stack the conversation and composer above the preview using 16 px page gutters. The Chats button reveals the same history and New Chat control. Close on selection or Escape and return focus to the trigger on dismissal.
- At 390 px, keep the brand and compact header controls in a wrapped layout. Keep the product upload, prompt and Generate in the first task area. Use a three-column thumbnail strip with equal tracks, wrap action rows, and let wide previews stay within the screen. Share a single tab order with the desktop layout. Verify 44 px touch targets, readable feedback, and no horizontal page scrolling.

## Cost

Zero real generations and zero Cloudinary credits. The sample result comes from local reference artwork.

## Steps

- [x] 1. Add the typed data interface, sample adapter, fixture artwork and state controller. Check that submissions and retry stay associated with their chat and attempt.
- [x] 2. Compose the desktop studio and responsive layout with the shared primitives. Verify the existing design-system gallery still renders.
- [x] 3. Wire upload validation, prompt submission, selection, resize, download and retry. Exercise the flows in a browser.
- [x] 4. Capture and compare desktop and phone views, adjust, capture again and run production checks.

## Files

- Create `app/studio/page.dev.tsx`, a private studio folder with its UI, controller and layout styles, and `lib/data/studio/` for the typed interface and sample fixture implementation.
- Update `components/ui/` and `app/globals.css` only for reusable variants or missing tokens. Update this plan and the index at close-out.

## Acceptance criteria

- WHEN opening the studio in development THE APP SHALL display the reference conversation, three variations and selected portrait in the three-panel desktop composition.
- WHEN switching chats or starting a new one THE APP SHALL display the matching transcript, state or empty composer.
- WHEN submitting a valid photo and prompt THE APP SHALL show waiting, generating and completed states in order. The preloaded failure SHALL offer a working retry that preserves the submitted brief.
- WHEN selecting a variation or changing its ratio THE APP SHALL synchronize both strips, the preview and the exported PNG. Invalid uploads and failed exports SHALL show actionable feedback.
- WHEN using the studio at 390 px THE APP SHALL keep chat history, upload, composer, result selection, resize and download accessible without page overflow.

## Verification

Run `npm run lint`, `npm run typecheck`, `npm run build` and `git --no-pager diff --check`. Use Playwright to capture the populated and empty states at 1440 and 390 px, compare and repeat. Check tablet and laptop layouts at 768 and 1024 px. Verify all four generation states, valid and invalid uploads, prompt limits, keyboard interaction, selection sync, crop dimensions of downloaded PNGs, and retry. Submit twice and switch chats while a job is active. Verify one attempt and the completion in its originating chat. In production, check for a 404 from the demo route. Playwright MCP was unavailable during planning. Use available local Playwright tooling if the MCP remains unavailable.

## Risks and open questions

Only one perfume result has a large source crop. The two alternate thumbnails will look softer when enlarged. The reference has no phone or empty-state composition, so review the derived views in the browser captures.

## Result

`/studio` opens the reference conversation with synchronized thumbnails and a selectable preview. New Chat opens the upload card, prompt and empty portrait. Chat history exposes the sample waiting, generating and failed states. Uploads remain in the browser, and the PNG export uses the selected crop. The alternate perfume concepts are thumbnail crops, so they have visibly lower resolution in the large preview.

The reference supplied a usable matching avatar crop, which shipped with the sample data. Browser comparison led to tighter recent rows, reference artwork for the first variation thumbnail, and two compact phone header rows with Chats in the first row. Playwright captured populated and empty states at 1440 and 390 px and verified no horizontal overflow at 1440, 1024, 768, 390 and 320 px.

Lint, typecheck and production build passed. Playwright exercised the design system gallery, upload validation, prompt limits, selection sync, keyboard controls, all statuses, retry and a double submit followed by a chat switch. PNG sizes were 429 × 429, 428 × 535 and 416 × 234. The production server returned 404 for both demo routes and 200 for the home page.

One-pass request — Build the attached AdPulse studio at a development-only route using shared UI, typed sample conversations and all four job states. Add an upload-first empty chat, synchronize previews and PNG crops, and verify the desktop and phone layouts in Playwright.

## What we learned

Keep generation state scoped to the originating chat and attempt so moving around the interface cannot redirect a result. Give the preview and export the same ratio definition so a visual resize carries through to the downloaded file.
