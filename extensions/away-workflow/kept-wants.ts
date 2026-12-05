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
 * session someone can read says a want at all. A session that rolls
 * onto a fresh log takes what it holds to the file of its new name.
 *
 * Only these two are kept. A call held for the person is restored
 * with the absence that held it (lifecycle.ts), and an open panel is
 * gone with the process that drew it.
 */

import { readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { stateDir } from "../../lib/internal/paths.ts";
import { isRecord } from "../../lib/internal/record.ts";
import {
	type OwnWants,
	type WantKind,
	wholeAsk,
} from "../../lib/internal/session/wants.ts";
import { writeWhole } from "../../lib/internal/write-whole.ts";

/** The wants kept on disk. */
export type KeptKind = "question" | "blocked";

const KEPT: ReadonlySet<string> = new Set(["question", "blocked"]);

function isKept(kind: string): kind is KeptKind {
	return KEPT.has(kind);
}

/** A want as its file holds it while it stands. */
export interface KeptWant {
	readonly kind: KeptKind;
	/** Its one line. */
	readonly said: string;
	/** The whole of what it asks, where that says more. */
	readonly asked?: string;
	/** When it first stood, as an ISO time. */
	readonly since: string;
	/**
	 * It says only that a reply answered the person unseen
	 * (answered.ts), so their looking at it settles it.
	 */
	readonly answered?: true;
}

/** How long a file nothing wrote to is kept: its session is long gone. */
export const KEPT_FOR_MS = 30 * 24 * 60 * 60 * 1000;

/** Where sessions' kept wants are, one file a session. */
export function keptWantsDir(): string {
	return join(stateDir("away-workflow"), "wants");
}

/** The file of `session`'s kept wants; its id is a name, never a path. */
function fileOf(dir: string, session: string): string {
	return join(dir, `${session.replace(/[^A-Za-z0-9._-]/g, "_")}.json`);
}

/** A kept want read from a file's entry, or nothing when it isn't one. */
function keptFrom(data: unknown): KeptWant | undefined {
	if (!isRecord(data) || typeof data.kind !== "string") return undefined;
	const { kind, said, asked, since, answered } = data;
	if (!isKept(kind)) return undefined;
	if (typeof said !== "string" || typeof since !== "string") return undefined;
	if (Number.isNaN(Date.parse(since))) return undefined;
	return {
		kind,
		said,
		...(typeof asked === "string" ? { asked } : {}),
		since,
		...(answered === true ? { answered } : {}),
	};
}

/** The wants `session`'s file says stand: none where it can't be read. */
export function readKept(session: string, dir = keptWantsDir()): KeptWant[] {
	let read: unknown;
	try {
		read = JSON.parse(readFileSync(fileOf(dir, session), "utf8"));
	} catch {
		// No file, or one cut short: nothing is known to stand.
		return [];
	}
	if (!isRecord(read) || !Array.isArray(read.wants)) return [];
	const standing = new Map<KeptKind, KeptWant>();
	for (const one of read.wants) {
		const kept = keptFrom(one);
		if (kept) standing.set(kept.kind, kept);
	}
	return [...standing.values()];
}

/** Write what stands for `session`, or remove its file once nothing does. */
export function writeKept(
	session: string,
	wants: readonly KeptWant[],
	dir = keptWantsDir(),
): void {
	const file = fileOf(dir, session);
	if (wants.length === 0) {
		rmSync(file, { force: true });
		return;
	}
	writeWhole(file, `${JSON.stringify({ v: 1, wants })}\n`);
}

/** Remove the files nothing wrote to in {@link KEPT_FOR_MS}. */
export function sweepKept(now: number, dir = keptWantsDir()): void {
	let names: string[];
	try {
		names = readdirSync(dir);
	} catch {
		// No folder yet: nothing was ever kept.
		return;
	}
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

/** Where one session's kept wants are read and written. */
export interface KeptStore {
	load(): readonly KeptWant[];
	save(wants: readonly KeptWant[]): void;
}

/** An owner's wants, the question and `Blocked:` among them kept on disk. */
export interface KeptWants extends OwnWants {
	/**
	 * Say the question as a reply that answered the person unseen,
	 * which their looking at its window settles.
	 */
	sayAnswered(said: string, asked: string): void;
	/** What stands of this kind, as far as this copy knows. */
	standing(kind: KeptKind): KeptWant | undefined;
	/**
	 * Take up what the session's file says stands: each is said again,
	 * dated from when it first stood, unless `stands` says the session
	 * holds it already, as it does through a reload. What this copy
	 * holds is then written back, so a session that rolled onto a fresh
	 * log keeps it under its new name.
	 */
	restore(stands: (kind: WantKind) => boolean): void;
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
	const save = () => {
		try {
			store.save([...held.values()]);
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
		if (!isKept(kind)) return;
		const before = held.get(kind);
		const whole = asked === undefined ? undefined : wholeAsk(asked, said);
		const next: KeptWant = {
			kind,
			said,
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
	return {
		say(kind, said, now = new Date(), asked = undefined) {
			wants.say(kind, said, now, asked);
			keep(kind, said, now, asked, false);
		},
		sayAnswered(said, asked) {
			const now = new Date();
			wants.say("question", said, now, asked);
			keep("question", said, now, asked, true);
		},
		settle(kind) {
			wants.settle(kind);
			if (isKept(kind) && held.delete(kind)) save();
		},
		standing: (kind) => held.get(kind),
		restore(stands) {
			for (const kept of store.load()) {
				if (held.has(kept.kind)) continue;
				held.set(kept.kind, kept);
				if (stands(kept.kind)) continue;
				wants.say(kept.kind, kept.said, new Date(kept.since), kept.asked);
			}
			if (held.size > 0) save();
		},
	};
}
