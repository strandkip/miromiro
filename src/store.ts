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
 * What is kept: every audit in R2, compressed, as korimako gave it, and an
 * index of them in D1, with the counts that hold the service to its
 * limits. Nothing here says who asked.
 */

import { MAX_AUDIT } from "./limits.ts";
import { stamp } from "./names.ts";

export interface Check {
	name: string;
	time: number;		/* seconds since the epoch */
	state: string;
	look: string;
	title: string;
}

/*
 * The one type asked for so far. It is in the keys, so that others can
 * be added.
 */
export const TYPE = "A";

const key = (name: string, time: number) =>
    `audits/${name}/${TYPE}/${stamp(time)}.json.gz`;

/* All of a body, or null if it is longer than max. */
export async function readCapped(body: ReadableStream<Uint8Array> | null,
    max: number): Promise<string | null> {
	const text = new TextDecoder();
	if (body === null)
		return "";
	let out = "", total = 0;
	const reader = body.getReader();
	for (;;) {
		const { done, value } = await reader.read();
		if (done)
			return out + text.decode();
		total += value.byteLength;
		if (total > max) {
			await reader.cancel();
			return null;
		}
		out += text.decode(value, { stream: true });
	}
}

export class Store {
	private readonly db: D1Database;
	private readonly r2: R2Bucket;

	constructor(db: D1Database, r2: R2Bucket) {
		this.db = db;
		this.r2 = r2;
	}

	/* The object first, so that the index never names what is not there. */
	async keep(c: Check, audit: string): Promise<void> {
		const gz = await new Response(new Blob([audit]).stream()
		    .pipeThrough(new CompressionStream("gzip"))).arrayBuffer();
		await this.r2.put(key(c.name, c.time), gz);
		await this.db.prepare("INSERT OR REPLACE INTO checks " +
		    "(name, type, time, state, look, title) " +
		    "VALUES (?, ?, ?, ?, ?, ?)")
		    .bind(c.name, TYPE, c.time, c.state, c.look, c.title).run();
	}

	/* An audit as it was given, or null. */
	async audit(name: string, time: number): Promise<string | null> {
		const o = await this.r2.get(key(name, time));
		if (o === null)
			return null;
		return await readCapped(o.body.pipeThrough(
		    new DecompressionStream("gzip")), MAX_AUDIT);
	}

	/* A name's checks, newest first, from before a time if one is given. */
	async history(name: string, most: number, before?: number):
	    Promise<Check[]> {
		const r = await this.db.prepare("SELECT name, time, state, look, " +
		    "title FROM checks WHERE name = ? AND type = ? AND time < ? " +
		    "ORDER BY time DESC LIMIT ?")
		    .bind(name, TYPE, before ?? Number.MAX_SAFE_INTEGER, most)
		    .all<Check>();
		return r.results;
	}

	/*
	 * Counts one more check in a period, an hour or a day, unless it has
	 * had its most. Counts of the periods before it go.
	 */
	async count(period: string, most: number): Promise<boolean> {
		const [, r] = await this.db.batch([
			this.db.prepare("DELETE FROM counts WHERE length(period) = " +
			    "length(?1) AND period < ?1").bind(period),
			this.db.prepare("INSERT INTO counts (period, n) " +
			    "VALUES (?1, 1) ON CONFLICT (period) DO UPDATE " +
			    "SET n = n + 1 WHERE n < ?2 RETURNING n")
			    .bind(period, most),
		]);
		return r.results.length === 1;
	}
}
