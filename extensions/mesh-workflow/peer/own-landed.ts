/**
 * Asking their hosts how the changes a quest's sessions proposed stand,
 * so the count on the quest's strip moves with no session's turn
 * (lib/mesh/looks/own-landed.ts keeps what is read and says why).
 *
 * The looks clock asks each minute, and one session a quest asks at
 * most every few minutes: GitHub in one query, every other host through
 * the review provider that claims the change's URL. A landing a session
 * of the quest says is asked of at once, whoever's turn it is, so the
 * count moves as the change merges; a quest is asked about by one ask
 * at a time here, and a landing heard meanwhile has it asked about
 * once more as that one ends. A host that can't be asked now leaves
 * how its changes stood, and keeps beside each why it gave no answer,
 * so the count says how many went unanswered and the record says why.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { loadedQuest } from "../../../lib/mesh/address.ts";
import { takeTurnToAsk } from "../../../lib/mesh/looks/github.ts";
import {
	ownChangesBeside,
	ownerFolder,
} from "../../../lib/mesh/looks/own-changes.ts";
import {
	type Due,
	dueToAsk,
	keepStands,
	keepUnanswered,
	NO_ANSWER,
	ownChanges,
	ownQueryFor,
	type Stands,
	saidStands,
	standsFrom,
	standsOf,
} from "../../../lib/mesh/looks/own-landed.ts";
import { hostedChangeOf } from "./looks.ts";
import type { MeshState } from "./mesh.ts";

/** How long one ask of GitHub about a quest's changes may take. */
const OWN_ASK_TIMEOUT_MS = 30_000;

/** What a host other than GitHub said of a change, or none where nothing claims it. */
export type HostedOf = (url: string) => Promise<
	| {
			readonly state: Stands["state"];
			readonly base?: string;
			readonly head?: string;
	  }
	| undefined
>;

/** One ask about a quest's own changes. */
export interface OwnAsk {
	readonly pi: Pick<ExtensionAPI, "exec">;
	/** Where the records of what each quest proposed are kept. */
	readonly dir: string;
	readonly quest: string;
	/** The session asking. */
	readonly session: string;
	readonly now?: number;
	/** Ask whoever's turn it is, as when a change of the quest's just landed. */
	readonly whoeversTurn?: boolean;
	/** How another host is read; the review providers, unless a test says. */
	readonly hosted?: HostedOf;
}

/**
 * Ask the hosts of `quest`'s changes that are due how each stands,
 * when it's this session's turn, and keep what they say. With nothing
 * due, nobody is asked and no turn is taken.
 */
export async function askAboutOwnChanges(ask: OwnAsk): Promise<void> {
	try {
		const now = ask.now ?? Date.now();
		const due = dueToAsk(ownChanges(ask.dir, ask.quest), now);
		if (due.pulls.length === 0 && due.elsewhere.length === 0) return;
		const folder = ownerFolder(ask.dir, ask.quest);
		if (!takeTurnToAsk(folder, ask.session, now) && !ask.whoeversTurn) return;
		await Promise.all([
			askGitHub(ask.pi, due.pulls, now),
			askElsewhere(ask.hosted ?? hostedChangeOf, due.elsewhere, now),
		]);
	} catch {
		// The record unreadable or unwritable now: asked again next turn.
	}
}

/** Why an ask failed, in a line. */
function whyFailed(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/** Keep that none of `changes` was answered for at the ask begun `now`. */
function noneAnswered(
	changes: readonly { readonly file: string }[],
	now: number,
	why: string,
): void {
	for (const change of changes) {
		try {
			keepUnanswered(change, now, why);
		} catch {
			// Unwritable now: asked again next turn.
		}
	}
}

/** Ask GitHub, in one query, how the quest's pull requests stand. */
async function askGitHub(
	pi: Pick<ExtensionAPI, "exec">,
	pulls: Due["pulls"],
	now: number,
): Promise<void> {
	if (pulls.length === 0) return;
	let said: unknown;
	try {
		const ran = await pi.exec(
			"gh",
			[
				"api",
				"graphql",
				// The query names pull requests of github.com alone, whatever
				// host gh would otherwise ask.
				"--hostname",
				"github.com",
				"-f",
				`query=${ownQueryFor(pulls.map((one) => one.pull))}`,
			],
			{ timeout: OWN_ASK_TIMEOUT_MS },
		);
		// Not on its exit: one pull request GitHub can't find makes gh
		// exit 1 with the others' answers still in its data.
		if (ran.stdout.trim() === "") {
			noneAnswered(pulls, now, ran.stderr.trim() || NO_ANSWER);
			return;
		}
		said = JSON.parse(ran.stdout);
	} catch (error) {
		// GitHub unreachable or its answer unreadable: asked again later.
		noneAnswered(pulls, now, whyFailed(error));
		return;
	}
	const read = standsFrom(pulls.length, said, now);
	pulls.forEach((change, at) => {
		const answered = read[at];
		if (answered === undefined) return;
		try {
			if (saidStands(answered)) keepStands(change, answered);
			else keepUnanswered(change, now, answered.why);
		} catch {
			// Unwritable now: asked again next turn.
		}
	});
}

/** Ask each other host, a change at a time, how the quest's changes stand. */
async function askElsewhere(
	hosted: HostedOf,
	changes: Due["elsewhere"],
	now: number,
): Promise<void> {
	const answers = await Promise.allSettled(
		changes.map((change) => hosted(change.url)),
	);
	changes.forEach((change, at) => {
		const answer = answers[at];
		try {
			if (answer?.status === "fulfilled" && answer.value !== undefined) {
				keepStands(change, standsOf(answer.value, now));
			} else {
				keepUnanswered(
					change,
					now,
					answer?.status === "rejected" ? whyFailed(answer.reason) : NO_ANSWER,
				);
			}
		} catch {
			// Unwritable now: asked again next turn.
		}
	});
}

/**
 * Ask about the changes of the quest this session is on, where it is on
 * one and this machine keeps what its quests proposed. One ask a quest
 * runs at a time: a landing heard while one runs is asked about once
 * more as it ends, however many were heard, and a clock's tick then is
 * left to the next.
 */
export function askAboutThisQuests(
	m: Pick<MeshState, "pi" | "paths" | "ownAsks">,
	session: string,
	whoeversTurn = false,
	asking: (ask: OwnAsk) => Promise<void> = askAboutOwnChanges,
): void {
	if (!m.paths.looks) return;
	const quest = loadedQuest(session, m.paths.sessions);
	if (!quest) return;
	m.ownAsks ??= new Map();
	const asks = m.ownAsks;
	const under = asks.get(quest);
	if (under) {
		under.again ||= whoeversTurn;
		return;
	}
	const mine = { again: false };
	asks.set(quest, mine);
	const dir = ownChangesBeside(m.paths.looks);
	void asking({ pi: m.pi, dir, quest, session, whoeversTurn })
		.catch(() => {
			// An ask keeps its own failures; one thrown past it is the next's.
		})
		.then(() => {
			asks.delete(quest);
			if (mine.again) askAboutThisQuests(m, session, true, asking);
		});
}
