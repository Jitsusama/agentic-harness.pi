import { describe, expect, it } from "vitest";
import { shellReadings } from "../../../../lib/core/internal/guardian/cloud-shell-readings.ts";

const DELETE = "gcloud projects delete acme-prod";

/** The commands `script` runs in any reading, each as its words. */
const commands = (script: string) =>
	shellReadings(script).flatMap((reading) =>
		reading.all.map((one) => one.words.map((w) => w.text).join(" ")),
	);

// Bash takes a `case` wherever a command could start, and its `in`
// past any empty line. Each row was run under bash 5.3.20 with a
// stand-in for gcloud: the rows read ran the delete, and the rows
// not read ran none.
describe("a case in braces after a dollar, its pattern a closing brace", () => {
	const cased = (before: string, after = "") =>
		`x=}; echo "\${ ${before}case $x in a) false;; }) ${DELETE};; esac${after}; }"`;

	it.each([
		["after then", cased("if :; then ", "; fi")],
		["after else", cased("if false; then :; else ", "; fi")],
		["after do", cased("for i in 1; do ", "; done")],
		["after if", cased("if ", "; then :; fi")],
		["after elif", cased("if false; then :; elif ", "; then :; fi")],
		["after while", cased("while ", "; do break; done")],
		["after until", cased("until ", "; do break; done")],
		["after a bang", cased("! ")],
		["after time", cased("time ")],
		["after then and then", cased("if :; then if :; then ", "; fi; fi")],
		[
			"inside another after then",
			`x=}; echo "\${ if :; then case $x in }) if :; then case $x in }) ${DELETE};; esac; fi;; esac; fi; }"`,
		],
		[
			"after another has ended",
			`x=}; echo "\${ case a in a) :;; esac; case $x in }) ${DELETE};; esac; }"`,
		],
		[
			"whose in stands past an empty line",
			`x=}; echo "\${ case $x\n\nin a) :;; }) ${DELETE};; esac; }"`,
		],
		[
			"whose in stands past two, a line above its pattern",
			`x=}; echo "\${ case $x\n\n\nin\n}) ${DELETE};; esac; }"`,
		],
		[
			"after then, its in past an empty line",
			`x=}; echo "\${ if :; then case $x\n\nin a) :;; }) ${DELETE};; esac; fi; }"`,
		],
		[
			"in brackets",
			`x=}; echo "\${ (case $x in a) :;; }) ${DELETE};; esac); }"`,
		],
	])("is read past the brace: %s", (_where, script) => {
		expect(commands(script)).toContain(DELETE);
	});

	it.each([
		[
			"an argument after then",
			`echo "\${ if :; then echo case x in; fi; }; ${DELETE}; }"`,
		],
		[
			"one that ended, its in a line below",
			`echo "\${ case x\nin x) :;; esac; } ${DELETE}; }"`,
		],
		[
			"one in brackets that ended",
			`echo "\${ (case x in x) :;; esac); } ${DELETE}; }"`,
		],
	])("is not taken to stand open: %s", (_what, script) => {
		expect(commands(script)).not.toContain(DELETE);
	});
});

// Outside such braces a bracket's inside is the text's own reading,
// which ends where it always did: read on to where bash may hold
// it, the line after it would be read twice. Bash runs the delete
// once.
describe("a bracket outside the braces, the word case in it", () => {
	it("ends at its own bracket, so the line after it is read once", () => {
		const script = `(echo case x in y) | cat; echo '${DELETE}' | bash`;

		expect(commands(script).filter((one) => one === DELETE)).toHaveLength(1);
	});
});
