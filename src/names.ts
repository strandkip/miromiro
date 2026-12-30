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
 * The names that people type, and the addresses of the pages about them.
 *
 * A name is kept in lower case without its last dot, and the root zone
 * is ".". In an address the root zone is "@", since a path cannot be ".",
 * and no name accepted here can be "@".
 */

export class NameError extends Error {}

const LABEL = /^[a-z0-9_-]{1,63}$/;

/* The name in what someone typed or pasted, or a NameError. */
export function readName(typed: string): string {
	let s = typed.trim();
	/* A web address: the host in it. */
	const web = /^https?:\/\/(?:[^/?#@]*@)?([^/?#:]+)/i.exec(s);
	if (web !== null)
		s = web[1];
	/* A host and its port. An IPv6 address has more colons. */
	s = s.replace(/^([^:]+):\d{1,5}$/, "$1");
	if (s === "")
		throw new NameError("Type a name to check, such as example.org.");
	if (s === ".")
		return s;
	if (/^\d+(\.\d+){3}$/.test(s) || s.includes(":"))
		throw new NameError("That looks like an address. This site " +
		    "checks names, such as example.org.");
	if (/[^\x00-\x7f]/.test(s))
		s = ascii(s);
	s = s.toLowerCase().replace(/\.$/, "");
	const labels = s.split(".");
	if (labels.includes(""))
		throw new NameError("That name has an empty part: two dots " +
		    "together, or one at the beginning.");
	if (labels.some((l) => /^[a-z0-9_-]{64,}$/.test(l)) || s.length > 253)
		throw new NameError("That is longer than a name in the DNS can " +
		    "be: 63 characters between dots, and 253 in all.");
	if (!labels.every((l) => LABEL.test(l)))
		throw new NameError("This site checks names made of letters, " +
		    "digits, hyphens and underscores.");
	return s;
}

/* An internationalised name, as it is in the DNS (UTS #46). */
function ascii(s: string): string {
	/* Nothing that means something else in a URL. */
	if (!/[\x00-\x20/?#@%\\[\]<>^|]/.test(s))
		try {
			return new URL(`http://${s}`).hostname;
		} catch {
			/* Refused below. */
		}
	throw new NameError("That cannot be made into a name in the DNS.");
}

/* The type asked for when none is said, which an address leaves out. */
export const PLAIN = "A";

/*
 * A type as it is written: a mnemonic, or TYPE65 for one without. Which
 * there are is korimako's to say. None can be taken for a time, which
 * begins with a digit, or for "history", which is in lower case.
 */
const TYPE = /^[A-Z][A-Z0-9-]{0,15}$/;

export function isType(s: string): boolean {
	return TYPE.test(s);
}

/* The type in what someone typed, or a NameError. */
export function readType(typed: string): string {
	const s = typed.trim().toUpperCase();
	if (s === "")
		return PLAIN;
	if (!isType(s))
		throw new NameError("That is not a type of record. Types are " +
		    "written like MX, or TYPE65 for one without a name.");
	if (s === "RRSIG" || s === "TYPE46")
		throw new NameError("An RRSIG is a signature, and nothing signs " +
		    "it. Check the type that it covers.");
	return s;
}

/* The place of a name, or of one type at it, in an address; and back. */
export function pathOf(name: string, type = PLAIN): string {
	return (name === "." ? "/@" : `/${name}`) +
	    (type === PLAIN ? "" : `/${type}`);
}

export function fromPath(part: string): string {
	return part === "@" ? "." : readName(part);
}

/* A time in an address: 20261230T155512Z. In seconds. */
export function stamp(time: number): string {
	return new Date(time * 1000).toISOString().replace(/\.\d+Z$/, "Z")
	    .replace(/[-:]/g, "");
}

export function readStamp(s: string): number | null {
	const m = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/.exec(s);
	if (m === null)
		return null;
	const t = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) / 1000;
	/* Not 31 February, which would be another day. */
	return stamp(t) === s ? t : null;
}
