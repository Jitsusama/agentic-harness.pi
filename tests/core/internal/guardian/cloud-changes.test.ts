import { describe, expect, it } from "vitest";
import { ReadBudgetSpent } from "../../../../lib/core/internal/guardian/cloud-read-budget.ts";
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

	it("counts no fewer where its sum runs out: it stops there", () => {
		const command = `${SSH} --command="echo $'\\\\'' ; ${INNER} #'"`;
		const whole = mostCloudChanges(command);
		const counted = new Set<number>();
		let stopped = 0;
		for (let left = 0; left <= 600; left += 5) {
			try {
				counted.add(mostCloudChanges(command, { left }));
			} catch (error) {
				if (!(error instanceof ReadBudgetSpent)) throw error;
				stopped += 1;
			}
		}
		expect([...counted]).toEqual([whole]);
		expect(stopped).toBeGreaterThan(20);
	});
});
