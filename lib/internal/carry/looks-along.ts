/**
 * The looks a carried session has standing on its person's list, kept
 * on the machine it lands on.
 *
 * A look is a file in its machine's looks folder
 * (../../mesh/looks/looks.ts), and its session answers it there. A
 * carry places the same session on another machine, where that folder
 * holds none of them: his pick reached the session, which found no
 * look to answer, and the session's presence there said it had none
 * standing. So its done file names them, and arriving writes each as
 * a file of the folder here before its log is placed.
 *
 * Only the session's own go: one another session of its quest pointed
 * is that session's, which may still run where this one left. A done
 * file that says nothing of them, as an older harness's does, leaves
 * the folder here as it was.
 *
 * A done file is whatever the machine that wrote it wrote, and a
 * launcher opens what its machine's folder lists. So each look is
 * held, as it arrives, to what a look said across machines in a
 * presence is held to (../../mesh/presence-looks.ts): a target its
 * kind opens and a name no list would draw as another. Beyond that, a
 * look here is the whole record and not a presence's cut of it, so
 * none arrives with a line break, a control character or a mark that
 * turns the direction of text in any word of it. What that gives: what
 * a list here draws of a look is what the look says. What it costs: a
 * look written over two lines stays on the machine left, and the
 * arrival says so.
 *
 * The look on the machine left isn't touched here: it goes once that
 * machine hears this session's presence elsewhere say it (the looks
 * clock, extensions/mesh-workflow/peer/looks.ts), so a carry that
 * fails after its done file is written loses none.
 */

import { basename, join } from "node:path";
import { isLookKind, type Look, looksIn } from "../../mesh/looks/looks.ts";
import { looksToSay, MOST_LOOKS_SAID } from "../../mesh/presence-looks.ts";
import { stateDir } from "../paths.ts";
import { isRecord } from "../record.ts";
import { type KeptWant, standingWants } from "../session/kept-wants.ts";
import { writeWhole } from "../write-whole.ts";
import type { WaitingHandover } from "./arrived-wants.ts";
import { messageOf } from "./message.ts";

/**
 * The most looks a done file names and an arrival keeps: as many as a
 * presence says. What that gives: a done file a session with a
 * thousand looks wrote costs its reader no more than one with a few.
 * What it costs: the older ones past it stay on the machine left,
 * where a pick of his finds no session to take it.
 */
export const LOOKS_ALONG = MOST_LOOKS_SAID;

/**
 * The most characters of one look as its file holds it. What that
 * gives: no done file lays a file of any size in the folder every
 * session's clock reads each minute. What it costs: none of a look as
 * `show_person` keeps one, which runs to a few hundred.
 */
const LOOK_CHARS = 16_000;

/** The most characters of a look's id: a file's name on any disk. */
const ID_CHARS = 200;

/**
 * What no word of an arriving look may hold: a control character, a
 * line or paragraph break, or a mark that turns the direction of the
 * text after it.
 */
const UNDRAWN =
	/[\p{Cc}\p{Zl}\p{Zp}\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/u;

/** A done file as it may name its session's standing looks. */
export interface LookingHandover extends WaitingHandover {
	readonly looks?: unknown;
}

/** Where what a session has standing is read, each given in tests. */
export interface StandsFrom {
	/** Where its kept wants are read; this machine's state by default. */
	readonly wantsFrom?: string;
	/** Its machine's looks folder; this machine's own by default. */
	readonly looksFrom?: string;
}

/** This machine's looks folder, as the mesh extension names it. */
const looksDir = (): string => stateDir("looks");

/** Whether `look` stands on the person's list, unopened or opened. */
const stands = (look: { readonly state?: unknown }): boolean =>
	look.state === "waiting" || look.state === "opened";

/**
 * The looks `session` itself has standing in `from`, the newest
 * {@link LOOKS_ALONG} of them and the newest first, for its carry to
 * name; nothing where none stands, so its done file says nothing of
 * them.
 */
export function looksAlong(
	session: string,
	from: string = looksDir(),
): Look[] | undefined {
	const own = looksIn(from).filter(
		(look) => look.session === session && stands(look),
	);
	return own.length > 0 ? own.slice(0, LOOKS_ALONG) : undefined;
}

/** What `session` has standing for its person, for its carry to name. */
export function standsAlong(
	session: string,
	from: StandsFrom,
): {
	readonly wants: readonly KeptWant[] | undefined;
	readonly looks: readonly Look[] | undefined;
} {
	return {
		wants: standingWants(session, from.wantsFrom),
		looks: looksAlong(session, from.looksFrom),
	};
}

/** Whether a file in a looks folder can be named for `id`. */
function namesAFile(id: string): boolean {
	return (
		id !== "" &&
		id.length <= ID_CHARS &&
		!id.startsWith(".") &&
		basename(id) === id &&
		!id.includes("\\")
	);
}

/** Whether no word anywhere in `value` holds what a list wouldn't draw. */
function drawnWhole(value: unknown): boolean {
	if (typeof value === "string") return !UNDRAWN.test(value);
	if (Array.isArray(value)) return value.every(drawnWhole);
	if (!isRecord(value)) return true;
	return Object.entries(value).every(
		([name, part]) => !UNDRAWN.test(name) && drawnWhole(part),
	);
}

/** Whether `entry` has the parts every look has, and stands. */
function isStandingLook(entry: unknown): entry is Look {
	return (
		isRecord(entry) &&
		entry.v === 1 &&
		typeof entry.id === "string" &&
		typeof entry.at === "string" &&
		typeof entry.session === "string" &&
		isLookKind(entry.kind) &&
		typeof entry.target === "string" &&
		typeof entry.title === "string" &&
		typeof entry.why === "string" &&
		stands(entry)
	);
}

/**
 * `entry` as the look of `session` it is, or nothing: a standing look
 * of that session's own, named as a file of the folder is, no longer
 * than a look, one a presence would say across machines, and drawn
 * whole.
 */
function carriedLook(entry: unknown, session: string): Look | undefined {
	try {
		if (!isStandingLook(entry) || entry.session !== session) return undefined;
		if (!namesAFile(entry.id)) return undefined;
		if (JSON.stringify(entry).length > LOOK_CHARS) return undefined;
		if (!drawnWhole(entry)) return undefined;
		const said = looksToSay([entry]);
		return said?.some((one) => one.id === entry.id) ? entry : undefined;
	} catch {
		// What can't be read is no look; the rest are still weighed.
		return undefined;
	}
}

/** What becomes of a look that isn't kept, as each line ends. */
const STAYS =
	"A look not kept here still stands on the machine it left, where a pick of his reaches no session that holds it, until the session points at it again.";

/** `count` with `one` or `many` after it. */
const counted = (count: number, one: string, many: string): string =>
	`${count} ${count === 1 ? one : many}`;

/**
 * Keeps the looks `handover` names as its session's own in the looks
 * folder `into`, this machine's where none is named, each under its
 * id. Its caller has held the done file to the session asked to
 * arrive. Of the first {@link LOOKS_ALONG} it names, one that is no
 * standing look of that session a list here could open is passed
 * over, and so is one whose name another session's look stands under
 * here; the session's own from an earlier stay is written over, the
 * done file being the later word. What isn't kept is told to `left`
 * once, counted by why, and a write that fails with what it said;
 * nothing is thrown: the arrival is whole without them.
 */
export function keepArrivedLooks(
	handover: LookingHandover,
	into: string | undefined,
	left: ((why: string) => void) | undefined,
): void {
	const named = handover.looks;
	if (!Array.isArray(named) || named.length === 0) return;
	const { session } = handover;
	const dir = into ?? looksDir();
	let kept = 0;
	let unread = 0;
	let anothers = 0;
	try {
		const here = new Map(looksIn(dir).map((look) => [look.id, look]));
		for (const entry of named.slice(0, LOOKS_ALONG)) {
			const look = carriedLook(entry, session);
			const stood = look === undefined ? undefined : here.get(look.id);
			if (look === undefined) unread += 1;
			else if (stood !== undefined && stood.session !== session) anothers += 1;
			else {
				writeWhole(
					join(dir, `${look.id}.json`),
					`${JSON.stringify(look, null, 2)}\n`,
				);
				kept += 1;
			}
		}
	} catch (error) {
		// Its work and its log still arrive; whoever reads this says the rest.
		left?.(
			`The looks its done file says session ${session} has standing on its person's list couldn't be kept here (${messageOf(error)}). ${STAYS}`,
		);
		return;
	}
	const after = Math.max(0, named.length - LOOKS_ALONG);
	const unkept = named.length - kept;
	if (unkept === 0) return;
	const whys = [
		unread > 0
			? `${unread} read as no standing look of its own that a list here could open`
			: "",
		anothers > 0
			? `${anothers} stood here already for another session under the same name`
			: "",
		after > 0
			? `${after} came after the first ${LOOKS_ALONG}, the most read`
			: "",
	].filter((why) => why !== "");
	left?.(
		`Of the ${counted(named.length, "look", "looks")} its done file says session ${session} has standing on its person's list, ${counted(kept, "is", "are")} kept here and ${counted(unkept, "is", "are")} not: ${whys.join("; ")}. ${STAYS}`,
	);
}
