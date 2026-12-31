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
 * The drawing, as SVG with no script: a row for each zone, with the same
 * four columns, and one thick line from the trust anchor for as far as
 * the chain of trust holds. Nothing is told by colour alone.
 *
 * Every string from an audit goes in through esc().
 */

import { dateTime } from "./chain.ts";
import type { Box, Chain, Group, Look, Row } from "./chain.ts";

const WIDTH = 1264;
const EDGE = 16;		/* of the page, outside the rows */
const TOP = 112;		/* of the first row */
const GAP = 44;			/* between rows */
const PAD = 20;			/* in a row, above the first box */
const HEIGHT = 52;		/* of a box */
const PITCH = 84;		/* from one box to the one below */
const LEFT = [205, 418, 697, 976];
const WIDE = [170, 236, 236, 256];
/* Where the line from a zone to the next one goes down. */
const DOWN = LEFT[3] + WIDE[3] / 2;
const HEADINGS = ["Vouched for by", "Key-signing keys",
    "Zone-signing keys", "What is signed"];
const NAME = 165;		/* the width of a zone's name */
const DOTS = 10;		/* to a line */
const NAMED = 3;		/* addresses named beside a zone, at most */

const STYLE = `text{font-family:Helvetica,Arial,sans-serif;fill:#23272b}
.t{font-size:21px;font-weight:700}
.s{font-size:13px;fill:#5b636b}
.a{font-size:12px;fill:#23272b}
a .s{text-decoration:underline}
.k{font-size:17px;font-weight:700}
.k.fault,.s.fault{fill:#b3261e}
.s.chain{fill:#0b6e69}
.s.caution{fill:#8a5a00}
.note{font-size:12px;fill:#8a5a00}
.row{fill:#fff;stroke:#d9d6cc}
.box{stroke-width:2}
.box.chain{fill:#e4f3f1;stroke:#0b6e69}
.box.fault{fill:#fdecea;stroke:#b3261e}
.box.cut{fill:#fff;stroke:#5b636b}
.box.idle{fill:#fff;stroke:#a9afb5;stroke-width:1.5}
.box.absent{stroke-dasharray:6 5}
.link{fill:none}
.link.chain{stroke:#0b6e69;stroke-width:5}
.link.cut{stroke:#8a9198;stroke-width:3}
.link.fault{stroke:#b3261e;stroke-width:4;stroke-dasharray:3 7;` +
    `stroke-linecap:round}
.cross{fill:#b3261e}
.crossed{stroke:#fff;stroke-width:3}
.same{fill:#0b6e69}
.other{fill:#b06f00}
.silent{fill:#fff;stroke:#b3261e;stroke-width:1.5}
.unreachable{fill:#fff;stroke:#8a9198;stroke-width:1.5}`;

const NOT_XML =
    /[^\t\n\r\x20-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu;

/*
 * Text for XML, without the characters that it does not allow, which a
 * name may hold.
 */
export function esc(s: string): string {
	return s.replace(NOT_XML, "\ufffd")
	    .replace(/&/g, "&amp;").replace(/</g, "&lt;")
	    .replace(/>/g, "&gt;").replace(/"/g, "&quot;")
	    .replace(/'/g, "&#39;");
}

/*
 * How wide Helvetica's characters are, and Arial's, from space to tilde,
 * in thousandths of the font's size.
 */
const REGULAR = [
    278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333,
    278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278,
    584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278,
    500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944,
    667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556,
    278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500,
    278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
const BOLD = [
    278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333,
    278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333,
    584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278,
    556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944,
    667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556,
    333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556,
    333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584];

/* How wide text is; only what is 17px or larger is bold. */
export function measure(s: string, size: number): number {
	const widths = size >= 17 ? BOLD : REGULAR;
	let n = 0;
	for (const c of s)
		n += widths[c.charCodeAt(0) - 32] ?? 1000;
	return n * size / 1000;
}

/* As much of s as fits, keeping its beginning and its end. */
export function fit(s: string, size: number, width: number): string {
	if (measure(s, size) <= width)
		return s;
	const cs = [...s];
	for (let n = cs.length - 1; n > 1; n--) {
		const head = Math.ceil(n / 2);
		const t = `${cs.slice(0, head).join("")}\u2026` +
		    `${cs.slice(cs.length - (n - head)).join("")}`;
		if (measure(t, size) <= width)
			return t;
	}
	return "\u2026";
}

/* A name on as many lines as it needs, up to three, broken at dots. */
export function wrap(name: string, size: number, width: number): string[] {
	const lines: string[] = [];
	let line = "";
	for (const part of name.match(/(?:\\.|[^.\\])*\.?/g) ?? []) {
		if (part === "")
			continue;
		if (line !== "" && measure(line + part, size) > width) {
			lines.push(line);
			line = "";
		}
		line += part;
	}
	lines.push(line);
	const kept = lines.length > 3 ? [lines[0], lines[1],
	    lines.slice(2).join("")] : lines;
	return kept.map((l) => fit(l, size, width));
}

/* An address, on a second line if it needs one, broken after a colon. */
export function foldAddress(s: string, size: number, width: number):
    string[] {
	if (measure(s, size) <= width)
		return [s];
	for (let n = s.lastIndexOf(":"); n > 0; n = s.lastIndexOf(":", n - 1))
		if (measure(s.slice(0, n + 1), size) <= width)
			return [s.slice(0, n + 1),
			    fit(s.slice(n + 1), size, width)];
	return [fit(s, size, width)];
}

/* Words on lines no wider than width. */
function lines(s: string, size: number, width: number): string[] {
	const out: string[] = [];
	for (const w of s.split(" ")) {
		const last = out[out.length - 1];
		if (last !== undefined &&
		    measure(`${last} ${w}`, size) <= width)
			out[out.length - 1] = `${last} ${w}`;
		else
			out.push(fit(w, size, width));
	}
	return out;
}

class Drawing {
	parts: string[] = [];

	text(x: number, y: number, s: string, cls: string,
	    anchor = "start"): void {
		this.parts.push(`<text x="${x}" y="${y}" class="${cls}"` +
		    `${anchor === "start" ? "" : ` text-anchor="${anchor}"`}>` +
		    `${esc(s)}</text>`);
	}

	path(d: string, cls: string): void {
		this.parts.push(`<path d="${d}" class="${cls}"/>`);
	}

	cross(x: number, y: number): void {
		this.parts.push(`<circle cx="${x}" cy="${y}" r="13" ` +
		    `class="cross"/>`);
		this.path(`M${x - 5} ${y - 5}l10 10m0 -10l-10 10`, "crossed");
	}
}

function width(b: Box): number {
	return b.wide ? LEFT[2] + WIDE[2] - LEFT[1] : WIDE[b.column];
}

function middle(b: Box, top: number): number {
	return top + PAD + b.line * PITCH + HEIGHT / 2;
}

function drawBox(d: Drawing, b: Box, top: number): void {
	const x = LEFT[b.column], y = top + PAD + b.line * PITCH;
	const w = width(b);
	const fault = b.look === "fault" ? " fault" : "";
	const aside = b.aside === "" ? 0 : measure(b.aside, 13) + 8;
	const label = fit(b.label, 17, w - 24 - aside);
	const sub = fit(b.sub, 13, w - 24);
	d.parts.push("<g>");
	if (label !== b.label || sub !== b.sub)
		d.parts.push(`<title>${esc(`${b.label}: ${b.sub}`)}</title>`);
	d.parts.push(`<rect x="${x}" y="${y}" width="${w}" ` +
	    `height="${HEIGHT}" rx="8" class="box ${b.look}` +
	    `${b.absent ? " absent" : ""}"/>`);
	d.text(x + 12, y + 22, label, `k${fault}`);
	if (b.aside !== "")
		d.text(x + w - 12, y + 21, b.aside, "s", "end");
	d.text(x + 12, y + 41, sub, `s${fault}`);
	if (b.note !== "")
		d.text(x + 12, y + HEIGHT + 15, b.note, "note");
	d.parts.push("</g>");
}

/* Links go under the boxes, and crosses over the links. */
function drawLinks(d: Drawing, row: Row, top: number): void {
	const order = { cut: 0, fault: 1, chain: 2 };
	const crosses: [number, number][] = [];
	for (const l of [...row.links].sort((a, b) => order[a.look] -
	    order[b.look])) {
		const x1 = LEFT[l.from.column] + width(l.from);
		const x2 = LEFT[l.to.column];
		const y1 = middle(l.from, top), y2 = middle(l.to, top);
		if (l.from.column === 1 && !l.from.wide && l.to.column === 3 &&
		    row.boxes.some((b) => b.column === 2)) {
			/* A key-signing key signs it: over the other keys. */
			const over = top + PAD / 2 - 1;
			const out = (x1 + LEFT[2]) / 2;
			const back = (LEFT[2] + WIDE[2] + x2) / 2;
			d.path(`M${x1} ${y1}H${out}V${over}H${back}V${y2}H${x2}`,
			    `link ${l.look}`);
			if (l.look === "fault")
				crosses.push([back, y2]);
			continue;
		}
		d.path(`M${x1} ${y1}L${x2} ${y2}`, `link ${l.look}`);
		if (l.look === "fault")
			crosses.push([(x1 + x2) / 2, (y1 + y2) / 2]);
	}
	for (const [x, y] of crosses)
		d.cross(x, y);
}

/* The height of the words and dots beside a row. */
function drawSide(d: Drawing, row: Row, top: number, link: string): number {
	const x = EDGE + 16;
	const tone = row.look === "fault" ? " fault" : "";
	let y = top + 34;
	for (const line of wrap(row.name, 17, NAME)) {
		d.text(x, y, line, `k${tone}`);
		y += 20;
	}
	d.text(x, y + 2, row.state, `s${row.look === "chain" ? " chain" :
	    tone}`);
	y += 24;
	if (link !== "")
		d.parts.push(`<a href="${esc(link)}">`);
	for (const g of row.groups)
		y = drawGroup(d, g, x, y);
	if (link !== "")
		d.parts.push("</a>");
	return y - top;
}

function drawGroup(d: Drawing, g: Group, x: number, y: number): number {
	const shown = Math.min(g.at.length, 4 * DOTS);
	for (let i = 0; i < shown; i++) {
		const cx = x + 5 + (i % DOTS) * 14;
		const cy = y + Math.floor(i / DOTS) * 14;
		const p = g.at[i];
		const title = `<title>${esc(`${p.server} ${p.address}: ` +
		    p.said)}</title>`;
		d.parts.push(g.kind === "other" ?
		    `<rect x="${cx - 4}" y="${cy - 4}" width="8" height="8" ` +
		    `class="other">${title}</rect>` :
		    `<circle cx="${cx}" cy="${cy}" r="4.5" class="${g.kind}">` +
		    `${title}</circle>`);
	}
	let below = y + Math.ceil(shown / DOTS) * 14 + (shown > 0 ? 6 : 0);
	d.text(x, below, g.text, "s");
	/* Those that differ from the rest are what people look for. */
	if (g.kind === "silent" || g.kind === "other") {
		for (const p of g.at.slice(0, NAMED)) {
			d.text(x, below += 19, fit(p.server, 12, NAME), "a");
			for (const s of foldAddress(p.address, 12, NAME))
				d.text(x, below += 15, s, "a");
		}
		if (g.at.length > NAMED)
			d.text(x, below += 19, `and ${g.at.length - NAMED} more`,
			    "a");
	}
	return below + 20;
}

function legend(d: Drawing, c: Chain, y: number): void {
	const looks = new Set<string>([...c.rows.flatMap((r) =>
	    r.links.map((l) => l.look)), ...c.descents.map((x) =>
	    x?.look ?? "")]);
	const idle = c.rows.some((r) => r.boxes.some((b) => b.look ===
	    "idle" && !b.absent && b.column < 3));
	const entries: [Look, string][] = [];
	if (looks.has("chain"))
		entries.push(["chain", "unbroken from the trust anchor"]);
	if (looks.has("cut"))
		entries.push(["cut", "outside that chain"]);
	if (looks.has("fault"))
		entries.push(["fault", "broken link"]);
	if (idle)
		entries.push(["idle", "published, not in use"]);
	let x = EDGE + 8;
	for (const [look, s] of entries) {
		if (look === "idle")
			d.parts.push(`<rect x="${x}" y="${y - 12}" width="40" ` +
			    `height="24" rx="8" class="box idle"/>`);
		else
			d.path(`M${x} ${y}h40`, `link ${look}`);
		d.text(x + 50, y + 5, s, "s");
		x += 50 + measure(s, 13) + 28;
	}
	d.text(WIDTH - EDGE, y + 5, dateTime(c.time), "s", "end");
}

/*
 * Without its heading, for a page that says the same above it. servers is
 * the address of the list of name servers, for the words beside each zone
 * to lead to.
 */
export function draw(c: Chain, heading = true, servers = ""): string {
	const d = new Drawing();
	let start = TOP - 80;
	if (heading) {
		d.text(24, 38, fit(c.title, 21, WIDTH - 48), "t");
		const detail = lines(c.detail, 13, WIDTH - 48);
		detail.forEach((s, i) => d.text(24, 62 + i * 18, s, "s"));
		start = TOP + (detail.length - 1) * 18;
	}
	HEADINGS.forEach((h, i) => d.text(LEFT[i], start - 12, h, "s"));

	/* How tall each row is depends on what is in it. */
	const tops: number[] = [];
	const rows: Drawing[] = [];
	let y = start;
	for (const [i, row] of c.rows.entries()) {
		const r = new Drawing();
		const side = drawSide(r, row, y, servers === "" ? "" :
		    `${servers}#zone-${i + 1}`);
		const deep = Math.max(1, ...row.boxes.map((b) => b.line + 1));
		const boxes = PAD + deep * PITCH;
		/*
		 * From the first box to 16 short of the line down to the next
		 * zone, which would otherwise run through the words.
		 */
		const below = [...row.cautions.map((s) => [s, "s caution"]),
		    ...row.remarks.map((s) => [s, "s"])].flatMap(([s, look]) =>
		    lines(s, 13, DOWN - LEFT[0] - 16).map((l) => [l, look]));
		below.forEach(([s, look], i) => r.text(LEFT[0],
		    y + boxes + 6 + i * 18, s, look));
		const height = Math.max(side, boxes + below.length * 18);
		d.parts.push(`<rect x="${EDGE}" y="${y}" ` +
		    `width="${WIDTH - 2 * EDGE}" height="${height}" rx="8" ` +
		    `class="row"/>`);
		drawLinks(r, row, y);
		for (const b of row.boxes)
			drawBox(r, b, y);
		tops.push(y);
		rows.push(r);
		y += height + GAP;
	}

	c.descents.forEach((x, i) => {
		if (x === null || !c.rows[i].boxes.includes(x.from))
			return;
		/* Down the right of the box, round, and in from above. */
		const x1 = DOWN, x2 = LEFT[0] + WIDE[0] / 2;
		const across = tops[i + 1] - GAP / 2;
		d.path(`M${x1} ${middle(x.from, tops[i])}V${across}H${x2}` +
		    `V${tops[i + 1] + PAD}`, `link ${x.look}`);
	});
	for (const r of rows)
		d.parts.push(...r.parts);
	y += 4;
	legend(d, c, y);
	const height = y + 28;
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" ` +
	    `height="${height}" viewBox="0 0 ${WIDTH} ${height}" role="img" ` +
	    `aria-labelledby="title desc">\n<title id="title">` +
	    `${esc(c.title)}</title>\n<desc id="desc">${esc(c.detail)}` +
	    `</desc>\n<style>${STYLE}</style>\n<rect width="100%" ` +
	    `height="100%" fill="#fbfaf6"/>\n${d.parts.join("\n")}\n</svg>\n`;
}
