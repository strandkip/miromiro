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
 * node --experimental-strip-types tools/draw.ts [-t] AUDIT.json
 *
 * Draws a stored audit, as SVG or, with -t, as text.
 */

import { readFileSync } from "node:fs";
import { readAudit } from "../src/audit.ts";
import { chain } from "../src/chain.ts";
import { draw } from "../src/draw.ts";
import { text } from "../src/text.ts";

const args = process.argv.slice(2);
const words = args[0] === "-t";
const file = args[words ? 1 : 0];
if (file === undefined) {
	console.error("usage: tools/draw.ts [-t] AUDIT.json");
	process.exit(2);
}
const c = chain(readAudit(JSON.parse(readFileSync(file, "utf8"))));
process.stdout.write(words ? text(c) : draw(c));
