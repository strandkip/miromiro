#
# Copyright (c) 2026 Joe Abley
#
# Permission to use, copy, modify, and distribute this software for any
# purpose with or without fee is hereby granted, provided that the above
# copyright notice and this permission notice appear in all copies.
#
# THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
# WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
# MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
# ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
# WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
# ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
# OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
#
# Where any part of this software is not protected by copyright, the
# author claims no rights in it, and anyone may use, copy, modify and
# distribute it for any purpose without restriction. The disclaimer
# above applies to it too.
#
#
# POSIX make. `make test` needs only Node.js 22.13 or later, no packages,
# so that it runs on OpenBSD as well as Linux. `make typecheck` needs
# `npm ci` first, which installs TypeScript.

.POSIX:

NODE =		node
RUN =		$(NODE) --experimental-strip-types --no-warnings
TESTFLAGS =	--test --test-timeout=60000
FUZZ =		20000

all: test

test:
	$(RUN) $(TESTFLAGS) test/*.test.ts
	sh tools/check-licence

regress: test

fuzz:
	MIROMIRO_FUZZ=$(FUZZ) $(RUN) $(TESTFLAGS) test/fuzz.test.ts

typecheck:
	npx tsc --noEmit

check: test typecheck

# What the tests compare with. Read the difference before keeping it.
expected:
	for f in test/zones/*.json; \
	do \
		$(RUN) tools/draw.ts -t $$f \
		    >test/expected/$$(basename $$f .json).txt || exit 1; \
	done
	$(RUN) tools/draw.ts test/zones/broken.json >public/example.svg

.PHONY: all test regress fuzz typecheck check expected
