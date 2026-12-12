/**
 * A look said as a want, for a session on a machine whose look list no
 * launcher reads, such as a cloud room's. A look kept in the room's own
 * folder never reached the person (2 December), while a want crosses in
 * the session's presence to the launcher's Needs You, and the person's
 * pick comes back as a steer the session takes up. So such a session
 * raises each look it points at as an approval, which is always the
 * person's to answer however the session is orchestrated, offering the
 * look's choices, or one that says it was seen; its pick is told to the
 * session as a message, the want is lowered, and the look's own record
 * ends as he answered it ({@link endLooksThrough}), so no reader of
 * presences lists it on. Taking the look back lowers it too, and so
 * does a look that ends by any other road (looks-clock.ts).
 *
 * One want stands per kind (wants.ts), so a look that asks something,
 * raised while a gate's approval waits, says the newer of the two until
 * one is answered, then the other again. A look that asks nothing back
 * stands beneath the gate's approval instead, and is said once that is
 * answered: a launcher lists such a want among the person's looks and
 * its session as wanting nothing, so over the gate it hid the gate. It
 * stands beneath a mark or an owner's standing want as well, which ask
 * for him at the session itself, and its raiser is told it waits. A
 * look that takes the person's own words takes them here too. The
 * want's ask carries the look itself, what it opens and its title, so
 * a launcher can draw it as a look.
 */

import { resolve } from "node:path";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { sessionCell } from "../../lib/core/session/index.ts";
import { questsDir } from "../../lib/internal/paths.ts";
import {
	fenceReadRefusal,
	sessionFileRefusal,
} from "../../lib/internal/sandbox/session-file-fence.ts";
import { scrubSecrets } from "../../lib/internal/secrets/secrets.ts";
import {
	type GivenAnswer,
	LOOK_PART_CHARS,
	LOOK_TEXT_CHARS,
	lookFrom,
	namesFile,
	SEEN,
	sessionWants,
	type WantChoice,
	type Wants,
} from "../../lib/internal/session/wants.ts";
import type { LookCopy } from "../../lib/mesh/looks/copy.ts";
import type { Look } from "../../lib/mesh/looks/looks.ts";
import {
	CALL_AGAIN,
	outsideTargetRefusal,
	ownTerminal,
	type Sayer,
	targetCall,
} from "../../lib/mesh/looks/target.ts";
import {
	headOfText,
	type LookText,
	lookFileOf,
} from "../../lib/mesh/looks/text.ts";
import { workerSocket } from "../../lib/mesh/worker-socket.ts";
import { type Keeping, type Kept, keptCopy, LOOKS_KEPT } from "./look-copy.ts";

/**
 * Whether a look also goes as a want: on a machine whose node serves its
 * sessions through a worker socket, as a cloud room's does, no launcher
 * reads its look list, so the look crosses in presence instead.
 */
export function looksCross(env: NodeJS.ProcessEnv = process.env): boolean {
	return workerSocket(env) !== undefined;
}

/**
 * What a look of `kind` at `target` is kept under when `sayer` says it.
 * Where looks cross, a terminal opens by its session's id alone, so the
 * sayer's own address is taken as its own session (ownTerminal). Where
 * a launcher reads the list, a terminal named by an address always was
 * kept under that name, and a later session on its quest takes it back
 * or says it again by the same name: it stays as it was named.
 */
export function targetSaid(kind: string, target: string, sayer: Sayer): string {
	return looksCross() ? ownTerminal(kind, target, sayer) : target;
}

/** What a look raised as a want names, as the launcher reads it back. */
interface Crossing {
	readonly kind: string;
	readonly target: string;
	readonly title: string;
	readonly thread?: string;
}

/**
 * Why a look raised here as a want would reach the person's launcher
 * only as words, or nothing when its look crosses: the launcher reads it
 * back by {@link lookFrom}, which drops one show_person would otherwise
 * keep, so the session is told rather than the look lost unsaid
 * (council 000001 on #2677, A). A terminal refused says the id of `own`,
 * the session saying it.
 */
export function crossingRefusal(
	look: Crossing,
	own?: string,
): string | undefined {
	const refused = outsideTargetRefusal(look.kind, look.target);
	if (refused) {
		// The door is in the words: a session is told its id nowhere else.
		const mine =
			look.kind === "terminal" && own
				? ` This session's own id is ${own}.`
				: "";
		return `${refused} A look from this machine reaches the person only so. ${targetCall(look.kind)}${mine}`;
	}
	const parts = {
		kind: look.kind,
		target: look.target,
		title: look.title,
		...(look.thread === undefined ? {} : { thread: look.thread }),
	};
	if (lookFrom(parts) !== undefined) return undefined;
	return `A look from this machine reaches the person only with its title, target and thread in plain characters, with no control or format marks (an emoji joined from several among them), each at most ${LOOK_PART_CHARS} characters. ${CALL_AGAIN} title, target and thread so written.`;
}

/** The customType of the message telling a session the person's pick. */
export const LOOK_PICKED = "mesh-look-picked";

/** What a look's want says opens with, before the look's title. */
export const LOOK_SAID = "Look: ";

/** The parts of a look said in the want's whole ask, before what opens. */
const LOOK_LINES = ["happened", "matters"] as const;

/** A look raised as a want: what it opens, its thread, and its lowering. */
interface Raised {
	readonly kind: string;
	readonly target: string;
	readonly thread?: string;
	/** The showing of the look the want was raised for, where it has one. */
	readonly showing?: number;
	readonly lower: () => void;
}

/** The session cell keeping the looks each session's wants hold. */
const RAISED = "agentic-harness.mesh-look-wants";

/** The session cell keeping how the live load tells the session a pick. */
const TELLER = "agentic-harness.mesh-look-teller";

/**
 * Tell the session's picks through `tell` from now on, as each load does
 * when its session starts: a want raised before a reload outlives the
 * load that raised it, whose pi no longer reaches the session, so a pick
 * told through it was lost (council 000014, A).
 */
export function tellLooksThrough(tell: (text: string) => void): void {
	sessionCell<(text: string) => void>(TELLER).set(tell);
}

/** Forget how the live load tells picks. For tests. */
export function forgetLookTeller(): void {
	sessionCell(TELLER).clear();
}

/** The session cell keeping how the live load ends a look once picked. */
const ENDER = "agentic-harness.mesh-look-ender";

/** What ends a look's record: the look as its want raised it, and the pick. */
type LookEnder = (look: Look, given: GivenAnswer) => void;

/**
 * End each look a pick answers through `end` from now on, as each load
 * does when its session starts: the want was the person's only row for
 * the look, and once it is lowered the look's own record must say it
 * ended, or a reader of presences lists an answered look as waiting
 * (12 December). Kept as the teller is, so a want raised before a
 * reload ends its look through the load that lives.
 */
export function endLooksThrough(end: LookEnder): void {
	sessionCell<LookEnder>(ENDER).set(end);
}

/** Forget how the live load ends a picked look. For tests. */
export function forgetLookEnder(): void {
	sessionCell(ENDER).clear();
}

/**
 * The looks raised on `wants`, kept in the session's cell rather than
 * the module, so a reload still lowers what an earlier load raised, and
 * by the wants they stand on, so no session lowers another's (council
 * 000035, D).
 */
function raisedOn(wants: Wants): Raised[] {
	const cell = sessionCell<WeakMap<Wants, Raised[]>>(RAISED);
	const byWants = cell.get() ?? new WeakMap<Wants, Raised[]>();
	cell.set(byWants);
	const there = byWants.get(wants);
	if (there) return there;
	const made: Raised[] = [];
	byWants.set(wants, made);
	return made;
}

/** Lower and forget every look on `wants` that `which` picks. */
function lowerWhere(wants: Wants, which: (one: Raised) => boolean): void {
	const all = raisedOn(wants);
	for (const one of all.filter(which)) {
		all.splice(all.indexOf(one), 1);
		one.lower();
	}
}

/** The choices a look offers as a want's, or the one saying it was seen. */
function choicesOf(look: Look): WantChoice[] {
	if (look.choices && look.choices.length > 0) {
		return look.choices.map((one) => ({
			value: one.label,
			label: one.label,
			...(one.follows ? { description: one.follows } : {}),
		}));
	}
	return [{ value: SEEN, label: look.act?.trim() || "Seen" }];
}

/** The whole of what a look's want asks: what happened, why, what opens. */
function askedOf(look: Look): string {
	const said = LOOK_LINES.map((line) => look[line]?.trim() ?? "").filter(
		(line) => line !== "",
	);
	return [...said, `Open: ${look.target}`].join("\n");
}

/** What the session is told of the person's pick. */
export function pickedText(look: Look, given: GivenAnswer): string {
	if ("other" in given) {
		return `The person answered the look "${look.title}" (${look.target}) in their own words: ${given.other}`;
	}
	const picked = given.value;
	return picked === SEEN
		? `The person saw the look "${look.title}" (${look.target}) from the launcher.`
		: `The person picked "${picked}" on the look "${look.title}" (${look.target}).`;
}

/**
 * What the pointing agent reads of where a look stands: on the person's
 * list, or, where it was raised as a want that waits beneath another
 * (see {@link raiseLook}), kept behind that, which no launcher lists.
 */
export function whereSaid(title: string, listed: boolean): string {
	return listed
		? `On the person's look list: ${title}.`
		: `Kept for the person, behind what this session already asks of them: ${title}. It reaches their look list once that is answered or taken back, and they are not shown it until then.`;
}

/**
 * Whether the session of `ctx` may read a file with its own read
 * tool, which is what lets a look carry that file's text: the text is
 * read in pi's own process, where a fenced session's commands and
 * file tools are not, and a look names any absolute path. A call with
 * no session to judge by reads nothing.
 */
export function readableBy(
	ctx: ExtensionContext | undefined,
): (path: string) => boolean {
	return (path) =>
		ctx !== undefined && sessionFileRefusal("read", path, ctx) === undefined;
}

/**
 * How the session of `ctx` keeps a look's whole file in a quest's
 * record under `root`: in `quest`, its own; only a file a fence would
 * let be read, whatever sandbox the session asked; and only where its
 * own write tool may write.
 */
function keepingBy(
	ctx: ExtensionContext | undefined,
	root: string,
	quest: string | undefined,
): Keeping {
	return {
		root,
		quest,
		mayCopy: (path) =>
			ctx !== undefined && fenceReadRefusal(path, ctx) === undefined,
		mayWrite: (path) =>
			ctx !== undefined && sessionFileRefusal("write", path, ctx) === undefined,
	};
}

/**
 * Raise `look` for the session of `ctx`, on `quest` where it is on
 * one, telling it of a pick through `tell`, and answer what its
 * pointing agent reads. `kept` is told where the whole of its file
 * is kept, where it is.
 */
export function raisedBy(
	look: Look,
	tell: (text: string) => void,
	ctx: ExtensionContext | undefined,
	quest: string | undefined,
	kept?: (copy: LookCopy) => void,
): string {
	tellLooksThrough(tell);
	return raisedSaid(
		look,
		tell,
		readableBy(ctx),
		keepingBy(ctx, questsDir(), quest),
		undefined,
		kept,
	);
}

/**
 * How far past the bound a file is read before its text is scrubbed,
 * so a secret the bound falls inside is still whole when it is looked
 * for. Longer than any key the scrub knows; a secret longer still,
 * begun before the bound, would cross as far as the bound.
 */
const SCRUB_MARGIN_CHARS = 8_192;

/**
 * `read` as a look carries it: scrubbed, then cut, and whether the
 * scrub marked anything out of it.
 */
function scrubbedHead(read: LookText): { text: LookText; marked: boolean } {
	const scrubbed = scrubSecrets(read.text).text;
	const text = headOfText(scrubbed, LOOK_TEXT_CHARS);
	return {
		text: { text, cut: read.cut || text.length < scrubbed.length },
		marked: scrubbed !== read.text,
	};
}

/**
 * What of the file a look names goes with it to another machine: its
 * words, whole or only their start, or why none go; its size; and
 * where the whole of it is kept in a quest's record, or why it is not.
 */
interface Carried {
	readonly text?: LookText;
	/** Set where what reads as a secret was marked out of its words. */
	readonly marked?: true;
	/** Why no words go, where none do. */
	readonly wordless?: string;
	readonly bytes?: number;
	readonly binary?: true;
	/**
	 * Where the whole file is kept, or why nowhere. Words that go whole
	 * need no copy on their want, and still have one kept: a look list
	 * read on another machine carries no words.
	 */
	readonly kept?: Kept;
}

/**
 * What goes with `look` of the file it names, or nothing where it
 * names none. The file is read only where `mayRead` says the session
 * may read it, and kept in a quest's record only where `keeping` says
 * how.
 */
function carriedBy(
	look: Look,
	mayRead: (path: string) => boolean,
	keeping: Keeping | undefined,
): Carried | undefined {
	if (!namesFile(look.kind, look.target)) return undefined;
	if (!mayRead(look.target)) {
		return { wordless: "this session may not read the file" };
	}
	// Folded as the session's own tools fold it, which is the path
	// `mayRead` judged: a link and then `..` would be opened elsewhere.
	const at = resolve(look.target);
	const file = lookFileOf(at, LOOK_TEXT_CHARS + SCRUB_MARGIN_CHARS);
	if (file === undefined) {
		return { wordless: "no file is there that can be read" };
	}
	if (file.bytes === 0 && file.text === undefined) {
		return { wordless: "the file is empty", bytes: 0 };
	}
	// A size read as nothing beside words that were read says nothing.
	const bytes = file.bytes === 0 ? undefined : file.bytes;
	const sized = bytes === undefined ? {} : { bytes };
	const head = file.text === undefined ? undefined : scrubbedHead(file.text);
	const text = head?.text;
	const kept = keeping === undefined ? undefined : keptCopy(at, keeping);
	const more = { ...sized, ...(kept === undefined ? {} : { kept }) };
	if (text === undefined) {
		return { wordless: "the file is not text", binary: true, ...more };
	}
	return { text, ...(head?.marked === true ? { marked: true } : {}), ...more };
}

/** The parts of a want's look that say what `carried` holds. */
function carriedParts(carried: Carried | undefined) {
	if (carried === undefined) return {};
	const { text, bytes, binary } = carried;
	// Words that go whole need no copy on their want to be read whole.
	const copy = text?.cut === false ? undefined : copyOf(carried);
	return {
		...(text === undefined ? {} : { text: text.text }),
		...(text?.cut === true ? { cut: true } : {}),
		...(bytes === undefined ? {} : { bytes }),
		...(binary === true ? { binary: true as const } : {}),
		...(copy === undefined ? {} : { copy }),
	};
}

/**
 * Where the whole of a look's file is, said to its session as far as
 * this machine can know it: written here, and on the person's machine
 * only once the quest's share has taken it there, which a machine
 * that holds the quest only to read never sees happen.
 */
function liesSaid(copy: LookCopy): string {
	return ` ${placeSaid(copy)}. It reaches the person's machine by that quest's share, where this machine holds the quest to write, and their row opens it whole only once it has.`;
}

/** Where the whole of a look's file is in a quest's record here. */
function placeSaid(copy: LookCopy): string {
	const written = copy.path.startsWith(`${LOOKS_KEPT}/`)
		? "A copy of the whole file is written to"
		: "The whole file lies in";
	return `${written} the record of ${copy.quest} here, at ${copy.path}`;
}

/**
 * What a session is told of the whole of a file whose words go whole:
 * a list of looks read on another machine carries no words, so it
 * opens the file only from that machine's copy of the quest's record.
 */
function listSaid(kept: Kept | undefined): string {
	if (kept === undefined) return "";
	return "copy" in kept
		? ` ${placeSaid(kept.copy)}: a list of looks there, which carries no words, opens it from that quest's record once its share has taken it.`
		: ` The whole file is kept in no quest's record, since ${kept.none}: a list of looks on another machine, which carries no words, has nothing of it to open.`;
}

/** What only an address by https opens on another machine. */
const HTTPS = /^https:\/\//;

/**
 * What the pointing agent reads of what a look raised as a want gives
 * the person on another machine, after where it stands: nothing more
 * for one their launcher opens as it is named. The session laid a
 * look and was told it was on the person's list, whatever of it
 * could open there (11 December).
 */
function carriedSaid(look: Look, carried: Carried | undefined): string {
	if (carried === undefined) {
		// A diff named by no path is named by an address, as these are.
		const web = ["pr", "page", "diff"].includes(look.kind);
		return web && !HTTPS.test(look.target)
			? " Its address is not https, which is all a launcher on another machine opens: their row leads only to this session's window."
			: "";
	}
	const { text, kept } = carried;
	const lies = kept !== undefined && "copy" in kept ? liesSaid(kept.copy) : "";
	const unkept =
		kept !== undefined && "none" in kept
			? ` The whole file is kept in no quest's record, since ${kept.none}.`
			: "";
	if (text !== undefined && !text.cut) {
		const words =
			carried.marked === true
				? " Its words go with it, with what reads as a secret marked out, so a launcher on another machine opens a copy of those."
				: " Its words go with it whole, so a launcher on another machine opens a copy.";
		return `${words}${listSaid(kept)}`;
	}
	if (text !== undefined) {
		const most = LOOK_TEXT_CHARS.toLocaleString("en-CA");
		const of = carried.bytes === undefined ? "" : `, of ${carried.bytes} bytes`;
		// A file shut out for what it holds is not one to lay in a quest.
		const shut = kept !== undefined && "none" in kept && kept.shut === true;
		const rest = lies
			? `${lies} Until then it opens the words that went.`
			: `${unkept} To show the rest, point at ${shut ? "" : "a file within the quest's folder, or at "}shorter files.`;
		return ` Only its first ${most} characters go with it${of}.${rest}`;
	}
	const leads = "heir row leads only to this session's window.";
	const rest = lies ? `${lies} Until then t${leads}` : `${unkept} T${leads}`;
	return ` None of its words go with it, since ${carried.wordless}.${rest}`;
}

/**
 * Raise `look` as an approval on the session's wants, telling `tell` the
 * person's pick, which lowers it; a look raised again replaces the one
 * standing at the same thing, or on the same thread, as the look list
 * folds them. A file's text goes with its look only where `mayRead`
 * says the session may read that file, and a raise told nothing reads
 * nothing. Answers whether the want says it now: a look that asks
 * nothing back waits beneath whatever else the session asks of him,
 * and reaches no launcher until that is answered or lowered.
 */
export function raiseLook(
	look: Look,
	tell: (text: string) => void,
	wants: Wants = sessionWants(),
	mayRead: (path: string) => boolean = () => false,
	keeping: Keeping | undefined = undefined,
): boolean {
	return raised(look, tell, wants, mayRead, keeping).listed;
}

/**
 * Raise `look` as {@link raiseLook} does, and answer what its
 * pointing agent reads: where it stands, and what of it the person
 * gets on another machine. Where the whole of its file is kept in a
 * quest's record, `kept` is told the place, for the look's own record.
 */
export function raisedSaid(
	look: Look,
	tell: (text: string) => void,
	mayRead: (path: string) => boolean,
	keeping: Keeping | undefined,
	wants: Wants = sessionWants(),
	kept: (copy: LookCopy) => void = () => undefined,
): string {
	const { listed, carried } = raised(look, tell, wants, mayRead, keeping);
	const copy = copyOf(carried);
	if (copy !== undefined) kept(copy);
	return `${whereSaid(look.title, listed)}${carriedSaid(look, carried)}`;
}

/** Where the whole file of what `carried` holds is kept, if anywhere. */
function copyOf(carried: Carried | undefined): LookCopy | undefined {
	const kept = carried?.kept;
	return kept !== undefined && "copy" in kept ? kept.copy : undefined;
}

/** Raise `look`, answering whether it is said now and what it carries. */
function raised(
	look: Look,
	tell: (text: string) => void,
	wants: Wants,
	mayRead: (path: string) => boolean,
	keeping: Keeping | undefined,
): { listed: boolean; carried: Carried | undefined } {
	const thread = look.thread?.trim() || undefined;
	const replaced = (one: Raised) =>
		(one.kind === look.kind && one.target === look.target) ||
		(thread !== undefined && one.thread === thread);
	const before = raisedOn(wants).filter(replaced);
	// A file's path names a file of this machine alone, so its text goes
	// with it: a launcher on another machine opens the words. Only where
	// the session may read the file itself: this read is pi's own,
	// outside the fence, and what it reads is said to every peer.
	const carried = carriedBy(look, mayRead, keeping);
	// Taken only once the person answers, long after the raise returned.
	const lower: () => void = wants.raise(
		"approval",
		`${LOOK_SAID}${look.title}`,
		new Date(),
		{
			choices: choicesOf(look),
			...(look.wants?.words === true ? { allowOther: true } : {}),
			// The look itself, so a launcher draws it as one (Y2YBTS).
			look: {
				kind: look.kind,
				target: look.target,
				title: look.title,
				...(thread === undefined ? {} : { thread }),
				...carriedParts(carried),
			},
			take(given) {
				// Told before it is lowered, so a pick that can't be told leaves
				// the want standing to be answered again.
				const live = sessionCell<(text: string) => void>(TELLER).get() ?? tell;
				live(pickedText(look, given));
				lowerWhere(wants, (one) => one.lower === lower);
				lower();
				// The want was his row for the look, so the look's own record
				// ends with it, or a reader of presences lists it as waiting.
				try {
					sessionCell<LookEnder>(ENDER).get()?.(look, given);
				} catch {
					// The pick is told and the want lowered: the look's record
					// stands until the clock or he ends it.
				}
			},
		},
		askedOf(look),
	);
	// Raised anew before the old is lowered, so the want never ends between.
	lowerWhere(wants, (one) => before.includes(one));
	raisedOn(wants).push({
		kind: look.kind,
		target: look.target,
		...(thread === undefined ? {} : { thread }),
		...(look.raised === undefined ? {} : { showing: look.raised }),
		lower,
	});
	// Wants kept by a copy from before they could say are taken as saying it.
	return { listed: wants.saidNow?.(lower) ?? true, carried };
}

/**
 * Lower the want a look at this thing raised, if one stands. Where
 * `showing` is given, only a want raised for that showing of the look:
 * a record pointed at again by a road that raises no want (a parked
 * question folds into a terminal look's place) is another showing, and
 * its ending is not the ending of the look the want asks about.
 */
export function lowerLook(
	kind: string,
	target: string,
	wants: Wants = sessionWants(),
	showing?: number,
): void {
	lowerWhere(
		wants,
		(one) =>
			one.kind === kind &&
			one.target === target &&
			(showing === undefined ||
				one.showing === undefined ||
				one.showing === showing),
	);
}
