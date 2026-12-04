/**
 * How a reviewer is started on a room rather than here: the same
 * reviewer's words, rewritten for the room's reviewer entry and handed
 * to the mycelium node with `run`. On a room, `pi` is the image's
 * wrapper into the fenced worker session, so the node streams that
 * session's own output back over pipes, as a local pi's would be, and
 * ends with its code.
 *
 * A machine whose node reaches no room asks through one that does, by
 * ssh (`through`): on 4 December the Mac's node listed itself and
 * optimus, answered "nowhere" for a room by name, and couldn't send a
 * run out over a link optimus had dialled, so a round asked there ran
 * its reviewers on the Mac and waited five minutes on its memory. The
 * same words then go as one command the far shell reads, each word
 * quoted, to that machine's own mycelium.
 *
 * Pure: it takes the brief's text rather than its path, so what it
 * decides can be tested without a room, a filesystem or a node.
 *
 * The entry (9R6RA6's `pi --review`, in the room's image) takes only
 * the words it names, so each rewrite here answers one of its rules:
 * extensions and skills go as paths within the harness, since the
 * entry resolves them under its own pinned copy; the brief goes as
 * base64 in arguments, since nothing from here reaches a file in the
 * session's home; and the code under review is named by its commit,
 * which the entry checks out in the session's own layer of the room's
 * checkout of the repository `--repo` names before pi starts.
 */

import { isAbsolute, relative, sep } from "node:path";

/** Where a reviewer goes when it goes to a room. */
export interface RoomPlace {
	/** The mycelium binary that asks the node. */
	readonly mycelium: string;
	/** The realm the room is in. */
	readonly realm: string;
	/** The room, as mycelium names the machine. */
	readonly machine: string;
	/** The harness this session runs, whose paths go as relative ones. */
	readonly harnessRoot: string;
	/**
	 * The extensions the room's entry loads into every reviewer itself,
	 * the fence's, as paths here: left out of the words, since the
	 * entry's copies are from its own store and pi would load both.
	 */
	readonly entryLoads?: readonly string[];
	/**
	 * The session's default extensions and skills from outside the
	 * harness, which packages outside it register for this machine's own
	 * model access and credentials: left out of the words, since a room
	 * reaches its model through its own provider. Any other path outside
	 * the harness still keeps its reviewer here.
	 */
	readonly hereOnly?: readonly string[];
	/**
	 * The machine whose node reaches the room, asked by ssh, where this
	 * machine's own node doesn't: `mycelium` is then the name that
	 * machine's shell finds its node's command by.
	 */
	readonly through?: RoomThrough;
}

/** The machine a room is asked through, and the ssh that reaches it. */
export interface RoomThrough {
	/** The ssh binary run here. */
	readonly ssh: string;
	/** The machine, as ssh names it. */
	readonly host: string;
}

/**
 * A host ssh takes as a host: no leading dash, which it would read as
 * an option, and nothing a shell or ssh's own `user@host:port` forms
 * would read into.
 */
export const THROUGH_HOST = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/**
 * The most bytes of command that go through ssh. ssh sends a command
 * as one packet, which OpenSSH holds to 256 KiB, so a start past this
 * stays rather than ending as a packet the far side drops. The last
 * sixty rounds' briefs ran from 8 to 124 KB, 166 KB as base64.
 */
export const MAX_THROUGH_COMMAND_BYTES = 200 * 1024;

/**
 * How long ssh may take to reach the machine, in seconds, so a machine
 * that is down ends the reviewer saying so rather than at its clock.
 */
const THROUGH_CONNECT_SECONDS = 20;

/** The code a reviewer reads, as the room can find it. */
export interface RoomCode {
	/** The repository's name as the room lays it under ~/src, such as agentic-harness.pi. */
	readonly repo: string;
	/** The reviewed commit, 40 lowercase hex. */
	readonly commit: string;
}

/** A started room reviewer, or why this one stays here. */
export type RoomLaunch =
	| { readonly binary: string; readonly args: readonly string[] }
	| { readonly stays: string };

/**
 * The largest brief that goes to a room, before base64.
 *
 * The last sixty rounds' briefs ran from 8 to 124 KB, and every word
 * of a start rides one command line, which Linux caps at 2 MiB with
 * the environment included. A brief past this stays here rather than
 * risking a start the kernel refuses.
 */
export const MAX_ROOM_BRIEF_BYTES = 1024 * 1024;

/**
 * How much base64 one argument carries.
 *
 * Under the 128 KiB one argument may be, and a multiple of four, so
 * each piece decodes alone and the entry can refuse a bad one before
 * pi starts.
 */
export const ROOM_BRIEF_CHUNK = 96 * 1024;

/**
 * The repositories a room keeps a checkout of, under the worker's
 * ~/src. The entry refuses any other name, so a review of anything
 * else stays here rather than asking.
 */
export const ROOM_REPOS: ReadonlySet<string> = new Set([
	"core.nix",
	"agentic-harness.pi",
	"mycelium",
]);

const COMMIT = /^[0-9a-f]{40}$/;
const VALUED = new Set(["--extension", "-e", "--skill"]);
/**
 * The options whose value the entry refuses when it is empty or starts
 * with a dash, since it reads every value as the next word.
 */
const DASHLESS = new Set(["--system-prompt", "--append-system-prompt"]);

/**
 * The words that start this reviewer on the room, or why it stays.
 *
 * `args` are the reviewer's own, as `composeArgs` made them, without
 * pi's entry in front. `brief` is the text of the file the `@` word
 * names, which goes along as the entry's `--brief-b64` pieces.
 */
export function roomLaunch(
	place: RoomPlace,
	code: RoomCode,
	args: readonly string[],
	brief: string | undefined,
): RoomLaunch {
	if (!COMMIT.test(code.commit)) {
		return { stays: `${code.commit} is not a whole commit` };
	}
	if (!ROOM_REPOS.has(code.repo)) {
		return { stays: `a room keeps no checkout of ${code.repo}` };
	}
	const loaded = new Set(place.entryLoads ?? []);
	const hereOnly = new Set(place.hereOnly ?? []);
	const words: string[] = [];
	let briefs = 0;
	for (let at = 0; at < args.length; at += 1) {
		const word = args[at] ?? "";
		if (word === "--session" || word === "--session-dir") {
			// A room's session ends with its home, so nothing resumes it.
			at += 1;
			continue;
		}
		if (word === "--no-session") continue;
		if (DASHLESS.has(word)) {
			const value = args[at + 1] ?? "";
			if (value === "" || value.startsWith("-")) {
				return { stays: `its ${word} is empty or starts with a dash` };
			}
		}
		if (
			(word === "-e" || word === "--extension") &&
			loaded.has(args[at + 1] ?? "")
		) {
			at += 1;
			continue;
		}
		if (VALUED.has(word)) {
			const within = harnessRelative(place.harnessRoot, args[at + 1] ?? "");
			if (within === undefined && hereOnly.has(args[at + 1] ?? "")) {
				at += 1;
				continue;
			}
			if (within === undefined) {
				return { stays: `${args[at + 1]} is not in the harness` };
			}
			words.push(word === "-e" ? "--extension" : word, within);
			at += 1;
			continue;
		}
		if (word.startsWith("@")) {
			briefs += 1;
			continue;
		}
		words.push(word);
	}
	if (briefs > 1) return { stays: "it names more than one file to read" };
	if (briefs === 1 && (brief ?? "") === "") {
		return { stays: "its brief is empty" };
	}
	const pieces = briefs === 1 ? briefPieces(brief ?? "") : [];
	if (pieces === undefined) {
		return { stays: `its brief is past ${MAX_ROOM_BRIEF_BYTES} bytes` };
	}
	const run = [
		// One word, so no realm can be read as an option of its own.
		`--realm=${place.realm}`,
		"run",
		"--need",
		`machine=${place.machine}`,
		"--",
		"pi",
		"--review",
		"--repo",
		code.repo,
		"--commit",
		code.commit,
		"--no-session",
		...pieces.flatMap((piece) => ["--brief-b64", piece]),
		...words,
	];
	if (place.through === undefined) {
		return { binary: place.mycelium, args: run };
	}
	const { ssh, host } = place.through;
	if (!THROUGH_HOST.test(host)) {
		return { stays: `${host} is no host ssh can be given` };
	}
	const command = [place.mycelium, ...run].map(quoted).join(" ");
	const bytes = Buffer.byteLength(command);
	if (bytes > MAX_THROUGH_COMMAND_BYTES) {
		return {
			stays: `its start is ${bytes} bytes, past the ${MAX_THROUGH_COMMAND_BYTES} one ssh command carries to ${host}`,
		};
	}
	return {
		binary: ssh,
		args: [
			// Never asks: a key that wants a passphrase or a host not yet
			// known ends the reviewer with ssh's own words.
			"-o",
			"BatchMode=yes",
			"-o",
			`ConnectTimeout=${THROUGH_CONNECT_SECONDS}`,
			host,
			command,
		],
	};
}

/**
 * `word` as one word of a command a shell reads: ssh joins its words
 * with spaces and hands them to the far account's shell, which would
 * split a prompt at its spaces and read its `$` and backticks.
 */
function quoted(word: string): string {
	return `'${word.replaceAll("'", "'\\''")}'`;
}

/** The path within the harness, or undefined when it lies outside. */
function harnessRelative(root: string, path: string): string | undefined {
	if (!isAbsolute(path)) return undefined;
	const within = relative(root, path);
	if (within === "" || isAbsolute(within)) return undefined;
	if (within === ".." || within.startsWith(`..${sep}`)) return undefined;
	return within.split(sep).join("/");
}

/** The brief as base64 pieces, or undefined when it is too big to go. */
function briefPieces(brief: string): string[] | undefined {
	const bytes = Buffer.from(brief, "utf8");
	if (bytes.length > MAX_ROOM_BRIEF_BYTES) return undefined;
	const encoded = bytes.toString("base64");
	const pieces: string[] = [];
	for (let at = 0; at < encoded.length; at += ROOM_BRIEF_CHUNK) {
		pieces.push(encoded.slice(at, at + ROOM_BRIEF_CHUNK));
	}
	return pieces;
}
