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
 * Whether s is well-formed XML, of the plain kind that we write: tags that
 * match, attributes in double quotes and once each, and no stray < or &.
 */
export function wellFormed(s: string): void {
	const open: string[] = [];
	const tag = /<(\/?)([A-Za-z]+)((?:\s+[\w:-]+="[^"<]*")*)\s*(\/?)>/y;
	const chars = /(?:[^<&]|&(?:amp|lt|gt|quot|#39);)+/y;
	let at = 0;
	while (at < s.length) {
		tag.lastIndex = chars.lastIndex = at;
		const t = tag.exec(s), c = t === null ? chars.exec(s) : null;
		if (t !== null) {
			const names = [...t[3].matchAll(/([\w:-]+)="/g)]
			    .map((m) => m[1]);
			if (new Set(names).size !== names.length)
				throw new Error(`an attribute twice: ${t[0]}`);
			if (/&(?!(?:amp|lt|gt|quot|#39);)/.test(t[3]))
				throw new Error(`a stray &: ${t[0]}`);
			if (t[1] !== "" && open.pop() !== t[2])
				throw new Error(`${t[0]} closes nothing`);
			if (t[1] === "" && t[4] === "")
				open.push(t[2]);
			at = tag.lastIndex;
		} else if (c !== null)
			at = chars.lastIndex;
		else
			throw new Error(`not XML: ${s.slice(at, at + 60)}`);
	}
	if (open.length > 0)
		throw new Error(`never closed: ${open.join(", ")}`);
}
