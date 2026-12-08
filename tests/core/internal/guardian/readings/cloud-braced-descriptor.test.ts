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

/** The same, apart: what each reading of `script` runs. */
const perReading = (script: string) =>
	shellReadings(script).map((reading) =>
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
	// Dropped alone, the word after it was taken for what `-n` names,
	// and the delete was read in no reading; a shell that names one
	// there drops it, so it is read beside.
	it.each([
		["braces before a write of both", "{x}&>log", "{x}"],
		["braces before an append of both", "{x}&>>log", "{x}"],
		["a number before a write of both", "2&>log", "2"],
		["a number before an append of both", "2&>>log", "2"],
		["an element before a write of both", "{a[0]}&>log", "{a[0]}"],
	])("is a word of the command first as %s", (_, met, word) => {
		const script = `kubectl -n ${met} delete ns prod`;
		expect(commands(script)).toEqual([
			`kubectl -n ${word} delete ns prod`,
			"kubectl -n delete ns prod",
		]);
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

// Shells part on these. Each row was run with a stand-in that said
// its words: bash 5.3.20 gave it `delete` for the braces, where
// dash 0.5.13.3 and busybox 1.37.0's ash gave it the braces too;
// dash gave it `12`, which bash and busybox took for a descriptor,
// and bash a number too wide for one. What else a shell does with
// the text says nothing of which it is, as that dash and that ash
// read a `$'...'` and no `{fd}`, so no reading stands for one
// shell: each holds the command both ways.
describe("a word one shell takes for a descriptor and another hands on", () => {
	it.each([
		["braces", "kubectl {fd}>log delete ns prod", "{fd}"],
		["an element", "kubectl {a[0]}>log delete ns prod", "{a[0]}"],
		["an element of quotes", 'kubectl {a[""]}>log delete ns prod', "{a[]}"],
		["two digits", "kubectl 12>log delete ns prod", "12"],
		[
			"a number too wide",
			"kubectl 99999999999>log delete ns prod",
			"99999999999",
		],
		["braces by bash's quote", "kubectl {fd}>log $'delete' ns prod", "{fd}"],
	])(
		"is read with it and without in every reading, as %s",
		(_, script, word) => {
			const readings = perReading(script);
			const both = readings.filter(
				(all) =>
					all.some((one) => one.startsWith(`kubectl ${word} `)) &&
					all.some((one) => one.startsWith("kubectl ") && !one.includes(word)),
			);
			expect(both).toEqual(readings);
			expect(grave(script)).toBeGreaterThan(0);
		},
	);

	// The delete here is the one a shell that hands the word on
	// runs, in the namespace of that word: without the word, the
	// verb is what `-n` names and nothing is deleted.
	it.each([
		["braces", "kubectl -n {fd}>log delete ns prod"],
		["braces by bash's quote", "kubectl -n {fd}>log $'delete' ns prod"],
		["an element in quotes", `kubectl -n "{a[0]}">log $'delete' ns prod`],
		["two digits", "kubectl -n 12>log delete ns prod"],
		["a number too wide", "kubectl -n 99999999999>log delete ns prod"],
	])("has the delete read where the word is kept, as %s", (_, script) => {
		expect(grave(script)).toBeGreaterThan(0);
	});

	it("reads two of them each way apart, the whole command first", () => {
		expect(commands("kubectl {fd}>log {gd}>log2 delete ns prod")).toEqual([
			"kubectl {fd} {gd} delete ns prod",
			"kubectl {gd} delete ns prod",
			"kubectl {fd} delete ns prod",
			DELETE,
		]);
	});

	// One shell takes one such word and hands the other on: run with
	// a stand-in, dash 0.5.13.3 and zsh 5.9.2 handed on `12` and
	// busybox 1.37.0's ash and bash took it; zsh and bash took
	// `{fd}` and dash and ash handed it on; and bash hands on a
	// number too wide beside braces it takes.
	it.each([
		["braces kept by a number gone", "kubectl -n 12>l {fd}>l delete ns prod"],
		["a number kept by braces gone", "kubectl {fd}>l -n 12>l delete ns prod"],
		[
			"a number too wide by braces gone",
			"kubectl {fd}>l -n 99999999999>l delete ns prod",
		],
	])("has the delete one shell runs of two such words, as %s", (_, script) => {
		expect(grave(script)).toBeGreaterThan(0);
	});

	// Past four such words a command is read by their kind: every
	// number one way and every name in braces one way.
	it("reads more than four of them by kind", () => {
		const script = "kubectl {a}>l {b}>l {c}>l {d}>l -n 12>l delete ns prod";
		expect(commands(script)).toEqual([
			"kubectl {a} {b} {c} {d} -n 12 delete ns prod",
			"kubectl {a} {b} {c} {d} -n delete ns prod",
			"kubectl -n 12 delete ns prod",
			"kubectl -n delete ns prod",
		]);
		expect(grave(script)).toBeGreaterThan(0);
	});

	it("reads more than four of one kind two ways and no more", () => {
		const script = "kubectl {a}>l {b}>l {c}>l {d}>l {e}>l delete ns prod";
		expect(commands(script)).toEqual([
			"kubectl {a} {b} {c} {d} {e} delete ns prod",
			DELETE,
		]);
	});

	// Before `&>` bash hands a number or braces on. Run with a
	// stand-in, busybox 1.37.0's ash took `2` and `12` there for a
	// descriptor, and zsh 5.9.2 took `2` and `{fd}`.
	it.each([
		["one digit", "2"],
		["two digits", "12"],
		["braces", "{fd}"],
	])("is read both ways before a write of both, as %s", (_, word) => {
		const script = `kubectl ${word}&>log delete ns prod`;
		expect(commands(script)).toEqual([
			`kubectl ${word} delete ns prod`,
			DELETE,
		]);
		expect(grave(script)).toBeGreaterThan(0);
	});

	it("keeps a number in quotes a word before a write of both", () => {
		expect(commands('kubectl "2"&>log delete ns prod')).toEqual([
			"kubectl 2 delete ns prod",
		]);
	});

	// Run with a stand-in, zsh 5.9.2 took `{é}` and `{1}` for a
	// descriptor, which bash hands on.
	it.each([
		["a letter past ASCII", "{é}"],
		["a digit", "{1}"],
	])("reads braces around %s both ways", (_, word) => {
		const script = `kubectl ${word}>log delete ns prod`;
		expect(commands(script)).toEqual([
			`kubectl ${word} delete ns prod`,
			DELETE,
		]);
	});

	it("reads the script a command hands on where it bears such a word", () => {
		expect(grave("bash {fd}>log -c 'kubectl delete ns prod'")).toBeGreaterThan(
			0,
		);
	});

	it("reads a here-document's both ways too", () => {
		const script = `kubectl -n 12<<EOF delete ns prod ${THERE}\nx\nEOF`;
		expect(commands(script)).toContain(`kubectl -n 12 delete ns prod ${THERE}`);
		expect(graveAsIs(script)).toBeGreaterThan(0);
	});

	it("drops one digit in every reading, as every shell does", () => {
		const script = "kubectl -n 2>log delete ns prod";
		expect(commands(script)).toEqual(["kubectl -n delete ns prod"]);
		expect(grave(script)).toBe(0);
	});

	it("keeps a command that is such a word alone", () => {
		expect(commands("{fd}>log")).toEqual(["{fd}"]);
	});

	it("reads no command where a descriptor is all there is", () => {
		expect(commands("echo a; 2>log; echo b")).toEqual(["echo a", "echo b"]);
	});

	// The shell that writes a here-document's body runs what the
	// body asks for before the command the body feeds.
	it("puts what a here-document's writer runs before both", () => {
		const script =
			"kubectl {fd}>log get pods <<EOF; echo after\n$(echo x)\nEOF";
		expect(commands(script)).toEqual([
			"echo x",
			"kubectl {fd} get pods",
			"kubectl get pods",
			"echo after",
		]);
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
		["an element by a name", "gcloud projects {a[$i]}>log delete acme-prod"],
		[
			"an element by a name in braces",
			"gcloud projects {a[${i}]}>log delete acme-prod",
		],
	])("is the descriptor of %s", (_, script) => {
		expect(flat(script)).toContain(GONE);
		expect(graveAsIs(within(script, 9))).toBeGreaterThan(0);
	});

	// What a shell that hands the word on runs, read flat: the
	// redirection gone and the word left, a brace a blank.
	it.each([
		["braces", "kubectl -n {fd}>log delete ns prod", "fd"],
		["two digits", "kubectl -n 12>log delete ns prod", "12"],
		["braces by a number", "kubectl -n 12>l {fd}>l delete ns prod", "fd"],
		["a number by braces", "kubectl {fd}>l -n 12>l delete ns prod", "12"],
		["one digit before both", "kubectl 2&>log -n x delete ns prod", "x"],
		["braces before both", "kubectl {fd}&>log -n x delete ns prod", "x"],
		[
			"a digit before both by braces",
			"kubectl -n {fd}>l 2&>l delete ns prod",
			"fd",
		],
		[
			"braces before both by a number",
			"kubectl -n 12>l {fd}&>l delete ns prod",
			"12",
		],
		["both gone", "kubectl -n x 12>l {a[0]}>l delete ns prod", "x"],
		["a letter past ASCII", "kubectl {é}>log -n x delete ns prod", "x"],
	])("has the delete where the word is kept, as %s", (_, script, word) => {
		expect(flat(script)).toContain(`kubectl -n ${word} delete ns prod`);
		expect(grave(within(script, 9))).toBeGreaterThan(0);
	});

	it("has the text that keeps a number and braces both", () => {
		const script = "kubectl -n {fd}>l --as 12>l delete ns prod";
		expect(flat(script)).toContain("kubectl -n fd --as 12 delete ns prod");
	});

	it("drops one digit in every text, as every shell does", () => {
		const texts = flat("kubectl -n 2>log delete ns prod");
		expect(texts).not.toContain("kubectl -n 2 delete ns prod");
	});

	// Each `{a[` that no `]` closes was walked from to the run's end.
	it("walks a run of unclosed elements once", () => {
		const began = performance.now();
		readFlat("{{a[".repeat(40_000));
		expect(performance.now() - began).toBeLessThan(2_000);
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
