# miromiro

Draws the DNSSEC chain of trust for a name, from the root zone down, and
says in a sentence where it breaks, if it does. It is the software for
whybogus.org, a site that is still to be built. So far it draws audits
that are already stored.

![The chain of trust for dnssec-failed.org: unbroken through the root zone and org., and broken at the DS for key 42069, which the zone does not publish](docs/example.svg)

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
| Dots under a zone's name | Its name servers' addresses, in a group for each version of the keys that they give |

An unsigned zone is not a fault, and is not drawn as one: the line ends
at its parent's proof that there is no DS.

The words say the same as the drawing, for people who cannot see it and
for programs.

## Where the data comes from

[korimako](https://github.com/strandkip/korimako)'s `dns_audit` asks the
authoritative servers, validates what they say, and gives the evidence
with its findings. miromiro draws that, and asks the DNS nothing itself.

## Using it

It needs Node.js 22.6 or later, and no packages:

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

    make test      # Node.js 22.6 or later, nothing else
    make fuzz      # more rounds of the fuzzer
    npm ci && make check

The design and its reasons are in
[docs/decisions](docs/decisions/README.md).

## Licence

ISC; see [LICENCE](LICENCE). The code was written mostly with an AI
model (Claude, by Anthropic), and it is not settled whether copyright
applies to such code. Where it does, these are the terms, and where it
does not, nothing restricts its use: the end of LICENCE says so.

The audits in `test/zones` hold public DNS data, as name servers gave
it on 30 December 2026.

This repository follows the
[Strandkip conventions](https://github.com/strandkip/conventions),
except where [docs/decisions](docs/decisions/README.md) says otherwise.
