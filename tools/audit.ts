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
 * node --experimental-strip-types tools/audit.ts NAME [TYPE]
 *
 * Asks korimako to audit NAME, and prints the audit as JSON with only the
 * responses that are drawn: the DNSKEY RRsets and the answers. This is
 * how the audits in test/zones were made.
 */

import { readAudit } from "../src/audit.ts";

const SERVER = "https://korimako.mcp.strandkip.nl/mcp";

const [name = "", type = "A"] = process.argv.slice(2);
if (name === "") {
	console.error("usage: tools/audit.ts NAME [TYPE]");
	process.exit(2);
}
const res = await fetch(SERVER, {
	method: "POST",
	headers: { "content-type": "application/json",
	    accept: "application/json, text/event-stream" },
	body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call",
	    params: { name: "dns_audit", arguments: { name, type,
	    format: "json", evidence: true } } }),
	signal: AbortSignal.timeout(60000),
});
const reply = await res.json() as { error?: { message: string };
    result?: { isError?: boolean; content: { text: string }[] } };
const body = reply.result?.content[0]?.text;
if (body === undefined || reply.result?.isError) {
	console.error(`korimako: ${reply.error?.message ?? body ?? res.status}`);
	process.exit(1);
}
const audit = JSON.parse(body!);
readAudit(audit);
audit.queries = audit.queries.filter((q: { response?: string;
    qtype: string; qname: string }) => q.response !== undefined &&
    (q.qtype === "DNSKEY" || q.qtype === audit.query.type &&
    q.qname === audit.query.name));
const cited = new Set(audit.queries.map((q: { response: string }) =>
    q.response));
audit.responses = Object.fromEntries(Object.entries(audit.responses)
    .filter(([id]) => cited.has(id)));
for (const z of audit.zones)
	for (const s of z.signatures)
		delete s.responses;
for (const x of [...audit.findings, ...audit.proofs]) {
	delete x.evidence;
	delete x.responses;
	delete x.steps;
}
console.log(JSON.stringify(audit));
