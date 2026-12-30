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
import { fromPath, NameError, pathOf, readName, readStamp, readType, stamp }
    from "../src/names.ts";

test("names as people type them", () => {
	for (const [typed, name] of [
		["example.org", "example.org"],
		["  Example.ORG. ", "example.org"],
		[".", "."],
		["nz", "nz"],
		["_dmarc.example.org", "_dmarc.example.org"],
		["4.3.2.1.in-addr.arpa", "4.3.2.1.in-addr.arpa"],
		["https://www.example.org/a.b?c#d", "www.example.org"],
		["http://user:pw@example.org:8080", "example.org"],
		["example.org:8080", "example.org"],
		["b\u00fccher.example:8080", "xn--bcher-kva.example"],
		["b\u00fccher.example", "xn--bcher-kva.example"],
		["B\u00dcCHER.example.", "xn--bcher-kva.example"],
		["b\u00fccher\u3002example", "xn--bcher-kva.example"],
		["xn--bcher-kva.example", "xn--bcher-kva.example"],
		[`${"a".repeat(63)}.example`, `${"a".repeat(63)}.example`],
	])
		assert.equal(readName(typed), name, typed);
});

test("what is not a name is refused, and says why", () => {
	const long = Array(4).fill("a".repeat(63)).join(".");
	for (const [typed, why] of [
		["", /Type a name/], ["  ", /Type a name/],
		["192.0.2.1", /looks like an address/],
		["2001:db8::1", /looks like an address/],
		["::1", /looks like an address/], ["a:b", /looks like an address/],
		["192.0.2.1:53", /looks like an address/],
		["a..b", /empty part/], [".a", /empty part/], ["a..", /empty part/],
		[`${"a".repeat(64)}.b`, /longer than/], [long, /longer than/],
		["a b", /made of/], ["a/b", /made of/], ["@", /made of/],
		["<b>", /made of/], ["a\\.b", /made of/], ["*.a", /made of/],
		["\u00fc/..", /cannot be made/], ["\u00fc b", /cannot be made/],
		["\u00fc@b", /cannot be made/], ["\ud800", /cannot be made/],
	] as [string, RegExp][])
		assert.throws(() => readName(typed), (e) =>
		    e instanceof NameError && why.test(e.message), typed);
	/* 253 is the most, without the last dot. */
	assert.equal(readName(long.slice(2)).length, 253);
	assert.throws(() => readName(long.slice(1)), NameError);
});

test("names and times in addresses", () => {
	for (const n of [".", "example.org"])
		assert.equal(fromPath(pathOf(n).slice(1)), n);
	assert.equal(pathOf("."), "/@");
	assert.equal(pathOf(".", "A"), "/@");
	assert.equal(pathOf(".", "NS"), "/@/NS");
	const t = Date.parse("2026-12-30T15:55:12Z") / 1000;
	assert.equal(stamp(t), "20261230T155512Z");
	assert.equal(readStamp("20261230T155512Z"), t);
	for (const s of ["20260231T000000Z", "20261230T245512Z", "2026", "",
	    "20261230T155512", "20261230T155512Zx", "00000000T000000Z"])
		assert.equal(readStamp(s), null, s);
});

test("types as people type them", () => {
	for (const [typed, type] of [["", "A"], [" aaaa ", "AAAA"],
	    ["nsap-ptr", "NSAP-PTR"], ["Type65", "TYPE65"]])
		assert.equal(readType(typed), type);
	/* Nothing that could be a time, or more than one part of a path. */
	for (const typed of ["20261230T155512Z", "1", "-A", "A/B", "A.B", "A B"])
		assert.throws(() => readType(typed), NameError);
	for (const typed of ["rrsig", "TYPE46", "type046"])
		assert.throws(() => readType(typed), /nothing signs it/);
});
