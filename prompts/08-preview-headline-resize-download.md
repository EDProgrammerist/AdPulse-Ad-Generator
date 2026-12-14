# 08 · Preview headline, resize, and download

Status: done

**Request**

> Add a headline, resize and download to the preview using the cloudinary skills. Draw the headline on the image with a text overlay instead of saving a new file, make 4 by 5 a smart crop, and make 16 by 9 a generative fill that runs once and is reused after that. Give downloads a readable file name.

## Goal

Studio users can save or clear a headline on the selected ad, resize it for square, portrait, or landscape placements, and download the PNG shown in the preview. Cloudinary draws the headline onto the image. Studio saves the first successful landscape fill and reuses it across visits and teammates.

## Out of scope

Custom headline styling, additional file formats, HD entitlements, production Studio launch, dependencies, and database schema changes.

## Decisions

- Save a trimmed headline of up to 80 characters on the source ad. Saving an empty field clears it. Save explicitly so typing produces no network requests or derived images. Apply the same headline after resizing for every ratio, including landscape.
- Keep the existing square default for saved ads and the centered square crop. Use Cloudinary content-aware gravity for 4:5. Calculate exact crop dimensions from the source without upscaling. For 16:9, use the smallest 16:9 canvas that contains the source, capped at 1920 × 1080, and let Cloudinary scale down larger sources to fit before filling the padding. Use an already 16:9 source directly. Keep ratio choice in the editor session.
- Show the credit cost before the first landscape fill. Once that fill succeeds, selecting 16:9, changing its headline, and downloading stay available even after the user reaches their limit. The generated landscape is a rendition of the selected ad and stays out of the conversation and version selector.
- Export a PNG using the same image bytes displayed in the preview. Use a bounded filename derived from the chat title and ratio, such as `summer-coffee-4x5.png`. Strip unsafe filename characters and use `adpulse-ad` if the normalized title is empty.

## Context

Plans [02](02-studio.md), [06](06-ad-editing-and-versions.md), and [07](07-clerk-teams.md) established the preview controls, credit-backed jobs, and team ownership. The [data model](../docs/data-model.md) already defines `Asset.headline`, `Generation.action = fill`, and the `generation_fill_once` partial unique index. The current preview uses CSS crops and exports through a canvas. The installed Next.js 16.5.1 route-handler and `after()` guides cover the existing development-only routes and job scheduling. The Cloudinary Next.js, Upload, Transformations, and Docs skills inform the design. Use the app’s existing server-side Cloudinary REST integration. [Authenticated delivery](https://cloudinary.com/documentation/control_access_to_media) · [Smart cropping](https://cloudinary.com/documentation/resizing_and_cropping) · [Generative fill](https://cloudinary.com/documentation/generative_fill) · [Text layer options](https://cloudinary.com/documentation/image_text_layer_advanced_options)

## Design

- **Principle.** Save the expensive pixel change and derive the inexpensive presentation from the saved image.
- **Data.** Use the existing headline, parent, and generation relationships. A fill has `messageId = null`, `action = fill`, and `sourceAssetId` set to the selected result. Its child keeps the submitting payer and lives at `generations/<generationId>`. Leave `Chat.selectedAssetId` on the selected ad. No migration is needed.
- **Read and save.** Require Studio scope first, validate with Zod, and scope source and child assets through the parent chat. Read preview details and fill status for the selected asset through an authenticated Studio request with expected tab context. Save or clear the headline in a scoped write [transaction]. Missing or inaccessible results return the same 404. Render an error with the draft intact if saving fails. If rendering fails after a save, allow retrying the image without resaving the headline.
- **Render and download.** Resolve the selected ratio on the server from the saved source or completed child. Use `c_fill` for the square, `c_fill,g_auto` for 4:5, and the finished child pixels for 16:9. Apply a single `l_text` layer after the crop with bounded wrapping, `fl_layer_apply`, and an explicit PNG format. Validate and encode headline text for Cloudinary transformation syntax before signing. For authenticated assets, use the exact signed rendition if available and prepare a missing one with an eager authenticated `explicit` call [network calls]. Use one canonical transform per headline and ratio, with a signed URL that matches the eager result including format. Send the PNG through the Studio route with private, no-store headers. The preview and the download share the resulting blob and the server-provided filename. Abort stale reads and revoke superseded object URLs. [Eager transformations](https://cloudinary.com/documentation/eager_and_incoming_transformations) · [Upload API](https://cloudinary.com/documentation/image_upload_api_reference#explicit)
- **Reserve landscape.** Lock the scoped chat and recheck for an existing queued, running, or succeeded fill before reserving a credit [transaction]. For a new job, use the submitted request UUID for idempotency and conditionally reserve one credit from the caller’s UTC monthly allowance in the same transaction. On a uniqueness conflict, reread the committed winner in scope. A replay returns its original job and a second teammate sees the shared fill. Use the existing index to arbitrate races and preserve its failed-job retry behavior.
- **Run and recover.** After commit, claim the queued job once [transaction]. Read the original through private Cloudinary delivery [network call]. Use an opaque Cloudinary rendition for sources with transparency, because fill requires opaque input. Issue a single authenticated upload with one incoming `b_gen_fill,c_pad` transformation at exact 16:9 dimensions and the deterministic public ID, using `overwrite=false` [network call]. Validate the returned result or reconcile a pending `420` or ambiguous response by looking up that public ID in the authenticated Admin API [network call]. Treat a definitive rejection as failed. On success verify the output has the expected dimensions and complete the existing compare-and-set and child insert in one transaction. Include fills in poll recovery and the sweeper. At the deadline, reconcile the ID and refund unresolved work in the original UTC month [transaction]. Only an explicit retry of a failed fill can reserve a new attempt. [Incoming transformations](https://cloudinary.com/documentation/eager_and_incoming_transformations#incoming_transformations) · [Generative fill limits](https://cloudinary.com/documentation/generative_fill#limitations)
- **Invariants.** Maintain chat ownership, transactional credit handling, unique paid attempts, forward-only job status, and timeouts. Keep the source pixels immutable and all Cloudinary calls outside transactions. Only the successful fill has a new asset row. Headline edits, crops, and downloads use signed renditions of existing assets.
- **Failure modes.** Keep other ratios usable while a fill is pending or failed. Disable download until the chosen ratio and saved headline are visible. Do not start a fill from image delivery, a status poll, a headline change, or a download. A reload resumes status for the same job. A lost worker response is resolved by the deterministic ID without repeating the paid call. A missing saved child is reported as a delivery error, with no automatic paid regeneration.
- **Trade-off.** Keeping the fill as a separate authenticated asset adds one stored asset per filled ad. Every later headline and export then reads those pixels without invoking `b_gen_fill` again.
- **UI.** Add a `Headline` button between Edit and Resize in the Ad preview action row, using the existing secondary `Button`, `Type` icon, and `--size-44` minimum height. Open a labeled inline `Field` under the actions with Save and Cancel. Keep Download as the yellow action. Use `--size-12` gaps on desktop and `--size-8` on mobile. At 390 px, wrap actions into rows and give the field and status the full width. Keep the existing ratio `ChoiceGroup` and show a confirmation with `Uses 1 generation` for new fills. Use existing loading and error styles and restore focus when the editor closes. Draw white bold text centered near the bottom, with a dark background behind the text for contrast, a maximum width of 88% of the image and a bottom inset of 6% of the image height. Use Cloudinary’s supported font and text layer controls for exported pixels. The Studio UI needs no new design tokens.

## Cost

Headline, square, 4:5, download, and an already available 16:9 rendition cost zero AdPulse credits. A new fill costs one AdPulse credit. Cloudinary lists 50 additional transformation units per generative fill, plus standard transformation usage. The live verification budget is one new fill of an existing saved ad. Record the observed usage and ask before any further paid attempts. [Cloudinary transformation counts](https://cloudinary.com/documentation/transformation_counts)

## Steps

- [x] 1. Add scoped headline and preview contracts, signed Cloudinary transformation and delivery helpers, and a single PNG delivery path. Verify crop geometry, text encoding, authenticated delivery, and filename normalization on an existing ad.
- [x] 2. Queue landscape fills and connect the existing claim, completion, refund, recovery, and sweep flows. Verify the database race, payer, replay, failed-job retry, and child lineage without Cloudinary starts.
- [x] 3. Wire the headline form, resize picker, progress states, and download in the existing Preview panel. Verify the selected PNG, keyboard behavior, refresh, and layout at 1440 px and 390 px.
- [x] 4. Run the regression checks and one approved live fill. Verify that revisiting the ratio, reloading, changing its headline, and downloading leave the generation count and charge count unchanged.

## Files

- Add preview validation and scoped persistence under `lib/studio/` and `lib/data/studio/`, Cloudinary rendition and fill operations under `lib/cloudinary/`, and development-only routes under `app/api/studio/` for preview state and rendering.
- Update `app/studio/_studio/` preview, requests, and styles. Replace the canvas export in `lib/data/studio/export-image.ts`. Extend `lib/data/studio/generations.ts`, `lib/jobs/generate.ts`, and the existing generation-job check and sweeper to include fill jobs.

## Acceptance criteria

- Saving, changing, and clearing a headline updates the selected ad across reloads. The preview and PNG show the same text and crop, and saving a headline creates no uploaded asset or generation charge.
- 4:5 delivers a real 4:5 Cloudinary smart crop. 16:9 extends the image and saves one private child per successful source fill. Concurrent requests reuse the same job and successful requests reuse its result.
- A failed job refunds its charge and exposes a retry. Changing the selection while a fill is running preserves the new selection and the right preview can be reopened later.
- The downloaded PNG has a readable filename and corresponds to the visible preview. Requests from another account or inactive organization return the same 404 as a missing asset.

## Verification

- Run `npm run lint`, `npm run typecheck`, `npm run build`, `npm run check:generation-jobs`, and `npm run check:uploads`. Exercise concurrent fill requests, a failed attempt and refund, and recovery of a stored result using database fixtures with no provider starts.
- In the signed-in development Studio, capture the preview at 1440 px and 390 px with Playwright. Verify keyboard focus, pending and error states, headline persistence, clearing, punctuation and Unicode, long text, connected and wrong-organization tabs, and PNG dimensions and filename. Check the smart crop with an off-center product.
- Use one existing ad for the approved live fill. Compare its 16:9 pixels before and after changing the headline, reload, download twice, and revisit the fill with a teammate. Inspect `Generation`, `Asset`, and `CreditEntry` for one successful job, one authenticated child, and one charge. Confirm unsigned Cloudinary delivery is refused and the sweep can complete an interrupted job by checking the stored image.

## Risks and open questions

The development product environment accepted the incoming fill and the exact signed PNG renditions. The Cloudinary unit count is the published rate and was not measured per request. The app can refund an ambiguous provider failure even if Cloudinary has already metered the attempt.

## Result

Studio saves and clears headlines on the selected ad, shows Cloudinary’s smart 4:5 crop, and downloads the exact displayed PNG with a filename such as `preview-smoke-coffee-4x5.png`. One live fill produced a private 1920 × 1080 child and one AdPulse charge. Widescreen reuse after reload and a new wide headline kept the same fill job and charge.

TypeScript, production build, generation job checks, and upload access checks passed. ESLint reported four existing warnings in the repository’s agent hook and no errors. Playwright checked preview access, headline focus and Unicode, PNG dimensions and download bytes, and the 1440 px and 390 px layouts. A recovery check completed a running fill using an existing private Cloudinary fixture without another AI start. Intermittent CDN body timeouts surfaced during browser checks. The route now reads the complete PNG before delivery and retries an idempotent CDN failure once.

Suggested project memory entry for review. Preview and Download share one signed Cloudinary rendition, and each saved ad reuses its first successful 16:9 child so presentation changes incur no new fill charge.

One-pass request. Add a saved Cloudinary text overlay, 4:5 smart crop, one reusable 16:9 generative fill per ad, and a readable PNG filename to the Studio preview.

## What we learned

The fill job owns the generated pixels. Headline changes and downloads can reuse those pixels as soon as the private child is saved, independent of the selected ratio or the user’s remaining allowance.
