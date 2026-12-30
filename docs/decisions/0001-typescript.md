# 0001. TypeScript, tested on plain Node.js

- **Status:** Proposed
- **Recorded:** 30 December 2026

## Decision

miromiro is written in TypeScript, to run on Cloudflare Workers, as
korimako and whēkau are. Its tests run under plain Node.js with type
stripping, so they need no packages, and run on OpenBSD.

There are no runtime dependencies. Development dependencies are pinned
exactly.

## Reason

As for korimako (its decisions 0001 and 0004): whybogus.org is a hosted
service, and will take its audits from korimako, which is a Worker.
Making a drawing is string handling, which needs no library.
