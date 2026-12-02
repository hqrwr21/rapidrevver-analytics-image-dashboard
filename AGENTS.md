<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Title Generator storage

Title data lives in the existing public `rapid-revver` bucket, only under `title-data/` (`DATA_B2_PREFIX` overrides the folder). No new env vars are required: the bucket is `DATA_B2_BUCKET` or `B2_DATA_BUCKET`, and the key is the first complete pair among `DATA_B2_KEY_ID`/`DATA_B2_APP_KEY`, then `B2_DATA_KEY_ID`/`B2_DATA_APP_KEY`, then `B2_IMAGE_KEY_ID`/`B2_IMAGE_APP_KEY`. Never mix an id from one pair with a secret from another. The endpoint falls back to `DATA_B2_ENDPOINT`, then `B2_DATA_ENDPOINT`, then `B2_IMAGE_ENDPOINT`, then `https://s3.us-west-004.backblazeb2.com`. Region uses `B2_REGION`. Never read, list, write, or delete outside the prefix, and never build a public URL for these objects. Do not expose keys to the client.
