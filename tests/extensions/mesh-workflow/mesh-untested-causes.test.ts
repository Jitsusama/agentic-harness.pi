/**
 * A mesh message saying why something happened goes whole on its first
 * send, whether said as settled or plainly as the writer's reading, and
 * no classifier is asked about it. Until 6 December one was refused
 * once for a cause told as fact; in the week before, 2,372 were, and
 * none was a save. Routing an unaddressed send still asks a classifier,
 * and still routes by rule, in time, when none answers.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	type GuardReport,
	setGuardReportSink,
} from "../../../lib/guardian/report.ts";
import { folderTransport } from "../../../lib/mesh/transport.ts";
import { fixture, peer, send, startSession } from "./support/mesh.ts";
import { closeNodes, node } from "./support/node.ts";

const SETTLED =
	"The builder failed because its disk filled up with old store paths.";
const READING =
	"My reading is that the builder failed because its disk filled up; testing that next.";

/**
 * A model registry with a classifier that would call any part an untested
 * cause, counting how often it is asked about causes.
 */
function sureOfEveryCause() {
	let asked = 0;
	return {
		asked: () => asked,
		modelRegistry: {
			getAvailableOfType: async () => [
				{ provider: "typesafe", id: "jev-latest" },
			],
			classify: async (_model: unknown, context: { questions: object }) => {
				if ("cause" in context.questions) asked += 1;
				return { stopReason: "stop", answers: {} };
			},
		},
	};
}

/** The texts the mesh holds. */
function writtenTexts(): string[] {
	const transport = folderTransport(join(fixture.paths.mesh, "messages"));
	return transport
		.ids()
		.map((id) => transport.read(id)?.text ?? "")
		.sort();
}

describe("a cause on the mesh", () => {
	afterEach(async () => {
		await closeNodes();
		setGuardReportSink(undefined);
	});

	it.each([
		["told as settled", SETTLED],
		["said plainly as the writer's reading", READING],
	])("goes whole on its first send when %s", async (_kind, text) => {
		peer("session-p", ["P9R1KI"], []);
		const judge = sureOfEveryCause();
		const { tools } = await startSession({}, judge);
		const reports: GuardReport[] = [];
		setGuardReportSink((report) => reports.push(report));

		const answer = await send(tools, "p9r1ki", "finding", text);

		expect(answer).toContain("Sent as");
		expect(writtenTexts()).toEqual([text]);
		expect(judge.asked()).toBe(0);
		expect(reports).toEqual([]);
	});
});

describe("routing a send nobody addressed", () => {
	afterEach(async () => {
		await closeNodes();
	});

	it("routes by rule when routing's classifier never answers", async () => {
		peer("session-p", ["P9R1KI"], ["#alpha"]);
		peer("session-q", ["Q4W2E3"], ["#beta"]);
		let asked = 0;
		const neverRoutes = {
			modelRegistry: {
				getAvailableOfType: async () => [
					{ provider: "typesafe", id: "jev-latest" },
				],
				// Deaf to the signal it is handed, as a classifier may be.
				classify: (_model: unknown, context: { questions: object }) => {
					if (!("to" in context.questions))
						return Promise.resolve({ stopReason: "stop", answers: {} });
					asked += 1;
					return new Promise<never>(() => undefined);
				},
			},
		};
		const { tools } = await startSession({}, neverRoutes);

		const said =
			(
				await tools
					.get("mesh_send")
					?.execute("call-1", { intent: "finding", text: "Tests pass." })
			)?.content[0]?.text ?? "";

		expect(asked, "routing asked the classifier").toBe(1);
		// The rule sends what nobody addressed to #machine, which takes holds alone.
		expect(said).toContain("#machine takes only holds");
	}, 60_000);

	it("routes by rule, in time, when finding the classifier never ends", async () => {
		peer("session-p", ["P9R1KI"], ["#alpha"]);
		peer("session-q", ["Q4W2E3"], ["#beta"]);
		const neverFound = {
			modelRegistry: {
				...sureOfEveryCause().modelRegistry,
				getAvailableOfType: () => new Promise<never>(() => undefined),
			},
		};
		const { tools } = await startSession({}, neverFound);
		const began = Date.now();

		const said =
			(
				await tools
					.get("mesh_send")
					?.execute("call-1", { intent: "finding", text: SETTLED })
			)?.content[0]?.text ?? "";
		const direct = await send(tools, "p9r1ki", "finding", SETTLED);

		// Held to 2.5 s from the session's start, with room for a loaded machine.
		expect(Date.now() - began).toBeLessThan(15_000);
		expect(said).toContain("#machine takes only holds");
		expect(direct).toContain("Sent as");
	}, 60_000);

	it("keeps a need once routed, and never what was sent", async () => {
		peer("session-c", ["5HJZ8Z"], []);
		const env = await node(
			[
				{ key: "cell:7M6JKG", title: "A Web, Not a Funnel" },
				{ key: "cell:5HJZ8Z", title: "Carry a Session", repo: "mycelium" },
			],
			[{ key: "tie:7M6JKG~5HJZ8Z", strength: 3, heard: Date.now() }],
		);
		const { tools } = await startSession(env, sureOfEveryCause());

		const said =
			(
				await tools.get("mesh_send")?.execute("call-1", {
					to: "need",
					intent: "finding",
					text: SETTLED,
					about: "carry",
				})
			)?.content[0]?.text ?? "";
		const needs = join(fixture.paths.mesh, "needs");
		const kept = readdirSync(needs).flatMap((day) =>
			readFileSync(join(needs, day), "utf8").trim().split("\n"),
		);

		expect(said).toContain("Sent as");
		expect(kept, "one need").toHaveLength(1);
		expect(kept.join("\n"), "what was sent is never kept").not.toMatch(
			/builder|store paths/,
		);
	});
});
