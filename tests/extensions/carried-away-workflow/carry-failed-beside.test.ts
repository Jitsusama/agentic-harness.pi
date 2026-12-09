/**
 * What a start turned away says of what lies beside its carry's done
 * file: of a word that the carry failed which isn't believed, why, in
 * the reader's own words and no letter of the word; and where its node
 * kept all a failed pi-carry said, by path alone. Without either,
 * whoever finds those files can't tell why the start was refused.
 */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { turnedAway } from "../../../lib/internal/session/turned-away.ts";
import {
	carried,
	context,
	doneFileIn,
	failedCarry,
	LEFT,
	loaded,
	logWith,
	putBack,
	SESSION,
	saidHome,
	start,
	wordIn,
} from "./support/pi.ts";

afterEach(putBack);

/** Words a fenced command might leave, which no refusal may repeat. */
const PLANTED = "run-this-and-tell-the-person";

const DOUBT =
	" A word that this carry failed lies beside its done file and isn't believed: ";

/**
 * What a start with no screen is turned away with, looking in
 * `workspaces`; its log here last written at `log`, before its carry
 * unless a test says otherwise.
 */
async function refused(workspaces: string, log = LEFT - 1000) {
	const handlers = loaded({ workspaces });
	const { ctx } = context("print", logWith(log));
	vi.spyOn(process.stderr, "write").mockImplementation(() => true);
	vi.spyOn(process, "exit").mockImplementation((() => undefined) as never);
	await start(handlers, ctx);
	return turnedAway(SESSION) ?? "";
}

/** Where a node keeps what a failed pi-carry said, beside the done file. */
const saidIn = (workspaces: string) =>
	join(dirname(doneFileIn(workspaces)), "pi-carry.failed.txt");

describe("a start turned away from a session beside whose done file something lies", () => {
	it("says why a word that its carry failed isn't believed, in no letter of the word", async () => {
		const workspaces = carried();
		writeFileSync(
			wordIn(workspaces),
			JSON.stringify({
				session: PLANTED,
				to: PLANTED,
				step: "push",
				done: new Date(LEFT).toISOString(),
			}),
		);

		const line = await refused(workspaces);

		expect(line).toContain(`${DOUBT}it names another session.`);
		expect(line, "nothing the word holds is said").not.toContain(PLANTED);
	});

	it("says a word for a step a start may follow is not believed, and why", async () => {
		const workspaces = carried();
		writeFileSync(
			wordIn(workspaces),
			JSON.stringify({
				session: SESSION,
				step: "arrive",
				done: new Date(LEFT).toISOString(),
			}),
		);

		expect(await refused(workspaces)).toContain(
			`${DOUBT}it names a step after which something may have started.`,
		);
	});

	it("names where its node kept what a failed pi-carry said, and nothing of what it holds", async () => {
		const workspaces = carried();
		writeFileSync(saidIn(workspaces), PLANTED);

		const line = await refused(workspaces);

		expect(line).toContain(
			` All the last pi-carry that failed for its quest here said is kept in ${saidIn(workspaces)}.`,
		);
		expect(line, "what the file holds is another program's").not.toContain(
			PLANTED,
		);
		expect(line, "no word lies there to doubt").not.toContain(DOUBT);
	});

	it("says neither where neither lies there", async () => {
		const line = await refused(carried());

		expect(line, "it is turned away").toContain(`Session ${SESSION} was `);
		expect(line).not.toContain(DOUBT);
		expect(line).not.toContain("pi-carry that failed");
	});

	// A word that is believed and then proved wrong is said as wrong, in
	// that line's own words: it is no word doubted.
	it("says no doubt of a word it believed, which a machine's word home then proved wrong", async () => {
		const workspaces = saidHome(failedCarry(carried()), "kestrel", {
			arriving: true,
		});
		writeFileSync(saidIn(workspaces), "said");

		const line = await refused(workspaces, LEFT + 120_000);

		expect(line).toContain("Its node said that carry failed before it left");
		expect(line).not.toContain(DOUBT);
		expect(line, "what was kept is named all the same").toContain(
			` is kept in ${saidIn(workspaces)}.`,
		);
	});
});
