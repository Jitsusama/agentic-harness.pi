/**
 * The person's looks: asking their hosts what became of the changes they
 * point at, and resolving those whose change, quest or session has ended.
 */

import { statSync } from "node:fs";
import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import {
	type Change,
	resolveReference,
} from "../../../lib/core/review/index.ts";
import { closedByCarry } from "../../../lib/internal/carry/closed-here.ts";
import { thisMachine } from "../../../lib/internal/machine/machine.ts";
import { questWorkspacesRoot } from "../../../lib/internal/quest/workspace/workspace-root.ts";
import { type Census, census } from "../../../lib/mesh/liveness.ts";
import {
	ASK_EVERY_MS,
	askable,
	markResolved,
	queryFor,
	resolutionsFrom,
	takeTurnToAsk,
} from "../../../lib/mesh/looks/github.ts";
import {
	askableElsewhere,
	type HostedState,
	resolutionsElsewhere,
} from "../../../lib/mesh/looks/hosted.ts";
import {
	heldBy,
	type Look,
	type LookResolution,
	looksDue,
	looksIn,
	looksListed,
	type Pointer,
	resolveLooks,
	resolveLooksOfEndedCells,
	resolveLooksOfQuests,
	sessionsHolding,
	UNHEARD_CELL_MS,
} from "../../../lib/mesh/looks/looks.ts";
import type { Presence, Presences } from "../../../lib/mesh/presence.ts";
import { expiredText, keepLooks } from "../looks-clock.ts";

/** How often a session looks whether it's its turn to ask GitHub about looks. */
export const LOOKS_CHECK_MS = 60_000;

/** How long one ask of GitHub about looks may take. */
const LOOKS_ASK_TIMEOUT_MS = 30_000;

/** Which of the peers listed are gone: the machine's census, or a test's. */
export type JudgeCells = (listed: readonly Presence[]) => Promise<Census>;

/**
 * Ask the hosts of the changes the person's waiting looks point at about
 * them, when it's this session's turn, and mark what merged, closed or
 * got their review resolved: GitHub in one query, and every other host
 * through the review provider that claims the look's URL. In the same
 * turn, the looks of sessions that have ended resolve. A host that
 * can't be asked now leaves its looks waiting for the next turn.
 */
export async function askAboutLooks(
	pi: Pick<ExtensionAPI, "exec">,
	dir: string,
	session: string,
	presences: Pick<Presences, "listed">,
	listed?: readonly Look[],
	judge: JudgeCells = census,
): Promise<void> {
	try {
		// Read again off the thread: a host runs every conversation's
		// clock on one, and only a step about to write reads at once.
		const looks = listed ?? (await looksListed(dir));
		const now = Date.now();
		const asked = askable(looks);
		const elsewhere = askableElsewhere(looks, Math.floor(now / ASK_EVERY_MS));
		const cells = sessionsHolding(looks).filter((one) => one !== session);
		if (asked.length === 0 && elsewhere.length === 0 && cells.length === 0) {
			return;
		}
		if (!takeTurnToAsk(dir, session, now)) return;
		await Promise.all([
			askGitHubAboutLooks(pi, dir, asked),
			askHostsAboutLooks(dir, elsewhere),
			endLooksOfEndedCells(dir, cells, presences, judge, now),
		]);
	} catch {
		// The looks unreadable now: asked again next turn.
	}
}

/** Ask GitHub, in one query, about the looks at its pull requests. */
async function askGitHubAboutLooks(
	pi: Pick<ExtensionAPI, "exec">,
	dir: string,
	asked: ReturnType<typeof askable>,
): Promise<void> {
	if (asked.length === 0) return;
	try {
		const ran = await pi.exec(
			"gh",
			[
				"api",
				"graphql",
				"-f",
				`query=${queryFor(asked.map((one) => one.pull))}`,
			],
			{ timeout: LOOKS_ASK_TIMEOUT_MS },
		);
		// Not on its exit: one pull request GitHub can't find (deleted, or
		// a repo now private) makes gh exit 1 with the others' answers still
		// in its data, as a live ask on 8 November showed.
		if (ran.stdout.trim() === "") return;
		markResolved(dir, resolutionsFrom(asked, JSON.parse(ran.stdout)));
	} catch {
		// GitHub unreachable or its answer unreadable: asked again next turn.
	}
}

/** Ask each other host, through its review provider, about the looks at its changes. */
async function askHostsAboutLooks(
	dir: string,
	asked: ReturnType<typeof askableElsewhere>,
): Promise<void> {
	if (asked.length === 0) return;
	try {
		markResolved(dir, await resolutionsElsewhere(asked, hostedStateOf));
	} catch {
		// The looks unwritable now: asked again next turn.
	}
}

/**
 * Resolve the looks of the `cells` that have ended: those the census
 * finds gone, and, for a look that names its session's mesh address,
 * those with no presence at all {@link UNHEARD_CELL_MS} after they
 * pointed and after their file here was last written, since a session
 * on the mesh publishes one as it starts. A
 * look with no address came from a session off the mesh, which never
 * publishes one, and an empty listing is a read that found nothing, so
 * neither is taken as unheard. A look some session still there carries
 * on, on its quest or at its address, as a rollover's next session
 * does, stays for that session to answer. A parked session is there,
 * as the census says, so a question it parked waits for it. Peers that
 * can't be read or judged now are asked again next turn.
 *
 * A look goes too once its session runs on another machine and no
 * longer here, and its presence there says that look: a carry wrote it
 * into that machine's folder (lib/internal/carry/looks-along.ts), where
 * the session answers it, so the one here would stand on, stale, once
 * he answered. It goes on that machine's word, which the carry's own
 * leaving never stands in for: where the census can't say the session
 * lives there, this rule takes nothing. It reads as its session ended,
 * which is so of this machine.
 *
 * And a carry's own leaving ends nothing. A carry closes its session
 * here: a plain pi's presence says it ended, a hosted conversation's
 * goes, and either reads as an ending. So a look whose session is
 * found gone here, or unheard, stays where a carry closed that session
 * here and nothing has started it here since
 * (lib/internal/carry/closed-here.ts): it runs on the machine it went
 * to, or, its carry having failed, waits to be opened here again, and
 * his answer is still owed to it. Only another machine's word takes
 * such a look: that the session ended there, or that look said as its
 * own. The carry's records are read only for a look about to go, once
 * a session each turn; where they can't be read the session counts as
 * ended.
 *
 * An arrival writes a look here before its session has said anything
 * here, and for that stretch all that is heard of the session is what
 * the machine it left said of it. So a presence from another machine
 * counts, as an end or as that word, only where it was said after the
 * look's file here was last written, and a look is unheard only ten
 * minutes after that writing. Else the clock of any other session
 * here would end the look a carry had just brought, before the
 * session that answers it had started.
 *
 * What that costs: both machines hold a carried look until this
 * clock's next turn, up to {@link ASK_EVERY_MS} on, and for as long as
 * no session here runs one; a look he opens here after its session
 * left stays, stale, until that session says anything again or ends;
 * two machines whose clocks differ by more than a carry takes may
 * read a word as later than it was; and a session past another
 * machine's link is heard as a stub that says no looks, so between
 * two rooms the one left keeps its file. And of a carry's leaving
 * ending nothing: a look of a session carried to a machine this one
 * never hears, or whose failed carry nobody opens again, stays until
 * he clears it; and each turn, for each such session, the folder of
 * every quest's scratch is listed and its done file looked for in
 * each quest's.
 */
async function endLooksOfEndedCells(
	dir: string,
	cells: readonly string[],
	presences: Pick<Presences, "listed">,
	judge: JudgeCells,
	now: number,
): Promise<void> {
	if (cells.length === 0) return;
	try {
		const holding = new Set(cells);
		// Every presence, not only those of the cells holding looks: the
		// census tells a process's latest session from its earlier ones
		// only by seeing them all.
		const heard = await presences.listed();
		const { gone, present } = await judge(heard);
		// What another machine said of a session before the look's file
		// here was last written says nothing of that look.
		const saidBefore = (one: Presence, look: Look): boolean =>
			one.machine !== undefined &&
			!(Date.parse(one.at) > lastWritten(dir, look.id));
		const endedHere = (look: Look): boolean =>
			gone.some(
				(one) => one.session === look.session && one.machine === undefined,
			);
		const endedElsewhere = (look: Look): boolean =>
			gone.some(
				(one) =>
					one.session === look.session &&
					one.machine !== undefined &&
					!saidBefore(one, look),
			);
		const closed = carriesClosing(now);
		const known = new Set(heard.map((one) => one.session));
		const quests = new Set(present.flatMap((one) => one.quest ?? []));
		const addresses = new Set(present.flatMap((one) => one.addresses));
		const carriedOn = (look: Look): boolean =>
			(look.quest !== undefined && quests.has(look.quest)) ||
			(look.address !== undefined && addresses.has(look.address));
		const unheard = (look: Look): boolean =>
			look.address !== undefined &&
			heard.length > 0 &&
			!known.has(look.session) &&
			Math.max(Date.parse(look.at), lastWritten(dir, look.id)) <=
				now - UNHEARD_CELL_MS;
		// A session whose presence here the census finds gone, with none
		// of it found here still, is no longer here, as one with no
		// presence here is.
		const leftHere = (look: Look): boolean =>
			endedHere(look) &&
			!present.some(
				(one) => one.session === look.session && one.machine === undefined,
			);
		const saidElsewhere = (look: Look): boolean =>
			(leftHere(look) ||
				heard.every(
					(one) => one.session !== look.session || one.machine !== undefined,
				)) &&
			present.some(
				(one) =>
					one.session === look.session &&
					one.ended === undefined &&
					!saidBefore(one, look) &&
					one.looks?.some((said) => said.id === look.id),
			);
		resolveLooksOfEndedCells(
			dir,
			(look) =>
				holding.has(look.session) &&
				(saidElsewhere(look) ||
					(!carriedOn(look) &&
						(endedElsewhere(look) ||
							((endedHere(look) || unheard(look)) && !closed(look.session))))),
			new Date(now),
		);
	} catch {
		// Presences unreadable or the looks unwritable now: next turn.
	}
}

/**
 * Whether a carry closed a session here and nothing has started it
 * here since, as the carry's records say at `now`
 * ({@link closedByCarry}): asked once a session, and of no session
 * until one is asked of.
 */
function carriesClosing(now: number): (session: string) => boolean {
	const said = new Map<string, boolean>();
	let here: string | undefined;
	return (session) => {
		const before = said.get(session);
		if (before !== undefined) return before;
		let closed = false;
		try {
			here ??= thisMachine();
			closed = closedByCarry({
				workspaces: questWorkspacesRoot(),
				session,
				here,
				now,
			});
		} catch {
			// The carry's records can't be read now: it counts as ended.
		}
		said.set(session, closed);
		return closed;
	};
}

/**
 * When the file of the look `id` in `dir` was last written, in epoch
 * ms; later than any time where it can't be read.
 */
function lastWritten(dir: string, id: string): number {
	try {
		return statSync(join(dir, `${id}.json`)).mtimeMs;
	} catch {
		// Gone or unreadable: nothing said elsewhere counts as later.
		return Number.POSITIVE_INFINITY;
	}
}

/**
 * Where a change stands on the host whose review provider claims its
 * URL, or none when no provider claims it. A host slower than
 * {@link LOOKS_ASK_TIMEOUT_MS} counts as unanswered.
 */
async function hostedStateOf(change: string): Promise<HostedState | undefined> {
	return (await hostedChangeOf(change))?.state;
}

/**
 * A change as the host whose review provider claims its URL has it, or
 * none when no provider claims it or the host is slower than
 * {@link LOOKS_ASK_TIMEOUT_MS}.
 */
export async function hostedChangeOf(
	change: string,
): Promise<Change | undefined> {
	const found = resolveReference(change);
	if (!found.resolved || !found.provider.changes) return undefined;
	const fetched = found.provider.changes.fetch(found.change);
	const late = new Promise<undefined>((settle) => {
		setTimeout(() => settle(undefined), LOOKS_ASK_TIMEOUT_MS).unref();
	});
	return Promise.race([fetched, late]);
}

/** What the agent reads when looks of its own expired off the person's list. */
const LOOKS_EXPIRED = "mesh-looks-expired";

/**
 * Tell the agent, with its next turn, which of its looks expired off the
 * person's list, so it doesn't count on him having seen them.
 */
export function tellLooksExpired(
	pi: Pick<ExtensionAPI, "sendMessage">,
	expired: Parameters<typeof expiredText>[0],
): void {
	const content = expiredText(expired);
	if (content === undefined) return;
	pi.sendMessage(
		{ customType: LOOKS_EXPIRED, content, display: true },
		{ triggerTurn: false },
	);
}

/** The message a session is told with that looks from before its rollover stay behind. */
const LOOKS_NOT_HANDED_ON = "mesh-looks-not-handed-on";

/**
 * Tell the agent, with its next turn, that `stayed` of the looks it
 * pointed at before its log rolled over could not be made its own.
 * Nothing is said of none, and a runtime that can no longer be told is
 * not: its next start tries them and tells it then. They are tried at
 * a start on this log alone: the start on the log a later rollover
 * writes hands on the looks of this session, and not of the one
 * before it.
 */
export function tellLooksStayed(
	pi: Pick<ExtensionAPI, "sendMessage">,
	stayed: number,
): void {
	if (stayed === 0) return;
	try {
		pi.sendMessage(
			{
				customType: LOOKS_NOT_HANDED_ON,
				content: `${stayed} of the looks this session pointed at before its log rolled over could not be made its own, so it can't take them back, replace them or bring them along when it is carried. They are tried again when it next starts, and no more once its log rolls over again.`,
				display: true,
			},
			{ triggerTurn: false },
		);
	} catch {
		// It can't be told, as a stale runtime can't: the looks are tried
		// at its next start all the same.
	}
}

/**
 * One tick of the looks clock for `owner`, a session and its quest: the
 * looks of ended quests resolve, their hosts are asked about the
 * changes the rest point at, the looks of sessions `presences` and the
 * census show ended resolve, opened looks are stamped, and what was
 * seen or is past its time leaves, the agent told what expired, and
 * `say` is given the owner's looks as they then stand, for its
 * presence. The list is read once off the
 * thread, since a host runs every conversation's clock on one, each
 * look's file only when it has changed since the tick before read it,
 * and a step reads it again, at once, only when it has something to
 * write, so it never writes over what another session changed meanwhile.
 * Whether a look's quest ended is still read on the thread: a stat of
 * its README each tick, kept parsed while it stands. A tick whose
 * session went while it read, as `stands` says, changes nothing, since
 * the looks it would expire could no longer be told to the agent.
 */
export async function keepLooksFor(
	pi: Pick<ExtensionAPI, "exec" | "sendMessage">,
	dir: string,
	owner: Pointer,
	ended: (quest: string) => boolean,
	stands: () => boolean,
	presences: Pick<Presences, "listed">,
	say: (looks: readonly Look[]) => void = () => {},
): Promise<void> {
	const looks = await looksListed(dir);
	if (!stands()) return;
	const due = looksDue(looks, (look) => heldBy(look, owner), ended);
	if (due.ended) endLooksOfQuests(dir, ended);
	// What ended quests left is read again rather than asked about.
	const left = due.ended ? undefined : looks;
	void askAboutLooks(pi, dir, owner.session, presences, left);
	const moved = due.seen || due.unstamped || due.expired;
	if (moved) tellLooksExpired(pi, keepLooks(dir, owner));
	// Said as the list stands once this tick has changed it.
	const now = due.ended || moved ? looksIn(dir) : looks;
	say(now.filter((look) => heldBy(look, owner)));
}

/**
 * Mark the person's standing looks for a quest that `ended` says has
 * ended resolved, so nothing it asked of him outlives it (Joel, 11
 * November: "if it is no longer applicable ... it should disappear").
 * A look list that can't be written now is tried again on the next tick.
 */
export function endLooksOfQuests(
	dir: string | undefined,
	ended: (quest: string) => boolean,
): void {
	if (!dir) return;
	try {
		resolveLooksOfQuests(dir, ended);
	} catch {
		// The looks stay waiting until the next tick.
	}
}

/**
 * Mark the person's looks at a change that merged or closed resolved, so
 * nothing asks them to look at what no longer needs them (Joel, 8
 * November). A look list that can't be written now keeps them waiting.
 */
export function resolveLooksAt(
	dir: string | undefined,
	url: string,
	how: LookResolution,
): void {
	if (!dir) return;
	try {
		resolveLooks(dir, url, how);
	} catch {
		// The looks stay waiting, for the person to clear by hand.
	}
}
