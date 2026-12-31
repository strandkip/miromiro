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
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { MAX_LINES, date, keyTag } from "../src/chain.ts";
import type { Chain, Row } from "../src/chain.ts";
import { draw } from "../src/draw.ts";
import { text } from "../src/text.ts";
import { NAMES, box, drawn, last, lastRow, raw } from "./helpers.ts";
import type { Raw } from "./helpers.ts";

/*
 * What each stored audit comes to, in words. Read the change before
 * writing it: tools/draw.ts -t test/zones/NAME.json
 */
for (const name of NAMES)
	test(`the words for ${name}`, () => {
		const f = new URL(`expected/${name}.txt`, import.meta.url);
		assert.ok(existsSync(f), `no test/expected/${name}.txt`);
		assert.equal(text(drawn(raw(name))), readFileSync(f, "utf8"));
	});

/* The links in a row, as "from label > to label: look". */
function links(r: Row): string[] {
	return r.links.map((l) => `${l.from.label} > ${l.to.label}: ${l.look}`)
	    .sort();
}

test("a healthy chain is unbroken from top to bottom", () => {
	const c = drawn(raw("secure"));
	assert.equal(c.look, "chain");
	for (const r of c.rows)
		assert.ok(r.links.length >= 3 &&
		    r.links.every((l) => l.look === "chain"), r.name);
	assert.deepEqual(c.descents.map((d) => d?.look), ["chain", "chain"]);
});

test("the chain stops at the missing key", () => {
	const c = drawn(raw("broken"));
	assert.deepEqual(links(lastRow(c)), [
	    "32784 > A 96.99.227.255: cut",
	    "50719 > 32784: fault",
	    "DS 42069 > 42069: fault"]);
	assert.ok(box(lastRow(c), 1, "42069").absent);
	assert.equal(c.descents[1]?.look, "chain");
	assert.match(c.detail, /^org\. holds a DS for key 42069, and /);
});

test("nothing vouches for an unsigned zone, and that is no fault", () => {
	const c = drawn(raw("unsigned"));
	assert.equal(c.descents[1], null);
	assert.equal(c.look, "idle");
	assert.ok(!c.rows.some((r) => r.links.some((l) => l.look ===
	    "fault")));
	assert.match(c.detail, /That is not a fault/);
});

test("a key that does both jobs has one box across both columns", () => {
	const r = lastRow(drawn(raw("onekey")));
	const keys = r.boxes.filter((b) => b.column === 1 || b.column === 2);
	assert.equal(keys.length, 1);
	assert.ok(keys[0].wide);
	assert.deepEqual(links(r), ["11261 > A 34.111.90.63: chain",
	    "DS 11261 > 11261: chain"]);
});

test("in a roll-over the DS and key not in use are idle, unlinked", () => {
	const r = lastRow(drawn(raw("rollover")));
	assert.equal(box(r, 0, "DS 1253").look, "idle");
	assert.equal(box(r, 1, "1253").look, "idle");
	assert.ok(!links(r).some((l) => l.includes("1253")));
	assert.equal(box(r, 0, "DS 60960").line, 0);
});

/* Three of at.'s addresses made to give no key 8460. */
function disagreeing(): Raw {
	const a = raw("rollover");
	const qs = a.queries.filter((q: Raw) => q.zone === "at." &&
	    q.qtype === "DNSKEY");
	const r = structuredClone(a.responses[qs[0].response]);
	r.answer = r.answer.filter((x: string) => keyTag(x) !== 8460);
	a.responses.other = r;
	for (const q of qs.slice(0, 3))
		q.response = "other";
	return a;
}

test("addresses that disagree about the keys are told apart", () => {
	const r = lastRow(drawn(disagreeing()));
	assert.deepEqual(r.groups.map((g) => [g.kind, g.text]), [
	    ["same", "11 addresses give 4 keys"],
	    ["other", "3 addresses give 3 keys"]]);
	/* Each address is with what it said, and the odd ones are named. */
	const odd = r.places.filter((p) => p.kind === "other");
	assert.deepEqual(r.groups[1].at, odd);
	assert.deepEqual(odd.map((p) => p.address).sort(), disagreeing().queries
	    .filter((q: Raw) => q.response === "other").map((q: Raw) =>
	    q.address).sort());
	assert.ok(odd.every((p) => p.said === "answered, and gives 3 keys"));
	assert.equal(r.places.length, 14);
	assert.equal(box(r, 2, "8460").note, "at 11 of 14 addresses");
	assert.equal(box(r, 2, "43220").note, "");
});

test("every address is listed with what became of it", () => {
	const count = (name: string, zone: number) => {
		const n: Record<string, number> = {};
		for (const p of drawn(raw(name)).rows[zone].places)
			n[p.said] = (n[p.said] ?? 0) + 1;
		return n;
	};
	assert.deepEqual(count("wrecked", 0), { answered: 5, "not asked": 21 });
	assert.deepEqual(count("wrecked", 1), { answered: 7,
	    "did not answer": 1 });
	/* Read through a resolver, but its servers are listed all the same. */
	assert.deepEqual(count("resolver", 2), { "out of our reach": 12 });
	const a = raw("wrecked");
	a.zones[1].servers[0].addresses[0].reach = "lost";
	assert.equal(drawn(a).rows[1].places[0].said, "not known");
});

test("the order of the keys is no disagreement", () => {
	const a = raw("rollover");
	const qs = a.queries.filter((q: Raw) => q.zone === "at." &&
	    q.qtype === "DNSKEY");
	const r = structuredClone(a.responses[qs[0].response]);
	r.answer.reverse();
	a.responses.other = r;
	qs[0].response = "other";
	assert.deepEqual(lastRow(drawn(a)).groups.map((g) => g.text),
	    ["14 addresses agree"]);
});

test("two keys with one tag are remarked on, not faulted", () => {
	const a = raw("rollover");
	last(a).dnskey.push({ ...last(a).dnskey[0] });
	const c = drawn(a);
	assert.equal(c.look, "chain");
	assert.deepEqual(lastRow(c).remarks, [`2 keys share the tag ` +
	    `${last(a).dnskey[0].key_tag}, which is allowed, but confuses ` +
	    `some software.`]);
});

/* sidn.nl., with the signatures over one type changed. */
function spoilt(type: string, result: string, state: string): Raw {
	const a = raw("secure");
	for (const s of last(a).signatures)
		if (s.type === type) {
			s.result = result;
			s.inception = "2026-06-01T00:00:00Z";
			s.expiration = "2026-07-01T00:00:00Z";
		}
	last(a).validation = state;
	a.summary.validation = "bogus";
	return a;
}

test("an expired signature over the keys is a fault of the key", () => {
	const c = drawn(spoilt("DNSKEY", "expired", "bogus"));
	const r = lastRow(c);
	const k = box(r, 1, "62949");
	assert.equal(k.look, "fault");
	assert.equal(k.sub, "signature expired 1 July");
	assert.ok(links(r).includes("62949 > 30794: fault"));
	assert.ok(!r.links.some((l) => l.look === "chain" &&
	    l.from !== r.boxes[0]));
	assert.match(c.detail, /^Key 62949 is the one that nl\. vouches for, but its signature over the keys of sidn\.nl\. expired on 1 July 2026\./);
});

test("a signature that does not verify says so", () => {
	const c = drawn(spoilt("DNSKEY", "invalid", "bogus"));
	assert.match(c.detail, /sidn\.nl\. does not verify\./);
	assert.equal(box(lastRow(c), 1, "62949").sub,
	    "signature does not verify");
});

test("a bad signature over the answer alone breaks the last link", () => {
	const c = drawn(spoilt("CNAME", "expired", "secure"));
	const r = lastRow(c);
	assert.deepEqual(r.links.map((l) => l.look), ["chain", "chain",
	    "fault"]);
	assert.equal(r.boxes[r.boxes.length - 1].look, "fault");
	assert.match(c.detail, /^The keys of sidn\.nl\. are sound, but the signature over www\.sidn\.nl\. CNAME by key 30794 expired on 1 July 2026\./);
});

test("a zone with a DS and no keys", () => {
	const a = spoilt("DNSKEY", "expired", "bogus");
	last(a).dnskey = [];
	last(a).signatures = [];
	const c = drawn(a);
	assert.match(c.detail,
	    /holds a DS for key 62949, and sidn\.nl\. publishes no keys at all/);
	assert.ok(box(lastRow(c), 1, "62949").absent);
	assert.equal(lastRow(c).boxes.at(-1)?.look, "fault");
});

test("the key that is vouched for does not sign the keys", () => {
	const a = spoilt("DNSKEY", "expired", "bogus");
	last(a).signatures = last(a).signatures.filter((s: Raw) => s.type !==
	    "DNSKEY");
	const c = drawn(a);
	assert.equal(box(lastRow(c), 1, "62949").sub, "does not sign the keys");
	assert.match(c.detail, /but it does not sign the keys of sidn\.nl\./);
});

test("a DS whose signature has failed", () => {
	const a = spoilt("none", "expired", "bogus");
	const s = a.zones[1].signatures.find((x: Raw) => x.type === "DS");
	s.result = "expired";
	s.expiration = "2026-12-01T00:00:00Z";
	const c = drawn(a);
	assert.equal(c.descents[1]?.look, "fault");
	assert.equal(c.rows[1].links.at(-1)?.look, "fault");
	const ds = box(lastRow(c), 0, "DS 62949");
	assert.deepEqual([ds.look, ds.sub], ["fault",
	    "signature expired 1 December"]);
});

test("below a break, sound links are cut off, not unbroken", () => {
	const a = raw("wrecked");
	const c = drawn(a);
	assert.ok(!lastRow(c).links.some((l) => l.look === "chain"));
	const b = drawn(raw("broken"));
	assert.equal(box(lastRow(b), 2, "32784").look, "cut");
});

test("nothing below a broken zone is vouched for", () => {
	const a = raw("secure");
	a.zones[1].validation = "bogus";
	last(a).validation = "bogus";
	a.summary.validation = "bogus";
	const c = drawn(a);
	assert.equal(box(c.rows[1], 0, "DS 17153").look, "chain");
	assert.equal(box(c.rows[2], 0, "DS 62949").look, "cut");
	assert.equal(c.descents[1]?.look, "cut");
	assert.ok(!c.rows[2].boxes.some((b) => b.look === "chain"));
});

test("a proof that does not hold proves nothing", () => {
	const a = raw("unsigned");
	for (const p of a.proofs)
		p.result = "fails";
	const b = drawn(a).rows[1].boxes.at(-1);
	assert.deepEqual([b?.sub, b?.look], ["not proved", "idle"]);
});

test("a zone that korimako could not judge is not blamed", () => {
	/* As alg18.dnstest.dev was, on 30 December 2026. */
	const a = raw("onekey"), z = last(a);
	a.summary.validation = z.validation = "indeterminate";
	for (const s of z.signatures)
		s.result = "unsupported";
	const c = drawn(a);
	assert.equal(c.look, "idle");
	assert.match(c.title, /could not be checked$/);
	assert.equal(c.detail, `${z.zone} is signed with ECDSAP256SHA256, which ` +
	    `this site cannot check, so it can say neither that the chain ` +
	    `holds nor that it is broken. Resolvers that cannot check it either ` +
	    `accept the answer as if it were unsigned.`);
	const key = (x: Chain) => lastRow(x).boxes.find((b) => b.wide);
	assert.equal(key(c)?.sub, "signature not checked");
	assert.ok(!lastRow(c).links.some((l) => l.look === "fault"));
	/* Until 31 December 2026 korimako listed no signatures for one. */
	z.signatures = [];
	const old = lastRow(drawn(a)).boxes.filter((b) => b.label === "11261");
	assert.deepEqual(old.map((b) => b.sub), ["published, not checked"]);
});

/* The last zone's keys, DS and signatures, all of algorithm n. */
function ofAlgorithm(a: Raw, n: number): Raw {
	const z = last(a);
	for (const x of [...z.dnskey, ...z.ds, ...z.signatures])
		x.algorithm = n;
	return a;
}

test("algorithms have the names that the audit gives them", () => {
	const asides = (a: Raw) => [...new Set(lastRow(drawn(a)).boxes
	    .map((b) => b.aside).filter((s) => s !== ""))];
	/* An audit from before korimako gave them. */
	assert.deepEqual(asides(raw("onekey")), ["ECDSAP256SHA256"]);
	assert.deepEqual(asides(ofAlgorithm(raw("onekey"), 19)),
	    ["MTLMLDSA44"]);
	assert.deepEqual(asides(ofAlgorithm(raw("onekey"), 77)),
	    ["algorithm 77"]);
	const a = raw("postquantum");
	a.policy.algorithms["18"].name = "SOMETHING";
	assert.deepEqual(asides(a), ["SOMETHING"]);
	/* The audit says that the registry had none, so nor do we. */
	a.policy.algorithms["18"].name = null;
	assert.deepEqual(asides(a), ["algorithm 18"]);
	a.policy.algorithms["18"].name = "Reserved";
	assert.deepEqual(asides(a), ["algorithm 18"]);
});

test("what the registry advises against is said, and breaks nothing", () => {
	const a = raw("postquantum"), { algorithms, digests } = a.policy;
	const cautions = () => lastRow(drawn(a)).cautions;
	assert.deepEqual(cautions(), []);
	Object.assign(algorithms["18"], { signing: "MUST NOT" });
	assert.deepEqual(cautions(), ["Has keys for algorithm 18 (MLDSA44): " +
	    "MUST NOT for signing zones, says IANA's registry."]);
	assert.equal(drawn(a).look, "chain");
	assert.match(text(drawn(a)), /\n  Has keys for algorithm 18 /);
	Object.assign(algorithms["18"], { signing: "NOT RECOMMENDED",
	    validation: "MUST NOT" });
	assert.match(cautions()[0], /: NOT RECOMMENDED for signing zones and MUST NOT for validation, says/);
	Object.assign(algorithms["18"], { signing: null, validation: null });
	assert.deepEqual(cautions(), ["Has keys for algorithm 18 (MLDSA44), " +
	    "which IANA's registry does not give for signing zones."]);
	algorithms["18"].name = null;
	assert.deepEqual(cautions(), ["Has keys for algorithm 18, which is " +
	    "not in IANA's registry."]);
	Object.assign(algorithms["18"], { name: "MLDSA44", signing: "MAY",
	    validation: "MAY" });
	digests["2"].delegation = "MUST NOT";
	assert.deepEqual(cautions(), ["Has a DS with digest type 2 (SHA-256): " +
	    "MUST NOT for DS records, says IANA's registry."]);
	/* RECOMMENDED to validate, and not to sign with, as RSASHA1 is. */
	digests["2"].delegation = "MAY";
	last(a).ds.push({ ...last(a).ds[0], algorithm: 5 });
	algorithms["5"] = { name: "RSASHA1", signing: "MUST NOT",
	    validation: "RECOMMENDED" };
	assert.deepEqual(cautions(), ["Has a DS for algorithm 5 (RSASHA1): " +
	    "MUST NOT for signing zones, says IANA's registry."]);
});

test("a post-quantum zone below others that are not is remarked on", () => {
	const said = (a: Raw) => drawn(a).rows.map((r) => r.remarks.filter((s) =>
	    /post-quantum/.test(s)).length);
	/* Once, at the highest. */
	const a = raw("postquantum");
	assert.deepEqual(said(a), [0, 0, 0, 1, 0]);
	/* Not of one that is broken there, which has worse to hear. */
	a.zones[3].validation = "bogus";
	assert.deepEqual(said(a), [0, 0, 0, 0, 0]);
	/* Nor if the root zone is signed so too, or nothing is. */
	const all = raw("postquantum");
	for (const s of all.zones[0].signatures)
		s.algorithm = 18;
	for (const k of all.zones[0].dnskey)
		k.algorithm = 18;
	assert.deepEqual(said(all), [0, 0, 0, 0, 0]);
	assert.deepEqual(said(raw("secure")), [0, 0, 0]);
	const two = raw("onekey");
	assert.match(lastRow(drawn(ofAlgorithm(two, 19))).remarks[0],
	    /^Signed with a post-quantum algorithm \(MTLMLDSA44\), but the root zone/);
});

test("a DS that no validator can use leaves a zone unsigned", () => {
	const a = ofAlgorithm(raw("onekey"), 2), z = last(a);
	a.summary.validation = z.validation = "insecure";
	a.policy.algorithms = { "2": { name: "DH", signing: null,
	    validation: null } };
	const c = drawn(a);
	assert.equal(c.look, "idle");
	assert.match(c.title, /is not protected by DNSSEC$/);
	assert.equal(c.detail, `${z.parent} holds a DS for ${z.zone}, but not ` +
	    `one that validators can use (DH). Resolvers should then treat ` +
	    `${z.zone} as unsigned. Some do, and some refuse the answer.`);
});

test("what no validator can use is the digest type, if it is that", () => {
	const a = raw("onekey"), z = last(a);
	a.summary.validation = z.validation = "insecure";
	z.ds = [{ ...z.ds[0], digest_type: 3 }];
	a.policy.algorithms = { "13": { name: "ECDSAP256SHA256",
	    signing: "RECOMMENDED", validation: "RECOMMENDED" } };
	a.policy.digests = { "3": { name: "GOST R 34.11-94",
	    delegation: "MUST NOT", validation: "MUST NOT" } };
	assert.match(drawn(a).detail,
	    /not one that validators can use \(GOST R 34\.11-94\)\./);
	/* One that has no name, beside an algorithm that is no use either. */
	z.ds.push({ ...z.ds[0], algorithm: 2, digest_type: 13 });
	a.policy.algorithms["2"] = { name: "DH", signing: null,
	    validation: null };
	a.policy.digests["13"] = { name: null, delegation: null,
	    validation: null };
	assert.match(drawn(a).detail,
	    /can use \(DH, GOST R 34\.11-94 and digest type 13\)\./);
	/* Audits from before the registry's levels were in them. */
	delete a.policy.algorithms;
	delete a.policy.digests;
	assert.match(drawn(a).detail,
	    /can use \(algorithm 2 and ECDSAP256SHA256\)\./);
});

test("the title leaves off the last dot, unless that is the name", () => {
	const a = raw("secure");
	a.query.name = ".";
	assert.equal(drawn(a).title, ". A validates");
	a.query.name = "a\\.";
	assert.equal(drawn(a).title, "a\\. A validates");
});

test("a revoked key is in no one's way", () => {
	const a = raw("rollover");
	last(a).dnskey.find((k: Raw) => k.key_tag === 1253).flags |= 0x80;
	const b = box(lastRow(drawn(a)), 1, "1253");
	assert.deepEqual([b.sub, b.look], ["revoked", "idle"]);
});

test("more keys than there is room for are counted", () => {
	const a = raw("rollover");
	const k = last(a).dnskey.find((x: Raw) => x.key_tag === 8460);
	const s = last(a).signatures.find((x: Raw) => x.key_tag === 43220);
	for (let i = 0; i < 20; i++) {
		last(a).dnskey.push({ ...k, key_tag: 100 + i });
		last(a).signatures.push({ ...s, key_tag: 100 + i });
	}
	const r = lastRow(drawn(a));
	assert.equal(r.boxes.filter((b) => b.column === 2).length, MAX_LINES);
	assert.deepEqual(r.remarks, ["16 more are not drawn."]);
	assert.ok(r.links.every((l) => r.boxes.includes(l.from) &&
	    r.boxes.includes(l.to)));
});

test("time left is told only when it is short", () => {
	const note = (left: number) => {
		const a = raw("secure");
		const now = Date.parse(a.vantage.started);
		for (const s of last(a).signatures) {
			s.inception = new Date(now - 20 * 86400e3).toISOString();
			s.expiration = new Date(now + left).toISOString();
		}
		return box(lastRow(drawn(a)), 1, "62949").note;
	};
	assert.equal(note(4 * 86400e3), "");
	assert.equal(note(3.5 * 86400e3), "3 days left");
	assert.equal(note(9.5 * 3600e3), "9 hours left");
	assert.equal(note(1.5 * 3600e3), "1 hour left");
	assert.equal(note(60e3), "expires within the hour");
	assert.equal(note(-3 * 3600e3), "expires within the hour");
});

test("a date has its year only when it is another year", () => {
	const t = Date.UTC(2026, 6, 2, 23, 59);
	assert.equal(date(t, Date.UTC(2026, 11, 30)), "2 July");
	assert.equal(date(t, Date.UTC(2027, 0, 1)), "2 July 2026");
});

test("key tags agree with korimako's", () => {
	for (const name of NAMES) {
		const a = raw(name);
		for (const z of a.zones) {
			const q = a.queries.find((x: Raw) => x.zone === z.zone &&
			    x.qtype === "DNSKEY");
			if (q === undefined)
				continue;
			const got = a.responses[q.response].answer.map(keyTag)
			    .filter((t: number | null) => t !== null);
			const want = z.dnskey.map((k: Raw) => k.key_tag);
			assert.deepEqual(got.sort(), want.sort(),
			    `${name} ${z.zone}`);
		}
	}
	assert.equal(keyTag("a. 1 IN DNSKEY 257 3 13 !!!"), null);
	assert.equal(keyTag("a. 1 IN A 192.0.2.1"), null);
	assert.notEqual(keyTag("a. 1 IN DNSKEY 257 3 13 AAAA"), null);
	for (const s of ["x 3 13", "257x 3 13", "65536 3 13", "257 256 13",
	    "257 3 -1", "257 3 256"])
		assert.equal(keyTag(`a. 1 IN DNSKEY ${s} AAAA`), null, s);
});

/* An audit that asked for a zone's own keys. */
function forKeys(name: string) {
	const a = raw(name), z = last(a);
	a.query = { name: z.zone, type: "DNSKEY" };
	return a;
}

test("the keys as the answer are signed by the key-signing key", () => {
	const a = forKeys("secure");
	const n = last(a).dnskey.length;
	const c = drawn(a), r = lastRow(c);
	const item = box(r, 3, `${n} DNSKEY records`);
	assert.equal(item.look, "chain");
	assert.equal(item.sub, "signature good");
	const from = r.links.filter((l) => l.to === item).map((l) => l.from);
	assert.ok(from.length > 0);
	assert.ok(from.every((b) => b.column === 1));
	/* Its line goes over the zone-signing keys, not through them. */
	const line = /<path d="M654 (\d+)H675\.5V(\d+)H954\.5V\d+H976" class="link chain"/
	    .exec(draw(c));
	assert.ok(line !== null && Number(line[2]) < Number(line[1]) - 26);
});

test("a level against validation is said of what is not for signing", () => {
	const a = raw("onekey");
	a.policy.algorithms = { "13": { name: "ODD", signing: null,
	    validation: "MUST NOT" } };
	assert.match(lastRow(drawn(a)).cautions.join(),
	    /\(ODD\), which IANA's registry does not give for signing zones: MUST NOT for validation\./);
});
