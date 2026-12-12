/**
 * Parked peers: sessions that ended idle to hold no memory, and are
 * started again by their holder when something needs them (see
 * internal/session/park.ts).
 *
 * A parked peer's process is gone, but its presence says `parked` while
 * its marker stands, and it is taken as there: what is sent to it rests
 * on disk until it starts again, as for any peer between runs. A sender
 * wakes it for a message that would give it a turn were it there and
 * idle: a question or hold sent to it, an answer to it, a pivot, and
 * for an orchestrator a finding or news sent to it by a session it
 * leads. Judged as attention.ts judges for a receiver, without a
 * classifier, so a message noted or glanced at waits for its next start.
 *
 * A steer is read as the peer starts. A talk wakes it, since a running
 * peer would answer at once and the person is waiting: a parked void
 * left Joel's lines in its inbox until something else started it (12
 * Nov 2026). One that closes it or carries its work to another machine
 * can only be done by the peer running, and whoever asked is waiting on
 * it: mycelium waits for a carried session's done file before it
 * carries the rest. So a peer that looks about it wakes a parked peer
 * whose inbox holds either, through the same holder. A pause or stop
 * does nothing to a peer that isn't running, so it waits. A resume
 * wakes it, words or none: a paused session that parked is paused
 * still (its presence says `paused: true` beside `parked`), and only
 * a running one lifts that. While its person holds it, though,
 * another's words start no run there and another's resume lifts
 * nothing, so neither wakes it: they wait in its inbox for its next
 * start. Who holds it is read from its presence and from what waits in
 * the inbox ahead of the steer, in the order written, as its start
 * would take them ({@link wakingSteers}): behind the person's own Stop
 * another's words wake it, and behind a Pause of theirs left since it
 * parked they don't. Whoever holds
 * the parked peer also watches its inboxes (watchWakingSteers) and wakes
 * it as such a steer lands, the look being the backstop: Super+S, the
 * launcher's Talk, the void and a steer the node brings from another
 * machine each waited up to 60 s for that look on 14 Nov 2026. A holder
 * outside this package, as mycelium's, is told the inboxes and the rule
 * as the peer parks ({@link holderSteers}), and judges by that rule
 * rather than a copy of its own; that rule says nothing of who paused
 * the peer, so such a holder still wakes one its person paused for
 * another's words.
 *
 * A steer passed over that way would leave no trace, and its sender
 * couldn't tell a held session from an inbox nobody reads. So the
 * watch says each it passes ({@link passedOver}), once for as long as
 * it watches, for its holder to journal ({@link passedOverLine}) and,
 * where it brings words, to say in their talk ({@link sayPassedOver}).
 * A holder that watches afresh, as a host started again does, journals
 * each still waiting once more.
 */

import { type FSWatcher, mkdirSync, watch } from "node:fs";
import type { HolderSteers, WakingSteers } from "../internal/session/park.ts";
import { isAddressShaped } from "./address.ts";
import { attend } from "./attention.ts";
import { asksEach, type Message, reaches } from "./message.ts";
import type { Presence, Presences } from "./presence.ts";
import { inboxOf, inWrittenOrder, type Steer, waitingSteers } from "./steer.ts";
import { type HeldBy, heldAfter } from "./steer-held.ts";
import { isFromPerson, ORDERED_CARRY } from "./steer-who.ts";
import { sayTalk, talkEvents } from "./talk.ts";
import { answers, answersQuestion, type Reader } from "./thread.ts";

/** Whether a presence says its session is parked. */
export function saysParked(presence: Pick<Presence, "state">): boolean {
	return presence.state === "parked";
}

/**
 * What a presence says once its holder rests its session parked, its pi
 * having ended without parking itself, as a child that crashed or was
 * stopped does: what an idle park says (peer.ts's `park`), its wake file
 * and all, so a sender wakes it as it would one parked idle (#2483).
 * One that was paused says so beside it, as its own park would, since a
 * rest lifts nobody's pause. Nothing where it says so already.
 */
export function parkedPresence(
	presence: Presence,
	wake: string,
	at: Date,
): Presence | undefined {
	if (
		saysParked(presence) &&
		presence.wake === wake &&
		!presence.busy &&
		presence.ended === undefined
	)
		return undefined;
	const {
		ended: _ended,
		since: _since,
		step: _step,
		stepDetail: _stepDetail,
		// Said only from a wake to its pi's first publish; a park ends it.
		boot: _boot,
		paused: asParked,
		...kept
	} = presence;
	return {
		...kept,
		...(asParked === true || presence.state === "paused"
			? { paused: true as const }
			: {}),
		// A run its pi never ended ends here, so this is the stamp its
		// own end would have written (Presence.changed).
		...(presence.busy ? { changed: at.toISOString() } : {}),
		busy: false,
		state: "parked",
		wake,
		at: at.toISOString(),
	};
}

/**
 * What a parked presence says once its holder starts it again, before
 * its own pi can: running, idle, with no wake, and no process named, since
 * the one it names is gone and the next isn't known yet, which a census
 * takes as there (liveness.ts). It names `boot`, the boot its holder
 * wakes it in, so a link stands it only in that boot, whatever boot its
 * last owner ran in. Its pi's first publish names its own. One that
 * parked paused says `paused` again, which its pi's start reads the
 * pause from: until 6 December it read as listening, and the start
 * that followed ran what woke it. Nothing for a presence not parked,
 * which its running pi keeps.
 */
export function wokenPresence(
	presence: Presence,
	at: Date,
	boot?: string,
): Presence | undefined {
	if (!saysParked(presence)) return undefined;
	const { wake: _wake, owner: _owner, boot: _boot, paused, ...kept } = presence;
	const idle = presence.wants === undefined ? "listening" : "waiting";
	return {
		...kept,
		...(boot === undefined ? {} : { boot }),
		busy: false,
		state: paused === true ? "paused" : idle,
		at: at.toISOString(),
	};
}

/** A parked peer as one listening for a message. */
function listenerOf(parked: Presence) {
	return {
		addresses: parked.addresses,
		groups: parked.groups,
		...(parked.machine !== undefined ? { machine: parked.machine } : {}),
	};
}

/**
 * A parked peer as one listening, to judge a message by; named apart
 * from message.ts's `Listener`, which a running peer's own is.
 */
type ParkedListener = ReturnType<typeof listenerOf>;

/**
 * When a message is judged: at `now` when said, else at its own time,
 * since a sender judges as it sends.
 */
function judgedAt(message: Message, now: number | undefined): number {
	return now ?? Date.parse(message.at);
}

/** Whether a message reaches a parked peer at all, judged on what its presence says. */
function reachesParked(message: Message, listener: ParkedListener): boolean {
	// Its process is gone, so no pid of a sender is its own.
	return reaches(message, listener, -1);
}

/**
 * Whether this message would give the parked peer a turn, were it
 * there. A pivot counts from anyone: who orchestrates it is read from
 * its quest, which a sender can't see, and waking one for a pivot that
 * proves not its orchestrator's costs one start. It is judged at `now`,
 * the message's own time unless said: a sender judges as it sends, and
 * a message carried in late is judged at the clock, so a hold that
 * lapsed on the way wakes nobody. None wakes a peer that parked
 * paused: once woken it would take the message with no turn, so the
 * start would be for nothing. It reads them as it catches up once a
 * steer that wakes it or its window starts it, for as long as the mesh
 * keeps a message and its read marker, which is a week.
 */
export function wakes(
	message: Message,
	parked: Presence,
	read: Reader,
	sender?: Pick<Presence, "orchestratedBy">,
	now?: number,
): boolean {
	const listener = listenerOf(parked);
	return (
		reachesParked(message, listener) &&
		wakesOnceReached(
			message,
			parked,
			listener,
			read,
			sender,
			judgedAt(message, now),
		)
	);
}

/**
 * Whether a message that reaches the parked peer, as `listener`, would
 * give it a turn: `wakes` past its reach.
 */
function wakesOnceReached(
	message: Message,
	parked: Presence,
	listener: ParkedListener,
	read: Reader,
	sender: Pick<Presence, "orchestratedBy"> | undefined,
	now: number,
): boolean {
	// Paused as it parked: it takes no turn, a pivot's included.
	if (parked.paused === true) return false;
	if (message.intent === "pivot") return true;
	const self = { addresses: parked.addresses, pid: -1 };
	const led =
		sender?.orchestratedBy !== undefined &&
		parked.addresses.includes(sender.orchestratedBy);
	const heed = attend(message, {
		receiver: {
			addresses: parked.addresses,
			worksOn: parked.worksOn,
			owns: parked.owns,
		},
		idle: true,
		...(led ? { led: true } : {}),
		// A parked orchestrator has no next turn coming to read news from a
		// session it leads with, and it can't read whether that news names a
		// landing, so any of it wakes it, answering its pivot or not.
		answers: !(led && message.intent === "fyi") && answers(message, read, self),
		asked: answersQuestion(message, read, self),
		askedEach: asksEach(message, listener),
		now,
	});
	// What it leads acts on once the mesh settles: a turn all the same. A
	// session that can't take up its pivot asks it a question re the pivot,
	// which is a turn however the asker's presence here names who leads it,
	// as one on another machine's may not.
	return heed.attention === "turn" || (led && heed.attention === "act");
}

/**
 * Whether a steer waits on its parked peer running: a talk, or a
 * resume, which a running peer answers and which alone lifts a pause
 * that parked with it; a close, a carry or a move,
 * which only a running session can make, and so a carry an orchestrator
 * ordered or this machine's node chose; a fill, since the person is
 * coming to its window to send it; or the person's answer to a look or a
 * question, which only a running pi takes (an answer the mesh keeps
 * always says what it answers and what it gives).
 *
 * While its person holds it (`held`), another's words or resume wake
 * nothing: the words would be handed over with no turn and the resume
 * lifts no pause of theirs, so a wake would start a process to do
 * nothing. They wait in its inbox, taken in the order written at its
 * next start. A carry an orchestrator ordered or this machine's node
 * chose wakes it all the same, as does the machine's answer to a
 * secret ask.
 */
export function steerWakes(steer: Steer, held = false): boolean {
	// One turned down as it was taken wakes it too: a record read that
	// timed out turns this machine's own node's live carry down here, and
	// the take reads the record again; mycelium's holder, judging the raw
	// file, can't tell the two apart either.
	if (steer.ordered) return WAKING_STEERS.acts.includes(ORDERED_CARRY);
	const lifts = steer.act === undefined || steer.act === "resume";
	if (held && lifts && !isFromPerson(steer.from)) return false;
	if (steer.act === undefined) return WAKING_STEERS.talk;
	if (steer.act === "resume" && steer.text !== "") {
		return WAKING_STEERS.resumeWithWords;
	}
	return WAKING_STEERS.acts.includes(steer.act);
}

/**
 * Who held this peer as it parked, as its presence says: its person
 * where it names no cell, whose pause only their own resume, stop or
 * words lift.
 */
export function heldAsParked(
	one: Pick<Presence, "paused" | "pausedBy">,
): HeldBy {
	if (one.paused !== true) return undefined;
	return one.pausedBy === undefined ? "person" : "cell";
}

/**
 * The steers of `waiting`, given in the order written, that wake a
 * parked peer held by `held` as it parked. Each is judged by who would
 * hold the peer as its start reached it, having taken those before:
 * the person's Stop ahead of another's words lifts their pause, so the
 * words wake it, and their Pause left since it parked holds it against
 * words written after.
 */
export function wakingSteers(waiting: readonly Steer[], held: HeldBy): Steer[] {
	const waking: Steer[] = [];
	let by = held;
	for (const steer of waiting) {
		if (steerWakes(steer, by === "person")) waking.push(steer);
		by = heldAfter(steer, by);
	}
	return waking;
}

/**
 * The steers of `waiting` passed over for a parked peer held by `held`
 * as it parked: those that would wake it were its person not holding
 * it as its start reached them. One that wakes nobody either way, as
 * another's pause, is none.
 */
export function passedOver(waiting: readonly Steer[], held: HeldBy): Steer[] {
	const passed: Steer[] = [];
	let by = held;
	for (const steer of waiting) {
		if (by === "person" && steerWakes(steer) && !steerWakes(steer, true)) {
			passed.push(steer);
		}
		by = heldAfter(steer, by);
	}
	return passed;
}

/**
 * Why the talk of words passed over has no reply yet. It says the
 * words wait, or a sender reading `failed` takes them for lost.
 */
export const PASSED_OVER =
	"its person paused this session and it is parked, so nothing starts for these words; they wait in its inbox for its next start";

/**
 * Say in the talk passed-over words open, under `inbox`, why no reply
 * is coming yet, where they open one and its talk doesn't say so
 * already, as after a holder that started again passes them once more.
 * Once the session takes the steer its talk goes on from there, with
 * `delivered`. A resume opens none: it brings no words to reply to,
 * and the session that takes it says nothing in a talk either. Throws
 * where the talk can't be written.
 */
export function sayPassedOver(
	inbox: string,
	steer: Pick<Steer, "id" | "act">,
	at: Date = new Date(),
): void {
	if (steer.id === undefined || steer.act !== undefined) return;
	const said = talkEvents(inbox, steer.id).some(
		(line) => line.stage === "failed" && line.why === PASSED_OVER,
	);
	if (!said)
		sayTalk(inbox, steer.id, { stage: "failed", why: PASSED_OVER }, at);
}

/**
 * What a holder's journal says of a steer passed over, after the
 * session's name. The steer's writer chose the name it is signed with,
 * so only one shaped as an address is said: the line is one line, of
 * the journal's own words.
 */
export function passedOverLine(steer: Pick<Steer, "act" | "from">): string {
	const signed =
		steer.from !== undefined && isAddressShaped(steer.from)
			? `signed ${steer.from}`
			: "signed with a name that is no address";
	return steer.act === "resume"
		? `a resume ${signed} waits in its inbox, since its person holds it: it lifts no pause of theirs`
		: `words ${signed} wait in its inbox, since its person holds it: nothing starts for them before its next start`;
}

/** Whether who holds the peer changes which of `waiting` wake it. */
function asksWhoHolds(waiting: readonly Steer[]): boolean {
	return waiting.some((steer) => !steer.ordered && !isFromPerson(steer.from));
}

/**
 * {@link steerWakes} as data, for a holder in another language. Such a
 * holder judges the raw file, so a malformed answer the mesh would drop
 * still wakes its peer, which finds nothing to take and parks again.
 */
export const WAKING_STEERS: WakingSteers = {
	acts: ["close", "carry", ORDERED_CARRY, "move", "fill", "answer", "resume"],
	talk: true,
	resumeWithWords: true,
};

/**
 * What a holder outside this package is told of a parking peer's steers:
 * the inbox under `root` of each of its addresses, and which wake it.
 */
export function holderSteers(
	root: string,
	addresses: readonly string[],
): HolderSteers {
	return {
		inboxes: addresses.map((address) => inboxOf(root, address)),
		wakes: WAKING_STEERS,
	};
}

/**
 * Ask the holder of every parked peer whose steer inbox under `root`
 * holds a steer that wakes it ({@link steerWakes}) to wake it, the
 * steer's file named as why;
 * answers the sessions asked for. The steer stays where it is, for the
 * peer to take as it starts. Each inbox is read off the thread.
 */
export async function wakeSteered(
	everyone: readonly Presence[],
	root: string,
	isParked: (session: string) => boolean,
	askWake: (session: string, why: string) => void,
): Promise<string[]> {
	const woken: string[] = [];
	for (const one of everyone) {
		if (!saysParked(one) || !isParked(one.session)) continue;
		const inboxes = await Promise.all(
			one.addresses.map((address) => waitingSteers(inboxOf(root, address))),
		);
		const [waking] = wakingSteers(
			inWrittenOrder(inboxes.flat()),
			heldAsParked(one),
		);
		if (waking === undefined) continue;
		try {
			askWake(one.session, `steer-${waking.file}`);
			woken.push(one.session);
		} catch {
			// Unwoken, it takes the steer at its next start all the same.
		}
	}
	return woken;
}

/**
 * Ask the holder of every parked peer this message would give a turn to
 * wake it; answers the sessions asked for. `judged` says when and what
 * else decides: the time it is judged at, and a last check run only for
 * a peer the message would wake, since it may cost a read.
 */
export function wakeParked(
	message: Message,
	everyone: readonly Presence[],
	read: Reader,
	isParked: (session: string) => boolean,
	askWake: (session: string, messageId: string) => void,
	judged: {
		now?: number;
		still?: (one: Presence) => boolean;
	} = {},
): string[] {
	const woken: string[] = [];
	const sender = everyone.find((one) => one.addresses.includes(message.from));
	const now = judgedAt(message, judged.now);
	for (const one of everyone) {
		// Reached first, since a marker is looked at on the thread for each:
		// on 26 November that was 1.4 s of one start's catch-up.
		if (!saysParked(one)) continue;
		const listener = listenerOf(one);
		if (!reachesParked(message, listener)) continue;
		if (!isParked(one.session)) continue;
		if (!wakesOnceReached(message, one, listener, read, sender, now)) continue;
		if (judged.still && !judged.still(one)) continue;
		try {
			askWake(one.session, message.id);
			woken.push(one.session);
		} catch {
			// Unwoken, it reads the message at its next start all the same.
		}
	}
	return woken;
}

/**
 * The presences a landing is judged against before every one is read
 * (`wakeForCarriedIn`): those of the sessions `markers` names, a
 * stat each, where reading all costs the disk. Where every presence
 * is answered from memory, as a host's are, no `markers` are given
 * and all are taken: a listing there would be a read of the disk on
 * the thread every conversation shares, to save nothing. A marker is
 * named for its session as a presence file is, so one finds the other.
 */
export function parkedAmong(
	presences: Pick<Presences, "of" | "all">,
	markers: (() => readonly string[]) | undefined,
): readonly Presence[] {
	if (markers === undefined) return presences.all();
	return markers().flatMap((session) => {
		const one = presences.of(session);
		return one === undefined ? [] : [one];
	});
}

/**
 * Wake, as its sender would, every parked peer a message carried in from
 * another machine gives a turn; answers the sessions asked for.
 *
 * Only a sender wakes a parked peer, and only through its own machine's
 * markers, so a message a node carries in from another machine woke
 * nobody: on 23 Nov 2026 a question from the desktop sat ten minutes in a
 * parked Mac session's folder, and its holder started it within 8 s once
 * its wake file was written. So a running peer that sees a message land
 * whose sender is on another machine, or isn't known here (a presence
 * the node hasn't carried yet), wakes for it. One sent from this machine
 * is left to its sender, who woke for it already. A peer whose read
 * marker is at or past the message is passed over, so a message a
 * session read before it parked never starts it again; a marker is read
 * only for a parked peer the message would wake, since each costs a
 * read on the thread. It is judged at the clock, not the message's
 * time, since a carried message can land long after it was sent.
 *
 * Every running peer judges every message that lands, so `everyone`
 * is asked for only where the message reaches one of `parked`, the
 * presences of the sessions a park marker names: reading every
 * presence is a stat of each and a parse of each one rewritten since,
 * and on 7 December that, for each landing, was the most an idle
 * session did. A peer this would wake has a marker, so none is missed.
 */
export function wakeForCarriedIn(
	message: Message,
	parked: readonly Presence[],
	everyone: () => readonly Presence[],
	read: Reader,
	isParked: (session: string) => boolean,
	askWake: (session: string, messageId: string) => void,
	handed: (addresses: readonly string[]) => string | undefined,
): string[] {
	const reached = parked.some(
		(one) => saysParked(one) && reachesParked(message, listenerOf(one)),
	);
	if (!reached) return [];
	const all = everyone();
	const sender = all.find((one) => one.addresses.includes(message.from));
	if (sender !== undefined && sender.machine === undefined) return [];
	const unhanded = (one: Presence) => {
		const last = handed(one.addresses);
		return last === undefined || last < message.id;
	};
	return wakeParked(message, all, read, isParked, askWake, {
		now: Date.now(),
		still: unhanded,
	});
}

/** A steer file's ending once it is whole in its inbox. */
const READY = ".json";

/** A watch of a parked peer's steer inboxes, until it is closed. */
export interface SteerWatch {
	/** Stop watching: no steer landing after asks for anything. */
	close(): void;
}

/**
 * Watch the inboxes under `root` of every address in `addresses`, and
 * say `waking` with a steer's file each time one lands that waits on
 * the peer running, one already waiting included. Any steers waking at
 * once are said once, by the first of them, and each stays where it is
 * for the peer to take as it starts.
 *
 * Each address's inbox is watched where it is. An inbox made after the
 * watch starts, or swept by forgetInboxes and made again, is heard
 * through a watch on the steer root that heeds only these addresses'
 * folders.
 *
 * `held` says who held the peer as it parked, asked as a steer lands
 * that it changes the answer for: another's words or resume, which
 * wait while its person holds it ({@link wakingSteers}). The person's
 * own steers never wait on it. Where it can't say, that is reported
 * and the steer wakes: a start for nothing costs less than words
 * nobody reads.
 *
 * `passed` is told each steer passed over for its person's hold, once
 * for as long as this watches, with the address whose inbox it waits
 * in. One it throws for is reported, and the look goes on.
 *
 * Every look reads all the addresses' inboxes as one, in the order
 * written, as the backstop pass and the peer's own start do: the
 * person's Stop in one inbox lifts their hold for words in another.
 */
export function watchWakingSteers(options: {
	readonly root: string;
	readonly addresses: readonly string[];
	readonly waking: (file: string) => void;
	readonly report: (error: unknown) => void;
	readonly held?: () => Promise<HeldBy>;
	readonly passed?: (steer: Steer, address: string) => void;
}): SteerWatch {
	const { root, report } = options;
	const addresses = new Set(options.addresses.map((one) => one.toUpperCase()));
	const inboxes = new Map<string, FSWatcher>();
	const asked = new Set<string>();
	const told = new Set<string>();
	let closed = false;
	let rootWatch: FSWatcher | undefined;

	// Read off the thread; what was asked for is checked once the read
	// is back, so two looks that overlap still wake for a steer once.
	async function look(): Promise<void> {
		if (closed) return;
		const where = new Map<string, string>();
		const read = await Promise.all(
			[...addresses].map(async (address) => {
				const there = await waitingSteers(inboxOf(root, address));
				for (const steer of there) where.set(steer.file, address);
				return there;
			}),
		);
		const waiting = inWrittenOrder(read.flat());
		if (closed) return;
		const held = asksWhoHolds(waiting) ? await heldNow() : undefined;
		if (closed) return;
		for (const steer of passedOver(waiting, held)) {
			if (told.has(steer.file)) continue;
			told.add(steer.file);
			try {
				options.passed?.(steer, where.get(steer.file) ?? "");
			} catch (error) {
				report(error);
			}
		}
		const fresh = wakingSteers(waiting, held).filter(
			(steer) => !asked.has(steer.file),
		);
		const first = fresh[0];
		if (first === undefined) return;
		for (const steer of fresh) asked.add(steer.file);
		options.waking(first.file);
	}

	// Asked inside the promise, so one that throws as it is called is
	// reported as one that rejects is.
	async function heldNow(): Promise<HeldBy> {
		try {
			return await options.held?.();
		} catch (error) {
			report(error);
			return undefined;
		}
	}

	function heed(address: string): void {
		if (closed) return;
		inboxes.get(address)?.close();
		inboxes.delete(address);
		try {
			const watcher = watch(inboxOf(root, address), (_, name) => {
				if (name?.endsWith(READY)) looking();
			});
			watcher.unref();
			// A swept inbox ends its watch; the root's watch heeds it made again.
			watcher.on("error", () => {
				watcher.close();
				if (inboxes.get(address) === watcher) inboxes.delete(address);
			});
			inboxes.set(address, watcher);
		} catch {
			// No inbox yet: the root's watch heeds it once it is made.
		}
		// One landing before its watch began.
		looking();
	}

	function looking(): void {
		look().catch(report);
	}

	try {
		mkdirSync(root, { recursive: true });
		rootWatch = watch(root, (_, name) => {
			const address = name?.toUpperCase();
			if (address !== undefined && addresses.has(address)) heed(address);
		});
		rootWatch.unref();
		rootWatch.on("error", report);
	} catch (error) {
		// Only its inboxes there now are heard, and the backstop pass the rest.
		report(error);
	}
	for (const address of addresses) heed(address);

	return {
		close() {
			closed = true;
			rootWatch?.close();
			for (const watcher of inboxes.values()) watcher.close();
			inboxes.clear();
		},
	};
}
