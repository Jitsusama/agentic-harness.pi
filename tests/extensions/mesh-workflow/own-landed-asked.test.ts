/**
 * Asking their hosts how a quest's own changes stand: GitHub in one
 * query, another host through what claims the change, a session a
 * quest at a time, and nobody where nothing is left to ask of.
 */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	askAboutOwnChanges,
	type HostedOf,
} from "../../../extensions/mesh-workflow/peer/own-landed.ts";
import { ASK_EVERY_MS } from "../../../lib/mesh/looks/github.ts";
import { keepProposed } from "../../../lib/mesh/looks/own-changes.ts";
import { ownChanges, tallyOf } from "../../../lib/mesh/looks/own-landed.ts";

const QUEST = "QEST-20261201-ABC123";
const NOON = Date.parse("2026-12-08T12:00:00Z");

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "own-landed-asked-"));
});
afterEach(() => {
	rmSync(dir, { recursive: true, force: true });
});

/** A pull request's page in a made-up repository. */
const pull = (number: number) =>
	`https://github.com/acme/widgets/pull/${number}`;

/** A change on a made-up host that isn't GitHub. */
const ELSEWHERE = "https://changes.example/acme/widgets/41";

/** GitHub answering each pull request asked of, in order, as `states` say. */
function github(states: readonly ("OPEN" | "MERGED" | "CLOSED")[]) {
	const asked: string[] = [];
	const answer = Object.fromEntries(
		states.map((state, at) => [
			`p${at}`,
			{
				defaultBranchRef: { name: "main" },
				pullRequest: {
					state,
					baseRefName: "main",
					...(state === "MERGED" ? { mergedAt: "2026-12-08T11:30:00Z" } : {}),
				},
			},
		]),
	);
	return {
		asked,
		pi: {
			exec: async (_command: string, args: readonly string[]) => {
				asked.push(args.join(" "));
				return {
					code: 0,
					stdout: JSON.stringify({ data: answer }),
					stderr: "",
					killed: false,
				};
			},
		},
	};
}

/** No other host is asked. */
const nowhere: HostedOf = async () => undefined;

describe("asking how a quest's own changes stand", () => {
	it("asks GitHub of them all in one query, and keeps what it says", async () => {
		keepProposed(dir, QUEST, [pull(1), pull(2)]);
		const host = github(["MERGED", "OPEN"]);

		await askAboutOwnChanges({
			pi: host.pi,
			dir,
			quest: QUEST,
			session: "one",
			now: NOON,
			hosted: nowhere,
		});

		expect(host.asked.length, "one query for both").toBe(1);
		expect(host.asked[0]).toContain("pullRequest(number: 1)");
		expect(host.asked[0]).toContain("pullRequest(number: 2)");
		expect(tallyOf(ownChanges(dir, QUEST))).toEqual({
			proposed: 2,
			onMain: 1,
			last: Date.parse("2026-12-08T11:30:00Z"),
			unread: 0,
			readAt: NOON,
		});
	});

	it("asks another host through what claims the change", async () => {
		keepProposed(dir, QUEST, [ELSEWHERE]);
		const host = github([]);
		const asked: string[] = [];

		await askAboutOwnChanges({
			pi: host.pi,
			dir,
			quest: QUEST,
			session: "one",
			now: NOON,
			hosted: async (url) => {
				asked.push(url);
				return { state: "merged", base: "main" };
			},
		});

		expect(host.asked, "GitHub isn't asked of another host's").toEqual([]);
		expect(asked).toEqual([ELSEWHERE]);
		expect(tallyOf(ownChanges(dir, QUEST))?.onMain).toBe(1);
	});

	it("leaves a change as it was kept where its host can't be asked", async () => {
		keepProposed(dir, QUEST, [pull(1), ELSEWHERE]);

		await askAboutOwnChanges({
			pi: {
				exec: async () => {
					throw new Error("no network");
				},
			},
			dir,
			quest: QUEST,
			session: "one",
			now: NOON,
			hosted: async () => {
				throw new Error("no provider answers");
			},
		});

		expect(tallyOf(ownChanges(dir, QUEST))).toEqual({
			proposed: 2,
			onMain: 0,
			unread: 2,
		});
	});

	it("lets one session a quest ask in a turn, and another once it has passed", async () => {
		keepProposed(dir, QUEST, [pull(1)]);
		const host = github(["OPEN"]);
		const ask = (session: string, now: number) =>
			askAboutOwnChanges({
				pi: host.pi,
				dir,
				quest: QUEST,
				session,
				now,
				hosted: nowhere,
			});

		await ask("one", NOON);
		await ask("two", NOON + ASK_EVERY_MS - 1);

		expect(host.asked.length, "the second waits its turn").toBe(1);

		await ask("two", NOON + ASK_EVERY_MS);

		expect(host.asked.length, "asked again once the turn has passed").toBe(2);
	});

	it("asks out of turn where a change of the quest's just landed", async () => {
		keepProposed(dir, QUEST, [pull(1)]);
		const host = github(["MERGED"]);
		const ask = (whoeversTurn: boolean) =>
			askAboutOwnChanges({
				pi: host.pi,
				dir,
				quest: QUEST,
				session: "two",
				now: NOON + 1,
				whoeversTurn,
				hosted: nowhere,
			});
		await askAboutOwnChanges({
			pi: github(["OPEN"]).pi,
			dir,
			quest: QUEST,
			session: "one",
			now: NOON,
			hosted: nowhere,
		});

		await ask(false);

		expect(host.asked.length, "not its turn").toBe(0);

		await ask(true);

		expect(host.asked.length).toBe(1);
		expect(tallyOf(ownChanges(dir, QUEST))?.onMain).toBe(1);
	});

	it("asks nobody once every change is settled", async () => {
		keepProposed(dir, QUEST, [pull(1)]);
		await askAboutOwnChanges({
			pi: github(["MERGED"]).pi,
			dir,
			quest: QUEST,
			session: "one",
			now: NOON,
			hosted: nowhere,
		});
		const host = github(["MERGED"]);

		await askAboutOwnChanges({
			pi: host.pi,
			dir,
			quest: QUEST,
			session: "one",
			now: NOON + 2 * ASK_EVERY_MS,
			hosted: nowhere,
		});

		expect(host.asked).toEqual([]);
	});
});
