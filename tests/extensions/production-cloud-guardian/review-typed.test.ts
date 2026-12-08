import { afterEach, describe, expect, it } from "vitest";
import {
	createProductionCloudGuardian,
	refusalLine,
} from "../../../extensions/production-cloud-guardian/review.ts";
import type { ProductionFindings } from "../../../lib/core/internal/guardian/production-cloud-gate.ts";
import {
	type GuardReport,
	setGuardReportSink,
} from "../../../lib/guardian/report.ts";
import {
	forgetTypedLines,
	keepTypedLine,
} from "../../../lib/guardian/typed-lines.ts";
import { resetUnanswered } from "../../../lib/guardian/unanswered.ts";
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
import { ENTER_ACTION } from "../../../lib/ui/prompt/prompt-single.ts";

// A made-up production project, as the person's settings would name one.
const recorded: ProductionFindings[] = [];
const guardian = createProductionCloudGuardian(
	() => ({ projects: [{ id: "acme-prod", number: "111122223333" }] }),
	(findings) => recorded.push(findings),
);

type Ctx = Parameters<typeof guardian.review>[1];
const headless = { hasUI: false } as unknown as Ctx;

/**
 * The person's window, keeping what it is told and how often it asks;
 * its panel is answered with `answer`, a rejection when none is given.
 */
function window(answer?: unknown): {
	ctx: Ctx;
	told: string[];
	asked: () => number;
} {
	const told: string[] = [];
	let asked = 0;
	const ctx = {
		hasUI: true,
		ui: {
			setStatus: () => {},
			notify: (text: string) => told.push(text),
			custom: async () => {
				asked += 1;
				return answer;
			},
		},
	} as unknown as Ctx;
	return { ctx, told, asked: () => asked };
}

const DELETE = "gcloud compute instances delete cp-1 --project acme-prod";

function parsed(command: string) {
	const findings = guardian.parse(command);
	if (!findings) throw new Error(`nothing found in ${command}`);
	return findings;
}

afterEach(() => {
	recorded.length = 0;
	forgetTypedLines(headless);
	setGuardReportSink(undefined);
	resetAway();
	resetUnanswered();
	clear();
});

describe("the production cloud guardian, of a delete the person typed", () => {
	it("runs it unasked, tells them which line it went on and records it", async () => {
		declareGuards(GUARDS.productionCloud);
		const reports: GuardReport[] = [];
		setGuardReportSink((report) => reports.push(report));
		const { ctx, told, asked } = window();
		keepTypedLine(
			ctx,
			"Delete the cp-1 instance in acme-prod. Thanks.",
			Date.now(),
		);

		expect(await guardian.review(parsed(DELETE), ctx)).toBeUndefined();

		expect(asked(), "no panel").toBe(0);
		expect(told).toEqual([
			`Running \`${DELETE}\` in production because you typed: "Delete the cp-1 instance in acme-prod. / Thanks."`,
		]);
		expect(recorded.map((found) => found.command)).toEqual([DELETE]);
		expect(reports.map((report) => [report.guard, report.kind])).toEqual([
			["production-cloud", "waved"],
		]);
		expect(reports[0]?.body).toContain(
			"Typed: Delete the cp-1 instance in acme-prod.",
		);
		expect(reports[0]?.body).toContain(DELETE);
	});

	it("runs it while they are away, and with no screen, held for nobody", async () => {
		declareGuards(GUARDS.productionCloud);
		keepTypedLine(headless, "delete instance cp-1", Date.now());
		goAway("finish the plan");

		expect(await guardian.review(parsed(DELETE), headless)).toBeUndefined();

		expect(heldCalls()).toEqual([]);
		expect(recorded.map((found) => found.command)).toEqual([DELETE]);
	});

	it("holds one no line of theirs asked for, saying what wasn't typed", async () => {
		declareGuards(GUARDS.productionCloud);
		keepTypedLine(headless, "delete instance cp-2", Date.now());

		const result = await guardian.review(parsed(DELETE), headless);

		expect(result).toEqual({
			block: true,
			reason: `${refusalLine(parsed(DELETE))}\nIt runs unasked only as one plain delete the person typed for in this session, by the thing's name: the last lines the person typed aren't an order to delete cp-1 by name and nothing more. Typing that is the person's; a relayed message is no such line.`,
		});
		expect(recorded).toEqual([]);
	});

	it("says what wasn't typed of one held while they are away", async () => {
		declareGuards(GUARDS.productionCloud);
		keepTypedLine(headless, "delete instance cp-2", Date.now());
		goAway("finish the plan");

		const result = await guardian.review(parsed(DELETE), headless);

		expect(heldCalls().map((held) => held.guard)).toEqual(["production-cloud"]);
		expect(result).toHaveProperty(
			"reason",
			expect.stringContaining(
				"the last lines the person typed aren't an order to delete cp-1 by name",
			),
		);
	});

	it("takes a line for the command it first ran and for no other", async () => {
		declareGuards(GUARDS.productionCloud);
		const elsewhere = `${DELETE} --zone us-east1-b`;
		keepTypedLine(headless, "delete instance cp-1", Date.now());

		expect(await guardian.review(parsed(DELETE), headless)).toBeUndefined();
		expect(
			await guardian.review(parsed(elsewhere), headless),
			"one order is one delete, not one in each place",
		).toMatchObject({ block: true });
		expect(
			await guardian.review(parsed(DELETE), headless),
			"the same command again, as after a failure",
		).toBeUndefined();
	});

	it("takes no line where only this machine's pointing reaches production", async () => {
		declareGuards(GUARDS.productionCloud);
		const pointing = createProductionCloudGuardian(
			() => ({
				projects: [{ id: "acme-prod", number: "111122223333" }],
				ambient: { gcloudProject: "acme-prod" },
			}),
			(findings) => recorded.push(findings),
		);
		const bare = "gcloud compute instances delete cp-1";
		const findings = pointing.parse(bare);
		keepTypedLine(headless, "delete instance cp-1", Date.now());

		expect(findings?.pointed).toEqual(["acme-prod"]);
		const result = findings && (await pointing.review(findings, headless));

		expect(result).toHaveProperty(
			"reason",
			expect.stringContaining(
				"it names no project or context of its own, and reaches acme-prod only by where this machine points now",
			),
		);
		expect(recorded).toEqual([]);
	});

	it("still asks at a screen where no line of theirs asked for it", async () => {
		declareGuards(GUARDS.productionCloud);
		const { ctx, told, asked } = window();
		keepTypedLine(ctx, "look at instance cp-1", Date.now());

		expect(await guardian.review(parsed(DELETE), ctx)).toMatchObject({
			block: true,
		});
		expect(asked(), "the panel").toBe(1);
		expect(told).toEqual([]);
	});

	it("takes no line typed before their answer at a panel, yes or no", async () => {
		declareGuards(GUARDS.productionCloud);
		const other = "gcloud compute instances delete cp-2 --project acme-prod";
		const enter = { type: "action", key: ENTER_ACTION };
		for (const answer of [undefined, enter]) {
			const { ctx, told, asked } = window(answer);
			keepTypedLine(ctx, "delete instance cp-2", Date.now() - 120_000);

			await guardian.review(parsed(DELETE), ctx);
			expect(asked(), "cp-1 was never typed for").toBe(1);
			await guardian.review(parsed(other), ctx);

			expect(asked(), "their answer came after the line").toBe(2);
			expect(told).toEqual([]);
			keepTypedLine(ctx, "delete instance cp-2", Date.now());
			expect(await guardian.review(parsed(other), ctx)).toBeUndefined();
			expect(asked(), "a line typed after the answer stands").toBe(2);
			forgetTypedLines(ctx);
		}
	});

	it("takes no line for a call in a script file, or one it isn't sure of", async () => {
		declareGuards(GUARDS.productionCloud);
		keepTypedLine(headless, "delete instance cp-1", Date.now());
		const scripted = { ...parsed(DELETE), scripts: ["deploy.sh"] };
		const within = { ...parsed(DELETE), graveIn: ["deploy.sh"] };

		for (const findings of [scripted, within])
			expect(await guardian.review(findings, headless)).toMatchObject({
				block: true,
			});
		expect(recorded).toEqual([]);
	});

	it("forgets a line with its session", async () => {
		declareGuards(GUARDS.productionCloud);
		keepTypedLine(headless, "delete instance cp-1", Date.now());
		forgetTypedLines(headless);

		expect(await guardian.review(parsed(DELETE), headless)).toMatchObject({
			block: true,
		});
	});

	it("takes the last line typed, whatever was typed before it", async () => {
		declareGuards(GUARDS.productionCloud);
		for (let line = 0; line < 30; line += 1)
			keepTypedLine(headless, `note ${line}`, Date.now() - 60_000);
		keepTypedLine(headless, "delete instance cp-1", Date.now());
		expect(await guardian.review(parsed(DELETE), headless)).toBeUndefined();
		keepTypedLine(headless, "one more", Date.now());
		expect(await guardian.review(parsed(DELETE), headless)).toMatchObject({
			block: true,
		});
	});
});
