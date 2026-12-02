/**
 * An ask for a secret from a session on another machine, filed on this
 * one, where Joel and his password manager are.
 *
 * A session on a machine with no daemon to ask sends what it would have
 * asked (the item, the command as words, why, the variable and how long)
 * to the machine that has one. There it is filed as any ask is, marked
 * with the machine it came from, so Joel's line says so first and the
 * daemon runs the command in an empty folder kept from this machine's
 * home. Only how it ended and its masked output go back, so no value
 * leaves this machine either way.
 *
 * The session that wrote the ask reads strangers' text, so what it sends
 * is held to more than a local ask is. Anything but the fields above is
 * no ask. Its words may not name a tool that changes a cloud, nor a
 * production project the person's settings list: such an ask is refused
 * here, unseen, rather than put to Joel, since his yes to a line a
 * stranger may have shaped is a weak defence there. That check is a
 * stand-in by words until the production-cloud guard's own judgement can
 * be called from here. And who asked is said only as an address, its
 * quest's title as one short line.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isRecord } from "../record.ts";
import {
	asksAnswered,
	namesAMachine,
	putAsk,
	type SecretAnswer,
	takeAsk,
} from "./secret-ask.ts";
import { waitForAnswer } from "./secret-wait.ts";

/** The kind a want carrying an ask says it is. */
export const ROOM_ASK_KIND = "secret-ask";

/** The most an ask's command may run to, in bytes, all its words together. */
export const LONGEST_ARGV_BYTES = 8 * 1024;

/** The longest a quest's title is said on the line. */
const LONGEST_TITLE = 80;

/** How long an ask waits on Joel before the daemon ends it. */
const WAITS_MS = 10 * 60 * 1000;

/** Past the ask's wait and its run, how long before nobody is taken to be answering. */
const GRACE_MS = 60 * 1000;

/** Tools that change a cloud, which no ask from another machine may name. */
const CLOUD_TOOLS: ReadonlySet<string> = new Set([
	"gcloud",
	"gsutil",
	"bq",
	"kubectl",
	"helm",
	"terraform",
	"tofu",
	"gcp-provider",
	"cloud-sql-proxy",
	"pulumi",
]);

/** Tools that move images, refused where the words also say a push or a copy. */
const IMAGE_TOOLS: ReadonlySet<string> = new Set([
	"docker",
	"podman",
	"crane",
	"skopeo",
]);

/** What an image tool is asked to do that sends an image somewhere. */
const IMAGE_MOVES: ReadonlySet<string> = new Set(["push", "copy"]);

/** What a session on another machine asks for. */
export interface RoomAsk {
	/** The 1Password reference, `op://<vault>/<item>/<field>`. */
	readonly item: string;
	/** The command, as words. */
	readonly argv: readonly string[];
	/** Why, in one line. */
	readonly why: string;
	/** The variable the value goes in. */
	readonly given: string;
	/** How long it may run, in minutes. */
	readonly minutes: number;
}

/** How an ask from another machine ended, as that machine is told. */
export interface RoomAnswer {
	/** ran, refused, expired, failed, stopped, unanswered, or another the daemon names. */
	readonly state: string;
	/** The command's exit code; null when it was stopped at its limit. */
	readonly exit?: number | null;
	/** What the command printed, masked and capped by the daemon. */
	readonly output?: string;
	/** Whether the output was cut at its cap. */
	readonly cut?: boolean;
	/** Why it ended as it did, or nothing when it ran to its end. */
	readonly why: string;
}

/** An ask refused here, before it reached Joel, and why. */
function refused(why: string): RoomAnswer {
	return { state: "refused", why: `refused before it reached Joel: ${why}` };
}

/**
 * The ask a want's body says, or why it isn't one: JSON of the kind
 * `secret-ask` holding the five fields, each of its own type, the
 * command no longer than `LONGEST_ARGV_BYTES`. What the daemon holds an
 * ask to (the reference's form, the variable's name, the minutes) is
 * `putAsk`'s to refuse, as it is a local ask's.
 */
export function roomAskOf(
	body: string,
): RoomAsk | { readonly refused: string } {
	let said: unknown;
	try {
		said = JSON.parse(body);
	} catch {
		// Whatever it is, it isn't an ask.
		return { refused: "the ask isn't JSON" };
	}
	if (!isRecord(said) || said.kind !== ROOM_ASK_KIND) {
		return { refused: `the ask isn't of kind ${ROOM_ASK_KIND}` };
	}
	const { item, argv, why, given, minutes } = said;
	if (typeof item !== "string") return { refused: "the ask names no item" };
	if (
		!Array.isArray(argv) ||
		argv.length === 0 ||
		!argv.every((word): word is string => typeof word === "string")
	) {
		return { refused: "the ask's command isn't a list of words" };
	}
	const bytes = argv.reduce(
		(sum, word) => sum + Buffer.byteLength(word, "utf8"),
		0,
	);
	if (bytes > LONGEST_ARGV_BYTES) {
		return {
			refused: `the ask's command runs past ${LONGEST_ARGV_BYTES} bytes`,
		};
	}
	if (typeof why !== "string") return { refused: "the ask says no why" };
	if (typeof given !== "string") {
		return { refused: "the ask names no variable" };
	}
	if (typeof minutes !== "number") {
		return { refused: "the ask says no minutes" };
	}
	return { item, argv, why, given, minutes };
}

/**
 * The names a command's words hold, lower-cased: each run of letters,
 * digits and the marks a program's or a project's name may carry, so a
 * tool is found by its name alone, at the end of a path or inside a
 * shell line.
 */
function namesIn(argv: readonly string[]): string[] {
	return argv.flatMap((word) =>
		word
			.toLowerCase()
			.split(/[^a-z0-9_.+-]+/)
			.filter((name) => name !== ""),
	);
}

/**
 * Why a command from another machine is refused unseen for what it may
 * do to a cloud, or nothing where its words name none of it: a tool
 * that changes one, an image tool beside a push or a copy, or one of
 * `projects`, the production projects' ids and numbers, anywhere in a
 * word. By words alone, so it refuses reads as well; a session that
 * needs one asks on a machine of its own.
 */
export function reachesProduction(
	argv: readonly string[],
	projects: readonly string[],
): string | undefined {
	const names = namesIn(argv);
	const tool = names.find((name) => CLOUD_TOOLS.has(name));
	if (tool) return `its command names ${tool}, which changes a cloud`;
	const image = names.find((name) => IMAGE_TOOLS.has(name));
	const move = names.find((name) => IMAGE_MOVES.has(name));
	if (image && move) {
		return `its command names ${image} and ${move}, which send an image`;
	}
	const project = projects.find(
		(project) => project !== "" && argv.some((word) => word.includes(project)),
	);
	if (project) return "its command names a production project";
	return undefined;
}

/**
 * The production projects' ids and numbers the person's settings list,
 * in the section the production-cloud guard reads
 * (`sections["production-cloud"].projects`), or nothing when the file is
 * there and can't be read as that, which refuses every ask rather than
 * judging by no list. A missing file, or one with no such section,
 * lists none.
 */
export function productionNames(path: string): readonly string[] | undefined {
	let text: string;
	try {
		text = readFileSync(path, "utf8");
	} catch (error) {
		const missing =
			error instanceof Error && "code" in error && error.code === "ENOENT";
		return missing ? [] : undefined;
	}
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		// Half-saved or not JSON: no list to judge by.
		return undefined;
	}
	const sections = isRecord(parsed) ? parsed.sections : undefined;
	const section = isRecord(sections) ? sections["production-cloud"] : undefined;
	if (section === undefined) return [];
	if (!isRecord(section) || !Array.isArray(section.projects)) return undefined;
	const names: string[] = [];
	for (const project of section.projects) {
		if (!isRecord(project) || typeof project.id !== "string") return undefined;
		names.push(project.id);
		if (typeof project.number === "string") names.push(project.number);
	}
	return names;
}

/**
 * Who asked, as the line may say it: a mesh address, or `a session`
 * where what the other machine sent isn't one, so no words of its
 * choosing follow the machine's name.
 */
export function askerSaid(session: string | undefined): string {
	return session !== undefined && /^[A-Za-z0-9#/-]{1,40}$/.test(session)
		? session
		: "a session";
}

/** A quest's title as one short line, or nothing where none is left. */
function titleSaid(title: string): string | undefined {
	// Control characters and line breaks are taken out, so none starts a
	// line of its own on Joel's screen.
	const line = title
		.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, " ")
		.trim()
		.slice(0, LONGEST_TITLE);
	return line === "" ? undefined : line;
}

/** Where an ask from another machine is filed, and by whom it's said to be. */
export interface Filing {
	/** The machine it came from, as this machine's node knows it. */
	readonly machine: string;
	/** The session's address there, as that machine sent it. */
	readonly session?: string;
	/** The session's quest, as that machine sent it. */
	readonly quest?: { readonly id: string; readonly title: string };
	/** This account's runtime folder, where the asks are. */
	readonly runtimeDir: string | undefined;
	/** The production projects' names, or nothing when they can't be read. */
	readonly projects: readonly string[] | undefined;
	/** Stops the wait and takes the ask back. */
	readonly signal: AbortSignal;
	/** How long the daemon waits on Joel, where a test says another. */
	readonly waitsMs?: number;
}

/**
 * Files the ask a want's body says, for the machine it came from, waits
 * on its answer and says how it ended. Nothing is filed, and Joel sees
 * nothing, where the body is no ask, the machine isn't named as a host
 * is, its command may reach a cloud's production, or nothing answers
 * asks here; each says why. The ask is taken back when the wait ends,
 * however it ends.
 */
export async function fileRoomAsk(
	body: string,
	at: Filing,
): Promise<RoomAnswer> {
	if (!namesAMachine(at.machine)) {
		return refused("the machine it's from isn't named as a host is");
	}
	const ask = roomAskOf(body);
	if ("refused" in ask) return refused(ask.refused);
	if (at.projects === undefined) {
		return refused(
			"this machine's list of production projects can't be read, so nothing from another machine is asked",
		);
	}
	const reaches = reachesProduction(ask.argv, at.projects);
	if (reaches) {
		return refused(
			`${reaches}, and nothing that may reach production is asked for from another machine`,
		);
	}
	const runtime = at.runtimeDir;
	if (!(runtime && asksAnswered(runtime))) {
		return refused("nothing answers asks on the machine it was sent to");
	}
	const folder = join(runtime, "secret-asks");
	const title = at.quest ? titleSaid(at.quest.title) : undefined;
	let id: string;
	try {
		id = putAsk(folder, {
			session: askerSaid(at.session),
			...(at.quest && title
				? { quest: { id: askerSaid(at.quest.id), title } }
				: {}),
			item: ask.item,
			why: ask.why,
			argv: ask.argv,
			given: ask.given,
			minutes: ask.minutes,
			from: at.machine,
		}).id;
	} catch (error) {
		return refused(error instanceof Error ? error.message : String(error));
	}
	try {
		const waited = await waitForAnswer(
			folder,
			id,
			at.signal,
			(at.waitsMs ?? WAITS_MS) + ask.minutes * 60 * 1000 + GRACE_MS,
		);
		if (waited.kind === "stopped") {
			return { state: "stopped", why: "taken back before Joel answered" };
		}
		if (waited.kind === "unanswered") {
			return {
				state: "unanswered",
				why: "nobody answered the ask, so it was taken back",
			};
		}
		return answerSaid(waited.answer);
	} finally {
		takeAsk(folder, id);
	}
}

/** How `pi-room-ask` is asked, said on `--help`. */
export const ROOM_ASK_HELP = `pi-room-ask: files a secret ask a session on another machine sent, on this one.

  pi-room-ask file --from MACHINE [--session ADDRESS] [--quest ID --quest-title TITLE] [--told PROGRAM]

The ask is read from stdin: JSON of kind ${ROOM_ASK_KIND} with item, argv (a
list of words), why, given and minutes. It is put to Joel marked as from
MACHINE, and its command runs here in an empty folder, this machine's home
out of reach. One line of JSON says how it ended: state, exit, output
(masked), cut and why; never a value.

  --from MACHINE         the machine the ask came from, as this node knows it
  --session ADDRESS      the asking session's address there
  --quest ID             its quest, said with --quest-title
  --quest-title TITLE    the quest's title, as one line
  --told PROGRAM         run as PROGRAM released --room MACHINE --name ITEM
                         once the command ran, so the day's card counts it

It exits 0 when the command ran, 1 when it didn't, and 2 when asked wrongly.
`;

/** What `pi-room-ask` was asked to do. */
export type RoomAskAsked =
	| { readonly help: true }
	| { readonly wrong: string }
	| {
			readonly machine: string;
			readonly session?: string;
			readonly quest?: { readonly id: string; readonly title: string };
			/** The program told of a release, if any. */
			readonly told?: string;
	  };

/** The options `pi-room-ask file` takes, each with one value. */
const OPTIONS: ReadonlySet<string> = new Set([
	"--from",
	"--session",
	"--quest",
	"--quest-title",
	"--told",
]);

/**
 * What `pi-room-ask`'s words ask for: help, a filing with where the ask
 * came from, or what is wrong with them. Nothing is guessed: a word it
 * doesn't know, an option said twice or without its value, and a quest
 * with no title are each wrong.
 */
export function roomAskAsked(words: readonly string[]): RoomAskAsked {
	if (words.includes("--help") || words.includes("-h")) return { help: true };
	const [verb, ...rest] = words;
	if (verb !== "file") {
		return {
			wrong: verb
				? `${verb} is nothing it does; it files an ask with "file"`
				: 'say what to do: "file", or --help',
		};
	}
	const said = new Map<string, string>();
	for (let at = 0; at < rest.length; at += 2) {
		const option = rest[at] ?? "";
		const value = rest[at + 1];
		if (!OPTIONS.has(option))
			return { wrong: `${option} is no option of file` };
		if (value === undefined) return { wrong: `${option} needs a value` };
		if (said.has(option)) return { wrong: `${option} is said twice` };
		said.set(option, value);
	}
	const machine = said.get("--from");
	if (machine === undefined) {
		return { wrong: "--from must name the machine the ask came from" };
	}
	const id = said.get("--quest");
	const title = said.get("--quest-title");
	if ((id === undefined) !== (title === undefined)) {
		return { wrong: "--quest and --quest-title go together" };
	}
	const session = said.get("--session");
	const told = said.get("--told");
	return {
		machine,
		...(session === undefined ? {} : { session }),
		...(id === undefined || title === undefined
			? {}
			: { quest: { id, title } }),
		...(told === undefined ? {} : { told }),
	};
}

/**
 * The item's name in a body that was filed, for telling the day's card
 * of its release: the reference as it was asked, never a value.
 */
export function itemAsked(body: string): string | undefined {
	const ask = roomAskOf(body);
	return "refused" in ask ? undefined : ask.item;
}

/** An answer as the other machine is told it: its fields and nothing more. */
function answerSaid(answer: SecretAnswer): RoomAnswer {
	return {
		state: answer.state,
		...(answer.exit === undefined ? {} : { exit: answer.exit }),
		...(answer.output === undefined ? {} : { output: answer.output }),
		...(answer.cut === undefined ? {} : { cut: answer.cut }),
		why: answer.why,
	};
}
