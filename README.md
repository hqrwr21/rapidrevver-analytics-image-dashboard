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

The Title Generator stores products, SEMA fitment, ACES vehicles, presets, and existing titles in a private Backblaze B2 bucket. Create that bucket, then set:

- `DATA_B2_BUCKET` — the new private bucket name
- `DATA_B2_KEY_ID` — application key id with read/write on that bucket
- `DATA_B2_APP_KEY` — the application key
- `DATA_B2_ENDPOINT` — optional. Falls back to `B2_DATA_ENDPOINT`, then `B2_IMAGE_ENDPOINT`. Region still uses `B2_REGION` (default `us-west-004`)

Objects live under `products/`, `fitment/`, `vehicles/`, `presets/`, and `titles/`, with a timestamped copy in `backups/` on every replace. If these variables are missing, the tab still opens and shows “Data bucket not configured”; generation works on files kept in the browser session.

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
