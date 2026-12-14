# 09 · Pricing page

Status: done

**Request:** Build the pricing page from the attached design using our design system components. Show the Free plan with 10 generations a month and 2 variations, Pro at $19 a month with 200 generations, 4 variations, HD downloads and full chat history, and Team at $49 a month for up to 5 people sharing 600 generations with everything in Pro. [adpulse-pricing.png](../prompt-assets/adpulse-pricing.png)

Keep the plan details in one place so billing can use them later, make it work on phones, and don't connect payments yet.

## Goal

Visitors can compare Free, Pro and Team on the public `/pricing` page and start a Free account through the existing sign-up flow. The shared plan catalog is available to future billing code.

## Out of scope

Checkout, payment methods, subscriptions, Team membership or allowance enforcement, feature gating, and changes to Studio generation or chat behavior.

## Decisions

- Use the request's limits and features. Free is $0 per month with 10 generations and 2 variations per request. Pro is $19 per month with 200 generations, 4 variations per request, HD downloads and full chat history. Team is $49 per month for the plan, with 600 generations per month shared by up to 5 people and the same variation, download and history features as Pro.
- Keep numeric price, monthly generations, variations per request, HD and full history flags, and Team capacity in the existing `lib/plans.ts` module. Record monthly prices in USD cents for future billing use. Share the Pro capabilities with Team and render price and allowance text from the numeric fields. Read the existing Free and Pro credit limits from this catalog in `generationLimit()`.
- Use “Get started” for the Free link to `/sign-up`. Show disabled “Upgrade to Pro” and “Choose Team” controls with visible “Coming soon” status. Pro keeps the yellow action styling as the featured card.
- Keep the existing AdPulse public header and highlight Pricing with `aria-current="page"`. The reference includes example credits, a notification icon and an avatar. Those elements have no public pricing data or action and are omitted, along with decorative footer copy.
- Reuse the existing [Lumière artwork](../lib/data/studio/artwork/lumiere.webp). It depicts the same bottle and flowers on a mint background, so the page will frame the photo against the cream surface. The design shows a cream-background cutout.

## Context

- Current route and public navigation in `app/pricing/page.tsx`, `app/_auth/auth-header.tsx`, `app/_auth/auth.module.css`, `lib/auth-routes.ts` and `proxy.ts`.
- Shared plan limits in `lib/plans.ts` and their existing Studio consumer in `lib/entitlements.ts`. Read [01 · Design system](01-design-system.md) and [03 · Clerk authentication](03-clerk-auth.md) for the established primitives and public route.
- Installed Next.js 16.5.1. Consulted its bundled `app/api-reference/file-conventions/page.md` and `app/api-reference/components/{link,image}.md` for the route, link and local image. Used the Impeccable skill and the supplied comp for the pricing surface.

## Design

- **Principle** — Use one plan catalog to populate the public comparison and supply the existing server-side monthly limits.
- **Layout** — Follow the mockup's cream canvas, outlined header, dark selected nav pill, left-hand “Choose your plan” headline and framed photo, and bordered plan cards with pill badges, large prices, fine dividers, checkmarks, and actions aligned at the bottom. Add Team as the third card and narrow the cards to fit. At 80rem and above place the intro and three cards side by side. From 48rem to 80rem put the intro above a three-column card grid and place the framed photo alongside the intro where space allows. Below 48rem stack the intro, Free, Pro, and Team, and suppress the decorative photo so the plans follow the intro directly. Use the existing auth header's narrow-width behavior.
- **Components and tokens** — Reuse `AuthHeader`, `Panel`, `Badge`, `Divider`, `CornerFrame`, and `Button` plus Lucide’s check and arrow. Reuse the button styles in a semantic Next.js link variant in `components/ui/controls.tsx` for Free. Use `--surface-paper`, `--color-ink`, `--color-black`, `--color-white`, `--outline`, `--faint`, `--surface-mint`, `--hero-glow`, and `--surface-action` for surfaces and emphasis. Use `--font-angular` for the title and prices, `--font-ui` for prose and `--font-label` for pills. Use `--radius-portrait` for the plan outlines and artwork, `--radius-shell` for the header and `--radius-pill` for controls. Use the existing size tokens for responsive margins and padding (16–64), gaps (12–24), title and price type (40–64), body type (16–20), and action height (48–56). No new tokens are proposed.
- **Data and flow** — `/pricing` renders on the server from the local catalog and uses the existing public-route handling. The Free action opens the existing Clerk registration route. That route handles any Clerk network calls. Rendering and paid plan controls create no transactions.
- **Invariants** — Existing Clerk `user:pro` lookup, Personal and Team ownership, and credit transaction behavior retain their current semantics. The Team configuration describes a future plan and does not allocate credits.
- **Failure modes** — Pricing renders without a plan provider, payment service, or database call. If the decorative image fails to load, the heading and plan comparison remain usable. The Free action uses the existing sign-up route and its existing error handling.
- **Trade-off** — Keeping all three plans in the comparison row at desktop widths gives each tier equal visibility and preserves the mockup's left-side intro. Stacking Team separately would keep the original two cards wider but make the new tier harder to compare.

## Cost

Zero real generations and zero Cloudinary credits. Verification uses the static page and existing sign-up route without creating an account.

## Steps

- [x] 1. Expand `lib/plans.ts` and wire `generationLimit()` to its existing Free and Pro values. Check the catalog values, feature inheritance, and unchanged allowances.
- [x] 2. Build the pricing page and responsive styles with the shared design system. Add the semantic button link and Pricing nav state. Check signed-out access, plan content, keyboard focus, the signup link, and disabled paid actions.
- [x] 3. Run lint, typecheck, and build. Capture desktop and phone screenshots, compare with the comp, fix layout differences, and recapture as needed. Update this plan and the index.

## Files

- Add `app/pricing/pricing.module.css` for the layout and card styles.
- Update `app/pricing/page.tsx`, `app/_auth/auth-header.tsx`, `app/_auth/auth.module.css`, `components/ui/controls.tsx`, `components/ui/presentation.tsx`, `lib/plans.ts` and `lib/entitlements.ts`. Remove obsolete pricing rules from the auth stylesheet. Let regular `Panel` headings accept a `Badge`, with framed panels keeping their text labels.
- Reuse the existing Lumière artwork. Update the plan index during close-out.

## Acceptance criteria

- A signed-out visitor can open `/pricing` and see all three prices, monthly quotas, variation allowances and requested features. The Team card makes the shared allowance and 5-person capacity explicit.
- Free navigates to `/sign-up`. Pro and Team visibly communicate that they are coming soon. Activating either cannot open checkout or change an account.
- At 1440 px the intro and all three plan cards form one composition. At 390 px the plans stack in Free, Pro, Team order without horizontal scrolling. The layout and header remain usable at intermediate widths.
- Pricing and the current server-side Free and Pro credit limits read from the same data module.

## Verification

- Run `npm run lint`, `npm run typecheck`, `npm run build` and `git diff --check`.
- Exercise the public page in a browser. Open `/pricing` in a signed-out session, verify the text and keyboard focus, follow Free to `/sign-up`, and verify Pro and Team are disabled. Verify no checkout navigation or request originates from either paid control.
- Capture 1440 px and 390 px screenshots with Playwright. Use local Playwright outside the project's dependencies if the Playwright MCP is unavailable. Check a tablet and laptop viewport for overflow. Compare the desktop card hierarchy, framing, typography, and emphasis to the mockup and inspect the phone stacking and touch targets.
- Import the catalog in a local check or inspect verified callers and confirm that 10 and 200 drive both the pricing display and the same Studio allowance branches, and Team shares Pro capabilities with its own 600-generation allowance and 5-person capacity.

## Risks and open questions

- The mockup supplies two cards and a signed-in header. Visual review should confirm the third card and public header feel like part of the same composition. The tablet and mobile layouts are derived from the desktop reference.

## Result

The public `/pricing` page displays Free, Pro and Team from the shared USD catalog. `generationLimit()` reads the Free and Pro quotas from that catalog through its existing Clerk plan lookup. Free goes to `/sign-up`. Both paid actions are disabled with a visible “Coming soon” label. The implementation uses the existing mint-background product photo and carries the comp's outlined frame, angular prices and yellow Pro action into a three-card layout.

Lint exited successfully with four existing warnings in the Modernize hook. Standalone typecheck, the production build, whitespace checks and the catalog assertions passed. The production build reported `/pricing` as static. Playwright with Chrome checked widths of 320, 375, 390, 768, 1024, 1280 and 1440 px. Each returned HTTP 200 while signed out and had the expected prices and benefits without horizontal overflow. Keyboard focus reached Free, `/sign-up` returned HTTP 200, and clicks on the disabled paid controls made no checkout or billing requests. The 1440 and 390 px screenshots were reviewed and recaptured after tightening the phone header and confining the Pro highlight. Verification used zero generations and zero Cloudinary credits.

One-pass request — Build the public pricing page from the supplied comp with the approved three tiers, make the plan catalog the source for both page details and existing Studio quotas, and verify desktop, tablet and phone layouts with payments disabled.

## What we learned

Sharing the catalog keeps the advertised Free and Pro quotas aligned with the limits Studio reads. The same catalog can describe Team's future allowance and capabilities before there is a Team billing flow.
