# miromiro

Draws the DNSSEC chain of trust for a name, from the root zone down, and
says in a sentence where it breaks, if it does. It is the software for
https://whybogus.org, where you type a name and see it drawn.

![The chain of trust for dnssec-failed.org: unbroken through the root zone and org., and broken at the DS for key 42069, which the zone does not publish](public/example.svg)

The miromiro, or North Island tomtit, is a small New Zealand bird with
very good eyes. *He karu miromiro*, a miromiro's eye, is said of someone
who notices small things.

## How to read a drawing

Each zone has a row, and each row the same four columns: what vouches
for the zone (a trust anchor, or a DS in its parent), its key-signing
keys, its zone-signing keys, and what they sign on the way to the
answer.

| Drawn as | Meaning |
|---|---|
| A thick green line | The chain holds, unbroken from IANA's trust anchor |
| A dashed red line with a cross | A broken link, with the reason in the box |
| A dashed box | A key that a DS names, and the zone does not publish |
| A thin grey line | A good signature, by a key that nothing vouches for |
| A plain box with no line | A key or DS that is published and not in use |
| Dots under a zone's name | Its name servers' addresses, in a group for each version of the keys that they give. Those that did not answer, or that differ, are named, and each dot says whose it is |

An unsigned zone is not a fault, and is not drawn as one: the line ends
at its parent's proof that there is no DS.

The words say the same as the drawing, for people who cannot see it and
for programs.

## Where the data comes from

[korimako](https://github.com/strandkip/korimako)'s `dns_audit` asks the
authoritative servers, validates what they say, and gives the evidence
with its findings. miromiro draws that, and asks the DNS nothing itself.

## The site

Type a name, and a type of record if it is not A, and the site checks it and
gives the result an address of its own, which stays. Every check is kept, and anyone can see a name's
history. Nothing is kept about who asked.

| Address | What is there |
|---|---|
| `/NAME` | The latest check of a name, for A; the root zone is `@` |
| `/NAME/history` | Every check of it, newest first |
| `/NAME/20261230T155512Z` | One check, for good |
| `/NAME/20261230T155512Z/servers` | Every name server's address in that check, and whether it answered |
| `/NAME/MX`, `/NAME/MX/history` and so on | The same for another type |
| a dated one, with `.txt`, `.svg` or `.json` | In words, the drawing alone, or korimako's audit |

A browser gets a page, and other programs get words, or JSON if they ask
for it:

    curl -L -d name=example.org https://whybogus.org/
    curl -L -d name=example.org -d type=MX https://whybogus.org/

One check can send some 300 queries to other people's name servers, so it
takes a button to start one, and there are limits: 5 checks a minute from
one address, and 200 an hour and 2,000 a day in all. A name and type
checked in the last minute are not checked again.

How it is deployed is in [docs/setup.md](docs/setup.md).

## Drawing without the site

It needs Node.js 22.13 or later, and no packages:

    node --experimental-strip-types tools/audit.ts example.org >a.json
    node --experimental-strip-types tools/draw.ts a.json >a.svg
    node --experimental-strip-types tools/draw.ts -t a.json

The first asks the public korimako for an audit, which sends queries to
other people's name servers. It allows a few audits a minute.

## Problems and suggestions

If it doesn't seem to work, or you have an idea, open an
[issue](https://github.com/strandkip/miromiro/issues) or a pull request,
or send e-mail to jabley@strandkip.nl.

## Developing

    make test      # Node.js 22.13 or later, nothing else
    make fuzz      # more rounds of the fuzzer
    npm ci && make check

The design and its reasons are in
[docs/decisions](docs/decisions/README.md).

## Licence

ISC; see [LICENCE](LICENCE). The code was written mostly with an AI
model (Claude, by Anthropic), and it is not settled whether copyright
applies to such code. Where it does, these are the terms, and where it
does not, nothing restricts its use: the end of LICENCE says so.

The artwork in `public/` is not under the ISC licence, but all rights
reserved: see [LICENCE.artwork](LICENCE.artwork). `public/example.svg` is
no part of it: miromiro drew that. The Poppins font there is under the SIL
Open Font License, in `public/Poppins-OFL.txt`.

The audits in `test/zones` hold public DNS data, as name servers gave
it on 30 December 2026.

This repository follows the
[Strandkip conventions](https://github.com/strandkip/conventions),
except where [docs/decisions](docs/decisions/README.md) says otherwise.
