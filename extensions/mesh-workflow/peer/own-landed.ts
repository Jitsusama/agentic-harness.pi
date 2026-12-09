/**
 * Asking their hosts how the changes a quest's sessions proposed stand,
 * so the count on the quest's strip moves with no session's turn
 * (lib/mesh/looks/own-landed.ts keeps what is read and says why).
 *
 * The looks clock asks each minute, and one session a quest asks at
 * most every few minutes: GitHub in one query, every other host through
 * the review provider that claims the change's URL. A landing a session
 * of the quest says is asked of at once, whoever's turn it is, so the
 * count moves as the change merges. A host that can't be asked now
 * leaves its changes as they were kept, for the next turn.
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
	ownChanges,
	ownQueryFor,
	type Stands,
	standsFrom,
	standsOf,
} from "../../../lib/mesh/looks/own-landed.ts";
import { hostedChangeOf } from "./looks.ts";
import type { MeshState } from "./mesh.ts";

/** How long one ask of GitHub about a quest's changes may take. */
const OWN_ASK_TIMEOUT_MS = 30_000;

/** What a host other than GitHub said of a change, or none where nothing claims it. */
export type HostedOf = (
	url: string,
) => Promise<
	{ readonly state: Stands["state"]; readonly base?: string } | undefined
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
 * Ask the hosts of `quest`'s changes that aren't settled how each
 * stands, when it's this session's turn, and keep what they say. With
 * nothing left to ask of, nobody is asked and no turn is taken.
 */
export async function askAboutOwnChanges(ask: OwnAsk): Promise<void> {
	try {
		const now = ask.now ?? Date.now();
		const due = dueToAsk(ownChanges(ask.dir, ask.quest));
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

/** Ask GitHub, in one query, how the quest's pull requests stand. */
async function askGitHub(
	pi: Pick<ExtensionAPI, "exec">,
	pulls: Due["pulls"],
	now: number,
): Promise<void> {
	if (pulls.length === 0) return;
	try {
		const ran = await pi.exec(
			"gh",
			[
				"api",
				"graphql",
				"-f",
				`query=${ownQueryFor(pulls.map((one) => one.pull))}`,
			],
			{ timeout: OWN_ASK_TIMEOUT_MS },
		);
		// Not on its exit: one pull request GitHub can't find makes gh
		// exit 1 with the others' answers still in its data.
		if (ran.stdout.trim() === "") return;
		const read = standsFrom(pulls.length, JSON.parse(ran.stdout), now);
		pulls.forEach((change, at) => {
			const stands = read[at];
			if (stands !== undefined) keepStands(change, stands);
		});
	} catch {
		// GitHub unreachable or its answer unreadable: asked again next turn.
	}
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
		if (answer?.status !== "fulfilled" || answer.value === undefined) return;
		try {
			keepStands(change, standsOf(answer.value, now));
		} catch {
			// Unwritable now: asked again next turn.
		}
	});
}

/**
 * Ask about the changes of the quest this session is on, where it is on
 * one and this machine keeps what its quests proposed.
 */
export function askAboutThisQuests(
	m: MeshState,
	session: string,
	whoeversTurn = false,
): void {
	if (!m.paths.looks) return;
	const quest = loadedQuest(session, m.paths.sessions);
	if (!quest) return;
	void askAboutOwnChanges({
		pi: m.pi,
		dir: ownChangesBeside(m.paths.looks),
		quest,
		session,
		whoeversTurn,
	});
}
