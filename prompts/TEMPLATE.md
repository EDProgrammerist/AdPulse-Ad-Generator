# NN · Feature name

Status: review

<!-- review → approved → done, or dropped. Only the user approves. -->

**Request:** the user's prompt, word for word.

## Goal

One paragraph: what a user of AdMuse can do when this is done.

## Out of scope

What this plan deliberately doesn't do.

## Decisions

Each answered question and each default picked, with its reason.

- Decision: … because …

## Context

Files read, docs pages read (URLs), skills loaded, earlier plans this builds on.

## Design

- **Principle:** the system design idea this plan applies, in one sentence.
- **Data:** tables, columns, constraints and indexes added or changed; the migration name.
- **Flow:** the request path step by step. Mark each [transaction] and each [network call].
- **Invariants:** which rules in AGENTS.md this touches, and why they still hold.
- **Failure modes:** for each step, what happens if it fails or the server dies right after it, and what cleans up.
- **Trade-offs:** the option chosen, the strongest rejected option, and why.

## Cost

Generations each user action uses, and how many real ones this plan's tests spend.

## Steps

Small steps, each with its own check.

- [ ] 1. … (check: …)
- [ ] 2. … (check: …)

## Files

- Create: …
- Change: …

## Acceptance criteria

- WHEN … THE APP SHALL …

## Verification

Commands, pages at 390 px and 1440 px, rows to see in Prisma Studio, assets in Cloudinary, users in Clerk. Include one check that proves the principle (a race, a retry, a crash).

## Risks and open questions

Anything untested.

## Result

Filled at close-out: what shipped, how it differed from the plan and why, and the one short prompt that would have produced this in one pass.

## What we learned

The system design takeaway in two or three sentences, written for a viewer.