/**
 * A session's question and its `Blocked:` kept on disk, so they stand
 * through a park, a wake and a restart of its host.
 *
 * A want lived in the session's memory alone. A reload keeps that
 * (lib/internal/session/wants.ts), but a background conversation
 * parks five minutes idle, and the process that wakes it starts with
 * none: on 4 December one asked Joel "or should I save each as a
 * draft for you to send?" at 00:07, and at 00:36 nothing listed it as
 * needing him. So the two are written to a file of the session's own
 * as each is said, changes or ends, and a session starting says again
 * what stands there, dated from when it first did.
 *
 * A file beside the absence's, not entries in the session's log: a
 * host must show its extensions the log plain pi would, and only a
 * session someone can read says a want at all. The file is read the
 * first time the session is known, before anything is said or ended,
 * so an end that comes before the start has said them still reaches
 * it. Once written it stays, empty when nothing stands, until nothing
 * has written to it in thirty days: a session that rolls onto a fresh
 * log carries what it holds in the roll's record (`WANTS_CARRY`), and
 * its file, there or not, is what says whether that was taken up.
 *
 * What is kept is scrubbed as what goes to the session's presence is,
 * and only its owner may read it: a reply can quote a credential.
 *
 * Only these two are kept. A call held for the person is restored
 * with the absence that held it (lifecycle.ts), and an open panel is
 * gone with the process that drew it.
 *
 * The file's shape and its reading and writing are the library's
 * (lib/internal/session/kept-wants.ts), since a carry reads it where
 * the session leaves and writes it where the session lands.
 */

import {
	readdirSync,
	rmSync,
	statSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { scrubSecrets } from "../../lib/internal/secrets/secrets.ts";
import {
	isKept,
	KEPT_FOR_MS,
	type KeptKind,
	type KeptWant,
	keptIn,
	keptWantsDir,
	readKept,
	type TakenAsk,
	writeKept,
} from "../../lib/internal/session/kept-wants.ts";
import { sessionLogHeader } from "../../lib/internal/session/log-header.ts";
import { rolledFrom } from "../../lib/internal/session/rollover.ts";
import {
	type OwnWants,
	oneLine,
	type WantKind,
	wholeAsk,
} from "../../lib/internal/session/wants.ts";
import { clearWriting } from "../../lib/internal/write-whole.ts";

/** How long a write may take before what it staged is taken for left behind. */
const STAGED_FOR_MS = 60 * 1000;

/** How often the folder is swept, whichever session starts. */
const SWEEP_EVERY_MS = 24 * 60 * 60 * 1000;

/** The file in the folder whose time says when it was last swept. */
const SWEPT = ".swept";

/** The name a roll's record carries a session's kept wants under. */
export const WANTS_CARRY = "away-wants";

/** Whether the folder was swept within the day before `now`. */
function sweptLately(dir: string, now: number): boolean {
	try {
		const at = statSync(join(dir, SWEPT)).mtimeMs;
		return at <= now && now - at < SWEEP_EVERY_MS;
	} catch {
		// Never swept, as far as can be told: sweep.
		return false;
	}
}

/**
 * Remove the files nothing wrote to in {@link KEPT_FOR_MS}, and what a
 * writer that died left staged: once a day for the machine, since a
 * host starts every conversation on one thread and each start would
 * list the folder again.
 */
export function sweepKept(now: number, dir = keptWantsDir()): void {
	if (sweptLately(dir, now)) return;
	let names: string[];
	try {
		names = readdirSync(dir);
		writeFileSync(join(dir, SWEPT), "");
		utimesSync(join(dir, SWEPT), now / 1000, now / 1000);
	} catch {
		// No folder yet: nothing was ever kept.
		return;
	}
	clearWriting(dir, now - STAGED_FOR_MS);
	for (const name of names) {
		if (!name.endsWith(".json")) continue;
		const file = join(dir, name);
		try {
			if (now - statSync(file).mtimeMs >= KEPT_FOR_MS) rmSync(file);
		} catch {
			// Gone as it was looked at, which is what the sweep is for.
		}
	}
}

/**
 * What the roll that began the log on `branch` carried of its
 * session's kept wants, for the fresh log's session to take up where
 * it has no file of its own yet. The file of the log it rolled from is
 * emptied: that log is over, and opened again it would say them too.
 * A want that first stood {@link KEPT_FOR_MS} ago is left behind, as
 * its file would be: the fresh session's file, which says the carry
 * was taken up, is swept at that age, and the roll's record stays.
 */
export function carriedKept(
	branch: readonly unknown[],
	dir = keptWantsDir(),
	now = Date.now(),
): KeptWant[] {
	const rolled = rolledFrom(branch);
	if (!rolled) return [];
	const before = sessionLogHeader(rolled.parentSession)?.id;
	if (before !== undefined && readKept(before, dir) !== undefined) {
		writeKept(before, [], dir);
	}
	return keptIn(rolled.carried[WANTS_CARRY]).filter(
		(kept) => now - Date.parse(kept.since) < KEPT_FOR_MS,
	);
}

/** A want's line as it is kept: with no credential in it. */
const keptLine = (said: string): string => scrubSecrets(said).text;

/** Where a session's kept wants are read and written. */
export interface KeptStore {
	/** The session whose wants these are, once someone can read one. */
	session(): string | undefined;
	/** What stood when `session` last wrote, a roll's carry included. */
	load(session: string): readonly KeptWant[];
	/** The question `session` took back, as its file remembers it. */
	taken(session: string): TakenAsk | undefined;
	/** Write what stands, and the question taken back where one is remembered. */
	save(
		session: string,
		wants: readonly KeptWant[],
		taken: TakenAsk | undefined,
	): void;
	/** An ask was taken for the one its session took back: for its log. */
	askedAgain?(again: AskedAgain): void;
}

/** An owner's wants, the question and `Blocked:` among them kept on disk. */
export interface KeptWants extends OwnWants {
	/**
	 * Say the question as a reply that answered the person unseen,
	 * which their looking at its window settles.
	 */
	sayAnswered(said: string, asked: string): void;
	/** What stands of this kind, as far as its file and this copy know. */
	standing(kind: KeptKind): KeptWant | undefined;
	/**
	 * Whether this kind stands, unanswered, saying `said` as it is
	 * kept: the line compared is the one a say of it would write.
	 */
	says(kind: KeptKind, said: string): boolean;
	/**
	 * End this kind on the session's own word that nothing is left for
	 * its person. Unlike a settle, which their word or their look
	 * brings, it is remembered, in the session's file: the same ask
	 * said again within {@link SAME_ASK_WITHIN_MS}, with no word of
	 * theirs between, is the one that stood, from when it first did.
	 */
	takeBack(kind: "question", now?: Date): void;
	/**
	 * When what stands of this kind was last raised, in milliseconds:
	 * when it first stood, or for an ask taken back and asked again,
	 * when it was asked again. Words of its person's written before
	 * then were written while nothing stood, and answer nothing.
	 */
	raised(kind: KeptKind): number | undefined;
	/** All that stands, for a roll's record to carry. */
	all(): readonly KeptWant[];
	/**
	 * Say again what the session's file says stands, dated from when it
	 * first did, unless `stands` says the session holds it already, as
	 * it does through a reload. What it holds is written under the
	 * session's name, which is new after a roll.
	 */
	restore(stands: (kind: WantKind) => boolean): void;
}

/**
 * How much of two asks' openings must be the same for them to be one
 * ask: a session asking again rewords its ask's end and keeps its
 * start. On 12 December the two shared their first thirteen words,
 * sixty characters, and differed after.
 */
const SAME_OPENING_CHARS = 40;

/**
 * The least two asks must share where the shorter is the whole of the
 * other's opening and is under {@link SAME_OPENING_CHARS}: two that
 * only begin with the same word or two are two asks, and reach their
 * person as two.
 */
const LEAST_OPENING_CHARS = 16;

/**
 * How long after a session took its question back the same ask said
 * again is still that one. A session asks again at its next run, which
 * a peer's message starts within minutes; an ask in near words hours
 * on is about something that happened since, and must reach its
 * person as new.
 */
export const SAME_ASK_WITHIN_MS = 60 * 60 * 1000;

/**
 * How long an ask keeps its first start through being taken back and
 * asked again, however often: past it the ask is raised as new, so
 * one a session keeps unsaying and saying is heard of again each day.
 */
export const SAME_ASK_FOR_MS = 24 * 60 * 60 * 1000;

/**
 * An ask's words: its letters and digits, case and marks aside. Of
 * the whole line, not of the line as it is shown, cut: two long asks
 * cut alike would share more of what is left than of what they ask.
 */
function wordsOf(line: string): string[] {
	return line
		.toLowerCase()
		.split(/[^\p{L}\p{N}]+/u)
		.filter((word) => word !== "");
}

/** How many of `short`'s words are in `long`, a word used twice counted as two. */
function wordsShared(
	short: readonly string[],
	long: readonly string[],
): number {
	const left = new Map<string, number>();
	for (const word of long) left.set(word, (left.get(word) ?? 0) + 1);
	let shared = 0;
	for (const word of short) {
		const count = left.get(word) ?? 0;
		if (count === 0) continue;
		left.set(word, count - 1);
		shared += 1;
	}
	return shared;
}

/**
 * Whether two asks are one: the same words; or the same opening of
 * whole words, through {@link SAME_OPENING_CHARS} characters or the
 * whole of the shorter where that is {@link LEAST_OPENING_CHARS} at
 * least, with half the longer's words at least in the shorter. The
 * opening alone would join two asks that begin with one formula and
 * go on to ask different things, and a second ask silenced costs its
 * person more than one ask heard of twice.
 */
function sameAsk(one: string, other: string): boolean {
	const [a, b] = [wordsOf(one), wordsOf(other)];
	const [short, long] = a.length <= b.length ? [a, b] : [b, a];
	if (short.length === 0) return false;
	let same = 0;
	while (same < short.length && short[same] === long[same]) same += 1;
	if (same === long.length) return true;
	const opening = short.slice(0, same).join(" ").length;
	const opensAlike =
		opening >= SAME_OPENING_CHARS ||
		(same === short.length && opening >= LEAST_OPENING_CHARS);
	return opensAlike && wordsShared(short, long) * 2 >= long.length;
}

/** The log entry that says an ask was taken for the one its session took back. */
export const ASKED_AGAIN_ENTRY = "away-ask-asked-again";

/** What {@link ASKED_AGAIN_ENTRY} says: the ask, and the one it was taken for. */
export interface AskedAgain {
	/** The line asked now. */
	readonly asked: string;
	/** The line taken back, when it first stood and when it was taken back. */
	readonly taken: TakenAsk;
}

/**
 * `wants` with its question and `Blocked:` written through `store` as
 * each is said, changes or ends. Nothing is written for a say that
 * repeats what is kept, nor for a settle of one that isn't. A write
 * that fails leaves the want standing in memory, as it was before any
 * was kept.
 */
export function keptWants(wants: OwnWants, store: KeptStore): KeptWants {
	const held = new Map<KeptKind, KeptWant>();
	// When each was asked again after being taken back, where it was:
	// not kept, since a start says again from its first start.
	const again = new Map<KeptKind, number>();
	let taken: TakenAsk | undefined;
	let heldFor: string | undefined;
	/** The session, its file taken up the first time it is known. */
	const session = (): string | undefined => {
		const now = store.session();
		if (now === undefined || now === heldFor) return now;
		// Another session in this process: what the last one held is
		// its own, and no longer said here.
		if (heldFor !== undefined) {
			for (const kind of held.keys()) wants.settle(kind);
		}
		held.clear();
		again.clear();
		taken = undefined;
		try {
			for (const kept of store.load(now)) held.set(kept.kind, kept);
			taken = store.taken(now);
		} catch {
			// Unread, nothing is known to stand: what is said from here is.
		}
		heldFor = now;
		return now;
	};
	const save = () => {
		const now = session();
		if (now === undefined) return;
		try {
			store.save(now, [...held.values()], taken);
		} catch {
			// Unwritten, it stands until this process ends, as it always did.
		}
	};
	const keep = (
		kind: WantKind,
		said: string,
		now: Date,
		asked: string | undefined,
		answered: boolean,
	) => {
		if (!isKept(kind) || session() === undefined) return;
		const before = held.get(kind);
		const line = keptLine(said);
		// Against the line as it is shown, cut: a long one-line ask is
		// kept whole, as the session's own memory keeps it.
		const whole =
			asked === undefined
				? undefined
				: wholeAsk(scrubSecrets(asked).text, oneLine(line));
		const next: KeptWant = {
			kind,
			said: line,
			...(whole === undefined ? {} : { asked: whole }),
			since: before?.since ?? now.toISOString(),
			...(answered ? { answered } : {}),
		};
		if (
			before?.said === next.said &&
			before.asked === next.asked &&
			before.answered === next.answered
		) {
			return;
		}
		held.set(kind, next);
		save();
	};
	const end = (kind: WantKind) => {
		wants.settle(kind);
		if (!isKept(kind)) return false;
		again.delete(kind);
		return held.delete(kind);
	};
	/** Forget the question taken back. Whether one was remembered. */
	const forget = (): boolean => {
		if (taken === undefined) return false;
		taken = undefined;
		return true;
	};
	/** The question this session took back, if `said` asks it again at `now`. */
	const takenAgain = (said: string, now: Date): TakenAsk | undefined => {
		if (taken === undefined) return undefined;
		const since = now.getTime() - Date.parse(taken.at);
		const stood = now.getTime() - Date.parse(taken.since);
		if (since < 0 || since > SAME_ASK_WITHIN_MS) return undefined;
		if (stood < 0 || stood > SAME_ASK_FOR_MS) return undefined;
		return sameAsk(taken.said, keptLine(said)) ? taken : undefined;
	};
	return {
		say(kind, said, now = new Date(), asked = undefined, heldCall = false) {
			// An ask in the place of an answer nobody read is a want begun
			// anew: a launcher knows a want by its kind and when it began,
			// so one that kept the answer's start would be the answer still.
			session();
			if (isKept(kind) && held.get(kind)?.answered === true) {
				wants.settle(kind);
				held.delete(kind);
			}
			if (kind !== "question") {
				wants.say(kind, said, now, asked, heldCall);
				keep(kind, said, now, asked, false);
				return;
			}
			// The ask this session took back, asked again: the one that
			// stood, so it is raised from when it first did and whoever
			// knows a want by its start hears nothing new. Any question
			// said ends the memory, since the next take-back is of that one.
			const before = held.has(kind) ? undefined : takenAgain(said, now);
			const began = before ? new Date(before.since) : now;
			const forgot = forget();
			wants.say(kind, said, began, asked, heldCall);
			const wrote = held.get(kind);
			keep(kind, said, began, asked, false);
			if (before) {
				again.set(kind, now.getTime());
				store.askedAgain?.({ asked: keptLine(said), taken: before });
			}
			// Kept as it was, the say wrote nothing, and the file would
			// still remember what this process no longer does.
			if (forgot && held.get(kind) === wrote) save();
		},
		sayAnswered(said, asked) {
			const now = new Date();
			wants.say("question", said, now, asked, false, true);
			keep("question", said, now, asked, true);
		},
		settle(kind) {
			session();
			// Their word, or their look, ended it: asked again, it is new.
			const forgot = kind === "question" && forget();
			if (end(kind) || forgot) save();
		},
		takeBack(kind, now = new Date()) {
			const whose = session();
			const stood = held.get(kind);
			const ended = end(kind);
			// With nothing standing, what an earlier line took back stays
			// remembered; an answer nobody read was no ask of the session's.
			if (whose !== undefined && stood !== undefined && !stood.answered) {
				taken = { said: stood.said, since: stood.since, at: now.toISOString() };
			}
			if (ended) save();
		},
		raised(kind) {
			session();
			const kept = held.get(kind);
			if (kept === undefined) return undefined;
			return again.get(kind) ?? Date.parse(kept.since);
		},
		standing(kind) {
			session();
			return held.get(kind);
		},
		says(kind, said) {
			session();
			const kept = held.get(kind);
			return (
				kept !== undefined &&
				kept.answered !== true &&
				kept.said === keptLine(said)
			);
		},
		all() {
			session();
			return [...held.values()];
		},
		restore(stands) {
			if (session() === undefined) return;
			for (const kept of held.values()) {
				if (stands(kept.kind)) continue;
				wants.say(
					kept.kind,
					kept.said,
					new Date(kept.since),
					kept.asked,
					false,
					kept.answered === true,
				);
			}
			if (held.size > 0) save();
		},
	};
}
