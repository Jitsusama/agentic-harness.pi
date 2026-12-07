import { describe, expect, it } from "vitest";
import { shellCommands } from "../../../../../lib/core/internal/guardian/cloud-shell.ts";
import { UNREAD } from "../../../../../lib/core/internal/guardian/cloud-shell-beside.ts";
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
	// the word ends at its next quote: bash runs none of these.
	it.each([
		`echo "$\${x:-" '$(${DELETE})' "}"`,
		`echo "\\\\$\${x:-" '$(${DELETE})' "}"`,
	])("holds no quote after a `$$`: %s", (command) => {
		expect(grave(command)).toEqual([]);
	});

	// A `$` a backslash stands before is a letter, and two before a
	// third are bash's number: the `${` after either holds its quote.
	it.each([
		`echo "\\$\${x#'"'}" ; ${DELETE}`,
		`echo "$$\${x#'"'}" ; ${DELETE}`,
	])("holds one after a `$` that is no `$$`'s first: %s", (command) => {
		expect(grave(command)).not.toEqual([]);
	});

	// Measured: 60 ms so bounded, and 4.7 s where each of the 20,000
	// was looked through to the text's end.
	it("looks for the end of few `${` that nothing closes", () => {
		const command = `echo "${"${a ".repeat(20_000)}" ; ${DELETE}`;
		const before = process.cpuUsage();
		expect(grave(command)).not.toEqual([]);
		expect(process.cpuUsage(before).user / 1e6).toBeLessThan(2);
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

	it("stands among those main never made, and is made for no other text", () => {
		const held = callReadings(`echo "\${x#'"'}" ; ${DELETE}`);
		expect(held.late).toHaveLength(2);
		expect(held.asBash).toEqual(held.late);
		expect(callReadings(`echo "\${x}" ; ${DELETE}`).late).toEqual([]);
	});

	// Bash takes a held quote off the word it hands on, so a reader of
	// the word's letters is given them as bash makes them.
	it("hands a word on without the quotes it held", () => {
		const reading = { ...UNREAD, kept: true, seen: { held: false } };
		const script = `curl "\${x:-"-X"} \${y:-"a"}"`;
		const found = shellCommands(script, 0, undefined, reading);
		expect(found[0]?.words.map((word) => word.text)).toEqual([
			"curl",
			"${x:--X} ${y:-a}",
		]);
	});
});
