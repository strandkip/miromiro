/*
 * Copyright (c) 2026 Joe Abley
 *
 * Permission to use, copy, modify, and distribute this software for any
 * purpose with or without fee is hereby granted, provided that the above
 * copyright notice and this permission notice appear in all copies.
 *
 * THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
 * WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
 * MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
 * ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
 * WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
 * ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
 * OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
 *
 * Where any part of this software is not protected by copyright, the
 * author claims no rights in it, and anyone may use, copy, modify and
 * distribute it for any purpose without restriction. The disclaimer
 * above applies to it too.
 */

/*
 * The pages, each as HTML and in words. No page has a script. Everything
 * that came from a visitor or an audit goes in through esc().
 */

import { type Chain, dateTime, type Place, type Row, zoneName } from
    "./chain.ts";
import { draw, esc } from "./draw.ts";
import { CHECKS_PER_HOUR, CHECKS_PER_MINUTE } from "./limits.ts";
import { pathOf, PLAIN, stamp } from "./names.ts";
import type { Check } from "./store.ts";
import { reach } from "./text.ts";

const SITE = "whybogus.org";
const SOURCE = "https://github.com/strandkip/miromiro";
const KORIMAKO = "https://github.com/strandkip/korimako";
/* korimako's algorithm 19, and Verisign's terms for it. */
const MTL = "https://datatracker.ietf.org/doc/" +
    "draft-kaizer-dnsop-ml-dsa-mtl-dnssec/";
const MTL_TERMS = "https://datatracker.ietf.org/ipr/7392/";
const PROBLEMS = `${SOURCE}#problems-and-suggestions`;
const ABOUT = "Type a name, and see its DNSSEC chain of trust, from the " +
    "root zone down, and where it breaks.";
const KEPT = "Every check is kept, and anyone can see it. Nothing is kept " +
    "about who asked.";

export const STYLE = `@font-face { font-family: Poppins; font-weight: 700;
  font-display: swap; src: url(/poppins-bold.woff2) format("woff2"); }
:root { --bg: #fbfaf6; --text: #23272b; --muted: #5b636b; --rule: #d9d6cc;
  --field: #fff; --good: #0b6e69; --bad: #b3261e; --link: #0b6e69;
  color-scheme: light dark; }
@media (prefers-color-scheme: dark) {
  :root { --bg: #17242f; --text: #dce5eb; --muted: #93a9b9; --rule: #35495a;
    --field: #0f1820; --good: #5cc4bc; --bad: #ff8f80; --link: #7fd0c9; } }
* { box-sizing: border-box; }
body { margin: 0 auto; max-width: 82rem; padding: 1rem 1rem 2rem;
  color: var(--text); background: var(--bg);
  font: 17px/1.55 Helvetica, Arial, sans-serif; }
a { color: var(--link); }
.top { display: flex; flex-wrap: wrap; align-items: center;
  gap: .75rem 2rem; justify-content: space-between; }
.home { font: 700 1.35rem Poppins, sans-serif; color: var(--text);
  text-decoration: none; }
form { display: flex; gap: .5rem; margin: 0; }
.ask { flex: 0 1 32rem; min-width: 0; }
input { flex: 1 1 auto; min-width: 0; font: inherit; padding: .5rem .7rem;
  color: var(--text); background: var(--field);
  border: 1px solid var(--muted); border-radius: 8px; }
input[name=type] { flex: 0 0 8rem; width: 8rem; }
button { font: inherit; font-weight: 700; padding: .5rem 1rem; border: 0;
  border-radius: 8px; color: #fff; background: #0b6e69; cursor: pointer; }
button.plain { padding: 0; font-weight: 400; color: var(--link);
  background: none; text-decoration: underline; }
h2 { font: 700 1.2rem/1.3 Poppins, sans-serif; margin: 1.8rem 0 .2rem;
  overflow-wrap: anywhere; }
.servers { list-style: none; padding: 0; margin: .6rem 0; max-width: 60rem; }
.servers > li { display: flex; flex-wrap: wrap; gap: 0 1rem;
  padding: .4rem 0; border-top: 1px solid var(--rule); }
.servers strong { flex: 0 0 17rem; font-weight: 400;
  overflow-wrap: anywhere; }
.servers ul { list-style: none; padding: 0; flex: 1 1 18rem; }
.servers ul li { overflow-wrap: anywhere; }
h1 { font: 700 1.9rem/1.25 Poppins, sans-serif; margin: 2rem 0 .4rem;
  overflow-wrap: anywhere; }
p { margin: .4rem 0; max-width: 48rem; }
.quiet { color: var(--muted); font-size: .92rem; }
.acts { display: flex; flex-wrap: wrap; gap: .3rem 1.4rem; margin: .8rem 0; }
.drawing { overflow-x: auto; margin: 0 -1rem; padding: 0 1rem; }
.drawing svg, .drawing img { display: block; width: 100%; min-width: 58rem;
  height: auto; border-radius: 10px; }
.front { max-width: 44rem; margin: 3rem auto 2.5rem; }
.front h1 { font-size: 2.6rem; margin: 0 0 .6rem; }
.front form { margin: 1.4rem 0 .8rem; }
.checks { list-style: none; padding: 0; margin: 1.2rem 0; max-width: 60rem; }
.checks li { display: flex; flex-wrap: wrap; gap: 0 1rem; padding: .5rem 0;
  border-top: 1px solid var(--rule); }
.checks a { flex: 0 0 17rem; }
.checks span { flex: 1 1 18rem; overflow-wrap: anywhere; }
.mark { font-weight: 700; }
.mark.chain { color: var(--good); }
.mark.fault { color: var(--bad); }
footer { margin-top: 2.5rem; padding-top: .8rem;
  border-top: 1px solid var(--rule); display: flex; gap: 1rem;
  align-items: center; }
footer p { max-width: none; }
footer img { flex: none; }
@media (max-width: 40rem) { .ask { flex: 1 1 100%; }
  input[name=type] { flex-basis: 7.5rem; }
  h1 { font-size: 1.5rem; } .front { margin-top: 1.5rem; } }`;

/* Never by colour alone: the marks differ, and the words say it. */
const MARKS: Record<string, string> = { chain: "\u2713", fault: "\u2717" };
const mark = (look: string) => `<span class="mark ${esc(look)}" ` +
    `aria-hidden="true">${MARKS[look] ?? "\u2013"}</span>`;

/* For an address: it answered, did not, said otherwise, or was not asked. */
const TOLD: Record<Place["kind"], [string, string]> = {
    same: ["chain", "\u2713"], silent: ["fault", "\u2717"],
    other: ["fault", "\u2260"], unreachable: ["", "\u2013"],
    unasked: ["", "\u2013"] };

/*
 * Some types to choose from. Any other can be typed; an empty field means
 * the plain one, or a browser would offer only what begins with it.
 */
const TYPES = ["A", "AAAA", "CAA", "CDNSKEY", "CDS", "CNAME", "DNSKEY", "DS",
    "HTTPS", "MX", "NS", "PTR", "SOA", "SRV", "SSHFP", "SVCB", "TLSA", "TXT"];

const shown = (type: string) => type === PLAIN ? "" : type;

function ask(name: string, type: string, focus = false): string {
	return `<form class="ask" method="post" action="/">` +
	    `<input name="name" value="${esc(name)}" required ` +
	    `aria-label="A name to check" placeholder="example.org" ` +
	    `autocapitalize="none" autocorrect="off" autocomplete="off" ` +
	    `spellcheck="false" inputmode="url"${focus ? " autofocus" : ""}>` +
	    `<input name="type" value="${esc(shown(type))}" list="types" ` +
	    `aria-label="A type of record" placeholder="${PLAIN}" ` +
	    `autocapitalize="characters" autocorrect="off" ` +
	    `autocomplete="off" spellcheck="false">` +
	    `<datalist id="types">${TYPES.map((t) =>
	    `<option value="${t}">`).join("")}</datalist>` +
	    `<button>Check</button></form>`;
}

/* A button that checks a name and type that are already known. */
const again = (name: string, type: string, words: string, cls = "") =>
    `<form method="post" action="/"><input type="hidden" name="name" ` +
    `value="${esc(name)}"><input type="hidden" name="type" ` +
    `value="${esc(type)}"><button${cls === "" ? "" : ` class="${cls}"`}>` +
    `${esc(words)}</button></form>`;

/* The other types that have been checked at a name. */
function others(name: string, type: string, types: string[]): string {
	const more = types.filter((t) => t !== type);
	return more.length === 0 ? "" : `
<p class="quiet">Also checked: ${more.map((t) => `<a href="` +
	    `${pathOf(name, t)}">${esc(t)}</a>`).join(", ")}</p>`;
}

const FOOTER = `<footer><img src="/strandkip.svg" width="60" height="55" ` +
    `alt="Strandkip"><p class="quiet">The DNS is asked by <a href=` +
    `"${KORIMAKO}">korimako</a> and drawn by <a href="${SOURCE}">miromiro` +
    `</a>, written mostly with an AI model. <a href="${PROBLEMS}">Problems ` +
    `and ideas</a> are welcome. <a href="${MTL}">MTL</a> (algorithm 19) is ` +
    `implemented under the free licence in <a href="${MTL_TERMS}">Verisign's ` +
    `published terms</a>.</p></footer>`;

function html(title: string, main: string, name: string | null,
    type = PLAIN): string {
	return `<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/favicon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<style>${STYLE}</style>
</head>
<body>
<header class="top"><a class="home" href="/">${SITE}</a>${name === null ?
    "" : ask(name, type)}</header>
<main>
${main}
</main>
${FOOTER}
</body>
</html>
`;
}

export function frontHtml(): string {
	return html(`${SITE}: why does DNSSEC say bogus?`, `<div class="front">
<h1>Why bogus?</h1>
<p>${ABOUT}</p>
${ask("", PLAIN, true)}
<p class="quiet">A check takes a few seconds. ${KEPT}</p>
</div>
<p class="quiet">An example, which is broken on purpose:</p>
<div class="drawing"><img src="/example.svg" width="1264" height="840" ` +
	    `alt="The chain of trust for dnssec-failed.org. It holds through the root zone and ` +
	    `org., and breaks at the DS for key 42069, which the zone does ` +
	    `not publish."></div>`, null);
}

export function frontText(host: string): string {
	return `${SITE}

${ABOUT}

To check a name:

  curl -L -d name=example.org https://${host}/
  curl -L -d name=example.org -d type=MX https://${host}/

That answers in words. The same addresses give JSON to a program that asks
for it (Accept: application/json), and HTML to a browser.

  /NAME                          the latest check of a name, for ${PLAIN}
  /NAME/history                  all of them
  /NAME/20261230T155512Z         one of them, for good
  /NAME/20261230T155512Z.txt     and in words, or .json, or .svg
  /NAME/20261230T155512Z/servers which name servers answered
  /NAME/MX                       the same for another type of record,
  /NAME/MX/history               and so on

The root zone's name is written @. The JSON is the audit as korimako's
dns_audit gave it.

Limits: ${CHECKS_PER_MINUTE} checks a minute from one address, and ` +
	    `${CHECKS_PER_HOUR} an hour in all.
${KEPT}

Source, licence (ISC) and the AI-assistance disclosure:
${SOURCE}
Problems and ideas:
${PROBLEMS}
MTL (algorithm 19) is implemented under the free licence in Verisign's
published terms:
${MTL_TERMS}
`;
}

export function resultHtml(name: string, type: string, time: number,
    c: Chain): string {
	const at = `${pathOf(name, type)}/${stamp(time)}`;
	return html(`${c.title} \u2013 ${SITE}`, `<h1>${mark(c.look)} ` +
	    `${esc(c.title)}</h1>
<p>${esc(c.detail)}</p>
<div class="acts quiet"><span>Checked <a href="${at}">` +
	    `${esc(dateTime(time * 1000))}</a></span>
${again(name, type, "Check again", "plain")}
<a href="${pathOf(name, type)}/history">History</a>
<a href="${at}/servers">Name servers</a>
<a href="${at}.txt">In words</a>
<a href="${at}.svg">Drawing</a>
<a href="${at}.json">JSON</a></div>
<div class="drawing" tabindex="0" role="region" ` +
	    `aria-label="The chain of trust">${draw(c, false, `${at}/servers`)}</div>`, name,
	    type);
}

/* Every address that each zone's name servers have, server by server. */
export function serversHtml(name: string, type: string, time: number,
    c: Chain): string {
	const at = `${pathOf(name, type)}/${stamp(time)}`;
	const zone = (r: Row, i: number) => {
		const by: [string, Place[]][] = [];
		for (const p of r.places) {
			const last = by[by.length - 1];
			if (last !== undefined && last[0] === p.server)
				last[1].push(p);
			else
				by.push([p.server, [p]]);
		}
		return `<h2 id="zone-${i + 1}">${esc(r.name)}</h2>
<p class="quiet">${esc(r.groups.map((g) => g.text).join("; "))}</p>
<ul class="servers">
${by.map(([server, ps]) => `<li><strong>${esc(server)}</strong><ul>` +
    ps.map((p) => `<li><span class="mark ${TOLD[p.kind][0]}" ` +
    `aria-hidden="true">${TOLD[p.kind][1]}</span> ${esc(p.address)} ` +
    `<span class="quiet">${esc(p.said)}</span></li>`).join("") +
    `</ul></li>`).join("\n")}
</ul>`;
	};
	return html(`${name} ${type}: name servers \u2013 ${SITE}`,
	    `<h1>Which name servers answered</h1>
<p>For <a href="${at}">${esc(c.title)}</a>, checked ` +
	    `${esc(dateTime(time * 1000))}.</p>
<p class="quiet">${esc(reach(c))}</p>
${c.rows.map(zone).join("\n")}`, name, type);
}

export function historyHtml(name: string, type: string, checks: Check[],
    older: boolean, types: string[]): string {
	const last = checks[checks.length - 1];
	return html(`${name} ${type}: every check \u2013 ${SITE}`, `<h1>` +
	    `${esc(name === "." ? "The root zone" : name)}, ${esc(type)}</h1>
<p>Every check that has been made here, newest first. Times are in UTC.</p>${others(name, type, types)}
${again(name, type, "Check now")}
<ol class="checks">
${checks.map((c) => `<li><a href="${pathOf(name, type)}/${stamp(c.time)}">` +
    `${esc(dateTime(c.time * 1000))}</a> <span>${mark(c.look)} ` +
    `${esc(c.title)}</span></li>`).join("\n")}
</ol>${older ? `
<p><a href="${pathOf(name, type)}/history/${stamp(last.time)}">Older</a>` +
    `</p>` : ""}`, name, type);
}

export function historyText(name: string, type: string, checks: Check[],
    older: boolean, host: string): string {
	const at = `https://${host}${pathOf(name, type)}`;
	return `${zoneName(name)}, ${type}: every check, newest first\n\n` +
	    checks.map((c) => `${stamp(c.time)}  ${c.title}\n`).join("") +
	    `\nEach is at ${at}/TIME\n` + (older ?
	    `Older: ${at}/history/${stamp(checks[checks.length - 1].time)}\n` :
	    "");
}

/* Anything that is not a result: what went wrong, or what to do next. */
export function noteHtml(heading: string, words: string, about: {
    name?: string; type?: string; types?: string[]; offer?: boolean }):
    string {
	const { name = "", type = PLAIN, types = [], offer = false } = about;
	return html(`${heading} \u2013 ${SITE}`, `<h1>${esc(heading)}</h1>
<p>${esc(words)}</p>${others(name, type, types)}${offer ? `
${again(name, type, "Check it now")}` : ""}`, name, type);
}
