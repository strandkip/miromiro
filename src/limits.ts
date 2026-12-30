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
 * The limits, in one place for the pages and the messages. The first two
 * are kept by the rate limiting bindings in wrangler.jsonc, which must
 * agree with these; test/app.test.ts checks that.
 */

/* Requests a minute from one address (LIMITER). */
export const REQUESTS_PER_MINUTE = 120;

/*
 * Checks a minute from one address (CHECK_LIMITER): fewer than korimako
 * allows it, so that it is this site that says so.
 */
export const CHECKS_PER_MINUTE = 5;

/*
 * Checks from everybody together (counts in D1). One check can send some
 * 300 queries to other people's servers. The hour's share leaves most of
 * korimako's 500 an hour to its other users.
 */
export const CHECKS_PER_HOUR = 200;
export const CHECKS_PER_DAY = 2000;

/* A check this recent is shown instead of making another. */
export const FRESH_MS = 60 * 1000;

/* The longest that korimako may take. */
export const CHECK_MS = 60 * 1000;

/* Octets: a form, and an audit. The largest audit seen is 0.3 MB. */
export const MAX_FORM = 2048;
export const MAX_AUDIT = 8 * 1024 * 1024;

/* Checks on one page of a history. */
export const PAGE = 100;
