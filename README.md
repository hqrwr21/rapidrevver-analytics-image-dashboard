This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Title Generator data bucket

The Title Generator stores products, SEMA fitment, ACES vehicles, presets, and existing titles in the existing `rapid-revver` bucket. That bucket is public and already holds ads reports and masterlists at the top level, so title data is confined to one prefix.

Nothing new is required on Vercel. The preferred set is the CSV/data key already used for that bucket:

- `B2_DATA_BUCKET` (`rapid-revver`)
- `B2_DATA_KEY_ID` and `B2_DATA_APP_KEY`
- `B2_DATA_ENDPOINT`
- `B2_REGION` (default `us-west-004`)

Optional overrides, only if a value should differ from those:

- `DATA_B2_BUCKET` — wins over `B2_DATA_BUCKET`
- `DATA_B2_KEY_ID` and `DATA_B2_APP_KEY` — used only as a complete pair. A lone id is never combined with another pair's secret. The next complete pair is `B2_DATA_KEY_ID` / `B2_DATA_APP_KEY`, then `B2_IMAGE_KEY_ID` / `B2_IMAGE_APP_KEY`.
- `DATA_B2_ENDPOINT` — wins over `B2_DATA_ENDPOINT`, then `B2_IMAGE_ENDPOINT`, then `https://s3.us-west-004.backblazeb2.com`
- `DATA_B2_PREFIX` — folder for all title objects. Defaults to `title-data/`.

Objects are written only under `title-data/products/`, `title-data/fitment/`, `title-data/vehicles/`, `title-data/presets/`, `title-data/titles/`, and `title-data/backups/`. The store refuses to read, list, write, copy, or delete any key outside that prefix. Because the bucket is public, the app never builds or shows an object URL; every read uses the key on the server. If `DATA_B2_BUCKET` is missing, the tab still opens and shows “Data bucket not configured”; generation works on files kept in the browser session. The files and columns to upload are listed in `docs/title-generator-data.md`.

## Video Hub storage

Product videos use the same four brand buckets and `B2_IMAGE_*` credentials as images. No new buckets or Vercel environment variables are required:

- `OxGord` → `oxgord-media`
- `FuelRider` → `fuelrider-media`
- `MotorUp` → `motorup-media`
- `Cabrillo` → `cabrillo-media`

Videos are stored only under `videos/<Album>/<filename>` (`.mp4`, `.mov`, `.webm`). Image objects stay under `images/<Album>/`. The browser uploads videos with a presigned PUT so large files never pass through the Vercel payload limit. A missing brand bucket is skipped so the other buckets still list.

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
