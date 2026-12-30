# miromiro: context for agents

Read the [Strandkip conventions](https://github.com/strandkip/conventions)
first. This file covers what is specific to miromiro. The design is in
[docs/decisions/0002-design.md](docs/decisions/0002-design.md); read it
before changing behaviour.

## What it is for

Drawing the DNSSEC chain of trust for a name, and where it breaks, for
whybogus.org. The maintainer works on DNS for a living: get the DNSSEC
exactly right, and the words for it too.

**Never open DNSViz's source**, or copy its artwork or wording
([decision 0003](docs/decisions/0003-clean-room.md)).

## Layout

- `src/audit.ts`: reading korimako's `dns_audit` JSON, strictly.
- `src/chain.ts`: an audit as rows, boxes and links, and the sentence
  that says what is wrong. Everything that needs to know DNSSEC is here.
- `src/draw.ts`: that as SVG. `src/text.ts`: that in words.
- `src/app.ts`: HTTP: which page an address is, and in which form.
  `src/page.ts`: the pages. `src/names.ts`: what people type, to a name,
  and names and times in addresses.
- `src/check.ts`: one check: the limits, asking korimako through a service
  binding, keeping the answer. `src/store.ts`: R2 and D1.
  `src/limits.ts`: every limit. `src/client.ts`: whom a request is
  counted against; the same file as korimako's.
- `migrations/`: D1's schema. `public/`: icons, the font and the example,
  served as they are. The artwork is all rights reserved
  (`LICENCE.artwork`), copied unchanged from strandkip/tieke.
- `tools/audit.ts`: fetches an audit from the public korimako and keeps
  the parts that are drawn. `tools/draw.ts`: draws a stored one.
- `tools/check-licence`: copied from strandkip/conventions.
- `test/zones`: audits of real zones, and `test/expected` what they
  come to in words. `public/example.svg` is the drawing of `broken`, which
  the README shows and a test compares.
- `test/helpers.ts`: reading those, and changing copies.
  `test/world.ts`: D1 on `node:sqlite`, R2 in a map, and a korimako.
  `test/xml.ts`: whether a drawing is well-formed.

## Rules learnt so far

- An audit is hostile input: names, records and even korimako's messages
  repeat what strangers' servers said. Read it only through
  `readAudit()`, which throws only `AuditError`, and put every string in
  a drawing through `esc()`. The fuzzer holds both to that.
- The audits in R2 are what the site keeps, as korimako gave them. D1 is an
  index that can be made again from them. Never rewrite an audit.
- A GET never starts a check, whatever it is of: robots follow links.
- Keep nothing about who asked: no log, no address, no list of what has
  been checked lately.
- The site's own addresses are `/`, `/robots.txt` and the files in
  `public/`. Everything else begins with a name, so do not add a page at a
  path that could be one.
- Never cut a key tag short: it is what people look for. Text is measured
  with Helvetica's own widths, and a guess at them once turned 38696
  into "3…6". What does not fit keeps its beginning and end, and the
  whole of it goes in a `<title>`.
- Look at a drawing before saying that it is right. The tests know
  whether words fit and tags match, not whether it can be read.
- Do not say more than was checked. korimako checks no signatures in a
  zone that has no DS, so such a zone's keys are "not checked", not "not
  signing".
- Names and levels of algorithms and digest types come from the audit,
  which has them from IANA. Never add to `EARLIER` in `src/chain.ts`: it is
  only for audits kept before 31 December 2026. The one list of our own is
  `POST_QUANTUM`, since the registry does not say which those are.
- An unsigned zone, NSEC, a spare key and two keys with one tag are not
  faults.
- `test/expected` and `public/example.svg` are what people will see. `make
  expected` writes them again: read the difference before keeping it.
- The stored audits are of real zones as they were on 30 December 2026.
  When a test needs a fault that none has, change a copy in the test, as
  `disagreeing()` does; never edit the file.
- If an audit is wrong, mend korimako, not the drawing of it.
- The tests run under plain Node.js with type stripping: erasable
  TypeScript only (no enums, namespaces or parameter properties), and
  imports name the `.ts` file.
- No runtime dependencies. Development dependencies are pinned exactly.

## Build and test

    make test      # Node.js 22.13 or later, nothing else
    npm ci && make check

When adding tests, break the code on purpose and check that they notice.

## Review

`.github/workflows/review.yml` has Lumo review each pull request once,
when it is opened or marked ready, as strandkip/conventions decision
0011 describes. Check each finding against the code and answer it by
number before changing anything; add the label `review` to ask again.
Once every finding is answered, add the label `answered`: Lumo then
checks the answers against the code, once, and labels the pull
request `consensus` or `no-consensus` (decision 0012).
