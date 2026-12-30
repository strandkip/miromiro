# 0002. The design

- **Status:** Accepted in outline (Joe, 30 December 2026: the layout, the
  public history, a site of its own that uses korimako, and the names).
  The rest is as proposed to him that day.
- **Recorded:** 30 December 2026

## What it is for

Someone types a name, and sees whether its DNSSEC chain of trust holds
and, if not, exactly where it breaks. Every check is kept, so that the
site is also a library of how zones looked on a given day.

The software and its repository are miromiro. The site is whybogus.org.

## The drawing

- One row for each zone from the root zone down, and the same four
  columns in every row: what vouches for the zone, key-signing keys,
  zone-signing keys, and what is signed. A fixed layout, not a graph
  that arranges itself: two drawings can then be compared, and the eye
  learns where to look.
- One thick line runs from the trust anchor for as far as the chain
  holds. The first break is where it stops.
- The drawing opens with one sentence saying what is wrong, or that
  nothing is.
- Colour never carries meaning alone: line, outline or words differ too.
- It is SVG without script, made by the server, and there is a version
  in words that says the same.
- An unsigned zone whose parent proves that it is one is not a fault.
  Nor are NSEC, a key that is published and not in use, or two keys that
  share a tag; the last is remarked on, since some software is confused
  by it.
- What could not be checked is drawn as unchecked, never as broken.
  Below a proof that there is no DS, korimako checks no signatures, and
  the drawing says so.

## The data

korimako's `dns_audit`, as JSON with its evidence, is the one source.
miromiro does no DNS and no cryptography of its own, so there is one
copy of that code and one place to mend it. If a drawing is wrong
because the audit is, korimako is what changes.

An audit holds what strangers' name servers said. `src/audit.ts` checks
the shape of everything that is drawn, and refuses the rest;
`src/draw.ts` escapes every string that comes from one.

## Still to be built

In this order: the site (a form, the drawing, words and JSON at the same
address, and limits, since one check can send some 300 queries to other
people's servers); permanent links and a public history of each name,
before the site is announced; comparing two dates; drawing the proofs of
non-existence themselves, not only whether they hold (Joe, 30 December
2026).
