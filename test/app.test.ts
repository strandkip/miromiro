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
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { handleRequest } from "../src/app.ts";
import { clientKey } from "../src/client.ts";
import * as limits from "../src/limits.ts";
import { readCapped } from "../src/store.ts";
import { raw } from "./helpers.ts";
import { SITE, tool, World } from "./world.ts";
import { wellFormed } from "./xml.ts";

const HTML = "text/html,application/xhtml+xml,*/*;q=0.8";

test("a check is made, kept and shown in every form", async () => {
	const w = new World();
	const r = await w.check("WWW.Example.org.",
	    { "cf-connecting-ip": "192.0.2.7", origin: SITE });
	assert.equal(r.status, 303);
	assert.equal(r.headers.get("location"),
	    "/www.example.org/20261230T160000Z");
	assert.deepEqual(w.asked[0].body.params, { name: "dns_audit",
	    arguments: { name: "www.example.org.", type: "A", format: "json",
	    evidence: true } });
	assert.equal(w.asked[0].client, "192.0.2.7");
	assert.deepEqual([...w.r2.keys()],
	    ["audits/www.example.org/A/20261230T160000Z.json.gz"]);

	const at = r.headers.get("location")!;
	const words = await w.get(at);
	assert.match(words.headers.get("content-type")!, /^text\/plain/);
	assert.match(await words.text(), /^www\.example\.org A validates\n/);
	const page = await (await w.get(at, HTML)).text();
	assert.match(page, /<h1>.*www\.example\.org A validates<\/h1>/);
	assert.match(page, /<svg /);
	assert.ok(page.includes(`href="${at}.json"`));
	/* The heading is the page's, so the drawing does not repeat it. */
	assert.equal(page.match(/class="t"/g), null);
	const svg = await w.get(`${at}.svg`, HTML);
	assert.equal(svg.headers.get("content-type"), "image/svg+xml");
	const drawing = await svg.text();
	wellFormed(drawing);
	assert.match(drawing, /class="t">www\.example\.org A validates/);
	const txt = await w.get(`${at}.txt`, HTML);
	assert.match(txt.headers.get("content-type")!, /^text\/plain/);

	/* The JSON is what korimako said, whole. */
	const want = structuredClone(w.audit);
	want.query.name = "www.example.org.";
	want.vantage.started = "2026-12-30T16:00:00.000Z";
	for (const x of [await w.get(`${at}.json`, HTML),
	    await w.get(at, "application/json"),
	    await w.get("/www.example.org", "application/json")])
		assert.deepEqual(await x.json(), want);
});

test("which name servers answered has a page, in every form", async () => {
	const w = new World();
	w.audit = raw("wrecked");
	const at = (await w.check("example.org", {}, "MX")).headers
	    .get("location")!;
	const page = await (await w.get(at, HTML)).text();
	assert.ok(page.includes(`<a href="${at}/servers">Name servers</a>`));
	assert.ok(page.includes(`<a href="${at}/servers#zone-2">`));
	const list = await (await w.get(`${at}/servers`, HTML)).text();
	assert.match(list, /<h2 id="zone-2">cz\.<\/h2>/);
	assert.match(list, /<\/span> 2001:678:f::1 <span class="quiet">did not answer</);
	assert.match(list, /<\/span> 194\.0\.12\.1 <span class="quiet">answered</);
	/* Each server is there once, with its addresses under it. */
	assert.equal(list.split("<strong>a.ns.nic.cz.</strong>").length, 2);
	assert.doesNotMatch(list, /cannot connect to/);
	const words = await w.get(`${at}/servers`);
	assert.match(words.headers.get("content-type")!, /^text\/plain/);
	assert.match(await words.text(),
	    /\n  a\.ns\.nic\.cz\. 2001:678:f::1: did not answer\n/);
	const json = await (await w.get(`${at}/servers`, "application/json"))
	    .json() as { zone: string; servers: { result: string }[] }[];
	assert.deepEqual(json.map((z) => [z.zone, z.servers.length]),
	    [[".", 26], ["cz.", 8], ["rhybar.cz.", 6]]);
	assert.deepEqual(json[1].servers.find((s) => s.result !== "answered"),
	    { name: "a.ns.nic.cz.", address: "2001:678:f::1",
	    result: "did not answer" });
	assert.equal((await w.get(`${at}/Servers/`)).headers.get("location"),
	    `${at}/servers`);
	/* Only a dated check has one. */
	for (const p of ["/example.org/MX/servers", `${at}.txt/servers`,
	    `${at}.json/servers`, `${at}.svg/servers`,
	    `${at}/servers/x`, `${at}/server`, "/example.org/MX/history/servers",
	    "/example.org/MX/20200101T000000Z/servers"])
		assert.equal((await w.get(p)).status, 404, p);
	w.audit = raw("resolver");
	const far = (await w.check("example.net")).headers.get("location")!;
	assert.match(await (await w.get(`${far}/servers`)).text(),
	    /cannot connect to from where it runs/);
});

test("nothing is kept about who asked", async () => {
	const w = new World();
	await w.check("example.org", { "cf-connecting-ip": "192.0.2.77",
	    "user-agent": "Snoop/1" });
	const [gz] = w.r2.values();
	const kept = await readCapped(new Blob([gz.slice()]).stream()
	    .pipeThrough(new DecompressionStream("gzip")), 1e7);
	const rows = JSON.stringify(["checks", "counts"].map((t) =>
	    w.sqlite.prepare(`SELECT * FROM ${t}`).all()));
	assert.match(rows, /example\.org/);
	for (const s of [kept!, rows, ...w.r2.keys()])
		assert.doesNotMatch(s, /192\.0\.2\.77|Snoop/);
});

test("a name checked a moment ago is not checked again", async () => {
	const w = new World();
	const first = (await w.check("example.org")).headers.get("location");
	w.now += limits.FRESH_MS - 1;
	assert.equal((await w.check("example.org")).headers.get("location"),
	    first);
	assert.equal(w.asked.length, 1);
	w.now += 1;
	assert.notEqual((await w.check("example.org")).headers.get("location"),
	    first);
	assert.equal(w.asked.length, 2);
});

test("a name's history, and its latest check", async () => {
	const w = new World();
	await w.check("example.org");
	w.now += 3600e3;
	w.audit = raw("broken");
	await w.check("example.org");
	assert.match(await (await w.get("/example.org")).text(),
	    /does not validate/);
	assert.match(await (await w.get("/example.org/20261230T160000Z"))
	    .text(), /validates/);
	const text = await (await w.get("/example.org/history")).text();
	assert.match(text, /20261230T170000Z  .* does not validate\n20261230T160000Z  .* validates\n/);
	const page = await (await w.get("/example.org/history", HTML)).text();
	assert.equal(page.match(/<li>/g)!.length, 2);
	const json: any = await (await w.get("/example.org/history",
	    "application/json")).json();
	assert.deepEqual(json.checks.map((c: any) => [c.time, c.validation,
	    c.url]), [["2026-12-30T17:00:00.000Z", "bogus",
	    `${SITE}/example.org/20261230T170000Z`],
	    ["2026-12-30T16:00:00.000Z", "secure",
	    `${SITE}/example.org/20261230T160000Z`]]);
	assert.equal(json.older, null);
});

test("each type has checks and addresses of its own", async () => {
	const w = new World();
	await w.check("example.org");
	const r = await w.check("example.org", {}, " mx ");
	assert.equal(w.asked[1].body.params.arguments.type, "MX");
	const at = "/example.org/MX/20261230T160000Z";
	assert.equal(r.headers.get("location"), at);
	assert.ok(w.r2.has("audits/example.org/MX/20261230T160000Z.json.gz"));
	for (const p of ["/example.org/MX", at, `${at}.txt`])
		assert.match(await (await w.get(p)).text(), /^example\.org MX /);
	for (const p of ["/example.org", "/example.org/20261230T160000Z"])
		assert.match(await (await w.get(p)).text(), /^example\.org A /);
	const page = await (await w.get("/example.org/MX", HTML)).text();
	for (const s of [`href="${at}.svg"`, `href="/example.org/MX/history"`,
	    `<input type="hidden" name="type" value="MX">`,
	    `<input name="type" value="MX"`])
		assert.ok(page.includes(s), s);
	/* The plain type is left out, so that the list offers them all. */
	assert.match(await (await w.get("/example.org", HTML)).text(),
	    /<input name="type" value=""/);

	const json: any = await (await w.get("/example.org/MX/history",
	    "application/json")).json();
	assert.equal(json.type, "MX");
	assert.deepEqual(json.checks.map((c: any) => c.url), [SITE + at]);
	const all = await (await w.get("/example.org/MX/history", HTML)).text();
	assert.match(all, /<h1>example\.org, MX<\/h1>/);
	assert.match(all, /Also checked: <a href="\/example\.org">A<\/a><\/p>/);
	assert.equal(all.match(/<li>/g)!.length, 1);
	assert.match(await (await w.get("/example.org/TXT", HTML)).text(),
	    /for TXT\.<\/p>\s*<p[^>]*>Also checked: .*>A<.*>MX<[^]*value="TXT"/);
	/* A moment later, neither is checked again. */
	await w.check("example.org", {}, "MX");
	await w.check("example.org", {}, "A");
	assert.equal(w.asked.length, 2);
});

test("a type by its number is kept by its name", async () => {
	const w = new World();
	const given = w.korimako;
	w.korimako = (name, type) => given(name, type === "TYPE65" ? "HTTPS" :
	    type === "TYPE1" ? "A" : type);
	assert.equal((await w.check("example.org", {}, "TYPE1")).headers
	    .get("location"), "/example.org/20261230T160000Z");
	assert.equal((await w.check("example.org", {}, "type65")).headers
	    .get("location"), "/example.org/HTTPS/20261230T160000Z");
	assert.equal((await w.check("example.org", {}, "TYPE999")).headers
	    .get("location"), "/example.org/TYPE999/20261230T160000Z");
	/* Any other type than the one asked for is not an answer. */
	for (const [asked, got] of [["MX", "TXT"], ["TYPE1", "../x"]]) {
		w.korimako = (name) => given(name, got);
		assert.equal((await w.check("example.org", {}, asked)).status,
		    502);
	}
	assert.equal(w.r2.size, 3);
	assert.match(await (await w.get("/example.org/MX/20261230T160000Z",
	    HTML)).text(), /not checked here for MX then[^]*Also checked: /);
});

test("a type that cannot be checked", async () => {
	const w = new World();
	for (const t of ["<b>", "65", "M X", "A".repeat(17), "\u00c9"]) {
		const r = await w.check("example.org", {}, t);
		assert.equal(r.status, 400, t);
		assert.match(await r.text(), /not a type of record/);
	}
	assert.equal(w.asked.length, 0);
	for (const why of ["unknown type FOO", "ANY cannot be audited"]) {
		w.korimako = () => tool(why, true);
		const r = await w.check("example.org", {}, "FOO");
		assert.equal(r.status, 400);
		assert.match(await r.text(), new RegExp(`nothing to check: ${why}`));
	}
	assert.equal(w.r2.size, 0);
});

test("a long history comes in pages", async () => {
	const w = new World();
	const t = w.now / 1000;
	const add = w.sqlite.prepare("INSERT INTO checks VALUES " +
	    "('example.org', 'A', ?, 'secure', 'chain', 'x')");
	for (let i = 0; i < limits.PAGE + 1; i++)
		add.run(t - i);
	const json = async (p: string): Promise<any> =>
	    (await w.get(p, "application/json")).json();
	const one = await json("/example.org/history");
	assert.equal(one.checks.length, limits.PAGE);
	const two = await json(one.older.slice(SITE.length));
	assert.equal(two.checks.length, 1);
	assert.equal(two.older, null);
	assert.match(await (await w.get("/example.org/history", HTML)).text(),
	    />Older</);
	assert.match(await (await w.get("/example.org/history")).text(),
	    /\nOlder: https/);
});

test("the root zone", async () => {
	const w = new World();
	assert.equal((await w.check(".")).headers.get("location"),
	    "/@/20261230T160000Z");
	assert.equal(w.asked[0].body.params.arguments.name, ".");
	assert.equal((await w.get("/@")).status, 200);
	assert.match(await (await w.get("/@/history", HTML)).text(),
	    /The root zone/);
});

test("one address for each page", async () => {
	const w = new World();
	await w.check("example.org");
	w.now += 3600e3;
	for (const [from, to] of [
		["/Example.ORG", "/example.org"],
		["/example.org.", "/example.org"],
		["/example.org/", "/example.org"],
		["/example.org./history/", "/example.org/history"],
		["/b%C3%BCcher.example", "/xn--bcher-kva.example"],
		["/example.org/mx", "/example.org/MX"],
		["/Example.org/mx/history/", "/example.org/MX/history"],
		["/example.org/A", "/example.org"],
		["/example.org/History", "/example.org/history"],
		["/example.org/mx/HISTORY", "/example.org/MX/history"],
		["/example.org/a/history", "/example.org/history"],
		["/example.org/A/20261230T160000Z.svg",
		    "/example.org/20261230T160000Z.svg"],
	]) {
		const r = await w.get(from);
		assert.equal(r.status, 301, from);
		assert.equal(r.headers.get("location"), to);
	}
	for (const p of ["/a..b", "/%", "/%2F%2Fevil.example", "/a%20b",
	    "/example.org/X", "/example.org/X/X", "/example.org/a_b",
	    "/example.org/RRSIG",
	    "/example.org/MX/20261230T160000Z", "/example.org/history/x",
	    "/example.org/history/20261230T170000Z/x",
	    "/example.org/20261230T160000Z/x", "/example.org/20260231T000000Z",
	    "/example.org/20261230T160000Z.png", "//evil.example"])
		assert.equal((await w.get(p)).status, 404, p);
});

test("a name that has not been checked is offered a check", async () => {
	const w = new World();
	const r = await w.get("/example.org", HTML);
	assert.equal(r.status, 404);
	assert.match(await r.text(), /has not been checked here[^]*Check it now/);
	assert.equal((await w.get("/example.org/history")).status, 404);
	assert.equal((await w.get("/example.org/20261230T160000Z")).status, 404);
	/* Looking never starts a check. */
	assert.equal(w.asked.length, 0);
});

test("what cannot be asked for", async () => {
	const w = new World();
	const bad = await w.check("<script>alert(1)</script>", { accept: HTML });
	assert.equal(bad.status, 400);
	const page = await bad.text();
	assert.doesNotMatch(page, /<script/);
	assert.match(page, /value="&lt;script/);
	assert.equal((await w.check("example.org",
	    { origin: "https://evil.example" })).status, 403);
	assert.equal((await w.check("example.org", { origin: "null" })).status,
	    403);
	assert.equal((await w.go("/", { method: "POST", body: "{}", headers: {
	    "content-type": "application/json" } })).status, 415);
	assert.equal((await w.check("a".repeat(limits.MAX_FORM))).status, 413);
	assert.equal((await w.go("/", { method: "PUT" })).status, 405);
	assert.equal((await w.go("/example.org", { method: "POST" })).status,
	    405);
	assert.equal(w.asked.length, 0);
	assert.deepEqual(await (await w.check("192.0.2.1",
	    { accept: "application/json" })).json(), { error: "That looks like " +
	    "an address. This site checks names, such as example.org." });
});

test("the limits", async () => {
	const w = new World();
	const keys: string[] = [];
	let ok = true;
	w.env.CHECK_LIMITER = { limit: async ({ key }) => {
		keys.push(key);
		return { success: ok };
	} };
	const from = { "cf-connecting-ip": "2001:db8::1" };
	assert.equal((await w.check("a.example", from)).status, 303);
	assert.deepEqual(keys, [clientKey("2001:db8::1")]);
	ok = false;
	/* A stored result costs nobody anything. */
	assert.equal((await w.check("a.example", from)).status, 303);
	const no = await w.check("b.example", from);
	assert.equal(no.status, 429);
	assert.equal(no.headers.get("retry-after"), "60");
	ok = true;

	const count = (n: number, period: string) => w.sqlite.prepare(
	    "INSERT OR REPLACE INTO counts VALUES (?, ?)").run(period, n);
	count(limits.CHECKS_PER_HOUR - 1, "2026-12-30T16");
	assert.equal((await w.check("c.example")).status, 303);
	const hour = await w.check("d.example");
	assert.equal(hour.status, 429);
	assert.match(await hour.text(), /200 checks an hour/);
	w.now += 3600e3;
	assert.equal((await w.check("d.example")).status, 303);
	assert.deepEqual(w.sqlite.prepare("SELECT period FROM counts " +
	    "ORDER BY period").all().map((r) => r.period),
	    ["2026-12-30", "2026-12-30T17"]);
	count(limits.CHECKS_PER_DAY, "2026-12-30");
	const day = await w.check("e.example");
	assert.equal(day.status, 429);
	assert.match(await day.text(), /2000 checks a day/);
	w.now = Date.parse("2026-12-31T00:00:00Z");
	assert.equal((await w.check("e.example")).status, 303);

	w.env.LIMITER = { limit: async () => ({ success: false }) };
	assert.equal((await w.get("/")).status, 429);

	/* Without its counts the site makes no checks. */
	delete w.env.LIMITER;
	const asked = w.asked.length;
	w.sqlite.exec("DROP TABLE counts");
	assert.equal((await w.check("f.example")).status, 500);
	assert.equal(w.asked.length, asked);
});

test("the limits are what wrangler.jsonc says", () => {
	const c = JSON.parse(readFileSync(new URL("../wrangler.jsonc",
	    import.meta.url), "utf8").replace(/^\s*\/\/.*$/gm, ""));
	const of = (name: string) => c.ratelimits.find((r: any) =>
	    r.name === name).simple;
	assert.deepEqual(of("LIMITER"),
	    { limit: limits.REQUESTS_PER_MINUTE, period: 60 });
	assert.deepEqual(of("CHECK_LIMITER"),
	    { limit: limits.CHECKS_PER_MINUTE, period: 60 });
});

test("when korimako does not help, nothing is kept", async () => {
	const w = new World();
	const cases: [() => Response, number, RegExp][] = [
		[() => tool("audit rate limit exceeded: 6 a minute", true), 429,
		    /busy: audit rate limit/],
		[() => new Response("", { status: 429 }), 429, /too many/],
		[() => tool("no such thing", true), 502, /refused: no such/],
		[() => tool("{"), 502, /no answer that could be used/],
		[() => tool("{}"), 502, /no answer that could be used/],
		[() => new Response("<html>"), 502, /no answer/],
		[() => new Response("null"), 502, /no answer/],
		[() => new Response('{"result":{"content":[]}}'), 502, /no answer/],
		[() => { throw new Error("secret detail"); }, 502, /no answer/],
		/* A good one, but too long. */
		[() => tool(" ".repeat(limits.MAX_AUDIT) + JSON.stringify({
		    ...w.audit, query: { name: "example.org.", type: "A" } })),
		    502, /no answer/],
		/* An audit of some other name. */
		[() => tool(JSON.stringify(w.audit)), 502, /no answer/],
	];
	for (const [korimako, status, words] of cases) {
		w.korimako = korimako;
		const r = await w.check("example.org");
		assert.equal(r.status, status);
		const said = await r.text();
		assert.match(said, words);
		assert.doesNotMatch(said, /secret/);
	}
	assert.equal(w.r2.size, 0);
	assert.equal(w.asked.length, cases.length);
	assert.equal((await w.get("/example.org")).status, 404);
});

test("a check goes on when the visitor leaves", async () => {
	const w = new World();
	const waited: Promise<unknown>[] = [];
	const r = handleRequest(new Request(`${SITE}/`, { method: "POST",
	    body: new URLSearchParams({ name: "example.org" }) }), w.env, w.now,
	    (p) => waited.push(p));
	await r;
	assert.equal(waited.length, 1);
	await waited[0];
	assert.equal(w.r2.size, 1);
});

test("a stored audit that cannot be drawn", async () => {
	const w = new World();
	await w.check("example.org");
	const gz = await new Response(new Blob(["{}"]).stream()
	    .pipeThrough(new CompressionStream("gzip"))).arrayBuffer();
	w.r2.set([...w.r2.keys()][0], new Uint8Array(gz));
	const r = await w.get("/example.org");
	assert.equal(r.status, 500);
	assert.match(await r.text(), /can no longer be drawn/);
	assert.equal((await w.get("/example.org", "application/json")).status,
	    200);
});

test("what strangers' servers say cannot run or break out", async () => {
	const w = new World();
	const evil = `"><script>alert(1)</script>`;
	/* A broken one, whose verdict names its zones. */
	w.audit = raw("broken");
	w.audit.zones[0].servers[0].name = evil;
	for (const z of w.audit.zones)
		z.zone = z.zone === "." ? "." : `${evil}.${z.zone}`;
	await w.check("example.org");
	const at = (await w.check("example.org")).headers.get("location");
	for (const p of ["/example.org", "/example.org/history",
	    `${at}/servers`]) {
		const r = await w.get(p, HTML);
		const page = await r.text();
		/* A verdict in a history holds nothing that a server said. */
		if (!p.endsWith("history"))
			assert.match(page, /&lt;script/);
		assert.doesNotMatch(page, /<script/);
		const csp = r.headers.get("content-security-policy")!;
		assert.match(csp, /default-src 'none'/);
		assert.doesNotMatch(csp, /script-src/);
		assert.equal(r.headers.get("x-content-type-options"), "nosniff");
	}
});

test("the front page, for people, programs and robots", async () => {
	const w = new World();
	const page = await (await w.get("/", HTML)).text();
	assert.match(page, /<form[^>]*method="post"/);
	assert.match(page, /Every check is kept, and anyone can see it/);
	assert.match(page, /ietf\.org\/ipr\/7392\/">Verisign's published terms</);
	const words = await (await w.get("/")).text();
	assert.match(words, /5 checks a minute from one address, and 200 an hour/);
	assert.match(words, /datatracker\.ietf\.org\/ipr\/7392\//);
	assert.match(words, /curl -L -d name=example\.org https:\/\/site\.example/);
	assert.match(await (await w.get("/robots.txt")).text(), /Disallow: \//);
	assert.equal((await w.get("/")).headers.get("x-robots-tag"), "all");
	await w.check("example.org");
	assert.equal((await w.get("/example.org")).headers.get("x-robots-tag"),
	    "noindex");
	const head = await w.go("/example.org", { method: "HEAD" });
	assert.equal(head.status, 200);
	assert.equal(await head.text(), "");
});

test("no page has a script, and public/ holds only what they use",
    async () => {
	const w = new World();
	await w.check("example.org");
	const pages = (await Promise.all(["/", "/example.org", "/other.example",
	    "/example.org/history"].map(async (p) => (await w.get(p, HTML))
	    .text()))).join("");
	assert.equal(pages.split('/ipr/7392/">').length, 5);
	assert.doesNotMatch(pages, /<script|javascript:| on\w+=/i);
	const files = readdirSync(new URL("../public", import.meta.url));
	for (const f of files)
		assert.ok(pages.includes(`/${f}`) || f === "Poppins-OFL.txt", f);
	for (const m of pages.matchAll(/(?:src="|href="|url\()\/([\w-]+\.(?:svg|png|woff2))/g))
		assert.ok(files.includes(m[1]), m[1]);
	/* The example keeps the place that the page makes for it. */
	const svg = readFileSync(new URL("../public/example.svg",
	    import.meta.url), "utf8");
	const size = /width="\d+" height="\d+"/.exec(svg)![0];
	assert.ok(pages.includes(`src="/example.svg" ${size}`));
});
