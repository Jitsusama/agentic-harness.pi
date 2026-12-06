import { describe, expect, it } from "vitest";
import {
	type Reading,
	shellCommands,
	UNREAD,
} from "../../../../../lib/core/internal/guardian/cloud-shell.ts";
import { shellReadings } from "../../../../../lib/core/internal/guardian/cloud-shell-readings.ts";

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
		[
			"in brackets, a dollar quote before it holding a closing one",
			`x=}; echo "\${ (echo $'a\\')'; case $x in a) :;; }) ${DELETE};; esac); }"`,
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

	// Beside a guess the whole is read once more wherever a bracket
	// may be held farther, and outside the braces none is.
	it("is held no farther in a reading more, beside a guess", () => {
		const script = "cat <<EOF\n$(echo a)\nEOF\n(echo case x in y) | cat\n";

		expect(shellReadings(script)).toHaveLength(1);
	});
});

// The council on #2904: inside such braces a bracket ended where bash
// may hold it, and the reader went on from there, so a guess moved
// where it stood; and the walk to where bash may hold a `$(` went
// into the braces, so it ended sooner than main's did. Each row was
// run under bash 5.3.20 with a stand-in for gcloud, which ran the
// delete once, and main asked about each.
describe("a bracket in braces after a dollar", () => {
	it.each([
		[
			"a dollar quote holds a closing one",
			`echo "\${ (echo $'a\\')'; ${DELETE}); }"`,
		],
		[
			"a word case stands in it, an apostrophe past it",
			`echo "\${ (echo case x); } it's \${ ${DELETE}; }"`,
		],
		[
			"a word case stands in it, a hash past it",
			`echo "\${ (echo case x); } # \${ ${DELETE}; }"`,
		],
	])("ends where bash ends it: %s", (_what, script) => {
		expect(commands(script)).toContain(DELETE);
	});

	// Bash ran `gcloud hi` once and the delete once. The bracket is
	// read as far as main held it first, and held farther last.
	it("has what bash may hold past it read from its end, not from its start", () => {
		const script = `x=}; echo "\${ (gcloud hi; case $x in a) :;; }) ${DELETE};; esac); }"`;
		const found = shellReadings(script).map((reading) =>
			reading.all.map((one) => one.words.map((w) => w.text).join(" ")),
		);

		expect(
			found.map((one) => one.filter((said) => said === "gcloud hi")),
		).toEqual([["gcloud hi"], ["gcloud hi"]]);
		expect(found.at(-1)).toContain(DELETE);
	});

	it.each([
		["a dollar quote", `echo "$(echo \${ echo $'a\\')'; } # )\n${DELETE}\n)"`],
		["a heredoc", `echo "$(echo \${ cat <<E\n)\nE\n} # )\n${DELETE}\n)"`],
	])(
		"is read past, as main read, where the braces hold one in %s",
		(_what, script) => {
			expect(commands(script)).toContain(DELETE);
		},
	);

	// Bash ends the `$(` at the bracket past the dollar quote and
	// runs nothing below it. Main's walk read no such quote and
	// asked, so this asks too: never less than main.
	it("is read as far as main's walk went, which read no dollar quote", () => {
		const script = `echo "$(echo \${ cat <<E\n)\nE\n} $'\\'' ) # '\n${DELETE}\n)"`;

		expect(commands(script)).toContain(DELETE);
	});
});

// HBZALA timed 1,000 lines of the first at 3.6 s where main took
// 14 ms, and 400 of the second took 268 ms where main took 31:
// bash may hold each bracket to the script's end, and each was
// looked through to there. What one reading looks through past
// brackets' ends is held to a sum.
describe("where bash may end a bracket", () => {
	const braced = `echo "\${ (echo case x); } it's"\n`;
	const quoted = 'echo "$(echo case x)"\n';
	const read = (script: string) => {
		const reading: Reading = { ...UNREAD };
		const found = shellCommands(script, 0, undefined, reading);
		const said = found.map((one) => one.words.map((w) => w.text).join(" "));
		return { reading, said };
	};

	it.each([
		["in braces after a dollar", braced],
		["after a dollar in a text", quoted],
	])("is looked for a tenth of a million characters far, %s", (_what, line) => {
		const script = line.repeat(200);
		const { held } = read(script).reading;

		expect(held).toBeGreaterThanOrEqual(100_000);
		expect(held).toBeLessThan(100_000 + script.length);
	});

	// Past the sum each ends where it closes, as on main, and none
	// is taken for one bash may end sooner.
	it("is where it closes past that, and no sooner", () => {
		const { reading } = read(quoted.repeat(200));

		expect(reading.soon).toBeUndefined();
	});

	// Bash ran the delete: a `)` in a comment closes nothing. Main
	// read on to the bracket that does, which the first reading does
	// still: the one that holds each bracket as far as bash may reads
	// what stands past eight of them inside the eighth, and no deeper.
	it("is still looked for as far as main's walk went", () => {
		const held = `echo "$(echo a # )\n${DELETE}\n)"\n`;

		expect(commands(quoted.repeat(200) + held)).toContain(DELETE);
	});

	// Bash ran the delete, past the bracket its comment's quote
	// kept open here.
	it("is still seen where bash may end it sooner", () => {
		const sooner = `echo "$(echo a # '\n)"; ${DELETE}; echo "' )"\n`;

		expect(read(quoted.repeat(200) + sooner).reading).toMatchObject({
			soon: true,
		});
	});
});
