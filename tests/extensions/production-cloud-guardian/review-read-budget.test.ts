/**
 * A command whose own words nest to more reading than the guard does
 * is never read on until the session's host ends, and never let by
 * for its cost: it is held to the gravest it may be, in every
 * production project, and the person is asked.
 */

import { afterEach, describe, expect, it } from "vitest";
import {
	createProductionCloudGuardian,
	explain,
	refusalLine,
} from "../../../extensions/production-cloud-guardian/review.ts";
import {
	declareGuards,
	GUARDS,
} from "../../../lib/internal/guardian/guards.ts";
import { clear } from "../../../lib/internal/guardian/registry.ts";

// Two made-up production projects, as the person's settings would name them.
const guardian = createProductionCloudGuardian(
	() => ({
		projects: [
			{ id: "acme-prod", number: "111122223333" },
			{ id: "acme-pay", number: "444455556666" },
		],
	}),
	() => {},
);

type Ctx = Parameters<typeof guardian.review>[1];
const headless = { hasUI: false } as unknown as Ctx;

/** `call` behind a row of `eval`, each of which bash reads again. */
function nested(evals: number, call: string): string {
	return `${"eval ".repeat(evals)}${call}`;
}

/** `script` inside `deep` command substitutions, one in the next. */
const within = (script: string, deep: number) =>
	`${"echo $(".repeat(deep)}${script}${")".repeat(deep)}`;

/** `script` inside `deep` subshells, one in the next. */
const bracketed = (script: string, deep: number) =>
	`${"( ".repeat(deep)}${script}${" )".repeat(deep)}`;

const DELETE = "gcloud compute instances delete cp-1 --project acme-prod";
const LIST = "gcloud compute instances list --project acme-prod";
const MARK =
	"(not read whole: its words nest to more reading than this guard does)";

afterEach(() => clear());

describe("a command whose words nest to more reading than the guard does", () => {
	it("is detected, a change or a read alike, since neither was read", () => {
		expect(guardian.detect(nested(24, DELETE))).toEqual(true);
		expect(guardian.detect(nested(24, LIST))).toEqual(true);
	});

	it("is held grave in every production project, its calls unsaid", () => {
		const held = guardian.parse(nested(24, DELETE));

		expect(held).toMatchObject({
			command: nested(24, DELETE),
			projects: ["acme-prod", "acme-pay"],
			writes: [MARK],
			grave: [MARK],
			scripts: [],
		});
	});

	it("is said as not read whole to the person and to the agent", () => {
		const held = guardian.parse(nested(24, DELETE));
		if (!held) throw new Error("a command not read whole was let by");

		expect(explain(held)).toContain("It isn't read whole:");
		expect(explain(held)).toContain(MARK);
		expect(refusalLine(held)).toContain("It isn't read whole:");
		expect(refusalLine(held).split("\n")).toHaveLength(1);
	});

	it("is refused where there is no screen to ask on", async () => {
		declareGuards(GUARDS.productionCloud);
		const held = guardian.parse(nested(24, LIST));
		if (!held) throw new Error("a command not read whole was let by");

		const result = await guardian.review(held, headless);
		const reason = result && "reason" in result ? result.reason : "";
		expect(result).toMatchObject({ block: true });
		expect(reason.split("\n")[0]).toBe(refusalLine(held));
		expect(reason.split("\n")[1], "no typed line is read for it").toContain(
			"one of its calls isn't read for sure",
		);
	});
});

describe("a command read whole within what the guard reads", () => {
	it("is judged by its calls, a dozen deep", () => {
		const held = guardian.parse(nested(12, DELETE));

		expect(guardian.detect(nested(12, DELETE))).toEqual(true);
		expect(held?.projects).toEqual(["acme-prod"]);
		expect(held?.grave).not.toContain(MARK);
		expect(explain(held ?? { ...EMPTY })).not.toContain("isn't read whole");
		expect(guardian.detect(nested(12, LIST))).toEqual(false);
		expect(guardian.parse(nested(12, LIST))).toBeNull();
	});

	// The deepest shapes the guard is held to finding a delete in
	// (readings/cloud-deep-hands.test.ts) are found here by their own
	// calls: none of them costs more than the guard reads.
	it.each([
		[
			"behind nine words only named eval, by its path",
			`${"A=/eval B=' #' ".repeat(9)}eval './sdk/gcloud projects delete acme-prod'`,
		],
		[
			"behind nine evals, a word that runs the next, and one more",
			`${"eval ".repeat(9)}command eval ./gcloud projects delete acme-prod`,
		],
		[
			"behind such a word between two evals eight scripts deep",
			within("eval command eval ./gcloud projects delete acme-prod", 8),
		],
		[
			"in braces bash runs, handed to an eval seven brackets deep",
			bracketed(`eval 'echo "\${ gcloud projects delete acme-prod; }"'`, 7),
		],
		[
			"its program spelled by a code, handed to a shell eight scripts deep",
			within(`bash -c "\\$'\\x67cloud' projects delete acme-prod"`, 8),
		],
		[
			"its program spelled by a code, handed on twice seven scripts deep",
			within(
				`bash -c 'bash -c "\\$'\\''\\\\147cloud'\\'' projects delete acme-prod"'`,
				7,
			),
		],
		[
			"in a heredoc a shell fills, inside another's",
			`echo $(bash -c 'cat <<EOF\n$(bash -c "cat <<E2\n\\$(gcloud projects delete acme-prod)\nE2\n")\nEOF\n')`,
		],
	])("reads a delete %s whole", (_what, script) => {
		const held = guardian.parse(script);

		expect(held?.grave).not.toHaveLength(0);
		expect(held?.grave).not.toContain(MARK);
		expect(held?.projects).toEqual(["acme-prod"]);
	});
});

describe("a guard told of no production project", () => {
	const none = createProductionCloudGuardian(
		() => ({ projects: [] }),
		() => {},
	);

	it("reads nothing of a command, however it nests", () => {
		expect(none.detect(nested(24, DELETE))).toEqual(false);
		expect(none.parse(nested(24, DELETE))).toBeNull();
	});
});

/** Findings that hold nothing, for a command the guard let by. */
const EMPTY = {
	command: "",
	projects: [],
	pointed: [],
	writes: [],
	grave: [],
};
