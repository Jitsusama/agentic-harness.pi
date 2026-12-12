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
	 * brings, it is remembered: the same ask said again, with no word
	 * of theirs between, is the one that stood, from when it first did.
	 */
	takeBack(kind: "question", now?: Date): void;
	/** When what stands of this kind was last raised, in milliseconds. */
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
 * start. On 12 December the two differed past their fortieth letter.
 */
const SAME_OPENING_CHARS = 40;

/**
 * The least two asks must share where one is shorter than
 * {@link SAME_OPENING_CHARS}: two that only begin with the same word
 * or two are two asks, and reach their person as two.
 */
const LEAST_OPENING_CHARS = 16;

/** An ask's letters and digits, case and marks aside, a space between words. */
function wordsOf(line: string): string {
	return oneLine(line)
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, " ")
		.trim();
}

/**
 * Whether two asks are one: the same words, or the same opening,
 * through their first {@link SAME_OPENING_CHARS} characters or the
 * whole of the shorter, where that is {@link LEAST_OPENING_CHARS} at
 * least.
 */
function opensAlike(one: string, other: string): boolean {
	const [a, b] = [wordsOf(one), wordsOf(other)];
	if (a === b) return a !== "";
	const shared = Math.min(SAME_OPENING_CHARS, a.length, b.length);
	return (
		shared >= LEAST_OPENING_CHARS && a.slice(0, shared) === b.slice(0, shared)
	);
}

/** How long after a take-back the same ask said again is that one. Not used yet. */
export const SAME_ASK_WITHIN_MS = 60 * 60 * 1000;

/** How long an ask keeps its first start. Not used yet. */
export const SAME_ASK_FOR_MS = 24 * 60 * 60 * 1000;

/** The log entry that says an ask was taken for the one before. Not said yet. */
export const ASKED_AGAIN_ENTRY = "away-ask-asked-again";

/** What {@link ASKED_AGAIN_ENTRY} says. */
export interface AskedAgain {
	readonly asked: string;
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
	// Held here alone, as before: not yet kept in the session's file.
	let remembered: { session: string; want: KeptWant } | undefined;
	const tookBack = {
		get: () => remembered,
		set: (taken: typeof remembered) => {
			remembered = taken;
		},
	};
	const held = new Map<KeptKind, KeptWant>();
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
		try {
			for (const kept of store.load(now)) held.set(kept.kind, kept);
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
			store.save(now, [...held.values()], undefined);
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
		if (isKept(kind) && held.delete(kind)) save();
	};
	/** When the question this session took back first stood, if `said` asks it again. */
	const takenAgain = (
		whose: string | undefined,
		said: string,
	): Date | undefined => {
		const taken = tookBack.get();
		if (taken === undefined || taken.session !== whose) return undefined;
		return opensAlike(taken.want.said, keptLine(said))
			? new Date(taken.want.since)
			: undefined;
	};
	return {
		say(kind, said, now = new Date(), asked = undefined, heldCall = false) {
			// An ask in the place of an answer nobody read is a want begun
			// anew: a launcher knows a want by its kind and when it began,
			// so one that kept the answer's start would be the answer still.
			const whose = session();
			if (isKept(kind) && held.get(kind)?.answered === true) {
				wants.settle(kind);
				held.delete(kind);
			}
			// The ask this session took back, asked again: the one that
			// stood, so it is raised from when it first did and whoever
			// knows a want by its start hears nothing new. Any question
			// said ends the memory, since the next take-back is of that one.
			const began =
				kind === "question" ? (takenAgain(whose, said) ?? now) : now;
			if (kind === "question") tookBack.set(undefined);
			wants.say(kind, said, began, asked, heldCall);
			keep(kind, said, began, asked, false);
		},
		sayAnswered(said, asked) {
			const now = new Date();
			wants.say("question", said, now, asked, false, true);
			keep("question", said, now, asked, true);
		},
		settle(kind) {
			session();
			// Their word, or their look, ended it: asked again, it is new.
			if (kind === "question") tookBack.set(undefined);
			end(kind);
		},
		takeBack(kind) {
			const whose = session();
			const taken = held.get(kind);
			end(kind);
			// With nothing standing, what an earlier line took back stays
			// remembered; an answer nobody read was no ask of the session's.
			if (whose !== undefined && taken !== undefined && !taken.answered) {
				tookBack.set({ session: whose, want: taken });
			}
		},
		raised(kind) {
			session();
			const kept = held.get(kind);
			return kept === undefined ? undefined : Date.parse(kept.since);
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
