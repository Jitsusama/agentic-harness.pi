import { describe, expect, it } from "vitest";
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

	it("is read both ways before a redirection bash gives no name to", () => {
		// Bash leaves the braces a word before `&>`: reading it as a
		// descriptor too counts a delete it doesn't run, never one less.
		const script = "kubectl {fd}&>log delete ns prod";
		expect(commands(script)).toContain("kubectl {fd} delete ns prod");
		expect(commands(script)).toContain(DELETE);
	});

	it("leaves a number before a redirection the descriptor it was", () => {
		expect(commands("kubectl 2>log delete ns prod")).toEqual([DELETE]);
	});
});

describe("braces that name no descriptor", () => {
	it.each([
		["hold a number", "kubectl {1}>log delete ns prod", "{1}"],
		["hold a dash", "kubectl {fd-x}>log delete ns prod", "{fd-x}"],
		["follow a letter", "kubectl x{fd}>log delete ns prod", "x{fd}"],
		["come before a letter", "kubectl {fd}x>log delete ns prod", "{fd}x"],
		["stand in quotes", 'kubectl "{fd}">log delete ns prod', "{fd}"],
		["follow a backslash", "kubectl \\{fd}>log delete ns prod", "{fd}"],
		["hold a quoted letter", 'kubectl {f"d"}>log delete ns prod', "{fd}"],
		["stand a blank before it", "kubectl {fd} >log delete ns prod", "{fd}"],
		["stand before no redirection", "kubectl {fd} delete ns prod", "{fd}"],
	])("stay a word where they %s", (_, script, word) => {
		expect(commands(script)).toEqual([`kubectl ${word} delete ns prod`]);
		expect(grave(script)).toBe(0);
	});
});
