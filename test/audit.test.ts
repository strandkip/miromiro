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

import assert from "node:assert/strict";
import { test } from "node:test";
import { AuditError, readAudit } from "../src/audit.ts";
import { last, raw } from "./helpers.ts";
import type { Raw } from "./helpers.ts";

test("an audit is read", () => {
	const a = readAudit(raw("broken"));
	assert.equal(a.name, "dnssec-failed.org.");
	assert.equal(a.type, "A");
	assert.equal(a.state, "bogus");
	assert.deepEqual(a.zones.map((z) => [z.name, z.parent, z.state]), [
	    [".", null, "secure"], ["org.", ".", "secure"],
	    ["dnssec-failed.org.", "org.", "bogus"]]);
	assert.deepEqual([...a.anchors].sort((x, y) => x - y), [20326, 38696]);
	assert.deepEqual(a.zones[2].ds.map((d) => d.tag).filter((t, i, all) =>
	    all.indexOf(t) === i), [42069]);
	assert.ok(a.zones[2].sigs.some((s) => s.tag === 50719 &&
	    s.type === "DNSKEY" && s.result === "expired" &&
	    s.expiration < a.time));
	assert.ok(a.queries.length > 0);
});

test("what the registry said is read, if it is there", () => {
	const a = readAudit(raw("postquantum"));
	assert.deepEqual(a.algorithms.get(18), { name: "MLDSA44", use: "MAY",
	    validation: "MAY" });
	assert.deepEqual(a.digests.get(2), { name: "SHA-256",
	    use: "RECOMMENDED", validation: "RECOMMENDED" });
	assert.equal(readAudit(raw("secure")).algorithms.size, 0);
});

test("a proof is read, with whether it holds and by opt-out", () => {
	const nods = (name: string) => readAudit(raw(name)).proofs
	    .filter((p) => p.claim === "nods").map((p) =>
	    [p.method, p.holds, p.optOut]);
	assert.ok(nods("unsigned").some((p) => p[0] === "NSEC3" && p[1] &&
	    p[2]));
	assert.ok(nods("island").some((p) => p[0] === "NSEC3" && p[1] &&
	    !p[2]));
});

test("a query whose response is not held is left out", () => {
	const a = raw("secure");
	const n = readAudit(a).queries.length;
	delete a.queries[0].response;
	a.queries[1].response = "constructor";
	assert.equal(readAudit(a).queries.length, n - 2);
});

const bad: [string, (a: Raw) => unknown][] = [
	["nothing", () => null],
	["a list", () => []],
	["a string", () => "audit"],
	["no query", (a) => { delete a.query; return a; }],
	["no zones", (a) => { a.zones = []; return a; }],
	["zones that are not a list", (a) => { a.zones = {}; return a; }],
	["a zone that is null", (a) => { a.zones[0] = null; return a; }],
	["a name that is a number", (a) => { a.query.name = 1; return a; }],
	["an unknown state", (a) => { last(a).validation = "fine"; return a; }],
	["an unknown summary", (a) => {
		a.summary.validation = "fine";
		return a;
	}],
	["a result of our own invention", (a) => {
		last(a).signatures[0].result = "splendid";
		return a;
	}],
	["a time that is none", (a) => {
		last(a).signatures[0].expiration = "soon";
		return a;
	}],
	["a thirteenth month", (a) => {
		last(a).signatures[0].expiration = "2026-13-01T00:00:00Z";
		return a;
	}],
	["a time that is only a year", (a) => {
		last(a).signatures[0].expiration = "2026";
		return a;
	}],
	["a time in no zone", (a) => {
		a.vantage.started = "2026-12-30T16:30:11";
		return a;
	}],
	["a tag too big", (a) => { last(a).dnskey[0].key_tag = 65536; return a; }],
	["a tag below nought", (a) => { last(a).ds[0].key_tag = -1; return a; }],
	["a tag that is not whole", (a) => {
		last(a).ds[0].key_tag = 1.5;
		return a;
	}],
	["trust anchors that are not tags", (a) => {
		a.policy.trust_anchors = ["38696"];
		return a;
	}],
	["a list of algorithms", (a) => {
		a.policy.algorithms = [{}, "x"];
		return a;
	}],
	["an algorithm that is no number", (a) => {
		a.policy.algorithms = { RSA: { name: "x", signing: null,
		    validation: null } };
		return a;
	}],
	["an algorithm given twice, in two spellings", (a) => {
		const e = { name: "x", signing: null, validation: null };
		a.policy.algorithms = { "8": e, "008": e };
		return a;
	}],
	["an algorithm past 255", (a) => {
		a.policy.algorithms = { "256": { name: "x", signing: null,
		    validation: null } };
		return a;
	}],
	["a digest type with a name that is not a string", (a) => {
		a.policy.digests = { "2": { name: 2, delegation: null,
		    validation: null } };
		return a;
	}],
	["a digest type without its level", (a) => {
		a.policy.digests = { "2": { name: "SHA-256",
		    validation: null } };
		return a;
	}],
	["an answer that is not records", (a) => {
		a.responses[a.queries[0].response].answer = [1];
		return a;
	}],
];

for (const [what, change] of bad)
	test(`${what} is refused`, () => {
		assert.throws(() => readAudit(change(raw("broken"))), AuditError);
	});
