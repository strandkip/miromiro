-- Copyright (c) 2026 Joe Abley
--
-- Permission to use, copy, modify, and distribute this software for any
-- purpose with or without fee is hereby granted, provided that the above
-- copyright notice and this permission notice appear in all copies.
--
-- THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
-- WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
-- MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
-- ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
-- WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
-- ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
-- OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
--
-- Where any part of this software is not protected by copyright, the
-- author claims no rights in it, and anyone may use, copy, modify and
-- distribute it for any purpose without restriction. The disclaimer
-- above applies to it too.

-- The index of what is in R2: one row for each check. All of checks can
-- be worked out again from the audits there. time is in seconds.
CREATE TABLE checks (
	name TEXT NOT NULL,
	type TEXT NOT NULL,
	time INTEGER NOT NULL,
	state TEXT NOT NULL,
	look TEXT NOT NULL,
	title TEXT NOT NULL,
	PRIMARY KEY (name, type, time)
) WITHOUT ROWID;

-- How many checks have begun in this hour, and today: 2026-12-30T17 and
-- 2026-12-30.
CREATE TABLE counts (
	period TEXT PRIMARY KEY,
	n INTEGER NOT NULL
) WITHOUT ROWID;
