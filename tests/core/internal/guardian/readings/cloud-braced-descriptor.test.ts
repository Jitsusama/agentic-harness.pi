import { describe, expect, it } from "vitest";
import { readFlat } from "../../../../../lib/core/internal/guardian/cloud-shell-beside.ts";
import { shellReadings } from "../../../../../lib/core/internal/guardian/cloud-shell-readings.ts";
import { judgeProductionCloud } from "../../../../../lib/core/internal/guardian/production-cloud-gate.ts";

const LISTED = { projects: [{ id: "acme-prod", number: "111122223333" }] };
const THERE = "--context gke_acme-prod_us_c";
const DELETE = "kubectl delete ns prod";

/** The commands `script` runs in any reading, each as its words. */
const commands = (script: string) =>
	shellReadings(script).flatMap((reading) =>
		reading.all.map((one) => one.words.map((w) => w.text).join(" ")),
	);

/** How many grave calls the gate finds in `script`, asked of prod. */
const grave = (script: string) =>
	judgeProductionCloud(`${script} ${THERE}`, LISTED)?.grave?.length ?? 0;

/** The same of a `script` that names prod itself, as it stands. */
const graveAsIs = (script: string) =>
	judgeProductionCloud(script, LISTED)?.grave?.length ?? 0;

/** What `script` read flat may run, each command as its words. */
const flat = (script: string) =>
	readFlat(script).map((one) => one.words.map((w) => w.text).join(" "));

/** `script` inside `deep` command substitutions, one in the next. */
const within = (script: string, deep: number) => {
	let text = script;
	for (let at = 0; at < deep; at++) text = `echo $(${text})`;
	return text;
};

// Bash gives the descriptor a redirection opens to the name in braces
// hard before it, and that `{name}` is then no word of the command.
// Each row was run under bash 5.3.20 with a stand-in for kubectl that
// said the words it was given: the rows read as a descriptor gave it
// `delete ns prod`, and the rows left a word gave it the braces too.
describe("a name in braces hard before a redirection", () => {
	it.each([
		["a write", "kubectl {fd}>log delete ns prod"],
		["an append", "kubectl {fd}>>log delete ns prod"],
		["a read", "kubectl {fd}<rows.txt delete ns prod"],
		["a read and write", "kubectl {fd}<>log delete ns prod"],
		["a write over a kept file", "kubectl {fd}>|log delete ns prod"],
		["a word read", "kubectl {fd}<<<x delete ns prod"],
		["a copy of another", "kubectl {fd}>&1 delete ns prod"],
		["a closing", "kubectl {fd}>&- delete ns prod"],
		["a closing of a read", "kubectl {fd}<&- delete ns prod"],
		["a name of an underscore and digits", "kubectl {_a9}>log delete ns prod"],
		["two of them", "kubectl {fd}>log {gd}>log2 delete ns prod"],
		["an array's element", "kubectl {a[0]}>log delete ns prod"],
		["an element by a sum", "kubectl {a[i+1]}>log delete ns prod"],
		["an element by a quoted word", 'kubectl {a["0"]}>log delete ns prod'],
		["an element by another's", "kubectl {a[b[1]]}>log delete ns prod"],
		["an element, appended to", "kubectl {a[0]}>>log delete ns prod"],
		["an element, a word read", "kubectl {a[0]}<<<x delete ns prod"],
		["an element over two lines", 'kubectl {a["\n0"]}>log delete ns prod'],
		["a write a line below", "kubectl {fd}\\\n>log delete ns prod"],
		["a name over two lines", "kubectl {f\\\nd}>log delete ns prod"],
		[
			"a write in a shell's script",
			"bash -c 'kubectl {fd}>log delete ns prod'",
		],
		["a write in a substitution", "echo $(kubectl {fd}>log delete ns prod)"],
		[
			"a write in a script in a script",
			`bash -c "bash -c 'kubectl {fd}>log delete ns prod'"`,
		],
	])("is the descriptor of %s, and the delete is read", (_, script) => {
		expect(commands(script)).toContain(DELETE);
		expect(grave(script)).toBeGreaterThan(0);
	});

	it.each([
		["before the command", "{fd}>log kubectl delete ns prod"],
		["after its last word", "kubectl delete ns prod {fd}>log"],
	])("is no word of a command it stands %s", (_, script) => {
		expect(commands(script)).toContain(DELETE);
	});

	it("is kept a word beside that, as a shell that isn't bash has it", () => {
		const script = "kubectl {fd}>log delete ns prod";
		expect(commands(script)).toContain("kubectl {fd} delete ns prod");
	});

	// The body of a here-document starts at the next line, so these
	// name prod on the command's own line.
	it.each([
		["a here-document", `kubectl {fd}<<EOF delete ns prod ${THERE}\nx\nEOF`],
		["one with tabs cut", `kubectl {fd}<<-EOF delete ns prod ${THERE}\nx\nEOF`],
		[
			"one of a quoted name",
			`kubectl {fd}<<'EOF' delete ns prod ${THERE}\nx\nEOF`,
		],
		["one, by a number", `kubectl 3<<EOF delete ns prod ${THERE}\nx\nEOF`],
		[
			"one, by an element",
			`kubectl {a[0]}<<EOF delete ns prod ${THERE}\nx\nEOF`,
		],
	])("is the descriptor of %s, and the delete is read", (_, script) => {
		expect(commands(script)).toContain(`${DELETE} ${THERE}`);
		expect(graveAsIs(script)).toBeGreaterThan(0);
	});

	// Bash gives `&>` and `&>>` no descriptor to name, so what stands
	// hard before one is a word of the command, a number too: each
	// row gave the stand-in `-n`, the word, then `delete ns prod`.
	// Dropped, the word after it was taken for what `-n` names, and
	// the delete was read in no reading.
	it.each([
		["braces before a write of both", "{x}&>log", "{x}"],
		["braces before an append of both", "{x}&>>log", "{x}"],
		["a number before a write of both", "2&>log", "2"],
		["a number before an append of both", "2&>>log", "2"],
		["an element before a write of both", "{a[0]}&>log", "{a[0]}"],
	])("is a word of the command as %s", (_, met, word) => {
		const script = `kubectl -n ${met} delete ns prod`;
		expect(commands(script)).toEqual([`kubectl -n ${word} delete ns prod`]);
		expect(grave(script)).toBeGreaterThan(0);
	});

	it("is a word before a write of both in the reading as bash too", () => {
		// The `$'...'` asks for the reading as bash has it, which is
		// the one that reads `delete`: it must keep the braces as well.
		expect(grave("kubectl -n {x}&>log $'delete' ns prod")).toBeGreaterThan(0);
	});

	it("leaves a number before a redirection the descriptor it was", () => {
		expect(commands("kubectl 2>log delete ns prod")).toEqual([DELETE]);
	});

	// Bash leaves each of these a word. The guard is told only the
	// word's letters and that some were quoted, which these share
	// with an element bash does take, so they are read both ways: a
	// delete more than bash runs is counted, never one less.
	it.each([
		["an element in quotes", 'kubectl "{a[0]}">log delete ns prod'],
		["an element's brackets in quotes", 'kubectl {a"[0]"}>log delete ns prod'],
		["two elements", "kubectl {a[0][1]}>log delete ns prod"],
		["letters between elements", "kubectl {a[x]y[z]}>log delete ns prod"],
	])("is read both ways as %s", (_, script) => {
		expect(commands(script)).toContain(DELETE);
		expect(commands(script).length).toBeGreaterThan(1);
	});
});

// Below the deepest script read, a text is read flat, by rules of
// its own: they took a number before a redirection away and left
// the braces, whose name was then read as the command's verb.
describe("a name in braces before a redirection, read flat", () => {
	const GONE = "gcloud projects delete acme-prod";

	it.each([
		["a write", "gcloud projects {fd}>log delete acme-prod"],
		["an append", "gcloud projects {fd}>>log delete acme-prod"],
		["a closing", "gcloud projects {fd}>&- delete acme-prod"],
		["an array's element", "gcloud projects {a[0]}>log delete acme-prod"],
	])("is the descriptor of %s", (_, script) => {
		expect(flat(script)).toContain(GONE);
		expect(judgeProductionCloud(within(script, 9), LISTED)).not.toBeNull();
	});

	// Read flat, a brace is a blank, so the name stands bare.
	it.each([
		["braces", "{x}", "x"],
		["a number", "2", "2"],
	])("keeps %s a word before a write of both", (_, met, word) => {
		const script = `gcloud projects ${met}&>log delete acme-prod`;
		expect(flat(script)).toContain(`gcloud projects ${word} delete acme-prod`);
	});

	it("takes a number before a here-string for its descriptor too", () => {
		const script = "gcloud projects 3<<<x delete acme-prod";
		expect(flat(script)).toContain("gcloud projects x delete acme-prod");
	});

	it("keeps the reading that leaves the braces a word beside it", () => {
		const script = "gcloud projects {fd}>log delete acme-prod";
		expect(flat(script)).toContain("gcloud projects fd log delete acme-prod");
	});
});

describe("braces that name no descriptor", () => {
	it.each([
		["hold a number", "kubectl {1}>log delete ns prod", "{1}"],
		["hold a dash", "kubectl {fd-x}>log delete ns prod", "{fd-x}"],
		["follow a letter", "kubectl x{fd}>log delete ns prod", "x{fd}"],
		["come before a letter", "kubectl {fd}x>log delete ns prod", "{fd}x"],
		["stand in quotes", 'kubectl "{fd}">log delete ns prod', "{fd}"],
		["name an element of nothing", "kubectl {a[]}>log delete ns prod", "{a[]}"],
		[
			"hold a letter past an element",
			"kubectl {a[0]x}>log delete ns prod",
			"{a[0]x}",
		],
		["are a number in quotes", 'kubectl "2">log delete ns prod', "2"],
		["follow a backslash", "kubectl \\{fd}>log delete ns prod", "{fd}"],
		["hold a quoted letter", 'kubectl {f"d"}>log delete ns prod', "{fd}"],
		["stand a blank before it", "kubectl {fd} >log delete ns prod", "{fd}"],
		["stand before no redirection", "kubectl {fd} delete ns prod", "{fd}"],
	])("stay a word where they %s", (_, script, word) => {
		expect(commands(script)).toEqual([`kubectl ${word} delete ns prod`]);
		expect(grave(script)).toBe(0);
	});
});
