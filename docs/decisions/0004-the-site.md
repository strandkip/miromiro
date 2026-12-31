# 0004. The site

- **Status:** Proposed. The public history, and that the form says so, are
  Joe's (30 December 2026), and so is the outline in decision 0002.
- **Recorded:** 30 December 2026

## A check

- A check is started by a form's POST and by nothing else, since robots
  follow links and one check can send some 300 queries to other people's
  servers. The answer is a redirect to the result's own address.
- A POST whose `Origin` is another site is refused, or that site could
  spend its visitors' checks. One without `Origin`, such as curl's, is not
  from a browser and is allowed.
- korimako does the asking, through a service binding, which costs no
  round trip and no secret. It counts its callers by address, so miromiro
  passes on the visitor's; a visitor has one allowance, whichever way they
  ask. korimako keeps it in its limiter's count for the minute alone.
- The type asked for is A unless the visitor says another (Joe asked for
  that on 30 December 2026; at first it was always A). If there is none,
  the drawing is of the proof that there is none, and the chain of trust is
  the same. Which types there are is korimako's to say, so there is no
  list of them here but the form's suggestions, and one asked for by its
  number is kept under its name.

## Limits

Five checks a minute from an address (a /64 for IPv6), one fewer than
korimako allows; 200 an hour for everybody, which leaves most of
korimako's 500 to its other users; and 2,000 a day. A check that fails
counts. If the counts cannot be read there are no checks. A name and type
checked in the last minute gives that result, and costs nothing.

One person with many addresses can use up the hour for everybody. The
alternative is to let them make this site query other people's servers
without limit.

## What is kept

Every audit goes into R2 whole and compressed, as korimako gave it, about
15 KB each, so that a better drawing can be made of an old check. D1 has a
row for each: the name, the type, the time, the state and the verdict. Nothing says
who asked, nothing is logged, and no page lists what has been checked
lately: a name's history is for people who know the name.

## Addresses

`/NAME`, `/NAME/history` and `/NAME/20261230T155512Z` are for A, as they
were before there was a choice, so every address given out still means what
it did. Another type goes after the name, in capitals: `/NAME/MX`,
`/NAME/MX/history`. A time begins with a digit and `history` is in lower
case, so neither can be a type. `/NAME/A` redirects to `/NAME`. Names are in lower
case with no last dot, and other spellings redirect. The root zone is `@`,
as in a master file, since a browser turns `/.` into `/`. Every address
gives HTML to a browser, words to other programs, and JSON to one that asks
for it; a dated one also takes `.txt`, `.svg` and `.json`, and has `/servers` after
it for the list of name servers. Robots are asked
to keep to the front page.

Names are of letters, digits, hyphens and underscores, and
internationalised ones are converted (UTS #46). The DNS allows any octet;
the form does not, until somebody needs it to.
