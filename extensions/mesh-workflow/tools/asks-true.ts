/**
 * The asks this peer opened, held true to what they are of. A tool
 * opens and closes an ask as it points at a look or keeps a to-do,
 * but a look leaves the person's list by ways no tool of this
 * session sees (he clears it, its change merges, it expires, its
 * quest ends), a to-do is found done by the desktop's daemon, and
 * either may be raised while no steward could be told. So a pass,
 * run on the looks clock, closes each kept ask whose look or to-do
 * no longer stands, and opens one for each that stands with none
 * kept.
 *
 * How each close is said is FZ9MFJ's ruling (bfa87cf8): settled only
 * where the person acted or a to-do's check passed, since every door
 * reads settled as his act, and withdrawn with why for the rest. An
 * ask opened for what already stood says so (`restates`), so nothing
 * is put to him twice.
 *
 * A close is said only on what was read: a look's or a to-do's file
 * that can't be read this minute, or a quest whose README isn't there,
 * closes nothing, and the next pass reads again. Being told nothing
 * waits must never be taken for his having done it.
 */

import { lstat } from "node:fs/promises";
import { join } from "node:path";
import { isRecord } from "../../../lib/internal/record.ts";

import {
	askOfLook,
	askOfToDo,
	askRenews,
	asksKeptOff,
	type KeptAsk,
	lookOfAsk,
	toDoOfAsk,
} from "../../../lib/mesh/asks-kept.ts";
import { type Look, looksListed } from "../../../lib/mesh/looks/looks.ts";
import { type WaitingItem, waitingOff } from "../../../lib/mesh/waiting.ts";
import {
	type AskClose,
	askBusy,
	askClosed,
	askRestated,
	askRestatedBefore,
	lookSaid,
	toDoSaid,
} from "./ask.ts";
import type { Local } from "./local.ts";

/**
 * How long a look or a to-do stands before a pass opens an ask for
 * it: the tool that raised it opens its own as it answers, and a pass
 * that ran between the two would open a second.
 */
const RESTATES_AFTER_MS = 2 * 60 * 1000;

/** The most asks a pass opens, so what already stood reaches the steward a few lines a minute. */
export const RESTATES_A_PASS = 8;

/** Why an ask is withdrawn whose look or to-do is nowhere to be read. */
const GONE = "it is no longer on his list";

/**
 * How the ask of `look` closes once the look has left the person's
 * list, or nothing while it stands.
 */
export function lookClose(look: Look): AskClose | undefined {
	if (look.state === "waiting" || look.state === "opened") return undefined;
	if (look.state === "cleared") return { settles: true };
	if (look.state === "expired") {
		return {
			withdraws:
				look.openedAt === undefined
					? "unopened for a day"
					: "opened, unanswered for a day",
		};
	}
	const { how } = look;
	if (how === undefined) return { withdraws: GONE };
	if (how === "merged" || how === "closed") {
		return { withdraws: `its change ${how}` };
	}
	if (how.startsWith("answered: ")) {
		return {
			settles: true,
			answered: how.slice("answered: ".length),
			...(look.answeredInWords && look.answer ? { words: look.answer } : {}),
		};
	}
	return how === "seen" ||
		how === "cleared by you" ||
		how.startsWith("reviewed by ")
		? { settles: true }
		: { withdraws: how };
}

/** What a pass is told of the quests its to-dos wait for. */
interface Standing {
	/** Whether a quest has concluded or been retired; nothing where that can't be told. */
	ended(quest: string): boolean | undefined;
}

/** What a pass read of the person's list, to judge each kept ask against. */
interface Read {
	/** Every look that could be read. */
	readonly looks: readonly Look[];
	/** Where looks are kept. */
	readonly looksDir: string | undefined;
	/** What waits for a quest, or nothing where its file can't be read. */
	waits(quest: string): Promise<readonly WaitingItem[] | undefined>;
	readonly standing: Standing;
}

/**
 * Whether the look `id` has no file in `dir`. A file that is there and
 * wasn't listed was torn or unreadable as it was read, which is not
 * the look being gone.
 */
async function lookGone(dir: string | undefined, id: string): Promise<boolean> {
	if (dir === undefined) return false;
	try {
		await lstat(join(dir, `${id}.json`));
		return false;
	} catch (error) {
		return isRecord(error) && error.code === "ENOENT";
	}
}

/** How the kept ask `kept` closes now, with its title, or nothing while what it is of stands or can't be read. */
async function closeOf(
	kept: KeptAsk,
	read: Read,
): Promise<{ readonly close: AskClose; readonly title: string } | undefined> {
	const lookId = lookOfAsk(kept.of);
	if (lookId !== undefined) {
		const look = read.looks.find((one) => one.id === lookId);
		const gone = !look && (await lookGone(read.looksDir, lookId));
		const close = look
			? lookClose(look)
			: gone
				? { withdraws: GONE }
				: undefined;
		const title = kept.title ?? look?.title ?? "a look";
		return close ? { close, title } : undefined;
	}
	const toDo = toDoOfAsk(kept.of);
	const items = toDo && (await read.waits(toDo.quest));
	if (!toDo || !items || items.some((one) => one.id === toDo.id)) {
		return undefined;
	}
	const ended = read.standing.ended(toDo.quest);
	if (ended === undefined) return undefined;
	return {
		close: ended ? { withdraws: "its quest ended" } : { settles: true },
		title: kept.title ?? toDo.id,
	};
}

/** Whether what was raised at `raised` has stood long enough for a pass to open its ask. */
const settledIn = (raised: string | undefined, now: Date): boolean => {
	const at = Date.parse(raised ?? "");
	return Number.isNaN(at) || now.getTime() - at >= RESTATES_AFTER_MS;
};

/** What waits for each quest in `folder`, read off the thread once a pass. */
function waitsIn(folder: string | undefined): Read["waits"] {
	const read = new Map<string, Promise<readonly WaitingItem[] | undefined>>();
	return (quest) => {
		const before = read.get(quest);
		if (before) return before;
		// A file that can't be read or parsed says nothing of what waits.
		const items = folder
			? waitingOff(folder, quest).catch(() => undefined)
			: Promise.resolve(undefined);
		read.set(quest, items);
		return items;
	};
}

/**
 * Hold this peer's asks true: close each it opened whose look or
 * to-do no longer stands, and open one for each of its own standing
 * looks and waiting to-dos that has none kept, or one kept so long
 * that it is said again in its place, a few a pass. Nothing where
 * this peer has no steward above it. It reads off the thread, since a
 * host runs every conversation's pass on one, and throws where the
 * asks can't be listed: the next pass reads again.
 */
export async function asksHeldTrue(
	at: Local,
	standing: Standing,
	now: Date = new Date(),
): Promise<void> {
	const dir = at.asks;
	// With no steward nothing could be told: nothing is read for it.
	if (!dir || at.peer.stewardedBy === undefined) return;
	const [looks, kept] = await Promise.all([
		at.looks ? looksListed(at.looks) : [],
		asksKeptOff(dir, now.getTime()),
	]);
	const read: Read = {
		looks,
		looksDir: at.looks,
		waits: waitsIn(at.waiting?.folder),
		standing,
	};
	// Its own by the session that opened it, which stays while the
	// address it signs with moves; one kept before sessions were named,
	// or left by a session that ended, by the address it now signs with.
	const mine = kept.filter(
		(one) => one.session === at.peer.session || one.from === at.peer.signature,
	);
	for (const one of mine) {
		if (askBusy(at, one.of)) continue;
		const closing = await closeOf(one, read);
		if (closing) {
			await askClosed(at, one.of, closing.close, closing.title, one.ask);
		}
	}
	// Only what this session itself raised: a look another session of
	// its quest pointed at is that session's to say, so no two say one.
	const quest = at.waiting?.quest();
	const waits = quest ? ((await read.waits(quest)) ?? []) : [];
	const asked = new Map(kept.map((one) => [one.of, one]));
	const restated = [
		...looks
			.filter(
				(look) =>
					lookClose(look) === undefined &&
					look.session === at.peer.session &&
					settledIn(look.at, now),
			)
			.map((look) => ({
				of: askOfLook(look.id),
				said: lookSaid(look),
				raised: look.at,
			})),
		...waits
			.filter(
				(item) =>
					item.owner?.session === at.peer.session &&
					settledIn(item.raisedAt, now),
			)
			.map((item) => ({
				of: askOfToDo(item.quest, item.id),
				said: toDoSaid(item),
				raised: item.raisedAt,
			})),
	]
		.filter(({ of }) => {
			const before = asked.get(of);
			return (
				(before === undefined || askRenews(before, now.getTime())) &&
				!askBusy(at, of) &&
				!askRestatedBefore(at, of, before?.ask)
			);
		})
		.slice(0, RESTATES_A_PASS);
	for (const one of restated) {
		await askRestated(at, one.of, one.said, one.raised, now);
	}
}
