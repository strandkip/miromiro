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
 * The same as the drawing, in words, for people who cannot see it and
 * programs that would rather not.
 */

import { dateTime } from "./chain.ts";
import type { Box, Chain, Look, Place } from "./chain.ts";

const MARKS: Record<Look, string> = { chain: "ok", cut: "cut off",
    fault: "FAULT", idle: "not in use" };
const COLUMNS = ["vouched for by", "key-signing key", "zone-signing key",
    "signed"];

/* What "did not answer" means, and does not. */
const REACH = "Asked over TCP from one place on the network. An " +
    "address that did not answer there may answer elsewhere, or over UDP.";

const BEYOND = "Out of our reach are addresses that korimako, which asks, " +
    "cannot connect to from where it runs. That is no fault of theirs.";

/* What to know before reading a list of name servers. */
export function reach(c: Chain): string {
	return c.rows.some((r) => r.places.some((p) =>
	    p.kind === "unreachable")) ? `${REACH} ${BEYOND}` : REACH;
}

/* A name could hold a control character, which a terminal would obey. */
function plain(s: string): string {
	return s.replace(/[\x00-\x1f\x7f-\x9f]/g, "\ufffd");
}

function line(b: Box): string {
	return `  ${b.wide ? "key" : COLUMNS[b.column]}: ${b.label}` +
	    `${b.aside === "" ? "" : ` (${b.aside})`}, ${b.sub}` +
	    `${b.note === "" ? "" : `, ${b.note}`}` +
	    `${b.column === 3 && b.look === "idle" ? "" :
	    ` [${b.absent && b.look === "idle" ? "missing" : MARKS[b.look]}]`}`;
}

const place = (p: Place) => `  ${p.server} ${p.address}: ${p.said}`;

/* Every address of every zone's name servers, and what became of it. */
export function serversText(c: Chain): string {
	const out = [`Name servers asked for: ${c.title}`, reach(c),
	    `Checked ${dateTime(c.time)}.`];
	for (const r of c.rows)
		out.push("", `${r.name}: ` +
		    r.groups.map((g) => g.text).join("; "),
		    ...r.places.map(place));
	return out.map(plain).join("\n") + "\n";
}

export function text(c: Chain): string {
	const out = [c.title, c.detail, `Checked ${dateTime(c.time)}.`];
	for (const r of c.rows) {
		out.push("", `${r.name}: ${r.state}` +
		    `${r.groups.length === 0 ? "" :
		    ` (${r.groups.map((g) => g.text).join("; ")})`}`);
		for (const g of r.groups)
			if (g.kind === "silent" || g.kind === "other")
				out.push(...g.at.map(place));
		for (const b of [...r.boxes].sort((x, y) => x.column - y.column ||
		    x.line - y.line))
			out.push(line(b));
		for (const s of [...r.cautions, ...r.remarks])
			out.push(`  ${s}`);
	}
	return out.map(plain).join("\n") + "\n";
}
