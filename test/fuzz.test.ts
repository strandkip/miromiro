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
 * Audits spoilt at random: each is drawn, or refused with an AuditError.
 * MIROMIRO_FUZZ sets how many, and MIROMIRO_SEED where they start.
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import { AuditError, readAudit } from "../src/audit.ts";
import { chain } from "../src/chain.ts";
import { draw } from "../src/draw.ts";
import { serversHtml } from "../src/page.ts";
import { serversText, text } from "../src/text.ts";
import { NAMES, raw } from "./helpers.ts";
import type { Raw } from "./helpers.ts";
import { wellFormed } from "./xml.ts";

const ROUNDS = Number(process.env.MIROMIRO_FUZZ ?? 1500);
const SEED = Number(process.env.MIROMIRO_SEED ?? 1);

/* mulberry32 */
function random(seed: number): () => number {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = Math.imul(a ^ a >>> 15, 1 | a);
		t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
		return ((t ^ t >>> 14) >>> 0) / 4294967296;
	};
}

const STRINGS = ["", ".", "\\", "\x00", "<&\"'>", "a.".repeat(127), " ",
    "secure", "insecure", "bogus", "indeterminate", "valid", "expired",
    "invalid", "no-key", "not-checked", "tcp", "no-response", "DNSKEY",
    "RRSIG", "DS", "A", "NXDOMAIN", "\ud800", "__proto__",
    "1970-01-01T00:00:00Z", "+275760-09-13T00:00:00Z"];

/* Everywhere in x that something can be changed. */
function places(x: Raw, out: [Raw, string][] = []): [Raw, string][] {
	for (const k of Object.keys(x)) {
		out.push([x, k]);
		if (typeof x[k] === "object" && x[k] !== null)
			places(x[k], out);
	}
	return out;
}

test(`${ROUNDS} spoilt audits are drawn or refused`, () => {
	const rand = random(SEED);
	const pick = <T>(xs: readonly T[]): T =>
	    xs[Math.floor(rand() * xs.length)];
	const texts = NAMES.map((n) => {
		const a = raw(n);
		/* Fewer responses, or most changes would fall in them. */
		a.queries = a.queries.slice(-6);
		const held = new Set(a.queries.map((q: Raw) => q.response));
		for (const id of Object.keys(a.responses))
			if (!held.has(id))
				delete a.responses[id];
		return JSON.stringify(a);
	});
	let drew = 0;
	for (let i = 0; i < ROUNDS; i++) {
		const a = JSON.parse(pick(texts));
		const at = places(a);
		for (let n = 1 + Math.floor(rand() * 4); n > 0; n--) {
			const [o, k] = pick(at);
			const old = o[k];
			const kind = rand();
			if (Array.isArray(old) && kind < 0.6)
				o[k] = kind < 0.2 ? [] : kind < 0.4 ?
				    [...old, ...old] : [...old].reverse();
			else if (typeof old === "string" && kind < 0.9)
				o[k] = pick(STRINGS);
			else if (typeof old === "number" && kind < 0.9)
				o[k] = pick([0, 1, 5, 256, 257, 385, 65535]);
			else if (kind < 0.95)
				delete o[k];
			else
				o[k] = pick([null, -1, 1e9, {}, [], true]);
		}
		try {
			const c = chain(readAudit(JSON.parse(
			    JSON.stringify(a))));
			text(c);
			wellFormed(draw(c, true, "/a/b"));
			serversText(c);
			assert.doesNotMatch(serversHtml("a", "A", 0, c), /<&"/);
			drew++;
		} catch (e) {
			if (!(e instanceof AuditError))
				throw new Error(`round ${i}, MIROMIRO_SEED=${SEED}`,
				    { cause: e });
		}
	}
	assert.ok(drew > ROUNDS / 4, `only ${drew} were drawn`);
});
