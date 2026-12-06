import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { shellTextOf } from "../../../../lib/core/internal/guardian/cloud-argv.ts";
import {
	spend,
	tallied,
	withinBudget,
} from "../../../../lib/core/internal/guardian/cloud-read-budget.ts";
import { mostCloudChanges } from "../../../../lib/core/internal/guardian/production-cloud-gate.ts";

const SSH = "gcloud compute ssh db-1 --project=acme-prod";
const INNER = "gcloud projects delete x";

// The round on the granted list's third mend: the count a yes for one
// change is held to had no case of its own, nor its sum's end.
describe("the most changes any one reading of a command holds", () => {
	it.each([
		[0, "gcloud projects list"],
		[1, "gcloud projects delete acme-prod"],
		[1, `${SSH} --command='psql -c "DROP TABLE t"'`],
		// One change that reads more than one way is still one.
		[1, `${SSH} --command='echo \${A:-\${B}}'`],
		[2, `${SSH} --command='${INNER}'`],
		[2, `gcloud projects delete a; ${INNER}`],
	])("counts %i in `%s`", (count, command) => {
		expect(mostCloudChanges(command)).toBe(count);
	});

	it.each([
		["as main read it", `${SSH} --command='echo \${A:-\${B}; ${INNER}}'`],
		["as bash reads it", `${SSH} --command="echo $'\\\\'' ; ${INNER} #'"`],
	])("counts a second change one reading alone holds, %s", (_, command) => {
		expect(mostCloudChanges(command)).toBeGreaterThan(1);
	});

	// The round on the fifth mend: what is read beside a text's own
	// reading is left out where its sum runs out, and said nowhere.
	it.each([
		["a reading as bash", `${SSH} --command="echo $'\\\\'' ; ${INNER} #'"`],
		["a guess at what braces hold", `${SSH} --command='echo \${ ${INNER}; }'`],
		["a here-document", `${SSH} --command='cat <<E\n$(${INNER})\nE'`],
	])(
		"says no count, and never fewer, where the sum for %s runs out",
		(_, command) => {
			const whole = mostCloudChanges(command);
			const said = new Set<number | undefined>();
			for (let left = 0; left <= 800; left += 1) {
				said.add(mostCloudChanges(command, { left }));
			}
			expect(whole).toBeGreaterThan(1);
			expect([...said].sort()).toEqual([whole, undefined]);
		},
	);

	// Stated in the door's README: a call more than eight scripts deep
	// is opened by no reading, so it is in no count.
	it("counts a change eight scripts deep, and none a script deeper", () => {
		const handed = (script: string) =>
			`eval "${script.replace(/[\\"$`]/g, "\\$&")}"`;
		const deep = (evals: number) => {
			const script = Array.from({ length: evals }).reduce<string>(
				handed,
				INNER,
			);
			return [...SSH.split(" "), `--command=${script}`];
		};
		expect(mostCloudChanges(shellTextOf(deep(7)))).toBe(2);
		expect(mostCloudChanges(shellTextOf(deep(8)))).toBe(1);
	});

	it("says no count where only its reading as bash was cut short", () => {
		const spent = () => ({ left: 1_000_000, asBash: { left: 0, cut: 0 } });
		const command = `${SSH} --command="echo $'\\\\'' ; ${INNER} #'"`;
		expect(mostCloudChanges(command, spent())).toBeUndefined();
		// Words no reading as bash is made of are counted all the same.
		expect(mostCloudChanges(`${SSH} --command='${INNER}'`, spent())).toBe(2);
	});
});

/** A reading that runs out of its sum, and is left out. */
const runsOut = () => withinBudget(() => spend({ left: 0 }, 1));

// The count above is none where any reading under it ran out, which
// it hears of by a tally its own for as long as it reads.
describe("a tally of the readings that ran out of their sum", () => {
	it("counts each under it, beside what was read", () => {
		const read = () => [runsOut(), runsOut()].length;

		expect(tallied(read)).toEqual({ found: 2, ranOut: 2 });
	});

	it("counts none where each was paid for", () => {
		const paid = () => withinBudget(() => spend({ left: 1 }, 1));

		expect(tallied(paid).ranOut).toBe(0);
	});

	it("counts one under a tally within it for both", () => {
		expect(tallied(() => tallied(runsOut).ranOut)).toEqual({
			found: 1,
			ranOut: 1,
		});
	});

	it("counts for both where the one within ends by a throw", () => {
		const thrown = () =>
			withinBudget(() =>
				tallied(() => {
					runsOut();
					spend({ left: 0 }, 1);
				}),
			);

		expect(tallied(thrown).ranOut).toBe(2);
	});

	it("keeps nothing of one tally for the next", () => {
		tallied(runsOut);

		expect(tallied(() => "read")).toEqual({ found: "read", ranOut: 0 });
	});

	// A sum's end caught anywhere else leaves a reading out unheard.
	it("hears of every place the guard's readings catch a sum's end", () => {
		const folder = join(
			import.meta.dirname,
			"../../../../lib/core/internal/guardian",
		);
		const catches = readdirSync(folder).filter((file) =>
			readFileSync(join(folder, file), "utf8").includes(
				"instanceof ReadBudgetSpent",
			),
		);

		// The second holds a statement too long to read as grave, and
		// leaves nothing out.
		expect(catches).toEqual(["cloud-read-budget.ts", "cloud-request-sql.ts"]);
	});
});
