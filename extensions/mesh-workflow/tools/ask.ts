/**
 * The ask a tool opens with a message: who asks, the record a question
 * to the person carries, and the ask a look or a to-do opens, says
 * again and closes (lib/mesh/ask.ts).
 *
 * A look and a to-do are kept in files of their own, which the
 * launcher reads today. Each is also told to the person's steward as
 * an `fyi` carrying its record, so the one list of what needs him can
 * be drawn from the mesh (PLAN-20261128-IIMUVI, item 6; FZ9MFJ
 * 135c5d5a). The line's text says what the look or to-do is, since the
 * steward's session reads only that and is his path until every door
 * draws asks. Only a steward is told: where none is set nobody keeps
 * the person's list, and news of every look is no orchestrator's.
 * The steward's own session tells him in its reply, so it sends none.
 *
 * It is told beside the file, never in its place: a look or a to-do
 * is kept whether or not its line went, and a line that can't be sent
 * is said in the tool's answer. What is told is what the tool was
 * just given, so a look or a to-do raised while no steward could be
 * told, and one that leaves by another path than the tool, is not
 * said yet (the extension's README lists them).
 */

import { createHash } from "node:crypto";
import { thisMachine } from "../../../lib/internal/machine/machine.ts";
import {
	type AskFrom,
	type AskRecord,
	type AskSaid,
	askOpened,
	askRefusal,
	askSettled,
	askWithdrawn,
	asOmni,
	wordsWithin,
} from "../../../lib/mesh/ask.ts";
import {
	askKept,
	askOfLook,
	askOfToDo,
	dropAsk,
	keepAsk,
} from "../../../lib/mesh/asks-kept.ts";
import { homeOf } from "../../../lib/mesh/group.ts";
import type { Look } from "../../../lib/mesh/looks/looks.ts";
import { type Message, senderIdentity } from "../../../lib/mesh/message.ts";
import type { Omni } from "../../../lib/mesh/omni.ts";
import { stoppedBy } from "../../../lib/mesh/stop.ts";
import { SAID_BY_THE_MESH } from "../../../lib/mesh/unanswered.ts";
import type { WaitingItem } from "../../../lib/mesh/waiting.ts";
import { type Local, peers } from "./local.ts";

/**
 * Who asks, as a face shows it: the address this peer signs with, its
 * quest's title and id where its presence says them, and its machine.
 */
export function askerOf(at: Local, machine: string = thisMachine()): AskFrom {
	const quest = at.presences.of(at.peer.session)?.questInfo;
	const hypha = quest?.id ?? at.peer.quest;
	return {
		cell: at.peer.signature,
		...(quest?.title ? { name: quest.title } : {}),
		...(hypha ? { hypha } : {}),
		machine,
	};
}

/** An ask a message opens: its record and the `omni` it rides in. */
export interface Opening {
	readonly record: AskRecord;
	readonly omni: Omni;
}

/** What a tool gives of an ask but who asks, which is this peer. */
type Said = Omit<AskSaid, "from">;

/** The ask `said` opens at `opened`, or why it goes with no record. */
function opening(
	at: Local,
	said: Said,
	opened: Date,
): Opening | { readonly unfit: string } {
	const record = askOpened({ ...said, from: askerOf(at) }, opened);
	const unfit = askRefusal(record);
	return unfit === undefined ? { record, omni: asOmni(record) } : { unfit };
}

/**
 * The ask a question to the person opens, carrying the question's own
 * words and no title or act, since the tool was given none; or why
 * the question goes with no record.
 */
export function questionAsk(
	at: Local,
	words: string,
	opened: Date = new Date(),
): Opening | { readonly unfit: string } {
	return opening(at, { kind: "answer", words }, opened);
}

/** The most bytes a record carries of a line a tool holds to a few words. */
const LINE_MOST_BYTES = 256;

/** The most bytes a record carries of why a to-do is the person's. */
const WHY_MOST_BYTES = 1024;

/** The most steps of a to-do a record carries; its line's text says each. */
const STEPS_MOST = 12;

/** `text` on one line, cut to `most` bytes; nothing where it says nothing. */
function line(text: string | undefined, most = LINE_MOST_BYTES) {
	const said = (text ?? "").replace(/\s+/g, " ").trim();
	return said === "" ? undefined : wordsWithin(said, most);
}

/**
 * What a look says of its ask, as show_person was given it: one with
 * choices wants an answer, one that asks him to act wants a look, and
 * one only to see is a read. Its thread is the look's own id, which a
 * session's look at one thing keeps, so a look pointed at again joins
 * the thread of the one it replaces.
 */
export function lookSaid(look: Look): Said {
	const choices = (look.choices ?? []).map((one) => one.label);
	const follows = (look.choices ?? []).map((one) => one.follows ?? "");
	const happened = line(look.happened, WHY_MOST_BYTES);
	const matters = line(look.matters, WHY_MOST_BYTES);
	const act = line(look.act);
	return {
		kind: choices.length > 0 ? "answer" : look.asks === false ? "read" : "look",
		title: line(look.title) ?? "",
		...(happened ? { happened } : {}),
		...(matters ? { matters } : {}),
		...(act ? { act } : {}),
		...(choices.length > 0 ? { choices } : {}),
		...(follows.some((one) => one !== "") ? { follows } : {}),
		target: { kind: look.kind, url: look.target },
		thread: look.id,
	};
}

/**
 * What a to-do says of its ask, as mesh_wait was given it: what the
 * person does, why it is his, its steps, how long it takes, when in
 * words, the machine his hands must be at and the time it is due by.
 * No happened or act is made up for it. Its thread is its own name.
 */
export function toDoSaid(item: WaitingItem): Said {
	const when = line(item.when);
	const where = line(item.where?.machine);
	return {
		kind: "unblock",
		title: line(item.title) ?? "",
		matters: line(item.why, WHY_MOST_BYTES) ?? "",
		steps: (item.steps ?? [])
			.slice(0, STEPS_MOST)
			.flatMap((step) => line(step) ?? []),
		minutes: item.minutes,
		...(when ? { when } : {}),
		...(where ? { where } : {}),
		...(item.deadline ? { due: item.deadline } : {}),
		thread: item.id,
	};
}

/** `text` on one line within `most` bytes, ending as a sentence does; nothing where it says nothing. */
function sentence(text: string | undefined, most = LINE_MOST_BYTES): string {
	const said = line(text, most) ?? "";
	return said === "" || /[.!?]$/.test(said) ? said : `${said}.`;
}

/**
 * A look in one plain line, for a session that reads only a message's
 * text: no more of it than its record carries.
 */
export function lookLine(look: Look): string {
	const act = sentence(look.act);
	return [
		`For the person, a look: ${sentence(look.title)}`,
		sentence(look.happened, WHY_MOST_BYTES),
		sentence(look.matters, WHY_MOST_BYTES),
		act === "" ? "" : `Act: ${act}`,
	]
		.filter((one) => one !== "")
		.join(" ");
}

/**
 * A to-do in one plain line, for a session that reads only a message's
 * text: no more of it than its record carries, with how many steps
 * are past those it says.
 */
export function toDoLine(item: WaitingItem): string {
	const where = sentence(item.where?.machine);
	const all = (item.steps ?? []).flatMap((step) => line(step) ?? []);
	const more = all.length - STEPS_MOST;
	const steps = all
		.slice(0, STEPS_MOST)
		.map((step, at) => `${at + 1} ${step}`)
		.join("; ");
	return [
		`For the person, to do: ${line(item.title) ?? ""} (${item.minutes} min).`,
		where === "" ? "" : `At ${where}`,
		sentence(item.why, WHY_MOST_BYTES),
		steps === ""
			? ""
			: `Steps: ${steps}${more > 0 ? `; and ${more} more` : ""}.`,
	]
		.filter((one) => one !== "")
		.join(" ");
}

/**
 * Tell the person's steward one line, with what rides on it. Nothing
 * is sent, and nothing is answered, where this peer has no steward,
 * as a session of the steward's own quest never has (a steward has
 * none above it: lib/internal/quest/fields/orchestration.ts), or
 * where the steward stopped this peer, which is the receiver's to
 * lift.
 *
 * The line is a tool's, sent in this peer's name, so it carries the
 * mesh's mark as every such line does (tells.ts): it never counts as
 * this peer writing about, or answering, a question the steward put
 * to it.
 */
async function tellSteward(
	at: Local,
	said: {
		readonly text: string;
		readonly omni?: Omni;
		readonly re?: string;
	},
): Promise<Message | undefined> {
	const steward = at.peer.stewardedBy;
	if (steward === undefined) return undefined;
	const home = homeOf(steward);
	const { present } = await peers(at);
	const stopped = stoppedBy(at.peer, present).some(({ stopper }) =>
		stopper.addresses.map(homeOf).includes(home),
	);
	if (stopped) return undefined;
	const message = at.transport.send({
		from: at.peer.signature,
		to: [home],
		intent: "fyi",
		text: `${at.peer.signature}${SAID_BY_THE_MESH}${said.text}`,
		...senderIdentity(),
		...(said.omni ? { omni: said.omni } : {}),
		...(said.re ? { re: said.re } : {}),
	});
	at.sent(message);
	return message;
}

/** What became of telling the person's steward of a look or a to-do. */
export interface Told {
	/** The line that went, where one did. */
	readonly message?: Message;
	/** The ask it opened, where its record fit. */
	readonly record?: AskRecord;
	/** What to say of it in the tool's answer, where something is to be said. */
	readonly note?: string;
}

/** What `said` comes to, so the same said again is known for the same. */
function saidAs(said: Said): string {
	return createHash("sha256")
		.update(JSON.stringify(said))
		.digest("hex")
		.slice(0, 32);
}

/**
 * The ask kept in `dir` under `of` that a later word may answer: one
 * whose opening message still stands and is a line of news. The
 * folder is every session's on the machine, so what a file there
 * names is read before a word goes `re` it: a word `re` a hold would
 * end it, and one `re` a question would answer it.
 */
function standingAsk(at: Local, dir: string, of: string, now?: number) {
	const kept = askKept(dir, of, now);
	return kept && at.transport.read(kept.message)?.intent === "fyi"
		? kept
		: undefined;
}

/**
 * Open the ask of what is kept under `of`: its line goes to the
 * steward with its record. Where it is said `again` while the ask it
 * opened before still stands, that one is withdrawn first, in a line
 * saying the next takes its place and naming the new ask, so a reader
 * that folds no thread counts one and one that reads only text takes
 * nothing for gone; and where it says nothing new, nothing is sent. A
 * record that doesn't fit goes as its line alone. What it opened is
 * kept as soon as its line went.
 */
async function opens(
	at: Local,
	of: string,
	text: string,
	said: Said,
	again: boolean,
	now: Date,
): Promise<Told> {
	const dir = at.asks;
	if (!dir) return {};
	const opened = opening(at, said, now);
	const same = saidAs(said);
	const earlier = again ? standingAsk(at, dir, of, now.getTime()) : undefined;
	if (earlier?.said === same) return {};
	if (earlier) {
		const withdrawn = await tellSteward(at, {
			text: `Said again in the line after this one, which takes the place of what was said of it before: ${said.title ?? ""}`.trim(),
			omni: askWithdrawn(
				"said again",
				"record" in opened ? opened.record.id : undefined,
			),
			re: earlier.message,
		});
		if (withdrawn === undefined) return {};
		dropAsk(dir, of);
	}
	const message = await tellSteward(at, {
		text,
		...("omni" in opened ? { omni: opened.omni } : {}),
	});
	if (message === undefined) return {};
	if ("unfit" in opened) {
		return {
			message,
			note: `Its line went to the person's steward with no record of the ask, since ${opened.unfit}.`,
		};
	}
	try {
		keepAsk(
			dir,
			{
				of,
				ask: opened.record.id,
				message: message.id,
				from: message.from,
				at: now.toISOString(),
				said: same,
				...(said.title ? { title: said.title } : {}),
			},
			now.getTime(),
		);
	} catch (error) {
		return {
			message,
			record: opened.record,
			note: `Its line went to the person's steward, but what it opened couldn't be kept, so nothing can withdraw or settle it later: ${whyOf(error)}`,
		};
	}
	return { message, record: opened.record };
}

/**
 * How an ask closes. Settled only where the person acted or a to-do's
 * check passed, with what he answered where he did, since every door
 * reads settled as his act; withdrawn, with why, for every other way
 * of leaving (FZ9MFJ bfa87cf8).
 */
export type AskClose =
	| {
			readonly settles: true;
			/** The choice he answered with, as it was labelled. */
			readonly answered?: string;
			/** His own words, where he answered in them. */
			readonly words?: string;
	  }
	| { readonly withdraws: string };

/** Each why of a withdrawal as its line says it; one not here is said as it is. */
const SINCE: Readonly<Record<string, string>> = {
	"taken back": "it was taken back",
	replaced: "another took its place",
	"unopened for a day": "it went a day unopened",
	"opened, unanswered for a day": "it went a day unanswered after he opened it",
};

/** The line that says an ask of `title` closed, for a session that reads only text. */
function closeLine(close: AskClose, title: string): string {
	if ("withdraws" in close) {
		return `Withdrawn, since ${SINCE[close.withdraws] ?? close.withdraws}: ${title}`;
	}
	const answered = line(close.answered);
	return answered === undefined
		? `Settled: ${title}`
		: `Settled: ${sentence(title)} Answered: ${sentence(answered)}`;
}

/**
 * Close the ask kept under `of`, where one is: a line `re` the one
 * that opened it says it is settled or withdrawn, and it is kept no
 * longer once that line went. One whose line couldn't go stays kept,
 * as its close is still to say. Nothing where none is kept.
 */
async function closes(
	at: Local,
	of: string,
	close: AskClose,
	title: string,
): Promise<Told> {
	const dir = at.asks;
	if (!dir) return {};
	const kept = standingAsk(at, dir, of);
	if (!kept) return {};
	const message = await tellSteward(at, {
		text: closeLine(close, title),
		omni:
			"withdraws" in close
				? askWithdrawn(close.withdraws)
				: askSettled(close.words),
		re: kept.message,
	});
	if (message === undefined) return {};
	dropAsk(dir, of);
	return { message };
}

/** Close the ask kept under `of` as `close` says, for a pass that found what it is of gone. */
export function askClosed(
	at: Local,
	of: string,
	close: AskClose,
	title: string,
): Promise<Told> {
	return told(() => closes(at, of, close, title));
}

/**
 * Open the ask of what already stands on the person's list with none
 * kept, as one raised while no steward could be told: its record says
 * `restates` and opened when it was first `raised`, and its line says
 * it is nothing new and no more than its title, so the steward never
 * puts it to him a second time (FZ9MFJ bfa87cf8). One whose record
 * doesn't fit is not said: its line alone would tell the steward
 * nothing it could count.
 */
export function askRestated(
	at: Local,
	of: string,
	said: Said,
	raised: string | undefined,
	now: Date = new Date(),
): Promise<Told> {
	return told(async () => {
		const dir = at.asks;
		if (!dir) return {};
		const first = Date.parse(raised ?? "");
		const opened = opening(
			at,
			{ ...said, restates: true },
			Number.isNaN(first) ? now : new Date(first),
		);
		if ("unfit" in opened) return {};
		const message = await tellSteward(at, {
			text: `Already on his list, nothing new: ${said.title ?? ""}`,
			omni: opened.omni,
		});
		if (message === undefined) return {};
		keepAsk(
			dir,
			{
				of,
				ask: opened.record.id,
				message: message.id,
				from: message.from,
				at: now.toISOString(),
				said: saidAs(said),
				...(said.title ? { title: said.title } : {}),
			},
			now.getTime(),
		);
		return { message, record: opened.record };
	});
}

const whyOf = (error: unknown) =>
	error instanceof Error ? error.message : String(error);

/** `telling`, or why its line couldn't go: an ask is told beside what a tool keeps, never in its way. */
async function told(telling: () => Promise<Told>): Promise<Told> {
	try {
		return await telling();
	} catch (error) {
		return {
			note: `Its line to the person's steward wasn't sent: ${whyOf(error)}`,
		};
	}
}

/** Tell the steward of `look`, just pointed at; `again` where it stood before this pointing. */
export function lookTold(
	at: Local,
	look: Look,
	again: boolean,
	now: Date = new Date(),
): Promise<Told> {
	return told(() =>
		opens(at, askOfLook(look.id), lookLine(look), lookSaid(look), again, now),
	);
}

/**
 * Tell the steward that each of `looks` was taken back: answers what
 * to add to the tool's answer, which is nothing unless a line couldn't
 * go.
 */
export async function looksTakenBack(
	at: Local,
	looks: readonly Look[],
): Promise<string> {
	const notes: string[] = [];
	for (const look of looks) {
		const { note } = await told(() =>
			closes(at, askOfLook(look.id), { withdraws: "taken back" }, look.title),
		);
		if (note) notes.push(` ${note}`);
	}
	return notes.join("");
}

/**
 * Tell the steward what mesh_wait just did, where it kept or settled
 * an item: answers what to add to the tool's answer, which is nothing
 * unless a line couldn't go as it should.
 */
export async function waitTold(
	at: Local,
	did: {
		readonly kept?: { readonly item: WaitingItem; readonly again: boolean };
		readonly settled?: WaitingItem;
	},
): Promise<string> {
	const { kept, settled } = did;
	const said = kept
		? await told(() =>
				opens(
					at,
					askOfToDo(kept.item.quest, kept.item.id),
					toDoLine(kept.item),
					toDoSaid(kept.item),
					kept.again,
					new Date(),
				),
			)
		: settled
			? await told(() =>
					closes(
						at,
						askOfToDo(settled.quest, settled.id),
						{ settles: true },
						settled.title,
					),
				)
			: {};
	return said.note ? ` ${said.note}` : "";
}
