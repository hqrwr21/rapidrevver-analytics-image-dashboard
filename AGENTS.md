<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Title Generator storage

Title data uses a separate private B2 bucket. Set `DATA_B2_BUCKET`, `DATA_B2_KEY_ID`, and `DATA_B2_APP_KEY`. `DATA_B2_ENDPOINT` is optional and falls back to `B2_DATA_ENDPOINT` or `B2_IMAGE_ENDPOINT`. Do not expose these keys to the client.
