/**
 * The two bounds an ask from another machine is held to on the
 * person's own machine, before a line reaches Joel: one ask waiting
 * for a machine at a time, and none for the same item and command
 * within an hour of his no.
 *
 * A session holds itself to both where it asks
 * (extensions/secret-run-workflow), but those live in the session, on
 * the other machine. Whatever reaches that machine's worker socket can
 * raise the same want without them, so held only there they bound an
 * honest session and nothing else: a room gone wrong could fill Joel's
 * screen with lines, or put the one he refused before him again until
 * a tired yes. So they are kept here too, by the machine's name as this
 * machine's node gives it, since the session's address is the other
 * machine's word.
 *
 * What is kept is beside the asks, not among them, in a folder of the
 * runtime folder the fence lets nothing through to, as it lets nothing
 * through to the asks (both are named in its `NEVER_THROUGH`): the
 * daemon reads the asks' folder, and nothing here is for it.
 *
 * Joel's no stands from the moment the daemon writes it, not from when
 * the filing that waited on it reads it: an ask of the machine's that
 * lies answered with his no among the asks is a no standing too, and
 * one the daemon refused before he saw a line is none. Until 4
 * December only the filing kept the no, after it read the answer and
 * outside the lock, while an answered ask had already stopped counting
 * as waiting, so a re-ask in between was filed, and a filing killed or
 * failing there lost the no (the round on #2730, B and D).
 *
 * An answered ask left lying says its no from when the answer was
 * written, and is taken away by the next filing for its machine once
 * it can say nothing more: until 4 December it said the no from when
 * it was asked, up to the ten minutes Joel may take sooner than he
 * said it, and lay there until the login ended (the round on #2736, F
 * and D).
 */

import { createHash } from "node:crypto";
import {
	chmodSync,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	statSync,
} from "node:fs";
import { join } from "node:path";
import { isLockHeld, withFileLock } from "../../core/internal/file-lock.ts";
import { writeWhole } from "../write-whole.ts";
import { answerOf, isHisNo, takeAsk } from "./secret-ask.ts";

/** How long Joel's no to an item and command stands for a machine. */
export const NO_STANDS_MS = 60 * 60 * 1000;

/** The most refusals kept for one machine, the newest. */
const MOST_KEPT = 64;

/** The folder the bounds are kept in, beside the asks' in the runtime folder. */
const KEPT_IN = "secret-asks-from";

/** Where one machine's asks are bounded. */
export interface Bounded {
	/** This account's runtime folder. */
	readonly runtime: string;
	/** The machine, as this machine's node names it. */
	readonly machine: string;
	/** The clock, in milliseconds. */
	readonly now: () => number;
}

/** One machine under one name, since a host's name has no case. */
function named(machine: string): string {
	return machine.toLowerCase();
}

/** An item and command as one short word, so a record names neither. */
export function whatAsked(item: string, argv: readonly string[]): string {
	return createHash("sha256")
		.update(JSON.stringify([item, argv]))
		.digest("hex");
}

/**
 * Whether an ask from the machine is in the asks' folder with no answer
 * beside it yet, filed no longer ago than `longestMs`, the longest one
 * waits and runs: past that it is one a killed filing left behind, and
 * keeps nobody out.
 */
function askWaits(asks: string, at: Bounded, longestMs: number): boolean {
	let names: string[];
	try {
		names = readdirSync(asks);
	} catch {
		// No folder yet: nothing waits.
		return false;
	}
	for (const name of names) {
		if (!name.endsWith(".ask.json")) continue;
		const id = name.slice(0, -".ask.json".length);
		if (existsSync(join(asks, `${id}.answer.json`))) continue;
		let said: unknown;
		try {
			said = JSON.parse(readFileSync(join(asks, name), "utf8"));
		} catch {
			// Taken back as it was read, or not an ask: it isn't waiting.
			continue;
		}
		if (typeof said !== "object" || said === null) continue;
		const from: unknown = Reflect.get(said, "from");
		const asked: unknown = Reflect.get(said, "asked_ms");
		if (typeof from !== "string" || named(from) !== named(at.machine)) continue;
		if (typeof asked === "number" && at.now() - asked < longestMs) return true;
	}
	return false;
}

/** The file a machine's refusals are kept in. */
function refusalsFile(at: Bounded): string {
	return join(at.runtime, KEPT_IN, `${named(at.machine)}.no.json`);
}

/** A refusal kept: what was asked, and when Joel said no. */
interface Refusal {
	readonly what: string;
	readonly at: number;
}

/**
 * The machine's refusals still standing. A file that can't be read says
 * none: only this writes it, whole, so one that reads wrongly is no
 * record of Joel's, and holding a machine to it would hold it for good.
 */
function standing(at: Bounded): Refusal[] {
	let said: unknown;
	try {
		said = JSON.parse(readFileSync(refusalsFile(at), "utf8"));
	} catch {
		return [];
	}
	if (!Array.isArray(said)) return [];
	const now = at.now();
	return said.filter(
		(one): one is Refusal =>
			typeof one === "object" &&
			one !== null &&
			typeof one.what === "string" &&
			typeof one.at === "number" &&
			// A clock set back leaves a no standing rather than lifting it.
			now - one.at < NO_STANDS_MS,
	);
}

/** An ask of the machine's lying among the asks with its answer. */
interface Answered {
	readonly id: string;
	/** Whether its answer is Joel's own no, and no other refusal. */
	readonly his: boolean;
	/** When it was asked, as the ask says. */
	readonly asked: number;
	/** When it was answered: when its answer was written, never before it was asked. */
	readonly answered: number;
	/** What was asked, or nothing where the ask doesn't say it whole. */
	readonly what: string | undefined;
}

/** The machine's asks lying in the asks' folder, each with an answer beside it. */
function answered(asks: string, at: Bounded): Answered[] {
	let names: string[];
	try {
		names = readdirSync(asks);
	} catch {
		// No folder yet: nothing was answered.
		return [];
	}
	const found: Answered[] = [];
	for (const name of names) {
		if (!name.endsWith(".ask.json")) continue;
		const id = name.slice(0, -".ask.json".length);
		const answer = answerOf(asks, id);
		if (answer === undefined) continue;
		let said: unknown;
		let written: number;
		try {
			said = JSON.parse(readFileSync(join(asks, name), "utf8"));
			written = statSync(join(asks, `${id}.answer.json`)).mtimeMs;
		} catch {
			// Taken back as it was read, or not an ask.
			continue;
		}
		if (typeof said !== "object" || said === null) continue;
		const from: unknown = Reflect.get(said, "from");
		const asked: unknown = Reflect.get(said, "asked_ms");
		const item: unknown = Reflect.get(said, "item");
		const argv: unknown = Reflect.get(said, "argv");
		if (typeof from !== "string" || named(from) !== named(at.machine)) continue;
		if (typeof asked !== "number") continue;
		const whole =
			typeof item === "string" &&
			Array.isArray(argv) &&
			argv.every((word): word is string => typeof word === "string");
		found.push({
			id,
			his: isHisNo(answer),
			asked,
			answered: Math.max(asked, written),
			what: whole ? whatAsked(item, argv) : undefined,
		});
	}
	return found;
}

/**
 * The refusals the asks' folder itself still says: each ask of the
 * machine's lying there answered with Joel's own no, from when its
 * answer was written. One the daemon refused before he saw a line is
 * no no of his and says nothing here. The filing that waited on one keeps the no and takes the
 * ask back, so one is here only until that filing reads its answer, or
 * where the filing was killed or couldn't keep it.
 */
function answeredNo(asks: string, at: Bounded): Refusal[] {
	const now = at.now();
	return answered(asks, at).flatMap((one) =>
		one.his && one.what !== undefined && now - one.answered < NO_STANDS_MS
			? [{ what: one.what, at: one.answered }]
			: [],
	);
}

/**
 * Takes away the machine's answered asks that say nothing more:
 * answered longer ago than the longest one waits and runs, so no
 * filing still reads its answer, and than a no stands after that. One
 * left lying for its no, or by a filing that was killed, would else
 * stay among the asks until the login ended. Until 4 December the
 * time was counted from when it was asked, while its no stands from
 * when it was answered, so a no answered late was taken away while it
 * still stood (the round on #2738, E).
 */
function sweepAnswered(asks: string, at: Bounded, longestMs: number): void {
	const now = at.now();
	for (const one of answered(asks, at)) {
		if (now - one.answered >= longestMs + NO_STANDS_MS) takeAsk(asks, one.id);
	}
}

/**
 * Keeps Joel's no to `what` for the machine, from now, and says
 * whether it did. It is written under the lock a filing is judged
 * under, since two filings of one machine may each have a no to keep.
 * Where it couldn't be written, or the lock stayed held, its caller
 * leaves the answered ask where it lies, which says the no as well.
 */
export async function keepNo(at: Bounded, what: string): Promise<boolean> {
	try {
		await withFileLock(
			join(at.runtime, KEPT_IN, named(at.machine)),
			async () => {
				const kept = [
					...standing(at).filter((one) => one.what !== what),
					{ what, at: at.now() },
				].slice(-MOST_KEPT);
				writeWhole(refusalsFile(at), JSON.stringify(kept));
			},
		);
		return true;
	} catch {
		// Nowhere to write it, or the lock never came free.
		return false;
	}
}

/**
 * Runs `file`, which files the ask, unless the machine has one waiting
 * or Joel said no to `what` from it within the hour; then says why
 * instead, with nothing filed. One filing for a machine is judged at a
 * time, so two sent together can't each find nothing waiting.
 */
export async function fileWithinBounds<T>(
	at: Bounded,
	asks: string,
	what: string,
	longestMs: number,
	file: () => T,
): Promise<{ readonly filed: T } | { readonly refused: string }> {
	const kept = join(at.runtime, KEPT_IN);
	mkdirSync(kept, { recursive: true, mode: 0o700 });
	// Made before by something else, it keeps its mode: held to Joel alone.
	chmodSync(kept, 0o700);
	try {
		return await withFileLock(join(kept, named(at.machine)), async () => {
			sweepAnswered(asks, at, longestMs);
			if (askWaits(asks, at, longestMs)) {
				return {
					refused:
						"that machine already has an ask waiting on Joel, and one waits at a time",
				};
			}
			const refused = [...standing(at), ...answeredNo(asks, at)];
			if (refused.some((one) => one.what === what)) {
				return {
					refused:
						"Joel said no to this item for this command from that machine within the hour",
				};
			}
			return { filed: file() };
		});
	} catch (error) {
		if (!isLockHeld(error)) throw error;
		return {
			refused:
				"that machine's asks are arriving faster than they can be judged one at a time",
		};
	}
}
