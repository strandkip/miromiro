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
 * One check: asking korimako to audit a type at a name, and keeping what it says.
 */

import { type Audit, AuditError, readAudit } from "./audit.ts";
import { chain } from "./chain.ts";
import { CHECK_MS, CHECKS_PER_DAY, CHECKS_PER_HOUR, FRESH_MS, MAX_AUDIT }
    from "./limits.ts";
import { isType } from "./names.ts";
import { type Check, readCapped, type Store } from "./store.ts";

/* korimako, by a service binding. */
export interface Auditor {
	fetch(req: Request): Promise<Response>;
}

/* Why there is no result, for the person who asked. */
export class CheckError extends Error {
	readonly status: number;
	constructor(status: number, message: string) {
		super(message);
		this.status = status;
	}
}

const BROKEN = "The part of this site that asks the DNS gave no answer " +
    "that could be used. Try again in a minute.";

/*
 * korimako's audit, as JSON. It counts its callers by address, so it is
 * told the visitor's, or it would count all of them as one. A Worker can
 * set that header on a service binding; on a request from outside,
 * Cloudflare sets it, whatever the client sent.
 */
async function audit(name: string, type: string, client: string | null,
    korimako: Auditor): Promise<string> {
	const headers: Record<string, string> = {
		"content-type": "application/json",
		accept: "application/json, text/event-stream",
	};
	if (client !== null)
		headers["cf-connecting-ip"] = client;
	let body: string | null;
	let reply;
	try {
		const res = await korimako.fetch(new Request(
		    "https://korimako.mcp.strandkip.nl/mcp", {
			method: "POST",
			headers,
			body: JSON.stringify({ jsonrpc: "2.0", id: 1,
			    method: "tools/call", params: { name: "dns_audit",
			    arguments: { name: name === "." ? name : `${name}.`,
			    type, format: "json", evidence: true } } }),
			signal: AbortSignal.timeout(CHECK_MS),
		}));
		/* An audit is a string in JSON, which escapes its quotes. */
		body = await readCapped(res.body, 2 * MAX_AUDIT);
		if (res.status === 429)
			throw new CheckError(429, "That is too many checks at " +
			    "once. Try again in a minute.");
		reply = JSON.parse(body ?? "") as { result?: { isError?: boolean;
		    content?: { text?: unknown }[] } } | null;
	} catch (e) {
		throw e instanceof CheckError ? e : new CheckError(502, BROKEN);
	}
	const text = reply?.result?.content?.[0]?.text;
	if (typeof text !== "string")
		throw new CheckError(502, BROKEN);
	if (reply!.result!.isError) {
		if (/limit/.test(text))
			throw new CheckError(429, "The checker is busy: " +
			    `${text}.`);
		if (/^unknown type|cannot be audited$/.test(text))
			throw new CheckError(400, `There is nothing to check: ${text}.`);
		throw new CheckError(502, `The checker refused: ${text}.`);
	}
	if (new TextEncoder().encode(text).length > MAX_AUDIT)
		throw new CheckError(502, BROKEN);
	return text;
}

function read(text: string): Audit {
	try {
		return readAudit(JSON.parse(text));
	} catch (e) {
		if (e instanceof AuditError || e instanceof SyntaxError)
			throw new CheckError(502, BROKEN);
		throw e;
	}
}

/*
 * Checks a type at a name, unless that has just been done. allowed says whether
 * this visitor may have another check.
 */
export async function check(name: string, asked: string,
    client: string | null, now: number, store: Store, korimako: Auditor,
    allowed: () => Promise<boolean>): Promise<Check> {
	const [last] = await store.history(name, asked, 1);
	if (last !== undefined && now - last.time * 1000 < FRESH_MS)
		return last;
	if (!await allowed())
		throw new CheckError(429, "That is too many checks at once. " +
		    "Try again in a minute.");
	const at = new Date(now).toISOString();
	if (!await store.count(at.slice(0, 13), CHECKS_PER_HOUR))
		throw new CheckError(429, `This site makes ${CHECKS_PER_HOUR} ` +
		    "checks an hour for everybody together, and has made them. " +
		    "Try again in the next hour.");
	if (!await store.count(at.slice(0, 10), CHECKS_PER_DAY))
		throw new CheckError(429, `This site makes ${CHECKS_PER_DAY} ` +
		    "checks a day for everybody together, and has made them. " +
		    "Try again after midnight UTC.");
	const text = await audit(name, asked, client, korimako);
	const a = read(text);
	if (a.name.toLowerCase().replace(/(.)\.$/, "$1") !== name)
		throw new CheckError(502, BROKEN);
	/* korimako says HTTPS when it is asked for TYPE65. */
	const type = a.type;
	if (type !== asked && !(/^TYPE\d+$/.test(asked) && isType(type)))
		throw new CheckError(502, BROKEN);
	const c = chain(a);
	const done = { name, type, time: Math.floor(a.time / 1000), state: a.state,
	    look: c.look, title: c.title };
	await store.keep(done, text);
	return done;
}
