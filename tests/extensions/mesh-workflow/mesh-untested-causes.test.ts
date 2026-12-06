/**
 * A mesh message saying why something happened goes whole on its first
 * send, whether said as settled or plainly as the writer's reading, and
 * no classifier is asked about it. Until 6 December one was refused
 * once for a cause told as fact; in the week before, 2,372 were, and
 * none was a save.
 */

import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	type GuardReport,
	setGuardReportSink,
} from "../../../lib/guardian/report.ts";
import { folderTransport } from "../../../lib/mesh/transport.ts";
import { fixture, peer, send, startSession } from "./support/mesh.ts";
import { closeNodes } from "./support/node.ts";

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
