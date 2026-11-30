<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Title Generator storage

Title data lives in the existing public `rapid-revver` bucket, only under `title-data/` (`DATA_B2_PREFIX` overrides the folder). Set `DATA_B2_BUCKET=rapid-revver`. `DATA_B2_KEY_ID` and `DATA_B2_APP_KEY` fall back to `B2_IMAGE_KEY_ID` and `B2_IMAGE_APP_KEY`. The endpoint falls back to `B2_DATA_ENDPOINT`, then `B2_IMAGE_ENDPOINT`, then `https://s3.us-west-004.backblazeb2.com`. Never read, list, write, or delete outside the prefix, and never build a public URL for these objects. Do not expose keys to the client.
