# 03 · Clerk authentication

Status: done

<!-- review → approved → done, or dropped. Only the user approves. -->

**Request**

> [adpulse-signin.png](../prompt-assets/adpulse-signin.png) [adpulse-signup.png](../prompt-assets/adpulse-signup.png) Add sign in and sign up with Clerk using the clerk skills. Build both pages from the attached designs with Clerk's own components styled with our tokens, with email and continue with Google/Facebook.
>
> Send signed out visitors to sign in on every page except pricing, check the user again inside every server action, and add an account menu at the bottom of the sidebar.

## Goal

Visitors can sign in or create an AdPulse account using email and password, Google, or Facebook. Signed-out visitors can browse pricing and reach the Clerk flows. Other page requests redirect to sign-in and retain the original destination. Signed-in Studio users can manage their Clerk account and sign out from the bottom of the history sidebar, including when it is opened on a phone.

## Out of scope

Production provider setup, deployment, checkout, paid-plan activation, custom credential forms, standalone profile pages, and new Studio persistence or generation features.

## Decisions

- Use the current Clerk 7 integration and existing keys. The AdPulse development instance reports email with verification codes, password, Google, and Facebook enabled. Confirm the locally running app uses that instance before making any settings changes. Both social connections can use Clerk's shared development credentials. [Google setup](https://clerk.com/docs/guides/configure/auth-strategies/social-connections/google#configure-for-your-development-instance) · [Facebook setup](https://clerk.com/docs/guides/configure/auth-strategies/social-connections/facebook#configure-for-your-development-instance)
- Allow personal accounts in the AdPulse development instance. Its previous configuration sent verified sign-ups to an organization selection task. AdPulse scopes access by Clerk user ID, so memberships can stay optional. The development instance still supports organizations. [Clerk session tasks](https://clerk.com/docs/guides/configure/session-tasks)
- Keep `/sign-in` and `/sign-up` and their Clerk-managed subpaths public for recovery, registration, and OAuth. Exempt `/pricing` exactly and keep infrastructure and static assets working. Check protected pages on the server as well as in Proxy. Use Clerk's redirect handling so returning from auth keeps the originally requested path and query. A direct sign-in or sign-up uses `/` as the production fallback and `/studio` in development. [Clerk redirects](https://clerk.com/docs/guides/development/customize-redirect-urls)
- Keep Studio and the design gallery development-only as established in plans 01 and 02. The shared auth header links Studio to `/studio` in development and to the protected home entry in production. Move the existing sample account avatar out of the Studio header and use the live Clerk account menu at the bottom of its history sidebar.
- Build a small public `/pricing` page with the documented Free and Pro allowances and a sign-up link. Use the existing primitives and tokens. Prices, checkout, and plan switching are part of a future billing feature.
- Prefer the attached screenshots' composition and product photos, with the current AdPulse wordmark and copy. Use the project's local reference-artwork workflow to crop the perfume and headphones panels from the supplied files.
- Keep form fields and states Clerk-native. Use Clerk's name fields if configured, and keep its supported password entry, visibility, reset, verification, and errors. Remember me and confirm-password controls require behaviors beyond the prebuilt forms. Put legal consent in the form only when approved policy URLs and a Clerk consent setting exist.

## Context

- Next.js `16.5.1` with Cache Components, Clerk `7.15.0`, React `19.3.1`. Existing `ClerkProvider`, Clerk Proxy, and Suspense-wrapped auth catch-alls are already in place. The root is the starter page, Studio uses `app/studio/page.dev.tsx`, and the codebase currently has zero app Server Actions or Route Handlers.
- Read the installed Next.js guides for Proxy, authentication, and the existing Server Action conventions. Used the Clerk, Clerk Setup, Clerk Next.js Patterns, and Clerk Custom UI skills, the Clerk MCP for a read-only instance check, and the installed SDK types. [Clerk quickstart](https://clerk.com/docs/nextjs/getting-started/quickstart) · [Clerk Proxy reference](https://clerk.com/docs/reference/nextjs/clerk-middleware) · [Clerk appearance options](https://clerk.com/docs/nextjs/guides/customizing-clerk/appearance-prop/options) · [Clerk account button](https://clerk.com/docs/nextjs/reference/components/user/user-button)
- Builds on [01 · Design system](01-design-system.md) and [02 · Studio](02-studio.md), particularly `components/ui/presentation.tsx`, `app/globals.css`, and `app/studio/_studio/navigation.tsx`.

## Design

- **Principle** — Clerk owns credentials, verification, account settings, and session state. The app verifies the session at each protected server entry point.
- **Data** — Clerk remains the identity source. This feature has no application schema changes or migration.
- **Flow** — Next.js Proxy calls Clerk for session authentication and redirects signed-out page requests outside the exact public pricing path and the two auth route trees. It preserves the incoming destination. The protected page calls a server-only `requireUserId()` before producing protected content, with request-time reads inside Suspense. Clerk collects credentials, verifies email, or starts OAuth [Clerk network calls] and establishes the session before redirecting. The sidebar `UserButton` opens the Clerk profile modal or signs the user out [Clerk network calls] and returns them to `/sign-in`.
- **Invariants** — Ownership and boundary validation are the relevant invariants. `requireUserId()` returns the active Clerk user ID and rejects signed-out and pending sessions. Call it as the first operation in each protected server entry point and any app Server Action, before using input or reading data. Clerk handles validation for its credential fields. There are no app mutations to convert and no reason to add a demonstration endpoint.
- **Failure modes** — Failed sign-in, resend, expired codes, cancellation, and provider errors stay in Clerk's flow with its native recovery states. Clerk's loading fallback occupies the form column while the UI loads. Missing auth rejects the server render or action before work begins. Pricing remains public through signed-out and OAuth recovery states.
- **Trade-offs** — Use the documented Clerk Proxy callback with a segment-aware allow list for the project-wide early redirect, and also gate the resources as recommended by Clerk. Use Clerk's supported form structure and account controls, even when field count and step order differ from the designs.

### Layout and tokens

- At 1440 px, place the outlined header about 24 px from the sides and 20 px from the top, roughly 78 px high. Align the AdPulse brand left and Studio and Pricing around the center. Omit the decorative notification button until notifications have an action.
- Below the header, start the corner-framed composition near 170 px from the top and 56–60 px from the viewport edges. Use two flexible, near-equal columns, with fields on the left for sign-in and on the right for sign-up. Align artwork and form tops within roughly 24–32 px of the frame, with 48–56 px inner form insets on wide screens. Keep the photo panel about 4:5, with the perfume and headphones crops preserving the tinted copy panel in each reference. Use accessible descriptions for the artwork and its copy.
- Use `--surface-paper`, `--color-ink`, `--color-mint`, `--outline`, `--rule`, and `--faint` for canvas, text, badge and framing. Use `--font-angular` with `--tracking-tight` for 60–64 px desktop headings, `--font-ui` for readable body text and inputs, and `--font-label` for compact navigation and labels. Use `--radius-shell` for the header, `--radius-portrait` for the artwork, `--radius-field` for inputs, and `--radius-pill` for buttons. Use `--shadow-focus` and `--color-error` for feedback. Approximate the reference's dark submit and outline social buttons using `--color-ink`, `--color-white`, and `--outline`.
- Use `--size-48` through `--size-60` for form controls as space permits, keeping at least `--size-44` for touch controls. Propose no new global design tokens. Use local proportions and existing spacing tokens for the auth layout. Set Clerk base variables to theme tokens in `ClerkProvider`. Scope card width, spacing, headers, field sizing, and footer appearance to the two auth components. Put the labeled Google and Facebook buttons under the email flow, stacked when needed.
- At and below the existing 768 px breakpoint, place form first regardless of desktop artwork order. At 390 px, use a compact header with visible Pricing, 16–20 px page insets, 32–36 px heading type, full-width fields and provider buttons, and keep the promo image below the form. Below 368 px, place header navigation on its own row. Allow the layout to grow with verification and error content.
- Use a Clerk `UserButton` with the current user's avatar and name in the sidebar footer, where the user can reach Manage account and Sign out. Keep the footer reachable after the recent chat list when the drawer scrolls. Check that the profile modal and popover remain operable with the drawer open.

## Cost

Zero Cloudinary generations or credits. Approval to build includes creating one development-only Clerk test account via the email sign-up flow. An existing authorized test account can also verify sign-in and the sidebar. Completing a social login requires a provider account available for testing.

## Steps

- [x] 1. Configure the Clerk provider and Proxy, add `requireUserId()`, and apply it to the protected pages. Audit Server Actions and Route Handlers. Check public paths, a direct protected request, and a protected path that resembles a public prefix.
- [x] 2. Build the shared auth shell, crop its two artworks, and style the native Clerk cards. Add the public pricing page. Check loading, invalid email, password visibility, provider buttons, reciprocal links, and narrow layouts.
- [x] 3. Add the live Studio sidebar account menu and sign-out behavior. Check the account modal and drawer interaction, then confirm a signed-out revisit redirects.
- [x] 4. Capture and compare desktop and mobile views. Correct differences and capture again. Run static checks, production routing checks, and Clerk flow checks, then record results here.

## Files

- Create `lib/auth.ts`, `lib/auth-routes.ts`, shared auth presentation and artwork under `app/_auth/`, and `app/pricing/page.tsx`.
- Change `proxy.ts`, `app/layout.tsx`, the two Clerk catch-all pages, `app/page.tsx`, the two protected development page entries, and the Studio navigation and CSS. Add local loading boundaries where needed by Cache Components. Update the plan and index at close-out.

## Acceptance criteria

- Signed-out visits to protected routes redirect to the local sign-in page and preserve the requested destination. `/pricing`, sign-in, sign-up, and their relevant Clerk flow subpaths remain reachable while signed out.
- Both forms present email and password with Google and Facebook options, usable switch links, and Clerk-managed errors, verification, and recovery.
- At 1440 px, the sign-in form sits left of the perfume artwork and the sign-up form sits right of the headphones artwork. At 390 px, both forms remain readable and usable without horizontal scrolling.
- The first operation in each app-owned Server Action is session verification. Each protected page validates the Clerk session independently of the Proxy redirect.
- The sidebar footer opens the current user's account menu and allows profile management and sign-out with keyboard or pointer, including on phones.

## Verification

- Run `npm run lint`, `npm run typecheck`, `npm run build`, and `git --no-pager diff --check`.
- In a fresh browser session check `/`, `/studio`, `/design-system`, `/pricing`, `/sign-in`, `/sign-up`, and a lookalike path such as `/pricing-preview`. Check safe return to a protected URL with a query after email sign-in. Revisit a protected URL directly after sign-out and confirm no protected UI is shown. Confirm the two preview routes remain development-only using a signed-in production build when possible.
- Check email sign-up, verification, incorrect credentials, successful sign-in, profile management and sign-out with Clerk. Exercise each OAuth handoff and return when authorized provider test accounts are available. Record handoff and completed sign-in independently.
- Capture `/sign-in` and `/sign-up` at 1440 and 390 px using Playwright. Use local Playwright if the MCP remains unavailable. Compare with both supplied designs, record adjustments, and capture again. Check 768 and 1024 px and keyboard focus, mobile navigation, visible errors, loading, and Studio's desktop and mobile account entry.

## Risks and open questions

- The native Clerk screen may use sequential email and password screens or different name fields. The mockups also show Remember me, a second password entry, and legal consent. Preserve working native behavior and record any visible differences during verification.
- Development OAuth is already enabled in the AdPulse instance. A production instance still requires Google and Facebook credentials and their provider-side setup. [Google production setup](https://clerk.com/docs/guides/configure/auth-strategies/social-connections/google#configure-for-your-production-instance) · [Facebook production setup](https://clerk.com/docs/guides/configure/auth-strategies/social-connections/facebook#configure-for-your-production-instance)

## Result

Both Clerk forms use the shared auth layout and local crops from the references. The signup artwork now aligns with the top of the desktop frame. Mobile puts the form above the artwork and gives the footer links room to stay on one line. Both auth pages had no horizontal overflow at 320, 390, 768, 1024, and 1440 px. Screenshots were captured at 390 and 1440 px and compared with the references. Native Clerk screens use separate name fields, sequential sign-in, and the configured verification steps. The primary Clerk action reads “Continue.” Remember me, a confirm-password field, and legal consent were omitted per the approved decisions.

Lint, typecheck, production build, and whitespace checks passed. Six signed-out protected requests returned 307 with preserved destinations. Public paths, including pricing and auth subpaths, returned 200. One development test account completed email verification. An email/password sign-in rejected an incorrect password, then completed with the correct password and device verification and returned to the requested Studio path and query. The sidebar menu opened from the keyboard on desktop and from the phone drawer. The profile dialog opened, and sign-out returned to sign-in and blocked a direct Studio revisit. The authenticated production home and pricing returned 200, and the two development previews returned 404 in production. No app Server Actions or Route Handlers existed to update.

Google and Facebook handoffs reached their providers. Completing those returns requires authorized provider test accounts. Authenticated local checks ran with a test-process clock offset of 13 seconds to compensate for the host clock measured behind Clerk. The application retains Clerk's original clock tolerance. No generations were run.

One-pass request — Build the two attached AdPulse auth screens with native Clerk forms, email/password, Google and Facebook. Keep pricing public, verify sessions at protected server entry points, and put Clerk's account menu in the Studio sidebar footer.

## What we learned

An early Proxy redirect keeps signed-out users out of protected screens, and the server check gives each protected entry point an authenticated user ID. Check the Clerk instance's personal account setting before verifying a sign-in flow for individual users.
