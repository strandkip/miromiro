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
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { draw, esc, fit, foldAddress, measure, wrap } from "../src/draw.ts";
import { text } from "../src/text.ts";
import { NAMES, drawn, last, raw } from "./helpers.ts";
import { wellFormed } from "./xml.ts";

/* public/example.svg is the README's, and the drawing to look at. */
test("the drawing in the README is the drawing we make", () => {
	assert.equal(draw(drawn(raw("broken"))), readFileSync(
	    new URL("../public/example.svg", import.meta.url), "utf8"));
});

for (const name of NAMES)
	test(`the drawing of ${name} is XML, and its words fit`, () => {
		const svg = draw(drawn(raw(name)));
		wellFormed(svg);
		assert.doesNotMatch(svg, /<script|<foreignObject|\son|href/);
		assert.doesNotMatch(svg, /undefined|NaN|null/);
		const w = Number(/width="(\d+)"/.exec(svg)?.[1]);
		const h = Number(/height="(\d+)"/.exec(svg)?.[1]);
		for (const m of svg.matchAll(/<text x="(\d+)" y="(\d+)" class="(\w+)[^>]*>([^<]*)</g)) {
			const size = { t: 21, k: 17 }[m[3]] ?? 13;
			assert.ok(Number(m[2]) < h, m[4]);
			if (!m[0].includes("anchor"))
				assert.ok(Number(m[1]) + measure(m[4], size) < w,
				    m[4]);
		}
		/* A key's tag is what people look for: never cut one short. */
		for (const k of raw(name).zones.flatMap((z: { dnskey:
		    { key_tag: number }[] }) => z.dnskey))
			assert.ok(svg.includes(`>${k.key_tag}</text>`),
			    `${k.key_tag}`);
	});

test("what is broken has a cross, and what is not has none", () => {
	const crosses = (name: string) => draw(drawn(raw(name)))
	    .split('class="cross"').length - 1;
	assert.equal(crosses("broken"), 2);
	assert.equal(crosses("secure"), 0);
	assert.equal(crosses("unsigned"), 0);
});

test("a caution is under its zone, and a long line is folded", () => {
	const a = raw("postquantum");
	a.policy.digests["2"].delegation = "MUST NOT";
	const svg = draw(drawn(a));
	assert.match(svg, /class="s caution"[^>]*>Has a DS with digest type 2/);
	/* All of the remark is there, on two lines. */
	assert.match(svg, />Signed with a post-quantum [^<]*</);
	assert.match(svg, />could still forge this chain\.</);
	assert.doesNotMatch(svg, />Signed with [^<]*\u2026/);
});

test("addresses that did not answer are named beside their zone", () => {
	const svg = draw(drawn(raw("wrecked")));
	assert.match(svg, />a\.ns\.nic\.cz\.<.*\n.*>2001:678:f::1</);
	assert.match(svg, /<title>a\.ns\.nic\.cz\. 2001:678:f::1: did not answer</);
	/* Every dot says whose it is, and only the odd ones are written out. */
	assert.match(svg, /<title>[^<]*194\.0\.12\.1: answered</);
	assert.doesNotMatch(svg, />194\.0\.12\.1</);
	/* Three are named, and the rest counted. */
	const four = draw(drawn(raw("rollover")));
	assert.equal(four.match(/class="a">[ef]\.root-servers/g)?.length, 3);
	assert.match(four, />and 1 more</);
	/* With somewhere to go, the words lead there, zone by zone. */
	const linked = draw(drawn(raw("wrecked")), false, "/cz/x");
	wellFormed(linked);
	assert.deepEqual([...linked.matchAll(/href="([^"]*)"/g)].map((m) =>
	    m[1]), ["/cz/x#zone-1", "/cz/x#zone-2", "/cz/x#zone-3"]);
});

test("a long address goes on two lines, and is not cut short", () => {
	const long = "2001:db8:1111:2222:3333:4444:5555:6666";
	const two = foldAddress(long, 12, 165);
	assert.equal(two.length, 2);
	assert.equal(two.join(""), long);
	assert.ok(two.every((s) => measure(s, 12) <= 165));
	assert.deepEqual(foldAddress("192.0.2.1", 12, 165), ["192.0.2.1"]);
	const junk = foldAddress("x".repeat(99), 12, 165);
	assert.equal(junk.length, 1);
	assert.ok(measure(junk[0], 12) <= 165);
});

test("the legend explains only what is drawn", () => {
	assert.match(draw(drawn(raw("broken"))), />broken link</);
	assert.match(draw(drawn(raw("broken"))), />outside that chain/);
	assert.doesNotMatch(draw(drawn(raw("secure"))), />broken link</);
	assert.doesNotMatch(draw(drawn(raw("secure"))), />outside that chain/);
});

test("what a stranger's zone says cannot get out of the text", () => {
	const nasty = `</text><script>alert("1")</script>&'\x00\x1b[31m.`;
	const a = JSON.parse(JSON.stringify(raw("broken"))
	    .replaceAll("dnssec-failed.org.", JSON.stringify(nasty)
	    .slice(1, -1)).replaceAll("96.99.227.255", "<b>&amp;"));
	last(a).servers[0].name = nasty;
	a.findings.forEach((f: { message: string }) => { f.message = nasty; });
	const svg = draw(drawn(a));
	wellFormed(svg);
	assert.doesNotMatch(svg, /<script|<b>/);
	assert.doesNotMatch(svg, /[\x00-\x08\x0b\x0c\x0e-\x1f]/);
	assert.doesNotMatch(text(drawn(a)), /[\x00-\x09\x0b-\x1f\x7f-\x9f]/);
});

test("esc", () => {
	assert.equal(esc(`<a b="c">&'`), "&lt;a b=&quot;c&quot;&gt;&amp;&#39;");
	assert.equal(esc("a\x00b\ufffe\ud800"), "a\ufffdb\ufffd\ufffd");
	assert.equal(esc("whēkau 🐦"), "whēkau 🐦");
});

test("fit keeps both ends", () => {
	assert.equal(fit("short", 17, 100), "short");
	const s = fit("a-very-long-label-indeed.example.", 17, 120);
	assert.match(s, /^a-ver.*….*ple\.$/);
	assert.ok(measure(s, 17) <= 120);
	assert.equal(fit("abcdef", 17, 1), "…");
	assert.doesNotMatch(fit("🐦".repeat(50), 17, 120),
	    /[\ud800-\udbff](?![\udc00-\udfff])/);
});

test("wrap breaks at dots, but not at escaped ones", () => {
	assert.deepEqual(wrap("org.", 17, 165), ["org."]);
	assert.deepEqual(wrap("extended.dns-errors.com.", 17, 165),
	    ["extended.", "dns-errors.com."]);
	const long = "bartholomew\\.featherstone.";
	assert.deepEqual(wrap(`${long}example.`, 17, 165),
	    [fit(long, 17, 165), "example."]);
	const many = wrap("a.".repeat(120), 17, 165);
	assert.equal(many.length, 3);
	assert.ok(many.every((l) => measure(l, 17) <= 165));
});

test("without its heading, nothing is cut off at the top", () => {
	const svg = draw(drawn(raw("secure")), false);
	const ys = [...svg.matchAll(/<text x="[\d.]+" y="(-?[\d.]+)"/g)]
	    .map((m) => Number(m[1]));
	assert.ok(Math.min(...ys) >= 13 && Math.min(...ys) < 40);
	assert.doesNotMatch(svg, /class="t"/);
});
