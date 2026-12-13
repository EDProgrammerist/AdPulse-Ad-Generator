# 04 · Private product photo uploads

Status: done

<!-- review → approved → done, or dropped. Only the user approves. -->

**Request**

> Connect Cloudinary using the cloudinary skills and make the product photo upload work. Upload straight from the browser to a private place in the user's folder that over server picks and signs, and when they press Generate, check with Cloudinary that the file really is this user's image before saving the chat with it. Show Photos only through signed URLs, and add a script that proves unsigned and other user's requests are refused.

## Goal

A signed-in Studio user can upload a JPG, PNG, or WebP directly to Cloudinary, preview the authenticated image, and press Generate to save the brief and verified photo in chat history. The saved photo is available to its owner after reload.

## Out of scope

Live ad generation, credits, production Studio access, deployment, and automated removal of abandoned uploads.

## Decisions

- Use the existing development environment and server-only `CLOUDINARY_URL`. A read-only Admin API check returned dynamic folder mode and zero unsigned presets. Sign `asset_folder` for Media Library placement and a full `public_id` under the same user namespace, using a SHA-256 hash of the Clerk user ID in the path. Set `type=authenticated`, `overwrite=false`, and the allowed formats in the signed request. The app constructs the complete parameter set because the destination changes per request. This uses the existing REST implementation and dependencies. [Cloudinary folder modes](https://cloudinary.com/documentation/folder_modes) · [Upload API](https://cloudinary.com/documentation/image_upload_api_reference)
- Keep the existing development-only Studio entry. Reuse its existing file picker and preview. Replace the sample response for new submissions with confirmation that the photo and brief were saved. Existing seeded history stays available. Use the file name in the draft only, with a generic photo label after reload.
- Keep signed provider delivery URLs on the server. Serve the authenticated original through a session-checked, same-origin image endpoint with private, no-store caching. Apply the same owner check to the draft preview and saved image. Authenticated delivery protects originals and derived URLs. [Cloudinary media access control](https://cloudinary.com/documentation/control_access_to_media)
- Check both the cloud and app in the smoke script. Use two distinct Clerk development sessions supplied through local process configuration, and one small generated fixture image. Keep test output to status and assertion labels. Each successful run leaves a labeled fixture chat and photo in the owner's development account.

## Context

- Studio's file picker validates and decodes files locally. New submission currently uses `generateSample` and stores state in the tab. History already uses Postgres, and its owner-scoped image route already fetches a signed Cloudinary URL.
- Next.js 16.5.1 and Prisma ORM Postgres 8.0.0-rc.28 are installed. Read the bundled routing and mutation guides, the Prisma 8 query reference, and the Cloudinary Upload and Cloudinary Next skills. The Cloudinary plugin tools are unavailable in this session, so the development account check used its Admin API. [Cloudinary Admin API](https://cloudinary.com/documentation/admin_api)

## Design

- **Principle.** Cloudinary confirms the stored file. Clerk supplies the owner. Postgres persists the association after both checks pass.
- **Data.** Use the existing `User`, `Chat`, `Asset`, and `Message` fields and constraints. The verified Cloudinary response supplies the immutable asset ID, public ID, dimensions, byte count, and format. The message stores its server-validated prompt, existing `generate` action, photo foreign key, and request idempotency key.
- **Sign.** A Studio POST route authenticates the user and accepts only file size and MIME metadata. Validate the 10 MiB cap and supported MIME types. The server selects a fresh upload UUID and a folder under `uploads/<owner>`. It returns the fixed Cloudinary endpoint and signed form fields. Cloudinary receives one multipart file from the browser [network call]. Use the Cloudinary response only to establish upload completion and expose the same-origin draft preview. [Cloudinary signature fields](https://cloudinary.com/documentation/authentication_signatures)
- **Preview.** Authenticate, validate the upload UUID, reconstruct the exact Cloudinary resource ID from the current user, and read provider metadata [network call]. Require the expected public ID, folder, image resource type, authenticated delivery type, supported format, positive dimensions, and permitted byte count. Fetch the authenticated original with the signed delivery helper [network call]. Use the existing saved-image route for persisted photos and seeded assets, with its `userId` lookup.
- **Save.** Authenticate and validate the prompt, request UUID, optional chat ID, and either an upload UUID or the ID of an existing photo in that chat. Scope existing chat and photo reads by `userId`, and derive the new upload resource ID on the server. For a saved photo, recheck the Admin API public ID and immutable asset ID against the owned row. Verify a newly uploaded photo against the same metadata checks used by draft preview [network call]. Then upsert the thin user, create or update the owned chat, record or reuse the owned photo, and insert the user message [transaction]. Return the persisted chat and display its saved image path. Use the existing uniqueness constraints and an owner-scoped lookup after a duplicate-key conflict. A repeated request returns the saved chat. A photo already attached to a different chat is refused.
- **UI.** Keep the current composer, photo tile, remove action, and responsive layout. Show progress during upload and save. Disable duplicate submission while either is active. Failed upload or verification keeps the prompt and offers a retry or replacement. Cancel superseded browser uploads and ignore their responses. Reuse existing semantic controls, tokens, and status treatment. Use stable photo IDs to associate saved photos with their original messages.
- **Invariants.** Ownership comes from the active Clerk user on every entry point. Missing and cross-owner resources return the same 404. Cloudinary requests have timeouts and run outside the database transaction. Draft and saved previews both use authenticated delivery. No credit entries or generation jobs are created.
- **Failure modes.** A rejected file or provider failure creates no chat. A failed database transaction leaves the Cloudinary upload available to retry. If the save succeeds and the response is lost, the request key resolves to the saved message. A browser can close after upload and before save, leaving an authenticated asset with no database row. Automated cleanup is outside this feature. The browser size check provides immediate feedback, and the Admin API size check prevents an oversized asset from reaching the database.
- **Trade-off.** Proxying images through the app adds a network hop. It keeps the Cloudinary signature out of the browser and applies the same owner check to every display request.

## Cost

Zero AI generations and zero generation credits. Verification uses ordinary asset storage and delivery for a tiny fixture.

## Steps

- [x] 1. Extend the existing Cloudinary helper for upload signing and trusted Admin metadata. Verify the destination, supported formats, and authenticated delivery with a fixture.
- [x] 2. Add authenticated Studio handlers for signing, pending preview, and saving the verified prompt and photo. Exercise the owner and duplicate submissions.
- [x] 3. Connect the composer to the browser upload and persisted submit flow. Check progress, validation, saved history after reload, and responsiveness at 390 and 1440 px.
- [x] 4. Add and run `npm run check:uploads` against the development Studio and Cloudinary. Run lint, typecheck, and build.

## Files

- Extend `lib/cloudinary/assets.ts` and the Studio data modules.
- Add the Studio upload, pending image, and save handlers, along with the client request helper.
- Update the Studio hook, composer, and any shared Studio photo types needed for stable IDs.
- Add `scripts/check-uploads.mts` and register `check:uploads` in `package.json`.

## Acceptance criteria

- When a signed-in user picks a supported photo, the browser sends the file directly to Cloudinary with the server-selected destination and signed parameters, and the Studio shows the resulting image through a signed fetch.
- When the owner presses Generate with a valid prompt and verified photo, exactly one user message and photo association survive reload, including when the same request is retried.
- A missing, invalid, oversized, unauthenticated, or foreign image is refused before chat persistence. A second signed-in user cannot preview, attach, or read the owner's image.
- The smoke script requires an owner success before treating unsigned cloud requests and cross-owner app requests as denied.

## Verification

- Run `npm run lint`, `npm run typecheck`, and `npm run build`.
- With the Studio development server running, supply two distinct, active Clerk development session JWTs in `CHECK_UPLOADS_OWNER_TOKEN` and `CHECK_UPLOADS_OTHER_TOKEN`. Use `CHECK_UPLOADS_ORIGIN` if the server is running on a different port from `http://localhost:3000`. Run `npm run check:uploads`. Assert that the app refuses signing without a session, Cloudinary refuses upload without the signature, and Cloudinary refuses unsigned original delivery and public delivery. Assert owner success for draft preview, save, and saved image, with 404s for the second session on draft preview, attach, and saved image. Race the same save request and verify both resolve to the same chat, message, and photo. Confirm a missing upload does not produce a chat. The script leaves a labeled fixture chat and photo in the owner's account.
- In the signed-in Studio, verify JPG, PNG, and WebP, the exact size boundary, invalid-file feedback, removal during upload, upload and save failures, and successful reload. Screenshot at 390 px and 1440 px and compare with the current Studio layout.

## Risks and open questions

- The live check proved unsigned delivery refusal for the authenticated fixture, including a derived image. The Admin API config did not report account-wide strict transformation or fetched URL settings. No account settings changed.
- The browser uploaded normal-sized JPG, PNG, and WebP fixtures. The signing endpoint accepted metadata at exactly 10 MiB and refused 10 MiB plus one byte.
- A photo uploaded before a draft is abandoned can remain in its authenticated Cloudinary folder. Cleanup is outside this plan.

## Result

The development Studio uploads photos directly to Cloudinary, serves owner-checked previews through signed Cloudinary URLs, and saves a verified photo with the user's brief in one transaction. Existing seeded media is available through the same signed delivery helper.

`npm run check:uploads` passed against the live development environment. Cloudinary returned 400 for unsigned upload and 401 or 404 for unsigned delivery. The second user received 404 for preview, attach, and saved-image requests. A concurrent retry returned the same chat, message, and photo, and a follow-up reused the owned photo in the existing chat.

The browser test verified JPG, PNG, and WebP, invalid and oversized inputs, cancellation, recovery from upload and save errors, and saved-chat reload. The 390 px and 1440 px screenshots use the existing Studio layout with a single composer copy of the current photo. Layout checks also passed at 768 px and 1024 px. Lint passed with four existing warnings in the repository's modernization hook. Typecheck and build passed.

One-pass prompt. Build direct authenticated Cloudinary photo uploads with a server-owned folder, verify the asset before saving the Studio brief, and exercise unsigned, cross-owner, and duplicate requests against the development app.

## What we learned

The Cloudinary public ID ties a draft upload to the owner's namespace before any database row exists. Once the verified photo is saved, the database provides the owner check for delivery while the app keeps the Cloudinary signature server-side.
