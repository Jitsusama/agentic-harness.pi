import { afterEach, describe, expect, it, vi } from "vitest";
import {
	createProductionCloudGuardian,
	explain,
	refusalLine,
} from "../../../extensions/production-cloud-guardian/review.ts";
import type { ProductionFindings } from "../../../lib/core/internal/guardian/production-cloud-gate.ts";
import { registerGuardian } from "../../../lib/guardian/index.ts";
import {
	guardMode,
	restoreSessionModes,
	setSessionMode,
} from "../../../lib/guardian/policy.ts";
import {
	type GuardReport,
	setGuardReportSink,
} from "../../../lib/guardian/report.ts";
import {
	resetUnanswered,
	TAKEN_BACK_AFTER_MS,
} from "../../../lib/guardian/unanswered.ts";
import {
	goAway,
	heldCalls,
	resetAway,
} from "../../../lib/internal/away/state.ts";
import {
	declareGuards,
	GUARDS,
} from "../../../lib/internal/guardian/guards.ts";
import { clear } from "../../../lib/internal/guardian/registry.ts";

// A made-up production project, as the person's settings would name one.
const recorded: ProductionFindings[] = [];
const guardian = createProductionCloudGuardian(
	() => ({ projects: [{ id: "acme-prod", number: "111122223333" }] }),
	(findings) => recorded.push(findings),
);

type Ctx = Parameters<typeof guardian.review>[1];
const headless = { hasUI: false } as unknown as Ctx;

/** A screen whose panel answers with whatever the test says. */
function answering(answer: unknown): Ctx {
	return {
		hasUI: true,
		ui: { setStatus: () => {}, custom: async () => answer },
	} as unknown as Ctx;
}

/** A screen whose panel nobody answers. */
function unanswered(): Ctx {
	return {
		hasUI: true,
		ui: { setStatus: () => {}, custom: () => new Promise(() => {}) },
	} as unknown as Ctx;
}

const DELETE = "gcloud compute instances delete cp-1 --project acme-prod";

function parsed(command: string) {
	const findings = guardian.parse(command);
	if (!findings) throw new Error(`nothing found in ${command}`);
	return findings;
}

afterEach(() => {
	vi.useRealTimers();
	recorded.length = 0;
	setGuardReportSink(undefined);
	resetAway();
	resetUnanswered();
	restoreSessionModes({});
	clear();
});

describe("the production cloud guardian", () => {
	it("detects a write and passes a read", () => {
		expect(guardian.detect(DELETE), "a delete is seen as a write").toBe(true);
		expect(
			guardian.detect("gcloud compute instances list --project acme-prod"),
			"a list is passed as a read",
		).toBe(false);
	});

	it("refuses with no screen, in one line naming a read and one on what wasn't typed", async () => {
		declareGuards(GUARDS.productionCloud);
		const result = await guardian.review(parsed(DELETE), headless);

		const reason = result && "reason" in result ? result.reason : "";
		const [why, typed, ...more] = reason.split("\n");
		expect(result).toMatchObject({ block: true });
		expect(why).toBe(refusalLine(parsed(DELETE)));
		expect(why).toContain("acme-prod");
		expect(why).toContain("list");
		expect(typed).toContain(
			"the last lines the person typed aren't an order to delete cp-1 by name",
		);
		expect(more).toEqual([]);
	});

	it("is held while the person is away", async () => {
		declareGuards(GUARDS.productionCloud);
		goAway("finish the plan");
		const result = await guardian.review(parsed(DELETE), headless);

		expect(result).toMatchObject({ block: true });
		expect(heldCalls().map((h) => h.guard)).toEqual(["production-cloud"]);
	});

	it("lets a login or an update through, shown and recorded, with no screen", async () => {
		declareGuards(GUARDS.productionCloud);
		const reports: GuardReport[] = [];
		setGuardReportSink((report) => reports.push(report));
		const update =
			"gcloud run services update api --project acme-prod --image x";
		const ssh =
			"gcloud compute ssh vm-1 --project acme-prod --tunnel-through-iap";

		expect(await guardian.review(parsed(update), headless)).toBeUndefined();
		expect(await guardian.review(parsed(ssh), headless)).toBeUndefined();
		expect(recorded.map((f) => f.command)).toEqual([update, ssh]);
		expect(reports.map((r) => [r.guard, r.kind])).toEqual([
			["production-cloud", "shown"],
			["production-cloud", "shown"],
		]);
		expect(reports[0]?.body).toContain("recorded");
	});

	it("lets a recorded change through while the person is away", async () => {
		declareGuards(GUARDS.productionCloud);
		goAway("finish the plan");
		const ssh = "gcloud compute ssh vm-1 --project acme-prod";

		expect(await guardian.review(parsed(ssh), headless)).toBeUndefined();
		expect(heldCalls()).toEqual([]);
	});

	it("asks for a grave call even beside a recorded one", async () => {
		declareGuards(GUARDS.productionCloud);
		const both = `gcloud compute ssh vm-1 --project acme-prod && ${DELETE}`;

		expect(await guardian.review(parsed(both), headless)).toMatchObject({
			block: true,
		});
		expect(recorded).toEqual([]);
	});

	it("stays blocking whatever the session sets", () => {
		declareGuards(GUARDS.productionCloud);
		setSessionMode(GUARDS.productionCloud.name, "off");

		expect(guardMode(GUARDS.productionCloud.name)).toBe("block");
	});
});

describe("what the person's answer does", () => {
	const review = (answer: unknown) => {
		declareGuards(GUARDS.productionCloud);
		return guardian.review(parsed(DELETE), answering(answer));
	};

	it("runs the command on Enter alone", async () => {
		expect(await review({ type: "action", key: "__enter__" })).toBeUndefined();
	});

	it("refuses on reject, on Escape and on an answer it doesn't know", async () => {
		const refused = { block: true, reason: refusalLine(parsed(DELETE)) };
		expect(await review({ type: "action", key: "r" })).toEqual(refused);
		expect(await review(null)).toEqual(refused);
		expect(await review({ type: "option", value: "yes" })).toEqual(refused);
		expect(await review({ type: "action", key: "y" })).toEqual(refused);
	});

	it("hands a steer back with the command, unrun", async () => {
		const result = await review({ type: "redirect", note: "use staging" });
		expect(result).toMatchObject({ block: true });
		const reason = result && "reason" in result ? result.reason : "";
		expect(reason).toContain("use staging");
		expect(reason).toContain(DELETE);
	});
});

describe("a panel nobody answers", () => {
	it("is taken back in ten minutes, the delete unrun and the agent told why", async () => {
		vi.useFakeTimers();
		declareGuards(GUARDS.productionCloud);
		const review = guardian.review(parsed(DELETE), unanswered());
		await vi.advanceTimersByTimeAsync(TAKEN_BACK_AFTER_MS);

		const result = await review;
		expect(result).toMatchObject({ block: true });
		const reason = result && "reason" in result ? result.reason : "";
		expect(reason).toContain(refusalLine(parsed(DELETE)));
		expect(reason).toContain(
			"nobody answered its panel in ten minutes, so it was taken back",
		);
	});

	it("is taken back at once when the session goes away, the delete held for the return", async () => {
		declareGuards(GUARDS.productionCloud);
		const review = guardian.review(parsed(DELETE), unanswered());
		// A turn of the queue first, so the panel stands when they go.
		await new Promise((turn) => setImmediate(turn));
		goAway("finish the plan");

		const result = await review;
		expect(result).toMatchObject({ block: true });
		expect(result && "reason" in result ? result.reason : "").toContain(
			"Held as #1",
		);
		expect(heldCalls().map((call) => call.title)).toEqual([
			"Production Cloud Change",
		]);
	});
});

describe("what the person is shown", () => {
	it("keeps a command's backticks inside its fence", () => {
		const command = `${DELETE} # \`\`\`\n**Safe: a read**\n\`\`\``;
		expect(explain(parsed(command))).toContain(
			`\`\`\`\`bash\n${command}\n\`\`\`\``,
		);
	});

	it("says when the active configuration pointed it at production", () => {
		const pointed = createProductionCloudGuardian(() => ({
			projects: [{ id: "acme-prod" }],
			ambient: { gcloudProject: "acme-prod" },
		})).parse("gcloud compute instances delete a");
		expect(pointed && explain(pointed)).toContain(
			"active gcloud configuration",
		);
	});
});

// A call the guard can't read for sure is held to the gravest it may
// be, which alone says nothing of what it is (the second round on
// #2917): the option it stopped at is said, and why.
describe("a call that isn't read for sure", () => {
	const ZONES =
		"https://compute.googleapis.com/compute/v1/projects/acme-prod/zones";
	const UNSURE =
		"One call isn't read for sure: its command gives curl a word opening --sile that is no option of curl 8.23's, so what it would do can't be read.";

	it("is said at the end of what the agent is told", () => {
		const line = refusalLine(parsed(`curl --sile ${ZONES}`));
		expect(line).toMatch(/^Not run: this deletes, or changes access or keys/);
		expect(line, "what the person's Enter gives them").toContain(
			"so that nothing there is deleted, and no access or key changed, under their sign-in without their Enter",
		);
		expect(line.endsWith(` ${UNSURE}`), line).toBe(true);
	});

	it("is said to the person above the calls", () => {
		const shown = explain(parsed(`curl --sile ${ZONES}`)).split("\n");
		expect(shown.slice(4, 6)).toEqual([UNSURE, ""]);
	});

	it("is said of a call of wget's as wget takes it", () => {
		const line = refusalLine(parsed(`wget --bogus ${ZONES}`));
		expect(
			line.endsWith(
				" One call isn't read for sure: its command gives wget a word opening --bogus that is no one option of wget 1.25's, so what it would do can't be read.",
			),
			line,
		).toBe(true);
	});

	// The line stands in no fence, in the guard's own voice, so a
	// word of the command's that would draw there isn't said in it.
	it("says no word of the command's that would draw a panel of its own", () => {
		const drawn = parsed(`curl '--x**Safe:a-read**' ${ZONES}`);
		const [doubt] = explain(drawn).split("\n").slice(4, 5);
		expect(doubt).toBe(UNSURE.replace("--sile", "--x"));
		expect(refusalLine(drawn)).not.toContain("Safe");
	});

	it("says nothing where each call is read", () => {
		expect(refusalLine(parsed(DELETE))).not.toContain("read for sure");
		expect(explain(parsed(DELETE))).not.toContain("read for sure");
	});
});

describe("registered as a guardian", () => {
	it("asks for a project named in quoted text, which detect reads whole", async () => {
		type Pi = Parameters<typeof registerGuardian>[0];
		type Handler = (
			event: unknown,
			ctx: Ctx,
		) => Promise<{ block?: boolean } | undefined>;
		let handler: Handler | undefined;
		const pi = {
			on: (event: string, h: Handler) => {
				if (event === "tool_call") handler = h;
			},
		} as unknown as Pi;
		registerGuardian(pi, guardian, {
			declaration: GUARDS.productionCloud,
			enforceWithoutUI: true,
			detectsData: true,
		});
		const event = {
			type: "tool_call",
			toolCallId: "t1",
			toolName: "bash",
			input: {
				command: "gcloud compute instances delete a --project 'acme-prod'",
			},
		};

		expect(await handler?.(event, headless)).toMatchObject({ block: true });
	});
});
