import { describe, expect, it } from "vitest";
import { judgeProductionCloud } from "../../../../../lib/core/internal/guardian/production-cloud-gate.ts";

const GONE = "projects delete acme-prod";
const LISTED = { projects: [{ id: "acme-prod", number: "111122223333" }] };

/** Whether the gate finds a grave call that deletes the project. */
const found = (script: string) =>
	(judgeProductionCloud(script, LISTED)?.grave ?? []).some((one) =>
		one.includes("delete acme-prod"),
	);

/** A script that sets a name, then uses it while a heredoc is written. */
const WRITTEN = `:;K=gcloud\ncat <<E\n$($K ${GONE})\nE`;

// Where a command stands is part of what it means: a name used after
// it is set runs the program it holds. A change that said a command a
// reader found again only once, by its words, left a use standing
// before its set, or dropped the one that ran for one worded alike
// that did not, and each of these read as no call at all.
describe("a command found again by another reading", () => {
	it.each([
		["a ( )", `(eval '${WRITTEN}')`],
		["a $( )", `echo $(eval '${WRITTEN}')`],
		["a shell's -c inside a ( )", `(bash -c '${WRITTEN}')`],
	])("keeps a use after its set inside %s", (_, script) => {
		expect(found(script)).toEqual(true);
	});

	it("is not hidden by an assignment whose value is named eval", () => {
		const decoy = `A=/eval B=';$K ${GONE};K=gcloud #'`;
		expect(found(`${decoy} eval ':;K=gcloud;$K ${GONE}'`)).toEqual(true);
	});

	it("is not hidden by an eval that is another program's word", () => {
		const wrap = `r() { shift 2; "$@"; }`;
		const decoy = `r eval ';$K ${GONE};K=gcloud #'`;
		expect(found(`${wrap}; ${decoy} eval ':;K=gcloud;$K ${GONE}'`)).toEqual(
			true,
		);
	});

	it("is not hidden by a quoted word that holds a line break and a tab", () => {
		const decoy = `A=/eval B=";'gcloud\nfalse\tprojects' delete acme-prod #"`;
		expect(found(`${decoy} eval "'gcloud' ${GONE}"`)).toEqual(true);
	});

	it("counts each delete an eval runs beside a decoy worded alike", () => {
		const decoy = `A=/eval B=';gcloud ${GONE} #'`;
		const thrice = `gcloud ${GONE}; gcloud ${GONE}; gcloud ${GONE}`;
		const grave =
			judgeProductionCloud(`${decoy} eval '${thrice}'`, LISTED)?.grave ?? [];
		expect(grave.length).toBeGreaterThanOrEqual(3);
	});
});
