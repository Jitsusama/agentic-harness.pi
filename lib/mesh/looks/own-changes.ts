/**
 * The changes a session put up itself, which never go on the person's
 * look list. Joel, 24 November, of a draft PR a session pointed him at:
 * "don't fucking put prs in my look list, review it your fucking self
 * and take it out of draft and ask for review wheeen you are comfortable
 * with it." A session's own change is reviewed by its own councils and
 * asked of reviewers; pointing him at it hands him the work.
 *
 * Two places say what a session proposed: its log's review_offer
 * answers, and a record kept per quest (or per session, with none) as
 * review_offer says each proposal on the bus. The log is lost to a
 * rollover, a /tree or a fork; the record is not, and it also holds what
 * the quest's other sessions proposed, and what a codemode script
 * proposed through review_offer, whose answer never reaches the log.
 *
 * A record is a folder per owner holding a file per change, each
 * written whole and never rewritten, so two sessions of one quest
 * proposing at once both keep theirs, and a torn file loses only itself.
 */

import { createHash } from "node:crypto";
import {
	constants,
	copyFileSync,
	mkdirSync,
	readdirSync,
	readFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { isRecord } from "../../internal/record.ts";
import type { Authored } from "../../internal/session/authored.ts";
import { writeWhole } from "../../internal/write-whole.ts";

/** The tool a session proposes its changes with. */
const PROPOSING_TOOL = "review_offer";

/** The version of a kept change's shape. */
const RECORD_VERSION = 1;

/**
 * The fewest path segments a change's URL names past its host, as
 * `/c/123` does at least and `/owner/name/pull/12` more: a bare host,
 * or one segment, would refuse every look under it for good.
 */
const CHANGE_SEGMENTS = 2;

/**
 * The URLs of the changes a session proposed, read from its log's
 * branch: each review_offer answer that names one or several.
 */
export function proposedIn(entries: readonly unknown[]): string[] {
	const urls: string[] = [];
	for (const entry of entries) {
		if (!isRecord(entry) || entry.type !== "message") continue;
		const message = entry.message;
		if (!isRecord(message) || message.role !== "toolResult") continue;
		if (message.toolName !== PROPOSING_TOOL) continue;
		const details = message.details;
		if (!isRecord(details)) continue;
		const one = details.url;
		if (typeof one === "string" && one !== "") urls.push(one);
		const several = details.urls;
		if (Array.isArray(several)) {
			for (const url of several) {
				if (typeof url === "string" && url !== "") urls.push(url);
			}
		}
	}
	return urls;
}

/**
 * A change's URL as compared: one case, https, no `www.`, no query,
 * fragment or trailing slash, and a GitHub pull request's `.diff` or
 * `.patch` read as the pull request. GitHub reads owners and names in
 * any case, so a differently spelled URL opens the same change; it
 * sends `/issues/N` of a pull request to the pull request, and
 * Graphite's view of one is the same change (the GitHub provider's
 * claims read it so).
 */
export function proposedKey(url: string): string {
	return url
		.trim()
		.toLowerCase()
		.replace(/^http:\/\//, "https://")
		.replace(/^https:\/\/www\./, "https://")
		.replace(
			/^https:\/\/app\.graphite\.(?:com|dev)\/github\/pr\/([^/]+)\/([^/]+)\/(\d+)/,
			"https://github.com/$1/$2/pull/$3",
		)
		.replace(
			/^(https:\/\/github\.com\/[^/]+\/[^/]+)\/issues\/(\d+)/,
			"$1/pull/$2",
		)
		.replace(/[?#].*$/, "")
		.replace(/\/+$/, "")
		.replace(/(\/pull\/\d+)\.(?:diff|patch)$/, "$1");
}

/**
 * Whether a compared key names one change rather than a host or a
 * folder of them: an https URL with a host and at least two path
 * segments past it. Anything less is never kept or compared, since a
 * kept prefix that wide would refuse every look beneath it.
 */
export function namesChange(key: string): boolean {
	let parsed: URL;
	try {
		parsed = new URL(key);
	} catch {
		// Not a URL at all, so it names no change.
		return false;
	}
	if (parsed.protocol !== "https:" || parsed.hostname === "") return false;
	const segments = parsed.pathname.split("/").filter((part) => part !== "");
	return segments.length >= CHANGE_SEGMENTS;
}

/**
 * Whether `target` opens one of `proposed`, or a tab, diff or comment
 * of one, as `…/pull/12/files`, `…/pull/12.diff` or
 * `…/pull/12#discussion` is of `…/pull/12`, but `…/pull/123` is not.
 */
export function opensOneOf(
	target: string,
	proposed: readonly string[],
): boolean {
	const opened = proposedKey(target);
	return proposed.some((url) => {
		const change = proposedKey(url);
		if (!namesChange(change)) return false;
		return opened === change || opened.startsWith(`${change}/`);
	});
}

/** Where the records of what each quest or session proposed are kept, beside the looks. */
export function ownChangesBeside(looks: string): string {
	return join(dirname(looks), "own-changes");
}

/** The folder an owner's record is kept in: a quest's id or a session's. */
export function ownerFolder(dir: string, owner: string): string {
	return join(dir, owner.replace(/[^\w-]/g, "_"));
}

/** The file one change is kept in, named by its key, so it is kept once. */
function changeFile(key: string): string {
	return `${createHash("sha256").update(key).digest("hex").slice(0, 32)}.json`;
}

/** The kept change a file holds, or nothing where it is torn. */
function readChange(file: string): string | undefined {
	let parsed: unknown;
	try {
		parsed = JSON.parse(readFileSync(file, "utf8"));
	} catch {
		// Gone or torn: a file is written whole, so only a write that never
		// finished is torn, and it loses only its own change.
		return undefined;
	}
	if (!isRecord(parsed) || typeof parsed.url !== "string") return undefined;
	return parsed.url === "" ? undefined : parsed.url;
}

/** The files of an owner's record, or none where it keeps nothing yet. */
function changeFiles(folder: string): string[] {
	try {
		return readdirSync(folder)
			.filter((name) => name.endsWith(".json"))
			.sort();
	} catch {
		// No record yet: nothing proposed under this owner.
		return [];
	}
}

/**
 * Keep `urls` as proposed under `owner`, a file a change, beside what
 * it already holds, each as first spelled: one kept whole already is
 * left as it is, and one that names no change (`namesChange`) never
 * kept. Nothing when `owner` is empty. A change that can't be written
 * doesn't stop the rest; the first such error is thrown once they are
 * all tried.
 */
export function keepProposed(
	dir: string,
	owner: string,
	urls: readonly string[],
): void {
	if (owner.trim() === "" || urls.length === 0) return;
	const folder = ownerFolder(dir, owner);
	let failed: unknown;
	for (const url of urls) {
		const key = proposedKey(url);
		if (!namesChange(key)) continue;
		const file = join(folder, changeFile(key));
		if (readChange(file) !== undefined) continue;
		try {
			writeWhole(
				file,
				`${JSON.stringify({ v: RECORD_VERSION, url: url.trim() })}\n`,
			);
		} catch (error) {
			failed ??= error;
		}
	}
	if (failed !== undefined) throw failed;
}

/**
 * Carry what `from` kept to `to`, as a session rolled over into a
 * fresh log under a new id carries on as the same peer: a session with
 * no quest keeps its record under its own id, which the rollover
 * replaces. Each rollover carries it on, so a chain of them keeps it.
 * A change `to` already keeps is left as it is, never rewritten.
 */
export function carryProposed(dir: string, from: string, to: string): void {
	if (from.trim() === "" || to.trim() === "" || from === to) return;
	const source = ownerFolder(dir, from);
	const names = changeFiles(source);
	if (names.length === 0) return;
	const target = ownerFolder(dir, to);
	mkdirSync(target, { recursive: true });
	const kept = new Set(changeFiles(target));
	for (const name of names) {
		if (kept.has(name)) continue;
		copyFileSync(
			join(source, name),
			join(target, name),
			constants.COPYFILE_EXCL,
		);
	}
}

/** Whether an error says only that nothing is there. */
function isMissing(error: unknown): boolean {
	return (
		error instanceof Error &&
		"code" in error &&
		(error.code === "ENOENT" || error.code === "ENOTDIR")
	);
}

/**
 * The files that keep what `owner` proposed, for what is kept beside
 * each (own-landed.ts): none where it keeps nothing yet. A folder that
 * is there and can't be listed throws, so a reader that shows a count
 * of them keeps the one it had rather than showing none.
 */
export function proposedFiles(dir: string, owner: string): string[] {
	if (owner.trim() === "") return [];
	const folder = ownerFolder(dir, owner);
	try {
		return readdirSync(folder)
			.filter((name) => name.endsWith(".json"))
			.sort()
			.map((name) => join(folder, name));
	} catch (error) {
		if (isMissing(error)) return [];
		throw error;
	}
}

/** The change `file` keeps as proposed, or nothing where it is torn. */
export function changeKeptIn(file: string): string | undefined {
	return readChange(file);
}

/** The URLs kept as proposed under any of `owners`. */
export function keptProposed(
	dir: string,
	owners: readonly (string | undefined)[],
): string[] {
	return owners
		.filter((owner): owner is string => !!owner && owner.trim() !== "")
		.flatMap((owner) => {
			const folder = ownerFolder(dir, owner);
			return changeFiles(folder).flatMap(
				(name) => readChange(join(folder, name)) ?? [],
			);
		});
}

/**
 * Whether any record on this machine, a quest's or a session's, keeps
 * `url` as a change a tool here proposed.
 */
export function proposedOnThisMachine(dir: string, url: string): boolean {
	const key = proposedKey(url);
	if (!namesChange(key)) return false;
	let owners: string[];
	try {
		owners = readdirSync(dir);
	} catch {
		// No record yet on this machine: nothing here proposed it.
		return false;
	}
	const name = changeFile(key);
	return owners.some(
		(owner) => readChange(join(dir, owner, name)) !== undefined,
	);
}

/**
 * The calls that review a session's own change, in the order they are
 * made, as a refusal ends on them: said in plain letters, as each is
 * sent, so a session refused is not left to find which tool and action.
 * The council's tool is one a session may not have listed, so the words
 * say what loads it; reviewers are asked only where the repository has
 * readers besides the person, who is never asked to read his own.
 */
const REVIEW_IT =
	"call review_ask, which tool_search loads where it isn't listed, with action council and the change, fix what holds, then call review_offer with action ready and, where others read this repository's changes, again with action reviewers and who should read it.";

/** What to do instead of pointing the person at a change his sessions put up. */
const OWN_CHANGE_INSTEAD = `The person reviews no change his sessions put up (Joel, 24 November: review it yourself, take it out of draft and ask for review when you are comfortable with it). What only he can decide goes to him in words, never as the change on his look list: call mesh_send with intent question, to person, saying what to decide. For the change itself, ${REVIEW_IT}`;

/** An owner's folder that is a quest's, rather than a session's. */
const QUEST_FOLDER = /^QEST-\d{8}-[A-Z0-9]+$/;

/**
 * The one quest whose record keeps `url` as proposed, or none where no
 * quest's does or more than one does. A session's own record is never
 * the answer: what a quest's session proposed is kept under its quest
 * too, and a session without one names no quest to credit.
 */
export function proposingQuest(dir: string, url: string): string | undefined {
	const key = proposedKey(url);
	if (!namesChange(key)) return undefined;
	let owners: string[];
	try {
		owners = readdirSync(dir).filter((name) => QUEST_FOLDER.test(name));
	} catch {
		// No record yet on this machine: nobody is known to have proposed it.
		return undefined;
	}
	const name = changeFile(key);
	const keeping = owners.filter(
		(owner) => readChange(join(dir, owner, name)) !== undefined,
	);
	return keeping.length === 1 ? keeping[0] : undefined;
}

/** What a session is told when it points the person at its own change. */
export const OWN_CHANGE_REFUSED = `This session or its quest proposed that change. ${OWN_CHANGE_INSTEAD}`;

/**
 * What to do with a change nobody could say the author of: it may be
 * his sessions' or a colleague's, so both ways on are named: the
 * session's own road first, as the likelier, and then the one that
 * still reaches him, in words rather than on the look list.
 */
const UNSURE_INSTEAD = `If one of his sessions wrote it, review it yourself: ${REVIEW_IT} If someone else wrote it, call mesh_send with intent question, to person, giving its link, what it is and why he should look.`;

/** A compared key's path names a pull request, or a tab, file or diff of one. */
const PULL_REQUEST_PATH = /^https:\/\/[^/]+\/[^/]+\/[^/]+\/pull\/\d+(?:\/|$)/;

/**
 * Why a look at `target` is refused for what its host said of who wrote
 * it, or nothing when it may go up. A change the signed-in account wrote
 * is the person's own account's, which every agent proposes under, so it
 * is refused whichever session put it up. One a host claims but can't
 * say the author of is refused too, since it may be his, and so is a
 * pull request's address nothing answered for, whatever kind the look
 * is said as, since a page or a diff of it opens the same change. A
 * page no host claims, or someone else's change, goes up.
 */
export function authoredRefusal(
	authored: Authored,
	target: string,
): string | undefined {
	switch (authored.by) {
		case "signed-in":
			// The rule before the name: the harness log keeps a refusal by
			// its first clause, which is then the same whoever is signed in.
			return `The account every one of the person's sessions proposes under wrote that change (${authored.author}). ${OWN_CHANGE_INSTEAD}`;
		case "unknown":
			return `Its host couldn't say who wrote that change (${authored.why}), and a change his own account wrote never goes on his look list. ${UNSURE_INSTEAD}`;
		case "unanswered":
			return PULL_REQUEST_PATH.test(proposedKey(target))
				? `Nothing could say in time who wrote that change, and a change his own account wrote never goes on his look list. ${UNSURE_INSTEAD}`
				: undefined;
		case "other":
		case "no-change":
			return undefined;
	}
}
