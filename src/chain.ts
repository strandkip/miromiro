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
 * What is drawn: an audit as rows of boxes and the links between them,
 * one row for each zone from the root zone down, and a sentence saying
 * where the chain of trust breaks, if it does. draw.ts makes the
 * drawing of it, and text.ts the words.
 */

import type { Audit, DS, Entry, Key, Query, Sig, SigResult, Zone } from
    "./audit.ts";

/*
 * How a box or a link looks. "chain" is unbroken from the trust anchor;
 * "cut" is sound in itself, but nothing vouches for it; "fault" is where
 * something is wrong; "idle" is published and not in use.
 */
export type Look = "chain" | "cut" | "fault" | "idle";

/* 0 vouchers, 1 key-signing keys, 2 zone-signing keys, 3 what is signed */
export type Column = 0 | 1 | 2 | 3;

export interface Box {
	column: Column;
	wide: boolean;		/* across both columns of keys */
	line: number;		/* its place in the column, from the top */
	label: string;
	aside: string;		/* small, beside the label */
	sub: string;
	note: string;		/* small, below the box */
	look: Look;
	absent: boolean;	/* what should be here and is not */
}

export interface Link {
	from: Box;
	to: Box;
	look: "chain" | "cut" | "fault";
}

/* A name server's address, and what became of asking it. */
export interface Place {
	server: string;
	address: string;
	kind: Group["kind"] | "unasked";
	said: string;
}

/* Addresses that said the same thing. */
export interface Group {
	at: Place[];		/* none, for a zone read through a resolver */
	kind: "same" | "other" | "silent" | "unreachable";
	text: string;
}

export interface Row {
	zone: string;
	name: string;
	state: string;
	look: Look;
	groups: Group[];
	places: Place[];	/* every address, those not asked included */
	cautions: string[];	/* what the registry advises against */
	remarks: string[];
	boxes: Box[];
	links: Link[];
}

/* The link from one row's last column to the next row's first. */
export interface Descent {
	from: Box;
	to: Box[];
	look: "chain" | "cut" | "fault";
}

export interface Chain {
	title: string;
	detail: string;
	look: Look;
	time: number;
	rows: Row[];
	descents: (Descent | null)[];	/* one fewer than the rows */
}

/* What korimako says became of asking an address. */
const REACHED = new Map<string, Pick<Place, "kind" | "said">>([
    ["tcp", { kind: "same", said: "answered" }],
    ["no-response", { kind: "silent", said: "did not answer" }],
    ["unreachable-from-vantage", { kind: "unreachable",
	said: "out of our reach" }],
    ["not-asked", { kind: "unasked", said: "not asked" }]]);

/* More boxes than this in a column are counted, not drawn. */
export const MAX_LINES = 6;

const MONTHS = ["January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"];

const HOUR = 3600 * 1000, DAY = 24 * HOUR;

/*
 * IANA's mnemonics on 3 December 2026, for the audits kept before korimako
 * gave the registry's own with each. No newer audit needs them, so there is
 * nothing here to keep up to date.
 */
const EARLIER = new Map([[5, "RSASHA1"], [7, "RSASHA1-NSEC3-SHA1"],
    [8, "RSASHA256"], [10, "RSASHA512"], [13, "ECDSAP256SHA256"],
    [14, "ECDSAP384SHA384"], [15, "ED25519"], [16, "ED448"],
    [18, "MLDSA44"], [19, "MTLMLDSA44"]]);

/*
 * The algorithms whose signatures a quantum computer is not expected to be
 * able to forge. The registry does not say which they are.
 */
const POST_QUANTUM = [18, 19];

function algorithm(a: Audit, n: number): string {
	const e = a.algorithms.get(n);
	const name = e === undefined ? EARLIER.get(n) : e.name;
	return name === undefined || name === null || name === "Reserved" ?
	    `algorithm ${n}` : name;
}

export function zoneName(name: string): string {
	return name === "." ? "the root zone" : name;
}

/* A date, with its year if that is not the audit's. */
export function date(t: number, now: number): string {
	const d = new Date(t);
	const year = d.getUTCFullYear() === new Date(now).getUTCFullYear() ?
	    "" : ` ${d.getUTCFullYear()}`;
	return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}${year}`;
}

export function dateTime(t: number): string {
	return `${date(t, 0)}, ${new Date(t).toISOString().slice(11, 16)} UTC`;
}

function same(a: string, b: string): boolean {
	return a.toLowerCase() === b.toLowerCase();
}

function and(xs: (string | number)[]): string {
	return xs.length < 2 ? xs.join("") :
	    `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

/* RFC 4034 appendix B, from a DNSKEY record in presentation format. */
export function keyTag(record: string): number | null {
	const f = record.split(/\s+/);
	const at = f.indexOf("DNSKEY");
	if (at < 0 || f.length < at + 5)
		return null;
	const [flags, protocol, algorithm] = f.slice(at + 1, at + 4)
	    .map((x) => /^\d{1,5}$/.test(x) ? Number(x) : 65536);
	if (flags > 65535 || protocol > 255 || algorithm > 255)
		return null;
	let key: string;
	try {
		key = atob(f.slice(at + 4).join(""));
	} catch {
		return null;
	}
	const b = [flags >> 8, flags & 255, protocol, algorithm,
	    ...Array.from(key, (c) => c.charCodeAt(0))];
	const sum = b.reduce((n, x, i) => n + (i & 1 ? x : x << 8), 0);
	return (sum + (sum >> 16)) & 0xffff;
}

/* A record's type and RDATA, without its owner, TTL and class. */
function body(record: string): string {
	return record.split(/\s+/).slice(3).join(" ");
}

/* What became of a key's signatures over something. */
type Outcome = SigResult | "none";

const ORDER: SigResult[] = ["valid", "unsupported", "not-checked",
    "expired", "not-yet-valid", "invalid", "no-key"];

/* The best of them: one that holds is enough. */
function best(sigs: Sig[]): Sig | null {
	return [...sigs].sort((a, b) => ORDER.indexOf(a.result) -
	    ORDER.indexOf(b.result) || b.expiration - a.expiration)[0] ?? null;
}

function failed(o: Outcome): boolean {
	return o === "expired" || o === "not-yet-valid" || o === "invalid" ||
	    o === "no-key";
}

function what(s: Sig, now: number): string {
	switch (s.result) {
	case "valid":
		return "signature good";
	case "expired":
		return `signature expired ${date(s.expiration, now)}`;
	case "not-yet-valid":
		return `signature starts ${date(s.inception, now)}`;
	case "invalid":
		return "signature does not verify";
	case "no-key":
		return `signed by ${s.tag}, not in the zone`;
	default:
		return "signature not checked";
	}
}

/*
 * How long a signature that holds has left, if that is not long: under
 * four days, or a quarter of its life if that is shorter, as korimako
 * warns.
 */
function timeLeft(sigs: Sig[], now: number): string {
	const short = sigs.filter((s) => s.result === "valid" &&
	    s.expiration - now < Math.min(4 * DAY,
	    (s.expiration - s.inception) / 4));
	if (short.length === 0)
		return "";
	const left = Math.min(...short.map((s) => s.expiration)) - now;
	const n = left < 2 * DAY ? Math.floor(left / HOUR) :
	    Math.floor(left / DAY);
	const unit = left < 2 * DAY ? "hour" : "day";
	return n < 1 ? "expires within the hour" :
	    `${n} ${unit}${n === 1 ? "" : "s"} left`;
}

interface KeyUse {
	key: Key;
	named: boolean;		/* by a DS, or a trust anchor */
	overKeys: Sig | null;	/* its best signature over the DNSKEYs */
	overZone: Sig[];
	box: Box;
}

class RowMaker {
	row: Row;
	z: Zone;
	a: Audit;
	above: boolean;		/* whether what vouches for z holds */
	uses: KeyUse[] = [];
	vouchers: { box: Box; tag: number; algorithm: number | null }[] = [];
	item: Box | null = null;

	constructor(a: Audit, z: Zone, above: boolean) {
		this.a = a;
		this.z = z;
		this.above = above;
		const secure = z.state === "secure";
		this.row = {
			zone: z.name,
			name: z.name === "." ? "root zone" : z.name,
			state: { secure: "secure", insecure: z.keys.length === 0 ?
			    "not signed" : "signed, not vouched for",
			    bogus: "bogus", indeterminate: "cannot be judged" }
			    [z.state],
			look: secure ? "chain" : z.state === "bogus" ? "fault" :
			    "idle",
			...this.servers(),
			cautions: [],
			remarks: [],
			boxes: [],
			links: [],
		};
	}

	add(column: Column, label: string, sub: string, look: Look,
	    more: Partial<Box> = {}): Box {
		const wide = more.wide ?? false;
		const taken = (c: Column) => this.row.boxes.filter((b) =>
		    b.column === c || b.wide && (c === 1 || c === 2));
		const next = (c: Column) => taken(c).reduce((n, b) =>
		    Math.max(n, b.line + 1), 0);
		const line = wide ? Math.max(next(1), next(2)) : next(column);
		const box: Box = { column, label, sub, look, aside: "", note: "",
		    absent: false, ...more, wide, line };
		this.row.boxes.push(box);
		return box;
	}

	link(from: Box, to: Box, look: Link["look"]): void {
		this.row.links.push({ from, to, look });
	}

	/* The DNSKEY records each address gave, or null if it gave none. */
	keysAt(): Map<string, string[]> {
		const out = new Map<string, string[]>();
		for (const q of this.a.queries)
			if (q.zone === this.z.name && q.type === "DNSKEY" &&
			    same(q.name, this.z.name))
				out.set(q.address, q.answer.filter((r) =>
				    r.split(/\s+/)[3] === "DNSKEY"));
		return out;
	}

	/* The addresses, in groups for the drawing and each by itself. */
	servers(): { groups: Group[]; places: Place[] } {
		const z = this.z;
		const places = z.addresses.map(({ server, address, reach }):
		    Place => ({ server, address, ...REACHED.get(reach) ??
		    { kind: "unasked", said: "not known" } }));
		if (z.viaResolver)
			return { places, groups: [{ at: [],
			    kind: "unreachable", text: "read through 1.1.1.1" }] };
		const groups: Group[] = [];
		const group = (at: Place[], kind: Group["kind"], text: string) =>
		    groups.push({ at, kind, text });
		const of = (kind: Place["kind"]) => places.filter((x) =>
		    x.kind === kind);
		const asked = of("same");
		const silent = of("silent"), beyond = of("unreachable");
		const keys = this.keysAt();
		const sets = new Map<string, { at: Place[]; keys: number }>();
		for (const x of asked) {
			const ks = keys.get(x.address);
			if (ks === undefined)
				continue;
			const k = JSON.stringify(ks.map(body).sort());
			const s = sets.get(k) ?? { at: [], keys: ks.length };
			s.at.push(x);
			sets.set(k, s);
		}
		const plural = (n: number, w: string, ws: string) =>
		    `${n} ${n === 1 ? w : ws}`;
		if (sets.size > 1)
			[...sets.values()].sort((a, b) => b.at.length -
			    a.at.length).forEach(({ at, keys: n }, i) => {
				const what = n === 0 ? "no keys" :
				    plural(n, "key", "keys");
				for (const x of at) {
					x.kind = i === 0 ? "same" : "other";
					x.said = `answered, and gives ${what}`;
				}
				group(at, i === 0 ? "same" : "other",
				    `${plural(at.length, "address gives",
				    "addresses give")} ${what}`);
			});
		else if (asked.length > 0)
			group(asked, "same", z.sampled ? plural(asked.length,
			    "address sampled", "addresses sampled") :
			    asked.length === 1 ? "1 address" :
			    `${asked.length} addresses agree`);
		if (silent.length > 0)
			group(silent, "silent", `${silent.length} did not answer`);
		if (beyond.length > 0)
			group(beyond, "unreachable",
			    `${beyond.length} out of our reach`);
		return { groups, places };
	}

	use(k: Key): Omit<KeyUse, "box"> {
		const by = this.z.sigs.filter((s) => s.tag === k.tag &&
		    s.algorithm === k.algorithm);
		/* CDS and CDNSKEY may be signed by either kind of key. */
		return { key: k,
		    named: this.z.name === "." ? this.a.anchors.includes(k.tag) :
		    this.z.ds.some((d) => d.tag === k.tag &&
		    d.algorithm === k.algorithm),
		    overKeys: best(by.filter((s) => s.type === "DNSKEY")),
		    overZone: by.filter((s) => !["DNSKEY", "CDS", "CDNSKEY"]
		    .includes(s.type)) };
	}

	/* What vouches for the zone: trust anchors, or DS records. */
	addVouchers(): void {
		const z = this.z, now = this.a.time;
		const live = (tag: number, algorithm: number | null) =>
		    z.state === "secure" ? z.keys.some((k) => k.tag === tag &&
		    (algorithm === null || k.algorithm === algorithm) &&
		    this.use(k).overKeys?.result === "valid") :
		    z.state !== "insecure" && this.above;
		if (z.name === ".") {
			const order = [...this.a.anchors].sort((x, y) =>
			    Number(live(y, null)) - Number(live(x, null)));
			for (const tag of order)
				this.vouchers.push({ tag, algorithm: null,
				    box: this.add(0, "Trust anchor",
				    `${tag}, from IANA`,
				    live(tag, null) ? "chain" : "idle") });
			return;
		}
		const seen = new Map<string, DS>();
		for (const d of z.ds)
			seen.set(`${d.tag} ${d.algorithm}`, d);
		const list = [...seen.values()].sort((x, y) =>
		    Number(live(y.tag, y.algorithm)) -
		    Number(live(x.tag, x.algorithm)) || x.tag - y.tag);
		const parent = this.a.zones.find((p) => p.name === z.parent);
		const sig = best(parent?.sigs.filter((s) => s.type === "DS" &&
		    same(s.owner, z.name)) ?? []);
		const bad = sig !== null && failed(sig.result);
		for (const d of list)
			this.vouchers.push({ tag: d.tag, algorithm: d.algorithm,
			    box: this.add(0, `DS ${d.tag}`, bad ?
			    what(sig, now) : `in ${zoneName(z.parent ?? ".")}`,
			    bad && this.above ? "fault" :
			    live(d.tag, d.algorithm) ? "chain" :
			    z.state === "secure" ? "idle" : "cut") });
	}

	addKeys(): void {
		const z = this.z, now = this.a.time;
		const secure = z.state === "secure";
		const uses = z.keys.map((k) => this.use(k));
		const has = (tag: number, algorithm: number | null) =>
		    z.keys.some((k) => k.tag === tag && (algorithm === null ||
		    k.algorithm === algorithm));
		const missing = this.vouchers.filter((v) => !has(v.tag,
		    v.algorithm));

		/* In a zone that fails, the missing key goes first. */
		const addMissing = () => {
			for (const v of missing) {
				const box = this.add(1, `${v.tag}`, "not in the zone",
				    secure ? "idle" : "fault", { absent: true });
				if (!secure)
					this.link(v.box, box, "fault");
			}
		};
		if (!secure)
			addMissing();

		const rank = (u: Omit<KeyUse, "box">) =>
		    (u.named ? 0 : 4) + (u.overKeys?.result === "valid" ? 0 :
		    u.overKeys || u.overZone.length > 0 ? 1 : 2);
		uses.sort((x, y) => rank(x) - rank(y) || x.key.tag - y.key.tag);
		const roles = uses.map((u) => {
			const zone = u.overZone.length > 0;
			return { u, column: (zone && !(u.named && u.overKeys) ? 2 :
			    u.overKeys || u.named || (u.key.flags & 1) ? 1 : 2) as
			    Column, wide: zone && u.named && u.overKeys !== null };
		});
		for (const { u, column, wide } of [...roles.filter((r) => r.wide),
		    ...roles.filter((r) => !r.wide)])
			this.uses.push({ ...u, box: this.keyBox(u, column, wide,
			    now) });
		if (secure)
			addMissing();
		this.linkKeys();
		this.countKeys();
	}

	keyBox(u: Omit<KeyUse, "box">, column: Column, wide: boolean,
	    now: number): Box {
		const secure = this.z.state === "secure";
		const top = column === 1 || wide ? u.overKeys : best(u.overZone);
		const signing = u.overKeys !== null || u.overZone.length > 0;
		let sub: string, look: Look;
		if (u.key.flags & 0x80) {
			sub = "revoked";
			look = "idle";
		} else if (!signing) {
			/*
			 * korimako checks no signatures below a missing DS, nor,
			 * in audits before 31 December 2026, those of a zone it
			 * could not judge.
			 */
			sub = this.z.state === "insecure" ||
			    (this.z.state === "indeterminate" &&
			    this.z.sigs.length === 0) ?
			    "published, not checked" : column === 1 && !u.named ?
			    "published, no DS" : "published, not signing";
			look = "idle";
			if (u.named && this.z.state === "bogus" && !this.uses
			    .some((x) => x.named && x.overKeys)) {
				sub = "does not sign the keys";
				look = "fault";
			}
		} else if (top !== null && failed(top.result)) {
			sub = what(top, now);
			look = "fault";
		} else if (top === null || top.result !== "valid") {
			sub = "signature not checked";
			look = "cut";
		} else {
			sub = wide ? "signs the keys and the zone" :
			    column === 1 ? "signs the keys" :
			    u.overKeys ? "signs the zone and keys" :
			    "signs the zone";
			look = secure && (column === 2 || u.named) ? "chain" : "cut";
		}
		return this.add(column, `${u.key.tag}`, sub, look, { wide,
		    aside: algorithm(this.a, u.key.algorithm),
		    note: timeLeft([...(u.overKeys ? [u.overKeys] : []),
		    ...u.overZone], now) });
	}

	linkKeys(): void {
		const secure = this.z.state === "secure";
		for (const v of this.vouchers)
			for (const u of this.uses) {
				if (u.key.tag !== v.tag || (v.algorithm !== null &&
				    v.algorithm !== u.key.algorithm))
					continue;
				const used = u.overKeys !== null || u.box.look ===
				    "fault";
				if (!used)
					continue;
				if (v.box.look === "chain")
					this.link(v.box, u.box, "chain");
				else
					this.link(v.box, u.box, v.box.look === "fault" ?
					    "fault" : "cut");
			}
		for (const k of this.uses) {
			if (k.box.column !== 1 || k.box.wide || k.overKeys === null &&
			    k.box.look !== "fault")
				continue;
			for (const s of this.uses) {
				if (s.box.column !== 2 || s.overZone.length === 0)
					continue;
				const bad = k.overKeys === null ||
				    failed(k.overKeys.result);
				this.link(k.box, s.box, bad ? "fault" :
				    secure && k.box.look === "chain" ? "chain" : "cut");
			}
		}
	}

	/* Keys that only some addresses give, and keys that share a tag. */
	countKeys(): void {
		const at = [...this.keysAt().values()];
		const tags = at.map((rs) => rs.map(keyTag));
		for (const u of this.uses) {
			const n = tags.filter((t) => t.includes(u.key.tag)).length;
			if (n > 0 && n < at.length)
				u.box.note = `at ${n} of ${at.length} addresses`;
		}
		const n = new Map<number, number>();
		for (const k of this.z.keys)
			n.set(k.tag, (n.get(k.tag) ?? 0) + 1);
		for (const [tag, count] of n)
			if (count > 1)
				this.row.remarks.push(`${count} keys share the tag ` +
				    `${tag}, which is allowed, but confuses some ` +
				    `software.`);
	}

	/*
	 * What the registry says against the algorithms and digest types in
	 * use. It is said beside the drawing, not in it, since the chain holds
	 * all the same: a level is advice to signers, and what it does to
	 * validators shows in the zone's state.
	 */
	addCautions(): void {
		const { algorithms, digests } = this.a;
		if (algorithms.size === 0)
			return;
		const against = (l: string | null | undefined) =>
		    l === "MUST NOT" || l === "NOT RECOMMENDED";
		const say = (has: string, what: string, n: number,
		    e: Entry | undefined, use: string) => {
			const it = `${has} ${what} ${n}`;
			if (e === undefined || e.name === null) {
				this.row.cautions.push(`${it}, which is not in IANA's ` +
				    `registry.`);
				return;
			}
			const no = [...(against(e.use) ? [`${e.use} for ${use}`] : []),
			    ...(against(e.validation) ?
			    [`${e.validation} for validation`] : [])];
			if (e.use === null)
				this.row.cautions.push(`${it} (${e.name}), which IANA's ` +
				    `registry does not give for ${use}` +
				    `${no.length > 0 ? `: ${and(no)}` : ""}.`);
			else if (no.length > 0)
				this.row.cautions.push(`${it} (${e.name}): ${and(no)}, ` +
				    `says IANA's registry.`);
		};
		const order = (ns: number[]) => [...new Set(ns)]
		    .sort((x, y) => x - y);
		const keys = this.z.keys.map((k) => k.algorithm);
		for (const n of order([...keys,
		    ...this.z.ds.map((d) => d.algorithm)]))
			say(keys.includes(n) ? "Has keys for" : "Has a DS for",
			    "algorithm", n, algorithms.get(n), "signing zones");
		for (const n of order(this.z.ds.map((d) => d.digest)))
			say("Has a DS with", "digest type", n, digests.get(n),
			    "DS records");
	}

	/* The post-quantum algorithms that sign the zone's keys. */
	postQuantum(): number[] {
		return POST_QUANTUM.filter((n) => this.uses.some((u) =>
		    u.key.algorithm === n && u.overKeys !== null &&
		    !failed(u.overKeys.result)));
	}

	/* Draw the last column's box, and its links from those who sign it. */
	setItem(label: string, sub: string, sigs: Sig[]): void {
		const now = this.a.time;
		const secure = this.z.state === "secure";
		const top = best(sigs);
		const signed = top !== null;
		const bad = signed && failed(top.result);
		const look: Look = bad ? "fault" : !signed ? this.z.state ===
		    "bogus" ? "fault" : "idle" : top.result !== "valid" ? "cut" :
		    secure ? "chain" : "cut";
		this.item = this.add(3, label, signed && (sub === "" || bad) ?
		    what(top, now) : sub || (this.z.keys.length === 0 ?
		    "not signed" : "signature not checked"), look);
		for (const u of this.uses) {
			const s = best(sigs.filter((x) => x.tag === u.key.tag &&
			    x.algorithm === u.key.algorithm));
			if (s !== null)
				this.link(u.box, this.item, failed(s.result) ?
				    "fault" : secure && s.result === "valid" &&
				    u.box.look === "chain" ? "chain" : "cut");
		}
	}

	delegation(c: Zone): void {
		const p = this.a.proofs.find((x) => x.zone === this.z.name &&
		    x.claim === "nods" && same(x.name, c.name));
		if (c.ds.length > 0) {
			const tags = [...new Set(c.ds.map((d) => d.tag))]
			    .sort((x, y) => x - y);
			this.setItem(`DS for ${c.name}`, `names ${tags.length === 1 ?
			    "key" : "keys"} ${and(tags)}`,
			    this.z.sigs.filter((s) => s.type === "DS" &&
			    same(s.owner, c.name)));
		} else if (p !== undefined)
			this.setItem(`No DS for ${c.name}`, p.holds ?
			    `proved by ${p.method}${p.optOut ? ", opt-out" : ""}` :
			    "not proved", p.holds ? this.z.sigs.filter((s) =>
			    s.type === p.method) : []);
		else
			this.setItem(`No DS for ${c.name}`,
			    this.z.state === "secure" ? "no proof seen" : "", []);
	}

	answer(): void {
		const { name, type } = this.a;
		const got = this.a.queries.filter((q) => q.zone === this.z.name &&
		    q.type === type && same(q.name, name) &&
		    (q.rcode === "NOERROR" || q.rcode === "NXDOMAIN"));
		const p = this.a.proofs.find((x) => x.zone === this.z.name &&
		    same(x.name, name) && x.claim !== "nods");
		const records = common(got);
		if (records === null) {
			this.setItem(type, "no answer", []);
			return;
		}
		if (records.length === 0) {
			const none = got.some((q) => q.rcode === "NXDOMAIN");
			this.setItem(none ? "No such name" : `No ${type} record`,
			    p === undefined ? "" : p.holds ? `proved by ${p.method}` :
			    "not proved", p?.holds ? this.z.sigs.filter((s) =>
			    s.type === p.method) : []);
			return;
		}
		const first = body(records[0]);
		const own = first.split(" ")[0];
		if (own === "DNSKEY") {
			/* The keys are in the row already. */
			this.setItem(records.length === 1 ? "The DNSKEY record" :
			    `${records.length} DNSKEY records`, "",
			    this.z.sigs.filter((s) => s.type === own &&
			    same(s.owner, name)));
			return;
		}
		this.setItem(own === "SOA" ? `SOA, serial ${first.split(" ")[3]}` :
		    first, "", this.z.sigs.filter((s) => s.type === own &&
		    same(s.owner, name)));
		if (records.length > 1 && this.item !== null)
			this.item.sub = `and ${records.length - 1} more, ` +
			    this.item.sub;
	}
}

/*
 * The records for the name itself in the commonest answer; null if there
 * was no answer.
 */
function common(got: Query[]): string[] | null {
	const n = new Map<string, { n: number; records: string[] }>();
	for (const q of got) {
		const records = q.answer.filter((r) => same(r.split(/\s+/)[0],
		    q.name) && r.split(/\s+/)[3] !== "RRSIG").sort();
		const k = JSON.stringify(records.map(body));
		const e = n.get(k) ?? { n: 0, records };
		e.n++;
		n.set(k, e);
	}
	return [...n.values()].sort((a, b) => b.n - a.n)[0]?.records ?? null;
}

function sentence(message: string): string {
	return message === "" ? "" : message[0].toUpperCase() +
	    message.slice(1) + (message.endsWith(".") ? "" : ".");
}

/* A zone at the start of a sentence; names keep their own case. */
function start(zone: string): string {
	return zone === "the root zone" ? "The root zone" : zone;
}

/* Why the first zone that is not secure is not, in a sentence or two. */
function reason(a: Audit, z: Zone, uses: KeyUse[]): string {
	const above = zoneName(z.parent ?? ".");
	const found = a.findings.find((f) => f.zone === z.name &&
	    (f.severity === "error" || f.code === "unsupported-by-tool"));
	const told = sentence(found?.message ?? "");
	if (z.state === "insecure" && z.ds.length > 0) {
		/*
		 * RFC 4035 section 5.2: nothing in the DS records is of use to a
		 * validator, so there is no chain to follow. On 30 December 2026
		 * Quad9 did as it says with such names, and 1.1.1.1 and Google
		 * mostly answered SERVFAIL.
		 */
		const useless = (e: Entry | undefined) => e !== undefined &&
		    (e.validation === null || e.validation === "MUST NOT");
		const order = (ns: number[]) => [...new Set(ns)]
		    .sort((x, y) => x - y);
		const algs = order(z.ds.map((d) => d.algorithm));
		const what = [...algs.filter((n) => useless(a.algorithms.get(n)))
		    .map((n) => algorithm(a, n)),
		    ...order(z.ds.map((d) => d.digest)).filter((n) =>
		    useless(a.digests.get(n))).map((n) =>
		    a.digests.get(n)?.name ?? `digest type ${n}`)];
		/* An audit from before 31 December 2026 does not say which. */
		const why = what.length > 0 ? what :
		    algs.map((n) => algorithm(a, n));
		return `${start(above)} holds a DS for ${z.name}, but not one that ` +
		    `validators can use (${and(why)}). Resolvers should ` +
		    `then treat ${z.name} as unsigned. Some do, and some refuse ` +
		    `the answer.`;
	}
	if (z.state === "insecure")
		return `${start(above)} proves that it holds no DS for ${z.name}, so ` +
		    `the chain of trust ends there. That is not a fault: ` +
		    `resolvers accept the answer unchecked.`;
	const unknown = [...new Set(z.sigs.filter((s) => s.result ===
	    "unsupported").map((s) => s.algorithm))].sort((x, y) => x - y);
	if (z.state === "indeterminate" && unknown.length > 0)
		return `${start(z.name)} is signed with ` +
		    `${and(unknown.map((n) => algorithm(a, n)))}, which this site cannot ` +
		    `check, so it can say neither that the chain holds nor that ` +
		    `it is broken. Resolvers that cannot check it either accept ` +
		    `the answer as if it were unsigned.`;
	if (z.state === "indeterminate")
		return told || `What was read is not enough to judge ${z.name}`;
	const refuse = " Validating resolvers will refuse the answer.";
	const tags = [...new Set(z.ds.map((d) => d.tag))].sort((x, y) => x - y);
	if (tags.length === 0)
		return told + refuse;
	const holds = `${start(above)} holds a DS for ${tags.length === 1 ? "key" : "keys"} ${and(tags)}`;
	if (z.keys.length === 0)
		return `${holds}, and ${z.name} publishes no keys at all.` + refuse;
	const named = uses.filter((u) => u.named);
	if (named.length === 0)
		return `${holds}, and ${z.name} publishes no such key.` + refuse;
	const sig = named.map((u) => u.overKeys).find((s) => s !== null &&
	    s !== undefined && failed(s.result));
	if (sig)
		return `Key ${sig.tag} is the one that ${above} vouches for, but ` +
		    `its signature over the keys of ${z.name} ${failure(sig)}.` +
		    refuse;
	if (named.every((u) => u.overKeys === null))
		return `Key ${named[0].key.tag} is the one that ${above} vouches ` +
		    `for, but it does not sign the keys of ${z.name}.` + refuse;
	return told + refuse;
}

function failure(s: Sig): string {
	switch (s.result) {
	case "expired":
		return `expired on ${date(s.expiration, 0)}`;
	case "not-yet-valid":
		return `is not valid until ${date(s.inception, 0)}`;
	default:
		return "does not verify";
	}
}

function verdict(a: Audit, makers: RowMaker[]): Pick<Chain, "title" |
    "detail" | "look"> {
	const q = `${a.name.replace(/(?<=[^\\])\.$/, "")} ${a.type}`;
	const broken = makers.find((m) => m.z.state !== "secure");
	if (a.state === "secure") {
		const none = makers[makers.length - 1].item?.label ?? "";
		const alias = a.type !== "CNAME" && /^CNAME (\S+)/.exec(none);
		return { title: `${q} validates`, look: "chain",
		    detail: /^No /.test(none) ? `The chain of trust is unbroken, ` +
		    `and it proves that there is ${none === "No such name" ?
		    "no such name" : `no ${a.type} record`}.` :
		    "Every link holds, from IANA's trust anchor to the answer." +
		    (alias ? ` The answer is an alias for ${alias[1]}, which ` +
		    `needs a check of its own.` : "") };
	}
	const detail = broken !== undefined ? reason(a, broken.z, broken.uses) :
	    leafReason(a, makers[makers.length - 1]);
	switch (a.state) {
	case "insecure":
		return { title: `${q} is not protected by DNSSEC`, look: "idle", detail };
	case "bogus":
		return { title: `${q} does not validate`, look: "fault", detail };
	default:
		return { title: `${q} could not be checked`, look: "idle",
		    detail };
	}
}

/* Every zone is secure, and the answer is not. */
function leafReason(a: Audit, m: RowMaker): string {
	const own = best(m.z.sigs.filter((s) => same(s.owner, a.name) &&
	    (s.type === a.type || s.type === "CNAME")));
	if (own !== null && failed(own.result))
		return `The keys of ${m.z.name} are sound, but the signature over ` +
		    `${a.name} ${own.type} by key ${own.tag} ${failure(own)}. ` +
		    `Validating resolvers will refuse the answer.`;
	return sentence(a.findings.find((f) => f.zone === m.z.name)
	    ?.message ?? "");
}

/* Leave out what will not fit, and say how much. */
function trim(row: Row): void {
	const keep = (b: Box) => b.line < MAX_LINES;
	const left = row.boxes.filter((b) => !keep(b)).length;
	if (left === 0)
		return;
	row.boxes = row.boxes.filter(keep);
	row.links = row.links.filter((l) => keep(l.from) && keep(l.to));
	row.remarks.push(`${left} more ${left === 1 ? "is" : "are"} not drawn.`);
}

export function chain(a: Audit): Chain {
	const makers: RowMaker[] = [];
	a.zones.forEach((z, i) => {
		const m = new RowMaker(a, z, i === 0 || a.zones[i - 1].state ===
		    "secure");
		makers.push(m);
		m.addVouchers();
		m.addKeys();
		m.addCautions();
		if (i + 1 < a.zones.length)
			m.delegation(a.zones[i + 1]);
		else
			m.answer();
	});
	/*
	 * A post-quantum signature is worth no more than those above it, and
	 * today no zone has one whose parents all do. It is said once, at the
	 * highest zone.
	 */
	const pq = makers.findIndex((m) => m.postQuantum().length > 0);
	if (pq > 0 && makers[pq].z.state !== "bogus") {
		const m = makers[pq];
		const names = m.postQuantum().map((n) => algorithm(a, n));
		m.row.remarks.push(`Signed with ${names.length === 1 ?
		    "a post-quantum algorithm" : "post-quantum algorithms"} ` +
		    `(${and(names)}), but ${and(a.zones.slice(0, pq).map((z) =>
		    zoneName(z.name)))} above it ${pq === 1 ? "is" : "are"} not. ` +
		    `Someone who could forge their signatures could still ` +
		    `forge this chain.`);
	}
	const descents = makers.slice(1).map((m, i): Descent | null => {
		const from = makers[i].item;
		if (from === null || m.vouchers.length === 0)
			return null;
		return { from, to: m.vouchers.map((v) => v.box).filter((b) =>
		    b.line < MAX_LINES), look: from.look === "chain" ? "chain" :
		    from.look === "fault" ? "fault" : "cut" };
	});
	const out = { ...verdict(a, makers), time: a.time,
	    rows: makers.map((m) => m.row), descents };
	for (const r of out.rows)
		trim(r);
	return out;
}
