/**
 * Asking their hosts how a quest's own changes stand: GitHub in one
 * query, another host through what claims the change, a session a
 * quest at a time, nobody where nothing is due, and why kept where a
 * host gave no answer.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	askAboutOwnChanges,
	askAboutThisQuests,
	type HostedOf,
	type OwnAsk,
} from "../../../extensions/mesh-workflow/peer/own-landed.ts";
import { ASK_EVERY_MS } from "../../../lib/mesh/looks/github.ts";
import {
	keepProposed,
	ownChangesBeside,
} from "../../../lib/mesh/looks/own-changes.ts";
import {
	keepStands,
	NO_ANSWER,
	type OwnChange,
	ownChanges,
	tallyOf,
} from "../../../lib/mesh/looks/own-landed.ts";

const QUEST = "QEST-20261201-ABC123";
const NOON = Date.parse("2026-12-08T12:00:00Z");
const MERGED_AT = "2026-12-08T11:30:00Z";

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

/** The change at `url` among the quest's. */
function change(url: string): OwnChange {
	const found = ownChanges(dir, QUEST).find((one) => one.url === url);
	if (found === undefined) throw new Error(`${url} is not kept`);
	return found;
}

type State = "OPEN" | "MERGED" | "CLOSED";

/** What one query asked: the name each pull request was asked under. */
function askedIn(query: string): { name: string; number: number }[] {
	const asked =
		/(p\d+): repository\(owner: "acme", name: "widgets"\) \{ defaultBranchRef \{ name \} pullRequest\(number: (\d+)\)/g;
	return [...query.matchAll(asked)].map(([, name = "", number = ""]) => ({
		name,
		number: Number(number),
	}));
}

/**
 * GitHub's answer to a query: each pull request asked of answered under
 * the name it was asked under, as `pulls` say, and one GitHub doesn't
 * know answered with nothing and an error, as gh does, exiting 1.
 */
function answerTo(query: string, pulls: Readonly<Record<number, State>>) {
	const data: Record<string, unknown> = {};
	const errors: unknown[] = [];
	for (const { name, number } of askedIn(query)) {
		const state = pulls[number];
		if (state === undefined) {
			data[name] = { defaultBranchRef: { name: "main" }, pullRequest: null };
			errors.push({
				path: [name, "pullRequest"],
				message: `Could not resolve to a PullRequest with the number of ${number}.`,
			});
			continue;
		}
		data[name] = {
			defaultBranchRef: { name: "main" },
			pullRequest: {
				state,
				baseRefName: "main",
				headRefName: `someone/change-${number}`,
				...(state === "MERGED" ? { mergedAt: MERGED_AT } : {}),
			},
		};
	}
	return {
		code: errors.length > 0 ? 1 : 0,
		stdout: JSON.stringify({
			data,
			...(errors.length > 0 ? { errors } : {}),
		}),
		stderr: errors.length > 0 ? "gh: Could not resolve to a PullRequest" : "",
		killed: false,
	};
}

/** GitHub, knowing the pull requests `pulls` name and no other. */
function github(pulls: Readonly<Record<number, State>>) {
	const asked: string[] = [];
	return {
		asked,
		pi: {
			exec: async (_command: string, args: readonly string[]) => {
				asked.push(args.join(" "));
				const query = args.find((one) => one.startsWith("query=")) ?? "";
				return answerTo(query, pulls);
			},
		},
	};
}

/** No other host is asked. */
const nowhere: HostedOf = async () => undefined;

/** One ask of the quest's, by `session` at `now`. */
function asking(
	pi: OwnAsk["pi"],
	session = "one",
	now = NOON,
	over: Partial<OwnAsk> = {},
): Promise<void> {
	return askAboutOwnChanges({
		pi,
		dir,
		quest: QUEST,
		session,
		now,
		hosted: nowhere,
		...over,
	});
}

describe("asking how a quest's own changes stand", () => {
	it("asks GitHub of them all in one query, and keeps what it says", async () => {
		keepProposed(dir, QUEST, [pull(1), pull(2)]);
		const host = github({ 1: "MERGED", 2: "OPEN" });

		await asking(host.pi);

		expect(host.asked.length, "one query for both").toBe(1);
		expect(host.asked[0]).toContain("pullRequest(number: 1)");
		expect(host.asked[0]).toContain("pullRequest(number: 2)");
		expect(tallyOf(ownChanges(dir, QUEST))).toEqual({
			proposed: 2,
			onMain: 1,
			last: Date.parse(MERGED_AT),
			beneath: 0,
			unread: 0,
			unanswered: 0,
			readAt: NOON,
		});
	});

	// gh asks whichever host it is set to by default: the query names
	// pull requests of one host alone.
	it("asks github.com by name", async () => {
		keepProposed(dir, QUEST, [pull(1)]);
		const host = github({ 1: "OPEN" });

		await asking(host.pi);

		expect(host.asked[0]).toContain("api graphql --hostname github.com -f ");
	});

	// Asked longest ago first, so not in the record's order: an answer
	// kept by its place among the files went to the wrong change.
	it("keeps each answer under the change it was asked of, whatever the order", async () => {
		keepProposed(dir, QUEST, [pull(1), pull(2), pull(3)]);
		keepStands(change(pull(1)), { state: "open", readAt: NOON - 1_000 });
		keepStands(change(pull(3)), { state: "open", readAt: NOON - 2_000 });
		const host = github({ 1: "MERGED", 2: "CLOSED", 3: "OPEN" });

		await asking(host.pi);

		expect(
			askedIn(host.asked[0] ?? "").map((one) => one.number),
			"the one never asked of, then the one asked longest ago",
		).toEqual([2, 3, 1]);
		expect(
			[1, 2, 3].map((number) => change(pull(number)).stands?.state),
		).toEqual(["merged", "closed", "open"]);
		expect(change(pull(1)).stands?.head).toBe("someone/change-1");
	});

	it("asks another host through what claims the change", async () => {
		keepProposed(dir, QUEST, [ELSEWHERE]);
		const host = github({});
		const asked: string[] = [];

		await asking(host.pi, "one", NOON, {
			hosted: async (url) => {
				asked.push(url);
				return { state: "merged", base: "main", head: "someone/a" };
			},
		});

		expect(host.asked, "GitHub isn't asked of another host's").toEqual([]);
		expect(asked).toEqual([ELSEWHERE]);
		expect(tallyOf(ownChanges(dir, QUEST))).toMatchObject({
			onMain: 1,
			lastSeen: true,
		});
		expect(change(ELSEWHERE).stands).toMatchObject({
			base: "main",
			head: "someone/a",
		});
	});
});

describe("a host that gives no answer", () => {
	// gh exits 1 when GitHub can't find one pull request, with the
	// others' answers still in what it printed.
	it("keeps the others' answers where GitHub doesn't know one", async () => {
		keepProposed(dir, QUEST, [pull(1), pull(2)]);
		const host = github({ 1: "MERGED" });

		await asking(host.pi);

		expect(change(pull(1)).stands?.state).toBe("merged");
		expect(change(pull(2)).stands).toBeUndefined();
		expect(change(pull(2)).unanswered).toEqual({
			at: NOON,
			tries: 1,
			why: "Could not resolve to a PullRequest with the number of 2.",
		});
		expect(tallyOf(ownChanges(dir, QUEST))).toMatchObject({
			unread: 0,
			unanswered: 1,
		});
	});

	it("leaves how each change stood where its host can't be asked, and keeps why", async () => {
		keepProposed(dir, QUEST, [pull(1), ELSEWHERE]);
		keepStands(change(pull(1)), { state: "open", readAt: NOON - 60_000 });
		keepStands(change(ELSEWHERE), { state: "open", readAt: NOON - 60_000 });

		await asking(
			{
				exec: async () => {
					throw new Error("no network");
				},
			},
			"one",
			NOON,
			{
				hosted: async () => {
					throw new Error("no provider answers");
				},
			},
		);

		expect(change(pull(1))).toMatchObject({
			stands: { state: "open", readAt: NOON - 60_000 },
			unanswered: { at: NOON, tries: 1, why: "no network" },
		});
		expect(change(ELSEWHERE)).toMatchObject({
			stands: { state: "open", readAt: NOON - 60_000 },
			unanswered: { at: NOON, tries: 1, why: "no provider answers" },
		});
		expect(tallyOf(ownChanges(dir, QUEST))).toMatchObject({
			proposed: 2,
			onMain: 0,
			unread: 0,
			unanswered: 2,
		});
	});

	it("keeps what gh said where it printed no answer", async () => {
		keepProposed(dir, QUEST, [pull(1)]);

		await asking({
			exec: async () => ({
				code: 4,
				stdout: "",
				stderr: "To get started with GitHub CLI, please run: gh auth login\n",
				killed: false,
			}),
		});

		expect(change(pull(1)).unanswered?.why).toBe(
			"To get started with GitHub CLI, please run: gh auth login",
		);
	});

	it("keeps that an answer couldn't be read", async () => {
		keepProposed(dir, QUEST, [pull(1)]);

		await asking({
			exec: async () => ({
				code: 0,
				stdout: "<html>a proxy's page</html>",
				stderr: "",
				killed: false,
			}),
		});

		expect(change(pull(1)).unanswered?.tries).toBe(1);
	});

	it("keeps that nothing claims a change on another host", async () => {
		keepProposed(dir, QUEST, [ELSEWHERE]);

		await asking(github({}).pi);

		expect(change(ELSEWHERE).unanswered).toEqual({
			at: NOON,
			tries: 1,
			why: NO_ANSWER,
		});
	});
});

describe("whose turn it is to ask", () => {
	it("lets one session a quest ask in a turn, and another once it has passed", async () => {
		keepProposed(dir, QUEST, [pull(1)]);
		const host = github({ 1: "OPEN" });

		await asking(host.pi, "one", NOON);
		await asking(host.pi, "two", NOON + ASK_EVERY_MS - 1);

		expect(host.asked.length, "the second waits its turn").toBe(1);

		await asking(host.pi, "two", NOON + ASK_EVERY_MS);

		expect(host.asked.length, "asked again once the turn has passed").toBe(2);
	});

	it("asks out of turn where a change of the quest's just landed", async () => {
		keepProposed(dir, QUEST, [pull(1)]);
		const host = github({ 1: "MERGED" });
		await asking(github({ 1: "OPEN" }).pi, "one", NOON);

		await asking(host.pi, "two", NOON + 1);

		expect(host.asked.length, "not its turn").toBe(0);

		await asking(host.pi, "two", NOON + 1, { whoeversTurn: true });

		expect(host.asked.length).toBe(1);
		expect(tallyOf(ownChanges(dir, QUEST))?.onMain).toBe(1);
	});

	it("asks nobody once every change is settled", async () => {
		keepProposed(dir, QUEST, [pull(1)]);
		await asking(github({ 1: "MERGED" }).pi);
		const host = github({ 1: "MERGED" });

		await asking(host.pi, "one", NOON + 2 * ASK_EVERY_MS);

		expect(host.asked).toEqual([]);
	});

	// The landing's own ask kept it merged; the clock's ask, begun
	// before and answered after, put it back to open.
	it("keeps what the later of two asks in flight read, whichever answers last", async () => {
		keepProposed(dir, QUEST, [pull(1)]);
		const answers: (() => void)[] = [];
		const slow = (state: State) => ({
			exec: (_command: string, args: readonly string[]) =>
				new Promise<ReturnType<typeof answerTo>>((answer) => {
					const query = args.find((one) => one.startsWith("query=")) ?? "";
					answers.push(() => answer(answerTo(query, { 1: state })));
				}),
		});
		const earlier = asking(slow("OPEN"), "one", NOON);
		const later = asking(slow("MERGED"), "two", NOON + 1_000, {
			whoeversTurn: true,
		});

		answers[1]?.();
		await later;
		answers[0]?.();
		await earlier;

		expect(change(pull(1)).stands).toMatchObject({
			state: "merged",
			readAt: NOON + 1_000,
		});
	});
});

describe("asking about the quest a session is on", () => {
	let sessions: string;
	let looks: string;
	let asks: { ask: OwnAsk; end: () => void }[];
	beforeEach(() => {
		sessions = join(dir, "sessions");
		looks = join(dir, "looks");
		mkdirSync(sessions);
		mkdirSync(looks);
		asks = [];
	});

	/** Record that `session` is on `quest`, as the quest workflow does. */
	const onQuest = (session: string, quest?: string) =>
		writeFileSync(
			join(sessions, `${session}.json`),
			JSON.stringify(quest ? { quest } : {}),
		);

	/** The mesh's state, as far as an ask reads it. */
	const mesh = (over: { looks?: string } = { looks: "" }) => ({
		pi: github({}).pi as unknown as Parameters<
			typeof askAboutThisQuests
		>[0]["pi"],
		paths: {
			sessions,
			...(over.looks === "" ? { looks } : {}),
		} as Parameters<typeof askAboutThisQuests>[0]["paths"],
		ownAsks: undefined as Map<string, { again: boolean }> | undefined,
	});

	/** An ask that ends when the test says. */
	const held = (ask: OwnAsk) =>
		new Promise<void>((end) => {
			asks.push({ ask, end });
		});

	/** Let what follows an ask's end run. */
	const settle = () => new Promise((done) => setImmediate(done));

	it("asks about the session's quest, beside this machine's looks", () => {
		onQuest("one", QUEST);
		const m = mesh();

		askAboutThisQuests(m, "one", false, held);

		expect(asks.map((one) => one.ask)).toMatchObject([
			{
				dir: ownChangesBeside(looks),
				quest: QUEST,
				session: "one",
				whoeversTurn: false,
			},
		]);
	});

	it("asks nothing for a session on no quest, or a machine keeping no looks", () => {
		onQuest("one");
		onQuest("two", QUEST);

		askAboutThisQuests(mesh(), "one", false, held);
		askAboutThisQuests(mesh({}), "two", false, held);
		askAboutThisQuests(mesh(), "never-seen", false, held);

		expect(asks).toEqual([]);
	});

	// Every landing with a page began a whole ask of its own, however
	// many were already under way.
	it("runs one ask a quest at a time, and one more for the landings heard meanwhile", async () => {
		onQuest("one", QUEST);
		const m = mesh();

		askAboutThisQuests(m, "one", false, held);
		askAboutThisQuests(m, "one", true, held);
		askAboutThisQuests(m, "one", true, held);
		askAboutThisQuests(m, "one", false, held);

		expect(asks.length, "one under way").toBe(1);

		asks[0]?.end();
		await settle();

		expect(
			asks.map((one) => one.ask.whoeversTurn),
			"once more, out of turn, for the landings heard",
		).toEqual([false, true]);

		asks[1]?.end();
		await settle();

		expect(asks.length, "and no more").toBe(2);
		expect(m.ownAsks?.size).toBe(0);
	});

	it("asks no more for a clock's tick that came while one ran", async () => {
		onQuest("one", QUEST);
		const m = mesh();

		askAboutThisQuests(m, "one", true, held);
		askAboutThisQuests(m, "one", false, held);
		asks[0]?.end();
		await settle();

		expect(asks.length).toBe(1);

		askAboutThisQuests(m, "one", false, held);

		expect(asks.length, "the next tick asks again").toBe(2);
	});

	it("asks again after an ask that throws", async () => {
		onQuest("one", QUEST);
		const m = mesh();

		askAboutThisQuests(m, "one", false, async () => {
			throw new Error("the record can't be read");
		});
		await settle();
		askAboutThisQuests(m, "one", false, held);

		expect(asks.length).toBe(1);
	});
});
