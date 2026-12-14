# AdPulse

![AdPulse banner showing a perfume product photo and four example ad creatives](docs/adpulse-perfume-ad-studio.png)

![Next.js](https://img.shields.io/badge/next%20js-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?style=for-the-badge&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white)
![Clerk](https://img.shields.io/badge/Clerk-6C47FF?style=for-the-badge&logo=clerk&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-316192?style=for-the-badge&logo=postgresql&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-3982CE?style=for-the-badge&logo=Prisma&logoColor=white)
![Cloudinary](https://img.shields.io/badge/Cloudinary-3448C5?style=for-the-badge&logo=Cloudinary&logoColor=white)

AdPulse is an AI product ad studio. Upload a product photo, describe the ad you want, and generate variations with Cloudinary. Refine your favorite in chat and export it in the size you need.

## What you can do

- **Generate ads** from a JPG, PNG, or WebP product photo and a written brief. Generate two or four variations, depending on your plan.
- **Refine the creative** with follow-up prompts, background changes, or object removal. Return to earlier versions from the saved chat.
- **Prepare the final image** by adding a headline and downloading a square (1:1), portrait (4:5), or wide (16:9) version.
- **Work in Personal or Team** workspaces. Free and Pro cover personal use, while the paid Team plan gives members a shared monthly generation allowance.

## Quick start

You’ll need Node.js 24.11 or later in the Node 24 line, npm, a PostgreSQL 17+ database, a Clerk development instance, and a Cloudinary product environment with Image Generation enabled.

```sh
git clone https://github.com/EDProgrammerist/AdPulse-Ad-Generator.git
cd AdPulse-Ad-Generator
npm ci
```

Copy [.env.example](.env.example) to `.env` and configure the services below.

| Service | Configuration |
| --- | --- |
| Clerk | Set `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` from the development instance. Enable Clerk Billing for users and organizations, and enable Organizations for team workspaces. |
| PostgreSQL | Set `DATABASE_URL` to your development database connection string. |
| Cloudinary | Set `CLOUDINARY_URL` using your Cloudinary credentials. |

To exercise paid checkout, configure the `pro` user plan and `team` organization plan in Clerk. Attach the `four_variations`, `hd_download`, and `full_history` features to both plans and set `NEXT_PUBLIC_CLERK_PRO_PLAN_ID` and `NEXT_PUBLIC_CLERK_TEAM_PLAN_ID`.

Apply the checked-in migrations to your development database and start Next.js.

```sh
npx prisma db migrate --no-advance-ref
npm run dev
```

Open [Studio on localhost](http://localhost:3000/studio) and sign in. Studio and its API routes are currently enabled in development mode.

## Project structure

| Path | What lives there |
| --- | --- |
| [`app/`](app/) | Next.js pages, Studio UI, and route handlers |
| [`components/ui/`](components/ui/) | Shared UI components |
| [`lib/cloudinary/`](lib/cloudinary/) | Uploads, image generation, and signed image delivery |
| [`lib/jobs/`](lib/jobs/) | Background generation jobs and recovery |
| [`lib/data/`](lib/data/) | Database queries, generation reservations, and refunds |
| [`prisma/`](prisma/) and [`migrations/`](migrations/) | Prisma 8 database contract, client, and migrations |

See the [data model](docs/data-model.md) and [feature plans](prompts/README.md) for implementation details.

## Development checks

```sh
npm run lint
npm run typecheck
npm run build
```

With development services configured, `npm run check:uploads` verifies private Cloudinary uploads and `npm run check:generation-jobs` exercises job and credit behavior against PostgreSQL.