import { describe, expect, it } from "vitest";
import { shellCommands } from "../../../../../lib/core/internal/guardian/cloud-shell.ts";
import { UNREAD } from "../../../../../lib/core/internal/guardian/cloud-shell-beside.ts";
import { parameterEnd } from "../../../../../lib/core/internal/guardian/cloud-shell-ends.ts";
import {
	callReadings,
	shellAsMain,
} from "../../../../../lib/core/internal/guardian/cloud-shell-readings.ts";
import { judgeProductionCloud } from "../../../../../lib/core/internal/guardian/production-cloud-gate.ts";

const DELETE = "gcloud projects delete acme-prod";

/** The grave calls the gate finds in `command`: none where it asks nothing. */
const grave = (command: string) =>
	judgeProductionCloud(command, {
		projects: [{ id: "acme-prod", number: "111122223333" }],
	})?.grave ?? [];

// Each row was run under bash 5.3.20 with `gcloud` a function that
// says it was called. Bash matches each quote written inside a `${ }`
// that double quotes hold, so a `"` there ends no word: read as the
// word's end, what stood after it was read as a quoted string or a
// comment, and the call in it as nothing.
describe("a call past a quote written inside a `${ }` in double quotes", () => {
	it.each([
		`echo "\${x#'"'}" ; ${DELETE}`,
		`echo "\${x:-"<(# $(${DELETE}))"}"`,
		`echo "\${x:-"'$(${DELETE})'"}"`,
		`echo "\${x:-"\\" # $(${DELETE})"}"`,
		`echo "\${x:-"{ # $(${DELETE})\n}"}"`,
		`echo "\${x:-\${y:-"<(# $(${DELETE}))"}}"`,
		`echo "\${x:-"$'"}<(# $(${DELETE}))'}"`,
		`echo "\${x:-"a"}" ; ${DELETE}`,
		`echo "a \${x:-"b"} c \${y:-"d"}" ; ${DELETE}`,
		// A quote inside two: only a reading that knows quotes ends it.
		`echo "\${x:-"\${y:-"}"}"}" ; ${DELETE}`,
		// One held again after another inside it has ended.
		`echo "\${x:-\${y}" # "}" ; ${DELETE}`,
		// A quote a backtick pair holds is not the word's: it is taken
		// for one, so the whole is read once more with each a letter.
		`echo "\${x:-\`echo '\`}" ; ${DELETE} ; echo "'}"`,
		// A name with no brace holds nothing, whatever `}` comes later.
		`echo "$x }" ; ${DELETE} ; echo "\${y}"`,
		`gcloud "\${x:-"projects"}" delete acme-prod`,
	])("is asked about where bash runs it: %s", (command) => {
		expect(grave(command)).not.toEqual([]);
	});

	// Bash runs none of it: a quoted string follows the word.
	it("is none where a quoted string after the word holds it", () => {
		expect(grave(`echo "\${x:-"a"}" '$(${DELETE})'`)).toEqual([]);
	});

	// Bash runs none here either, the call being the default's own
	// text. But each reading made before a quote was held is made
	// still, and ends the word at each quote, so that nothing asked
	// about before goes unasked: the end found for a held quote is a
	// guess where a backtick pair or a `$(...)` inside holds a quote.
	it("is asked about still where only a reading that holds none finds it", () => {
		expect(grave(`echo "\${x:-" ; ${DELETE} ; echo "}"`)).not.toEqual([]);
	});

	it.each([
		// The end found is past the call, a backtick's quote taken for
		// the word's: the reading as ever ends the word where bash does,
		`echo "\${x:-\`echo '\`"}"}" ; ${DELETE} ; echo "'}"`,
		// and here the one that takes each quote for a letter does.
		`echo "\${x#\`echo "\`'"'}" ; ${DELETE} ; echo "'}"`,
	])("is asked about where a held quote misleads the end: %s", (command) => {
		expect(grave(command)).not.toEqual([]);
	});

	it("is read to the next quote where nothing closes the `${`", () => {
		const found = shellCommands(`echo "\${x" ; ${DELETE}`);
		expect(found.map((one) => one.words[0]?.text)).toEqual(["echo", "gcloud"]);
		expect(grave(`echo "\${x" ; ${DELETE}`)).not.toEqual([]);
	});

	it("is read by main's reading as main read it, to the next quote", () => {
		const main = shellAsMain(`echo "\${x:-" ; ${DELETE} ; echo "}"`);
		expect(main.map((one) => one.words[0]?.text)).toEqual([
			"echo",
			"gcloud",
			"echo",
		]);
	});
});

// Each row was run under bash 5.3.20 as those above, and bash runs
// the call of each. The end found for a held quote took a quote in a
// comment, or one a backtick pair holds, for the word's, and stood
// past the call: where the reading so held stood in place of one made
// before, the call was read as the word's letters by every reading.
// So it stands beside them, and each of them reads as it did.
describe("a call that a reading made before a quote was held finds", () => {
	it.each([
		// Only the reading as bash has a `$'...'` comes to the word.
		`echo $'\\'' "\${x:-\`echo '\`"}"}" ; ${DELETE} ; echo "'}"`,
		// Only the one that ends a `$( )` sooner ends it at its `)`.
		`echo "\${x:-$(: # '\n)}" ; ${DELETE} ; echo "'}"`,
		`echo "\${x:-$(echo # "\n)}" ; ${DELETE} ; echo }`,
		// Only the one as ever reads a `<( )` in the default after it.
		`echo "\${x:-\`echo '\`"}"}" ; echo \${z:-<(${DELETE})} ; echo "'}"`,
	])("is asked about with one held beside it: %s", (command) => {
		expect(grave(command)).not.toEqual([]);
	});

	// Bash takes a `$$` whole, so the `{` after it opens nothing and
	// the word ends at its next quote: bash runs none of these. The
	// readings first made with a quote held took that brace for a
	// `${` and asked, so they are made still, beside those that take
	// it as bash does: nothing asked about before goes unasked.
	it.each([
		`echo "$\${x:-" '$(${DELETE})' "}"`,
		`echo "\\\\$\${x:-" '$(${DELETE})' "}"`,
	])("is asked about still after a `$$` taken for a `${`'s: %s", (command) => {
		expect(grave(command)).not.toEqual([]);
	});

	// Bash ends the first word at its second quote and runs none of
	// this. The two readings made as bash with a quote held take the
	// `$$` whole as it does, as they did when they alone held one.
	it("is not asked about where only a `$$`'s brace would hold a quote", () => {
		const command = `echo "$\${a:-"\n}\necho "\n${DELETE}\n`;

		expect(grave(command)).toEqual([]);
	});

	// Bash stops at the first word, which no `}` closes, and runs
	// none of it. The readings that take the brace after a `$$` for
	// none end that word at its quote, hold the one after and ask,
	// as they did when they were made alone.
	it("is asked about past a `$$` whose brace is taken for none", () => {
		const command = `echo "$\${x" ; echo "\${y#'"'}" ; ${DELETE} ; echo "}"`;

		expect(grave(command)).not.toEqual([]);
	});

	// A `$` a backslash stands before is a letter, and two before a
	// third are bash's number: the `${` after either holds its quote.
	it.each([
		`echo "\\$\${x#'"'}" ; ${DELETE}`,
		`echo "$$\${x#'"'}" ; ${DELETE}`,
	])("holds one after a `$` that is no `$$`'s first: %s", (command) => {
		expect(grave(command)).not.toEqual([]);
	});

	// The same beside a `$$` that is one, where only the reading that
	// tells them apart finds what bash runs: one backslash makes the
	// `$` after it a letter, and two leave the `$$` bash's number.
	it.each([
		`echo "$\${a"\necho "\\$\${x#'"'}" ; ${DELETE} ; echo }`,
		`echo "\\\\$\${a"\necho "\${x#'"'}" ; ${DELETE} ; echo }`,
	])("counts the backslashes before a `$$` beside one: %s", (command) => {
		expect(grave(command)).not.toEqual([]);
	});

	// Bash reads none of it, the second word's quote being matched by
	// none. A reading that holds the first word's quote ends the
	// second at its next one, where nothing closes its `${`.
	it("is asked about past a held quote and a `${` that nothing closes", () => {
		const command = `echo "\${x#'"'}" ; echo "\${a" ; ${DELETE}`;

		expect(grave(command)).not.toEqual([]);
	});

	// Measured: 31 ms, 213 ms and 22 ms. The first took 4.7 s where
	// each was looked through to the text's end, and the second
	// 14.8 s where each was from every word before its end.
	it.each([
		["nothing closes", `echo "${"${a ".repeat(20_000)}" ; ${DELETE}`],
		[
			"a brace far past its word closes",
			`echo ${'"${a" '.repeat(20_000)}${"}".repeat(20_000)} ; ${DELETE}`,
		],
		[
			"a quote read as one runs on past",
			`echo ${`"\${a'" `.repeat(20_000)} ; ${DELETE}`,
		],
	])("looks once through each `${` that %s", (_, command) => {
		const before = process.cpuUsage();
		expect(grave(command)).not.toEqual([]);
		expect(process.cpuUsage(before).user / 1e6).toBeLessThan(3);
	});

	/** A text of the letters such an end is looked for among, by `seed`. */
	const lettered = (seed: number) => {
		const letters = ["${", "}", '"', "'", "\\", "$'", "a", " ", "$${"];
		let [text, next] = ["", seed];
		for (let at = 0; at < 40; at++) {
			next = (next * 1_103_515_245 + 12_345) % 2_147_483_648;
			text += letters[next % letters.length];
		}
		return text;
	};

	// The ends kept from one walk are those a walk from each finds.
	it("finds each end it kept where a walk from there finds it", () => {
		const parted: string[] = [];
		for (let seed = 1; seed <= 400; seed++) {
			const text = lettered(seed);
			for (const quotes of [true, false]) {
				const known = new Map<number, number>();
				for (
					let at = text.indexOf("${");
					at >= 0;
					at = text.indexOf("${", at + 1)
				) {
					const end = parameterEnd(text, at, quotes, known);
					if (end !== parameterEnd(text, at, quotes)) parted.push(text);
				}
				for (const [at, end] of known)
					if (end !== parameterEnd(text, at, quotes)) parted.push(text);
			}
		}

		expect(parted).toEqual([]);
	});
});

// Run under bash 5.3.20 as those above: bash runs the call of each,
// and each is found by one reading alone of those made with a quote
// held.
describe("a reading made with a quote held", () => {
	it.each([
		// A quote read as one: the `}` it holds ends nothing.
		`echo "\${x#'}'"'"}" ; ${DELETE}`,
		// A quote read as a letter, where one read as a quote runs to
		// the text's end and finds no end to hold to.
		`echo "\${x#\`echo "\`'"'}" ; ${DELETE} ; echo 'x'`,
		// Made too where a quote kept a `${` in no quotes from ending.
		`echo \${a:-'}'} ; echo "\${x:-"\\" # $(${DELETE})"}"`,
		// Made as bash has a `$'...'`, which alone comes to the word.
		`echo $'\\'' "\${x:-"\\" # $(${DELETE})"}"`,
	])("finds what bash runs: %s", (command) => {
		expect(grave(command)).not.toEqual([]);
	});

	// Two made as bash, a quote read as one and as a letter, and the
	// whole set again: its own and one more for the quote it held.
	// With a `$$` before a brace the set is made a third time.
	it("stands among those main never made, and is made for no other text", () => {
		const held = callReadings(`echo "\${x#'"'}" ; ${DELETE}`);
		expect(held.asEver).toHaveLength(1);
		expect(held.late).toHaveLength(4);
		expect(held.asBash).toEqual(held.late);
		expect(held.asMain).toBeDefined();
		const numbered = `echo "$\${x#'"'}" ; ${DELETE}`;
		expect(callReadings(numbered).late).toHaveLength(5);
		// And one more of the set where it meets a dollar-quoted string.
		const met = `echo $'a' "\${x#'"'}" ; ${DELETE}`;
		expect(callReadings(met).late).toHaveLength(5);
		expect(callReadings(`echo "\${x}" ; ${DELETE}`).late).toEqual([]);
		// Nor for a `${` that nothing closes, which holds nothing.
		expect(callReadings(`echo "\${x:-" ; ${DELETE}`).late).toEqual([]);
	});

	// Bash takes a held quote off the word it hands on, so a reader of
	// the word's letters is given them as bash makes them.
	it("hands a word on without the quotes it held", () => {
		const seen = { held: false, numbered: false };
		const reading = { ...UNREAD, kept: true, seen };
		const script = `curl "\${x:-"-X"} \${y:-"a"}"`;
		const found = shellCommands(script, 0, undefined, reading);
		expect(found[0]?.words.map((word) => word.text)).toEqual([
			"curl",
			"${x:--X} ${y:-a}",
		]);
	});
});

// Run under bash 5.3.20 as those above: bash runs the call of each
// but the last. Each needs a quote held and a reading made for
// another cause as well: a bracket ended sooner or held farther, the
// lines below a name, a word after many a `${` nothing closes. Where
// the quote was held in two readings made for it alone, none had
// both, and the call went unasked.
describe("a call past a held quote that only one reading of several comes to", () => {
	const HELD = `echo "\${x#'"'}"`;

	it.each([
		// A `$( )` that only the reading ending it sooner ends at its `)`.
		`${HELD} "$(: # "\n)" ; ${DELETE}`,
		`echo "\${x#'"'}$(echo a # it's\n)" ; ${DELETE}`,
		`echo "$(echo a # it's\n)" ; ${HELD} ; ${DELETE}`,
		`${HELD} ; echo "$(: # '\n)" ; ${DELETE}`,
		// One that only the reading holding it farther holds to its `)`.
		`${HELD} ; echo $(: # ) "\n ${DELETE} \n)`,
		// The lines below a name bash may read otherwise.
		`${HELD} ; cat <<$(x)\nbody\n$(x)\n${DELETE}\n`,
		// Past more `${` that nothing closes than were once looked for.
		`echo ${`"\${a#'\${'}" `.repeat(8)}; ${HELD} ; ${DELETE}`,
		`${`echo "\${a:-$(echo '\${\${')}" ; `.repeat(16)}${HELD} ; ${DELETE}`,
		// Bash runs none: the word names no program. Read as ever, a
		// backslash in double quotes goes, and it was asked about so.
		`${HELD} ; "\\gcloud" projects delete acme-prod`,
	])(
		"is asked about, every reading made with the quote held: %s",
		(command) => {
			expect(grave(command)).not.toEqual([]);
		},
	);
});
