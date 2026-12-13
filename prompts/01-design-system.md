# 01 · AdPulse design system

Status: done

**Request:** build the design system exactly as shown in the attached image. Turn every color, font, size, radius, and glow into theme tokens, and every element into a reusable component with its states. Then add a page shows them all. In development only, so we can compare it with the image on desktop and phone. [adpulse-design-system.png](../prompt-assets/admuse-design-system.png)

## Goal

Developers can open /design-system in development, compare the rendered board to the supplied PNG and exercise the same typed React controls that future AdPulse pages will use.

## Out of scope

No home page redesign, production gallery, account data, live navigation to unbuilt features, real sign-out, generation, uploads, persistence, deployment or commits.

## Decisions

- User chose AdPulse in the wordmark and subtitle, five photo crops from the supplied image, lucide-react for icons and a visual match for angular headings with Space Grotesk and Inter retained for the specimens.
- Use the PNG only for the photos and visual comparison. Recreate the turquoise disc and two curved leaves as a reusable brand mark. Keep the printed hex codes as base colors and model the observed surface tints separately.
- The reference's 240 credits and avatar are static design examples, identified as such for screen readers and in the state section. No account is implied. Place expanded examples after the board so its original proportions remain measurable.
- Use a local, public development specimen with no session or data access. Production must return 404. Keep changes uncommitted per personal instructions.

## Context

Read AGENTS.md, prompts/TEMPLATE.md and README index, package.json, npm ls, next.config.ts, app/{layout.tsx,page.tsx,globals.css} and prompt-assets/admuse-design-system.png. Starter app has no UI library. Next 16.5.1 with Cache Components, React 19.3.1 and Tailwind 4.3.3. Consulted bundled node_modules/next/dist/docs/app/ guides for project structure, CSS, fonts, images, server and client components and api-reference/functions/not-found.md. Impeccable design skill, supplied composition. Playwright MCP was unavailable during planning, so use local Playwright if still unavailable.

## Design

**Principle** — Theme variables define appearance, components own semantics and the gallery composes real instances. Each visible state uses the same styles as its live counterpart.

**Data and flow** — No tables, migrations or transactions. Check NODE_ENV on the server before rendering or streaming. Call notFound() outside development. Load preview-only content behind that boundary. Render static sections on the server, use small client components for local interaction. Browser requests only local assets. No service calls. Keep specimens outside public/.

**Invariants and failures** — No user data, jobs, credits or API boundaries, so invariants 1–10 remain unchanged. Local selections reset on reload. Missing imports fail the build. Provide alt text and fixed image aspect ratios, demonstrate missing/loading media, associate validation messages with fields, retain invalid input and keep disabled or busy controls inert. No sensitive input leaves the page.

**Trade-offs** — A live board allows keyboard and responsive checks. The reference has no phone or interaction designs, so use the derived choices below. Crops preserve the actual artwork at the cost of limited high-DPI detail.

### Proposed theme tokens

All dimensions below are CSS pixels at the reference width. Define them in app/globals.css using @theme and derived variables. Reuse matching scale entries, including values used only by the board. Keep raw colors, fonts, radii, effects and dimensional constants out of JSX and component styles.

| Family | Names and initial values |
|---|---|
| Palette | cream #FAF6ED, ink #0B0F1A, mint #CDEFE4, teal #6ECFC0, yellow #FFD45C |
| Surfaces | paper #FCF6EE, black #090808, white #FFFFFF, brand #01C6B5, mint-fill #B5EDD4, teal-fill #61CBB9, action-fill #FEC94E. Subtle gradients from base to fill. Ghost mint at 65%, neutral ink at 5%, rules at 32%, outlines at 72%, disabled opacity 45%, error #A32929 |
| Type | angular display starting with Chakra Petch Bold, Space Grotesk display sample, Inter body, Geist Mono labels via next/font. Weights 400/500/600/700. Hero 80/78, phone 48/48, Aa 128/128, wordmark 32/36, H1 48/52 bold, H2 24/28 semibold, panel 22/26 bold, index and subtitle 20/32, labels 18/22, body 16/24, controls 15/20, small 14/18, caption 12/16. Tracking tight −0.04em, normal 0, subtitle 0.2em |
| Space and sizes | spacing 2/4/6/8/10/12/14/16/18/20/22/24/28/32/40/48/56/64. Demonstrate 8/16/24/32/48. Icons 16/20/24/28/32, strokes 1/1.5/2. Tag 32, button 38, field and icon button 40, touch target 44, nav tab 48, bell 52, avatar 56, checkbox 24, swatch 92×80 |
| Shape | check 4, tile 12, field 14, panel and thumbnail 16, header 20, hero 28, pill 999, circle 50% |
| Effects | mint focus halo 0 0 0 4 at 35% plus 2 ink outline offset 2, action glow 0 2 12 yellow at 22%, ink shadow 0 2 8 at 8%. Hero streaks 18×168 and 20×144 at 36° with teal cores fading to transparent and blur 7/10. Fine orbit and diagonal ink at 10%. State transition 150ms ease-out, remove motion when requested |

### Desktop board and reusable pieces

Use a centered 1448×1086 reference canvas with fluid grid tracks and natural height. Header inset 22 horizontally and 18 from top, height 76. Board inset 28, gutter 20. Thin outlines, cream interior, left-aligned uppercase titles inset 24 horizontally and 10 vertically. Tokenize the following geometry and ratios too.

- Header with Brand, Studio (box), Pricing (tag, selected black pill 180×48), mint lightning CreditBadge “240 CREDITS”, outlined notification bell and Avatar with chevron.
- Hero from y116–376 with open CornerFrame, left orbit diameter 286 crossed by a diagonal and two blurred teal slashes. At x142/y156 stack DESIGN over SYSTEM above THE VISUAL LANGUAGE OF ADPULSE. Portrait x709/y122 size 447×248. Right index x1220 lists Components, Tokens, Patterns and Guidelines with 80×2 teal line and vertical Barcode. Link to matching examples or guidance below.
- First row y400 height 210, widths 576/796. Color Palette has five labeled Swatches with printed codes. Typography has Aa, two vertical Dividers, Space Grotesk (Display) “Bold for headlines and key sections” and Inter (Body) “Clean, readable, and versatile for UI and content”, then H1 Headline, H2 Subhead and Body Text with size/weight captions. Scale the compact specimen to fit, show actual sizes below.
- Second row y630 height 210, widths 390/308/316/318. Buttons in paired rows Primary (sparkles, black) and Action (bolt, yellow), Secondary and Export (download), Ghost (mint) and Add (plus). Pills / Tags rows Pro with bolt, Free, New, then AI Enhanced with teal dot and Generated with box, then single-choice 1:1, 4:5, 16:9 with square selected. Form Elements has mail Email address, locked masked password with reveal, checked Remember me. Cards / Containers shows Generate Ad with “Create product ads with AI.”, mint 56 image tile and circled arrow inside a 108-high action card.
- Last row y862 height 206, widths 400/280/330/324. Image Styles has rounded crops at y916 height 136, perfume x54 width 131, lily x195 width 110, satin x314 width 96. Avatar crop x1311/y30 size 56×53. Navigation stacks Home (selected yellow), Plan & Billing, Preferences, Sign Out with matching icons. Other Elements has upload, download, pencil, trash and heart IconButtons above a rule, small corner frame and horizontal barcode. Spacing (8pt System) has five bottom-aligned ascending mint blocks with numeric labels.
- Use typed props and native semantics for shared components. Reuse panel, text styles, icon buttons, fields, choice groups, media and ornaments. Keep the gallery layout and sample copy local to the page. Hide decoration from assistive technology.
- Show live hover, focus-visible, pressed, disabled and busy where applicable, selected/unselected tabs and ratios, favorite toggle, open/closed account and notification examples, empty/filled/invalid/disabled fields, hidden/revealed password and checkbox states. Include labeled examples below the board for states difficult to hold during comparison. Use local feedback for action demos. Support Tab, Enter, Space, arrow keys for radios, Escape and focus return for popovers. No action performs real account operations.

### Responsive choices

Use proportional desktop tracks down to 1280, then two columns with full-width typography and a condensed hero. Below 768 stack panels in source order with 16 gutters. At 390 wrap header controls into two rows, stack title, full-width portrait and wrapping index, keep ornaments contained, wrap palette 3+2, stack typography, keep paired buttons and three photos side by side. Increase touch targets, allow text wrapping and vertical growth. Never shrink the entire board to phone width.

## Cost

Zero real generations and zero Cloudinary credits for all demos and checks.

## Steps

- [x] 1. Install approved lucide-react with npm, add typecheck, configure fonts and theme. Check installed exports, lint and types.
- [x] 2. Implement typed primitives, their states and compositions. Check keyboard semantics and token usage.
- [x] 3. Build the guarded gallery with photo crops and interactive examples. Check dev rendering, behavior and responsive layout.
- [x] 4. Compare captures, correct differences and repeat. Run production checks and record results.

## Files

- Create components/ui/ primitives and styles, app/design-system/page.tsx, local gallery sections, styles and photo assets as needed.
- Change app/globals.css, app/layout.tsx, package.json, package-lock.json and this plan and index. Leave app/page.tsx intact.

## Acceptance criteria

- WHEN opened in development THE APP SHALL show the header, hero and all ten panels in reference order with AdPulse branding and working local states.
- WHEN a theme token changes THE APP SHALL reflect it across all corresponding instances.
- WHEN viewed on a phone THE APP SHALL retain every example without overlap or horizontal scrolling.
- WHEN requested in production THE APP SHALL return 404 without rendering preview content.

## Verification

Run npm run lint, npm run typecheck, npm run build and git --no-pager diff --check. Start development and inspect /design-system at 1448, 1440, 1280, 768 and 390. Capture full pages at 1440 and 390 twice, compare with source geometry and derived phone layout, list and fix differences. Check image and font loading, overflow, keyboard and pointer states, invalid email, password toggle, checkbox, selection, disabled and busy controls. Temporarily change one theme variable in browser tools and verify multiple instances update together. Start production on a separate port and verify HTTP 404 for /design-system and 200 for /.

## Risks and open questions

Angular font metrics, gradients and blur need visual tuning. The source has no separate high-resolution assets. No phone reference was supplied.

## Result

The gallery shows all ten reference panels, the hero and the header, followed by component states and full-size type. Final Playwright captures at 1440 and 390 px were reviewed against the supplied board and the proposed phone layout. Desktop refinements aligned the header and swatches and adjusted the card inset and ornaments. The tablet header now wraps, and the phone header uses three rows so labels and tap targets fit. Chakra Petch and Lucide approximate the reference glyphs. The Generate Ad description wraps on desktop.

The route uses page.dev.tsx and a development-only page extension. This keeps the reference assets out of production and avoids a development prefetch error from dynamically importing the gallery. The production build listed only / and /_not-found. Local HTTP checks returned 404 for /design-system and 200 for /. Lint, typecheck, build and Playwright checks passed. Playwright confirmed no horizontal overflow at 1448, 1440, 1280, 1024, 768 and 390 px and exercised keyboard selection, validation, password reveal, the checkbox, favorite, notification dismissal, loading, disabled controls and a shared token override.

One-pass request — Build the attached AdPulse design system with local photo crops, Lucide, tokenized reusable controls and a development-only /design-system gallery. Use angular display type, preserve the Space Grotesk and Inter specimens and verify desktop, phone and production behavior.

## What we learned

Match the reference at its own scale before deriving smaller layouts. Keep state demonstrations in the same primitives so that visual and behavioral checks exercise the components future screens will use.
