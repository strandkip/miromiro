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
 * Stand-ins for the tests: D1 on Node.js's own SQLite, with the real
 * schema; R2 in a Map; and korimako, which gives a stored audit under
 * whatever name it is asked for.
 */

import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { type Env, handleRequest } from "../src/app.ts";
import { type Raw, raw } from "./helpers.ts";

class Statement {
	readonly db: DatabaseSync;
	readonly sql: string;
	readonly args: SQLInputValue[];
	constructor(db: DatabaseSync, sql: string, args: SQLInputValue[] = []) {
		this.db = db;
		this.sql = sql;
		this.args = args;
	}
	bind(...args: SQLInputValue[]) {
		return new Statement(this.db, this.sql, args);
	}
	async all() {
		return { results: this.db.prepare(this.sql).all(...this.args) };
	}
	async run() {
		return this.all();
	}
}

export const SITE = "https://site.example";

export class World {
	readonly sqlite = new DatabaseSync(":memory:");
	readonly r2 = new Map<string, Uint8Array>();
	readonly env: Env;
	now = Date.parse("2026-12-30T16:00:00Z");
	/* What korimako was asked, and what it answers with. */
	readonly asked: { body: Raw; client: string | null }[] = [];
	audit: Raw = raw("secure");
	korimako: (name: string, type: string) => Response |
	    Promise<Response> = (name, type) => {
		const a = structuredClone(this.audit);
		a.query.name = name;
		a.query.type = type;
		a.vantage.started = new Date(this.now).toISOString();
		return tool(JSON.stringify(a));
	};

	constructor() {
		const dir = new URL("../migrations/", import.meta.url);
		for (const f of readdirSync(dir).sort())
			this.sqlite.exec(readFileSync(new URL(f, dir), "utf8"));
		this.env = {
			DB: {
				prepare: (sql: string) => new Statement(this.sqlite, sql),
				batch: async (all: Statement[]) => {
					const out = [];
					for (const s of all)
						out.push(await s.all());
					return out;
				},
			} as unknown as D1Database,
			AUDITS: {
				put: async (k: string, v: ArrayBuffer) => {
					this.r2.set(k, new Uint8Array(v));
				},
				get: async (k: string) => {
					const v = this.r2.get(k);
					return v === undefined ? null :
					    { body: new Blob([v.slice()]).stream() };
				},
			} as unknown as R2Bucket,
			KORIMAKO: { fetch: async (req) => {
				const body = await req.json() as Raw;
				this.asked.push({ body,
				    client: req.headers.get("cf-connecting-ip") });
				const { name, type } = body.params.arguments;
				return await this.korimako(name, type);
			} },
		};
	}

	go(path: string, init: RequestInit = {}): Promise<Response> {
		return handleRequest(new Request(SITE + path, init), this.env,
		    this.now);
	}

	get(path: string, accept = ""): Promise<Response> {
		return this.go(path, { headers: { accept } });
	}

	check(name: string, headers: Record<string, string> = {},
	    type?: string): Promise<Response> {
		return this.go("/", { method: "POST", headers,
		    body: new URLSearchParams({ name,
		    ...(type === undefined ? {} : { type }) }) });
	}
}

/* A tool's result, as korimako gives it. */
export function tool(text: string, isError = false): Response {
	return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1,
	    result: { content: [{ type: "text", text }], isError } }));
}
