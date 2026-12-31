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

/* HTTP: which page an address is, in which form, and to whom. */

import { AuditError, readAudit } from "./audit.ts";
import { chain } from "./chain.ts";
import { type Auditor, check, CheckError } from "./check.ts";
import { clientKey } from "./client.ts";
import { draw } from "./draw.ts";
import { MAX_FORM, PAGE } from "./limits.ts";
import { fromPath, NameError, pathOf, PLAIN, readName, readStamp, readType,
    stamp } from "./names.ts";
import { frontHtml, frontText, historyHtml, historyText, noteHtml,
    resultHtml, serversHtml } from "./page.ts";
import { readCapped, Store } from "./store.ts";
import { serversText, text } from "./text.ts";

interface RateLimit {
	limit(o: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
	DB: D1Database;
	AUDITS: R2Bucket;
	KORIMAKO: Auditor;
	/* Workers rate limiting bindings; absent in tests. */
	LIMITER?: RateLimit;
	CHECK_LIMITER?: RateLimit;
}

type Form = "html" | "json" | "text" | "svg";

/* One check: the drawing of it, or the list of its name servers. */
type View = "chain" | "servers";

const TYPES: Record<Form, string> = {
	html: "text/html; charset=utf-8",
	json: "application/json",
	text: "text/plain; charset=utf-8",
	svg: "image/svg+xml",
};

/* An audit repeats what strangers' servers said, so nothing may run. */
const CSP = "default-src 'none'; style-src 'unsafe-inline'; " +
    "img-src 'self'; font-src 'self'; base-uri 'none'; " +
    "form-action 'self'; frame-ancestors 'none'";

/* People with browsers get a page, and programs words unless they ask. */
function wanted(accept: string | null): Form {
	const a = (accept ?? "").toLowerCase();
	return a.includes("text/html") ? "html" :
	    a.includes("application/json") ? "json" : "text";
}

function answer(form: Form, body: string, status = 200,
    more: Record<string, string> = {}): Response {
	return new Response(body, { status, headers: {
		"content-type": TYPES[form],
		"content-security-policy": CSP,
		"x-content-type-options": "nosniff",
		/* Not no-referrer, or a browser hides the origin of our form. */
		"referrer-policy": "same-origin",
		"x-robots-tag": "noindex",
		"vary": "Accept",
		"cache-control": "no-cache",
		...more,
	} });
}

/* Something other than a result. */
function note(form: Form, status: number, heading: string, words: string,
    more: { name?: string; type?: string; types?: string[];
    offer?: boolean;
    headers?: Record<string, string> } = {}): Response {
	return answer(form, form === "html" ?
	    noteHtml(heading, words, more) :
	    form === "json" ? JSON.stringify({ error: words }) + "\n" :
	    `${words}\n`, status, more.headers);
}

const missing = (form: Form) => note(form, 404, "Not found",
    "There is no page at that address.");

function moved(status: number, to: string): Response {
	return new Response(null, { status, headers: { location: to,
	    "referrer-policy": "same-origin", "cache-control": "no-cache" } });
}

async function result(name: string, type: string, time: number, form: Form,
    store: Store, more: Record<string, string> = {}, view: View = "chain"):
    Promise<Response | null> {
	const kept = await store.audit(name, type, time);
	if (kept === null)
		return null;
	if (form === "json" && view === "chain")
		return answer(form, kept, 200, more);
	const c = chain(readAudit(JSON.parse(kept)));
	if (view === "servers")
		return answer(form, form === "html" ?
		    serversHtml(name, type, time, c) :
		    form === "json" ? JSON.stringify(c.rows.map((r) =>
		    ({ zone: r.zone, servers: r.places.map((p) =>
		    ({ name: p.server, address: p.address, result: p.said })) })))
		    + "\n" : serversText(c), 200, more);
	return answer(form, form === "html" ? resultHtml(name, type, time, c) :
	    form === "svg" ? draw(c) : text(c), 200, more);
}

async function history(name: string, type: string,
    before: number | undefined, form: Form, store: Store, host: string):
    Promise<Response | null> {
	const found = await store.history(name, type, PAGE + 1, before);
	if (found.length === 0)
		return null;
	const checks = found.slice(0, PAGE), older = found.length > PAGE;
	if (form !== "json")
		return answer(form, form === "html" ?
		    historyHtml(name, type, checks, older,
		    await store.types(name)) :
		    historyText(name, type, checks, older, host));
	const at = `https://${host}${pathOf(name, type)}`;
	return answer(form, JSON.stringify({ name, type,
	    checks: checks.map((c) => ({
		time: new Date(c.time * 1000).toISOString(),
		validation: c.state,
		verdict: c.title,
		url: `${at}/${stamp(c.time)}`,
	    })),
	    older: older ? `${at}/history/` +
		stamp(checks[PAGE - 1].time) : null,
	}) + "\n");
}

/* Somebody asks for a check. */
async function asked(req: Request, url: URL, env: Env, now: number,
    form: Form, store: Store, wait: (p: Promise<unknown>) => void):
    Promise<Response> {
	/* Another site's form could spend this visitor's checks. */
	const origin = req.headers.get("origin");
	if (origin !== null && origin !== url.origin)
		return note(form, 403, "Not from there",
		    "Ask for a check from this site's own pages.");
	if (!(req.headers.get("content-type") ?? "").toLowerCase()
	    .startsWith("application/x-www-form-urlencoded"))
		return note(form, 415, "Not understood",
		    "Send the name as a form: name=example.org.");
	const body = await readCapped(req.body, MAX_FORM);
	if (body === null)
		return note(form, 413, "Too long", "That is too long.");
	const fields = new URLSearchParams(body);
	const typed = { name: fields.get("name") ?? "",
	    type: fields.get("type") ?? "" };
	const client = req.headers.get("cf-connecting-ip");
	try {
		const name = readName(typed.name);
		const doing = check(name, readType(typed.type), client, now, store, env.KORIMAKO,
		    async () => env.CHECK_LIMITER === undefined ||
		    (await env.CHECK_LIMITER.limit({ key: clientKey(client) }))
		    .success);
		/* Kept even if the visitor has given up waiting. */
		wait(doing.catch(() => {}));
		const done = await doing;
		return moved(303, `${pathOf(name, done.type)}/${stamp(done.time)}`);
	} catch (e) {
		if (e instanceof NameError)
			return note(form, 400, "Not understood", e.message, typed);
		if (e instanceof CheckError)
			return note(form, e.status, "Not checked", e.message,
			    { ...typed, headers: e.status === 429 ?
			    { "retry-after": "60" } : {} });
		throw e;
	}
}

const subject = (name: string) => name === "." ? "The root zone" : name;

/*
 * The type is the first part after the name, unless that is a time or
 * "history": A is left out, so /example.org/A is /example.org.
 */
async function page(url: URL, form: Form, store: Store): Promise<Response> {
	const parts = url.pathname.slice(1).split("/");
	let name: string;
	try {
		name = fromPath(decodeURIComponent(parts[0]));
	} catch (e) {
		if (e instanceof URIError || e instanceof NameError)
			return missing(form);
		throw e;
	}
	/* One address for each page: /Example.ORG./ is /example.org. */
	if (parts.length > 1 && parts[parts.length - 1] === "")
		parts.pop();
	const rest = parts.slice(1);
	let type = PLAIN;
	if (rest.length > 0 && /^[a-z][a-z0-9-]{0,15}$/i.test(rest[0]) &&
	    rest[0].toLowerCase() !== "history")
		try {
			type = readType(rest.shift()!);
		} catch {
			return missing(form);
		}
	if (rest[0]?.toLowerCase() === "history")
		rest[0] = "history";
	if (rest[1]?.toLowerCase() === "servers")
		rest[1] = "servers";
	const right = [pathOf(name, type), ...rest].join("/");
	if (right !== url.pathname)
		return moved(301, right);

	let r: Response | null = null;
	if (rest.length === 0) {
		const [last] = await store.history(name, type, 1);
		if (last !== undefined)
			r = await result(name, type, last.time, form, store);
	} else if (rest[0] === "history") {
		const before = rest.length === 1 ? undefined :
		    readStamp(rest[1]);
		if (rest.length > 2 || before === null)
			return missing(form);
		r = await history(name, type, before, form, store, url.host);
	} else if (rest.length === 1 ||
	    (rest.length === 2 && rest[1] === "servers")) {
		const view = rest.length === 2 ? "servers" : "chain";
		const m = /^(\w+)(?:\.(json|svg|txt))?$/.exec(rest[0]);
		const time = m === null ? null : readStamp(m[1]);
		if (time === null || (view === "servers" && m![2] !== undefined))
			return missing(form);
		const as = m![2] === undefined ? form :
		    m![2] === "txt" ? "text" : m![2] as Form;
		/* The audit is for good; how it is drawn may improve. */
		r = await result(name, type, time, as, store,
		    { "cache-control": "public, max-age=3600" }, view);
		if (r === null)
			return note(form, 404, "No such check",
			    `${subject(name)} was not checked here for ${type} ` +
			    "then.", { name, type, types: await store.types(name) });
	} else
		return missing(form);
	return r ?? note(form, 404, "Not checked yet",
	    `${subject(name)} has not been checked here for ${type}.`,
	    { name, type, offer: true, types: await store.types(name) });
}

const ROBOTS = "User-agent: *\nAllow: /$\nDisallow: /\n";

async function route(req: Request, env: Env, now: number, form: Form,
    wait: (p: Promise<unknown>) => void): Promise<Response> {
	const url = new URL(req.url);
	const front = url.pathname === "/";
	const post = front && req.method === "POST";
	if (!post && req.method !== "GET" && req.method !== "HEAD")
		return note(form, 405, "Not allowed", "Method not allowed.",
		    { headers: { allow: front ? "GET, HEAD, POST" :
		    "GET, HEAD" } });
	const key = clientKey(req.headers.get("cf-connecting-ip"));
	if (env.LIMITER && !(await env.LIMITER.limit({ key })).success)
		return note(form, 429, "Too many requests", "That is too many " +
		    "requests. Try again in a minute.",
		    { headers: { "retry-after": "60" } });
	const store = new Store(env.DB, env.AUDITS);
	if (post)
		return await asked(req, url, env, now, form, store, wait);
	if (front)
		return answer(form === "html" ? form : "text", form === "html" ?
		    frontHtml() : frontText(url.host), 200, {
			"cache-control": "public, max-age=300",
			/* The one page that may be found by searching. */
			"x-robots-tag": "all",
		});
	if (url.pathname === "/robots.txt")
		return answer("text", ROBOTS, 200,
		    { "cache-control": "public, max-age=3600" });
	return await page(url, form, store);
}

export async function handleRequest(req: Request, env: Env, now: number,
    wait: (p: Promise<unknown>) => void = () => {}): Promise<Response> {
	const form = wanted(req.headers.get("accept"));
	let r: Response;
	try {
		r = await route(req, env, now, form, wait);
	} catch (e) {
		r = e instanceof AuditError ? note(form, 500, "Not drawn",
		    "That check is kept, but can no longer be drawn. Its JSON " +
		    "is still there.") :
		    note(form, 500, "Something broke", "Something went wrong " +
		    "here, and not with the name. Try again in a minute.");
	}
	return req.method === "HEAD" ? new Response(null, r) : r;
}
