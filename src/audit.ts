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
 * korimako's dns_audit, as JSON with its evidence: the parts of it that
 * are drawn, and reading them. An audit holds what strangers' name
 * servers said, and may have been stored by an older version, so what is
 * read is checked, and anything else is an AuditError.
 */

export type State = "secure" | "insecure" | "bogus" | "indeterminate";

export type SigResult = "valid" | "invalid" | "expired" | "not-yet-valid" |
    "no-key" | "unsupported" | "not-checked";

export interface DS {
	tag: number;
	algorithm: number;
	digest: number;
}

export interface Key {
	tag: number;
	algorithm: number;
	flags: number;
}

export interface Sig {
	owner: string;
	type: string;
	tag: number;
	algorithm: number;
	expiration: number;	/* milliseconds since the epoch */
	inception: number;
	result: SigResult;
}

export interface Address {
	server: string;
	address: string;
	reach: string;
}

export interface Zone {
	name: string;
	parent: string | null;
	state: State;
	sampled: boolean;
	viaResolver: boolean;
	addresses: Address[];
	ds: DS[];
	keys: Key[];
	sigs: Sig[];
}

/* A query whose response is held. */
export interface Query {
	zone: string;
	role: string;
	server: string;
	address: string;
	name: string;
	type: string;
	rcode: string;
	answer: string[];
}

export interface Proof {
	zone: string;
	name: string;
	claim: string;
	method: string;
	holds: boolean;
	optOut: boolean;
}

export interface Finding {
	code: string;
	severity: string;
	zone: string;
	message: string;
}

/*
 * What IANA's registry said of an algorithm or a digest type on the day;
 * null for what it did not say.
 */
export interface Entry {
	name: string | null;
	/* For an algorithm, signing; for a digest type, delegation. */
	use: string | null;
	validation: string | null;
}

export interface Audit {
	name: string;
	type: string;
	time: number;		/* when it began, as Sig's times */
	anchors: number[];	/* the root zone's trust anchors, by key tag */
	/* Empty in audits before 31 December 2026, which do not have them. */
	algorithms: Map<number, Entry>;
	digests: Map<number, Entry>;
	state: State;
	findings: Finding[];
	proofs: Proof[];
	zones: Zone[];
	queries: Query[];
}

export class AuditError extends Error {}

type Obj = Record<string, unknown>;

const STATES: readonly string[] = ["secure", "insecure", "bogus",
    "indeterminate"];
const RESULTS: readonly string[] = ["valid", "invalid", "expired",
    "not-yet-valid", "no-key", "unsupported", "not-checked"];

function obj(x: unknown, what: string): Obj {
	if (typeof x !== "object" || x === null || Array.isArray(x))
		throw new AuditError(`${what} is not an object`);
	return x as Obj;
}

function str(o: Obj, k: string): string {
	const x = o[k];
	if (typeof x !== "string")
		throw new AuditError(`${k} is not a string`);
	return x;
}

function num(o: Obj, k: string): number {
	const x = o[k];
	if (typeof x !== "number" || !Number.isInteger(x) || x < 0 || x > 65535)
		throw new AuditError(`${k} is not a number from 0 to 65535`);
	return x;
}

function time(o: Obj, k: string): number {
	const s = str(o, k);
	const x = Date.parse(s);
	/* As korimako writes them: Date.parse also takes "2026" and more. */
	if (Number.isNaN(x) ||
	    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(s))
		throw new AuditError(`${k} is not a time`);
	return x;
}

/* The objects in o's array k; none, if it may be missing and is. */
function list(o: Obj, k: string, optional = false): Obj[] {
	const x = o[k];
	if (x === undefined && optional)
		return [];
	if (!Array.isArray(x))
		throw new AuditError(`${k} is not a list`);
	return x.map((y) => obj(y, `an entry of ${k}`));
}

function state(o: Obj, k: string): State {
	const x = str(o, k);
	if (!STATES.includes(x))
		throw new AuditError(`${k} is not a validation state`);
	return x as State;
}

function readSig(o: Obj): Sig {
	const result = str(o, "result");
	if (!RESULTS.includes(result))
		throw new AuditError("result is not what became of a signature");
	return { owner: str(o, "owner"), type: str(o, "type"),
	    tag: num(o, "key_tag"), algorithm: num(o, "algorithm"),
	    inception: time(o, "inception"), expiration: time(o, "expiration"),
	    result: result as SigResult };
}

function readZone(o: Obj): Zone {
	return {
		name: str(o, "zone"),
		parent: o.parent === null ? null : str(o, "parent"),
		state: state(o, "validation"),
		sampled: o.mode === "sampled",
		viaResolver: o.via_resolver === true,
		addresses: list(o, "servers").flatMap((s) =>
		    list(s, "addresses").map((a) => ({ server: str(s, "name"),
		    address: str(a, "address"), reach: str(a, "reach") }))),
		ds: list(o, "ds").map((d) => ({ tag: num(d, "key_tag"),
		    algorithm: num(d, "algorithm"),
		    digest: num(d, "digest_type") })),
		keys: list(o, "dnskey").map((k) => ({ tag: num(k, "key_tag"),
		    algorithm: num(k, "algorithm"), flags: num(k, "flags") })),
		sigs: list(o, "signatures").map(readSig),
	};
}

function entries(o: Obj, k: string, use: string): Map<number, Entry> {
	const out = new Map<number, Entry>();
	for (const [n, x] of Object.entries(obj(o[k] ?? {}, k))) {
		if (!/^(0|[1-9]\d{0,2})$/.test(n) || Number(n) > 255)
			throw new AuditError(`${k} has an entry that is no number`);
		const e = obj(x, `an entry of ${k}`);
		const say = (f: string) => e[f] === null ? null : str(e, f);
		out.set(Number(n), { name: say("name"), use: say(use),
		    validation: say("validation") });
	}
	return out;
}

export function readAudit(json: unknown): Audit {
	const o = obj(json, "the audit");
	const query = obj(o.query, "query");
	const policy = obj(o.policy, "policy");
	const anchors = policy.trust_anchors;
	if (!Array.isArray(anchors) || !anchors.every((x) =>
	    Number.isInteger(x)))
		throw new AuditError("trust_anchors is not a list of key tags");
	const responses = obj(o.responses ?? {}, "responses");
	const queries: Query[] = [];
	for (const q of list(o, "queries")) {
		if (typeof q.response !== "string" ||
		    !Object.hasOwn(responses, q.response))
			continue;
		const r = obj(responses[q.response], "a response");
		const answer = r.answer ?? [];
		if (!Array.isArray(answer) || !answer.every((x) =>
		    typeof x === "string"))
			throw new AuditError("answer is not a list of records");
		queries.push({ zone: str(q, "zone"), role: str(q, "role"),
		    server: str(q, "server"), address: str(q, "address"),
		    name: str(q, "qname"), type: str(q, "qtype"),
		    rcode: str(r, "rcode"), answer });
	}
	const zones = list(o, "zones").map(readZone);
	if (zones.length === 0)
		throw new AuditError("the audit has no zones");
	return {
		name: str(query, "name"),
		type: str(query, "type"),
		time: time(obj(o.vantage, "vantage"), "started"),
		anchors,
		algorithms: entries(policy, "algorithms", "signing"),
		digests: entries(policy, "digests", "delegation"),
		state: state(obj(o.summary, "summary"), "validation"),
		findings: list(o, "findings").map((f) => ({ code: str(f, "code"),
		    severity: str(f, "severity"), zone: str(f, "zone"),
		    message: str(f, "message") })),
		proofs: list(o, "proofs", true).map((p) => ({
		    zone: str(p, "zone"), name: str(p, "qname"),
		    claim: str(p, "claim"), method: str(p, "method"),
		    holds: str(p, "result").startsWith("holds"),
		    optOut: str(p, "result").endsWith("opt-out") })),
		zones,
		queries,
	};
}
