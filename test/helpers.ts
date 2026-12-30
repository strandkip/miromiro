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
 * The stored audits, and changing copies of them. The audits are of real
 * zones, as korimako gave them on 30 December 2026; anything a test
 * changes in one is made up, and says nothing about the zone.
 */

import { readdirSync, readFileSync } from "node:fs";
import { readAudit } from "../src/audit.ts";
import { chain } from "../src/chain.ts";
import type { Box, Chain, Row } from "../src/chain.ts";

const DIR = new URL("zones/", import.meta.url);

export const NAMES = readdirSync(DIR).filter((f) => f.endsWith(".json"))
    .map((f) => f.slice(0, -5)).sort();

export type Raw = any;

export function raw(name: string): Raw {
	return JSON.parse(readFileSync(new URL(`${name}.json`, DIR), "utf8"));
}

export function drawn(audit: Raw): Chain {
	return chain(readAudit(audit));
}

/* The last zone of an audit, which is where most tests make trouble. */
export function last(audit: Raw): Raw {
	return audit.zones[audit.zones.length - 1];
}

export function lastRow(c: Chain): Row {
	return c.rows[c.rows.length - 1];
}

export function box(r: Row, column: number, label: string): Box {
	const b = r.boxes.find((x) => x.column === column &&
	    x.label === label);
	if (b === undefined)
		throw new Error(`no box ${label} in column ${column} of ` +
		    `${r.name}`);
	return b;
}
