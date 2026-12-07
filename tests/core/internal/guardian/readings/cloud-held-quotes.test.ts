import { describe, expect, it } from "vitest";
import { shellCommands } from "../../../../../lib/core/internal/guardian/cloud-shell.ts";
import { shellAsMain } from "../../../../../lib/core/internal/guardian/cloud-shell-readings.ts";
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
	// text. But main's reading, which ends the word at each quote, is
	// made beside this one wherever a quote is held, so that nothing
	// asked about before goes unasked: the end found here is a guess
	// where a backtick pair or a `$(...)` inside holds a quote.
	it("is asked about still where only main's reading finds it", () => {
		expect(grave(`echo "\${x:-" ; ${DELETE} ; echo "}"`)).not.toEqual([]);
	});

	it.each([
		// The end found is past the call, a backtick's quote taken for
		// the word's: main's reading ends the word where bash does,
		`echo "\${x:-\`echo '\`"}"}" ; ${DELETE} ; echo "'}"`,
		// and here the one that takes each quote for a letter does.
		`echo "\${x#\`echo "\`'"'}" ; ${DELETE} ; echo "'}"`,
	])("is asked about where a held quote misleads the end: %s", (command) => {
		expect(grave(command)).not.toEqual([]);
	});

	// Bash takes a held quote off the word it hands on, so a reader of
	// the word's letters is given them as bash makes them.
	it("hands a word on without the quotes it held", () => {
		const found = shellCommands(`curl "\${x:-"-X"}" "\${y:-'a'}"`);
		expect(found[0]?.words.map((word) => word.text)).toEqual([
			"curl",
			"${x:--X}",
			"${y:-'a'}",
		]);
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
