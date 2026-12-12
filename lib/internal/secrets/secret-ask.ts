/**
 * An agent's ask for one work secret, as core's passwords daemon reads it,
 * and the secret-asks daemon before it: a file `<id>.ask.json` in the asks
 * folder (the shape's version 1), and the answer the daemon writes beside
 * it, `<id>.answer.json`, once Joel says yes or no in the launcher or the
 * ask runs out.
 *
 * The harness only writes the ask and reads the answer's fields; the value
 * goes from 1Password to the command the line names and never comes back
 * here. An ask the daemon would refuse is refused before it's written, so
 * an agent learns why at once rather than after Joel has seen a line, and
 * so is one a part of which isn't shown as it is, which is this
 * package's rule and not the daemon's.
 *
 * Only pi asks, from outside the fence: the secret-asks daemon takes a
 * yes from anything that reaches its socket (core's secret-asks
 * `daemon.rs`), and either daemon runs what an ask in its folder names,
 * so the fence keeps every fenced command from that socket and the asks,
 * and one naming the daemon's program is told to use secret_run instead.
 *
 * An ask filed here for a session on another machine says that
 * machine's name and no folder: the daemon runs its command in an empty
 * folder of its own, kept from this machine's home, and a daemon from
 * before it knew such asks refuses one for naming no folder, which is
 * the safe way for it to be wrong.
 */

import { randomBytes } from "node:crypto";
import {
	chmodSync,
	existsSync,
	mkdirSync,
	readFileSync,
	rmSync,
} from "node:fs";
import { join } from "node:path";
import { quoted } from "../sandbox/sandbox-shell.ts";
import { drawsAsNothing } from "../unseen.ts";
import { writeWhole } from "../write-whole.ts";

/** What a fenced command naming the daemon's program is told. */
const FENCED_NOTE =
	"pi: a fenced command can't reach secret-asks, since anything that reaches it could say yes to an ask; ask for the secret with the secret_run tool, which asks Joel from outside the fence.";

/** The shape's version the daemon reads. */
export const ASK_VERSION = 1;

/** The longest a released command may run, in minutes, as the daemon says. */
export const LONGEST_MINUTES = 30;

/** The longest reason an ask may give, so the line stays one line. */
export const LONGEST_WHY = 200;

/**
 * Variables a command's start reads before it reads its own, so a value
 * given as one of them would be read by what starts the command.
 */
const NEVER_GIVEN = new Set([
	"PATH",
	"HOME",
	"LANG",
	"BASH_ENV",
	"ENV",
	"SHELL",
]);

/** What an ask says, the id and the moment aside. */
export interface SecretAsk {
	/** The session asking, named by pi rather than the agent. */
	readonly session: string;
	/** The session's quest, when it holds one. */
	readonly quest?: { readonly id: string; readonly title: string };
	/** The 1Password reference, `op://<vault>/<item>/<field>`. */
	readonly item: string;
	/** Why, in one line. */
	readonly why: string;
	/** The command, as words: what Joel reads is what runs. */
	readonly argv: readonly string[];
	/** The folder it runs in, absolute; none for an ask from another machine. */
	readonly tree?: string;
	/** The variable the value goes in. */
	readonly given: string;
	/** How long it may run. */
	readonly minutes: number;
	/** The machine it was asked on, where that isn't this one. */
	readonly from?: string;
}

/**
 * Whether a name can stand for a machine on the line Joel reads, as the
 * daemon holds it: a host's label, its letters, digits, hyphens and dots
 * alone, opening and closing on a letter or digit, at most 63 long, so
 * no name reads as more words of the line.
 */
export function namesAMachine(name: string): boolean {
	return (
		name.length <= 63 && /^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$/.test(name)
	);
}

/** How an ask ended, as its answer says it. */
export interface SecretAnswer {
	/** ran, refused, expired, failed, or another the daemon names. */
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

/**
 * The why the asks' daemon writes for Joel's own no, letter for letter.
 * It is the daemon's word, kept in its engine, and the two move
 * together: a daemon that words his no another way has it read here
 * as a refusal he never saw.
 */
export const HIS_NO = "refused by Joel";

/**
 * Whether `answer` is Joel's own no. Every other refusal was made
 * before a line reached him, by the daemon or on the way to it, and
 * is never told as his word.
 */
export function isHisNo(answer: SecretAnswer): boolean {
	return answer.state === "refused" && answer.why === HIS_NO;
}

/**
 * Whether a variable's name may carry a value: capitals, digits and
 * underscores, not starting with a digit, at most 64 characters, and none
 * a command's start reads.
 */
export function mayBeGiven(name: string): boolean {
	return (
		/^[A-Z_][A-Z0-9_]{0,63}$/.test(name) &&
		!NEVER_GIVEN.has(name) &&
		!name.startsWith("LD_")
	);
}

/**
 * Characters no line shows as they are: controls, the line and
 * paragraph separators and half of a surrogate pair. With what draws
 * as nothing (`unseen.ts`: format marks, the ones that turn the reading
 * order among them, fillers and variation selectors) they are what an
 * ask may not hold.
 */
const BREAKS_A_LINE = /[\p{Cc}\p{Zl}\p{Zp}\p{Cs}]/u;

/** The longest a quest's title is said on the line. */
const LONGEST_TITLE = 80;

/** Whether one character, as `for...of` splits a string, isn't shown as it is. */
function unshown(each: string): boolean {
	return BREAKS_A_LINE.test(each) || drawsAsNothing(each);
}

/**
 * A quest's title as one short line, or nothing where none is left:
 * what isn't shown as it is taken out, so none starts a line of its own
 * on Joel's screen or turns its reading order. A title is its README's
 * first line, which an agent writes.
 */
export function titleSaid(title: string): string | undefined {
	const shown = Array.from(title, (each) => (unshown(each) ? " " : each))
		.join("")
		.replace(/ {2,}/g, " ")
		.trim();
	// Cut by character, so no pair is left as half of one.
	const line = Array.from(shown).slice(0, LONGEST_TITLE).join("").trimEnd();
	return line === "" ? undefined : line;
}

/**
 * The first part of the ask Joel reads that holds a character which
 * isn't shown as it is, named with the character, or nothing: its item,
 * why, variable and folder, and each word of its command, where a
 * line's end and a tab are let by, as a script needs them. The why's
 * own line ends are left to the refusal that says it must be one line.
 */
function holdsUnshown(ask: SecretAsk): string | undefined {
	const parts: (readonly [string, string, string])[] = [
		["item", ask.item, ""],
		["why", ask.why, "\r\n"],
		["variable", ask.given, ""],
		["folder", ask.from === undefined ? (ask.tree ?? "") : "", ""],
		...ask.argv.map(
			(word, at) => [`command's word ${at + 1}`, word, "\n\t"] as const,
		),
	];
	for (const [part, text, letBy] of parts) {
		for (const each of text) {
			if (letBy.includes(each) || !unshown(each)) continue;
			const point = (each.codePointAt(0) ?? 0).toString(16).toUpperCase();
			return `the ask's ${part} holds U+${point.padStart(4, "0")}, a character that isn't shown as it is`;
		}
	}
	return undefined;
}

/**
 * Why the ask is refused before it's written, or nothing when it is
 * filed: a part of it that isn't shown as it is, so what Joel reads on
 * the line is what was asked, for an ask made here and one sent from
 * another machine alike (Joel, 10 December: the two are judged the
 * same); then what the daemon would refuse of it. The first comes
 * first, so no refusal says such a character back.
 */
function refusal(ask: SecretAsk): string | undefined {
	const unshownPart = holdsUnshown(ask);
	if (unshownPart) return unshownPart;
	if (!/^op:\/\/[^/]+\/[^/]+\/[^/]+$/.test(ask.item)) {
		return `${ask.item} isn't an op://<vault>/<item>/<field> reference`;
	}
	if (ask.argv.length === 0) return "an ask needs a command";
	if (ask.from === undefined && !ask.tree) {
		return "an ask needs the folder it runs in";
	}
	if (ask.from !== undefined && !namesAMachine(ask.from)) {
		return "the machine it's from isn't named as a host is";
	}
	if (!mayBeGiven(ask.given)) return `${ask.given} can't carry a value`;
	if (
		!Number.isInteger(ask.minutes) ||
		ask.minutes < 1 ||
		ask.minutes > LONGEST_MINUTES
	) {
		return `${ask.minutes} minutes is outside 1 to ${LONGEST_MINUTES}`;
	}
	if (/[\r\n]/.test(ask.why)) return "the why must be one line";
	if (ask.why.length > LONGEST_WHY) {
		return `the why runs past ${LONGEST_WHY} characters`;
	}
	return undefined;
}

/**
 * Why an ask sent to Joel's own machine from another would be refused
 * as it is filed there, or nothing when it would be filed: what any
 * ask is held to but the folder, which such an ask never names. Said
 * where the ask is made, so a refusal needs no crossing.
 */
export function refusalAtHome(
	ask: Pick<SecretAsk, "item" | "argv" | "why" | "given" | "minutes">,
): string | undefined {
	return refusal({ ...ask, session: "", from: "elsewhere" });
}

/** What the route reads of the machine, given so a test can say it. */
export interface RouteReads {
	readonly exists: (path: string) => boolean;
	/** A file's text, or nothing when it can't be read. */
	readonly read: (path: string) => string | undefined;
	/** Whether the process with this pid is core's passwords daemon, as this account. */
	readonly daemon: (pid: number) => boolean;
}

/**
 * Whether the process with this pid is core's passwords program, run by
 * this account, by the name and real uid its status gives. The daemon
 * turns its dumpable flag off before it leaves its sign, which hides its
 * exe link even from its own account, while its status stays readable.
 * The name is the one the kernel took from the program's file at exec,
 * unless the process has since renamed itself, so another program of
 * Joel's that a reused pid now names doesn't read as the daemon by
 * accident, and nor does another account's, or one that has died and not
 * yet been reaped. It tells a leftover sign from a live one by accident's
 * measure only: a process of Joel's, fenced or not, could rename itself
 * and take the pid a leftover sign names. The fence keeps agents' commands
 * from writing a sign, not from that, and a pose gains nothing but an ask
 * filed with nobody to answer it, which waits out its deadline. Where
 * there's no /proc, as on a Mac, nothing reads as the daemon, which is
 * right: it runs only on Linux. Where /proc hides processes (hidepid, or a
 * unit's ProtectProc), the kernel hides a non-dumpable one even from its
 * own account, so the daemon reads as gone and every ask is refused: the
 * safe way to be wrong.
 */
export function runsPasswords(
	pid: number,
	proc = "/proc",
	// Where there's no account to compare, no status names -1.
	uid: number = process.getuid?.() ?? -1,
): boolean {
	let status: string;
	try {
		status = readFileSync(join(proc, String(pid), "status"), "utf8");
	} catch {
		// Gone, or no /proc: none is the daemon.
		return false;
	}
	const name = /^Name:\t(.*)$/m.exec(status)?.[1];
	const real = /^Uid:\t(\d+)\t/m.exec(status)?.[1];
	const dead = /^State:\t[ZX]/m.test(status);
	return name === "passwords" && real === String(uid) && !dead;
}

const MACHINE: RouteReads = {
	exists: existsSync,
	read: (path) => {
		try {
			return readFileSync(path, "utf8");
		} catch {
			// A sign that can't be read says nothing is answering.
			return undefined;
		}
	},
	daemon: (pid) => runsPasswords(pid),
};

/**
 * Whether something answers the asks filed in the runtime folder: core's
 * secret-asks daemon, by its socket, or core's passwords daemon, by the
 * sign it leaves in the asks folder while it answers them, `answering`,
 * holding its pid (core's passwords `main.rs`). A sign whose pid isn't
 * the passwords program now is one a killed daemon left behind, its pid
 * since gone or reused, and says nothing. The socket is only looked for:
 * systemd leaves it in place when its unit stops, until the login ends,
 * so an ask filed then waits out its deadline with nobody to answer it.
 * Core runs the passwords daemon as its package's `bin/passwords`, the
 * name its status gives (core's passwords `checks.nix`).
 */
export function asksAnswered(
	runtime: string,
	reads: RouteReads = MACHINE,
): boolean {
	if (reads.exists(join(runtime, "daemons", "secret-asks.sock"))) return true;
	const sign = reads.read(join(runtime, "secret-asks", "answering"));
	const pid = sign?.trim();
	if (!(pid && /^[1-9][0-9]*$/.test(pid))) return false;
	return reads.daemon(Number(pid));
}

/**
 * Where secret_run files its asks, or why it can't from here: only from a
 * session whose commands are fenced, since only the fence keeps them from
 * the asks, and only where something answers them (`asksAnswered`).
 * Nothing is filed, so the pre-flight checks the whole route without
 * asking Joel.
 *
 * A worker of a node elsewhere with nothing answering asks of its own,
 * such as a cloud room, sends them home instead (ask-home.ts), fenced or
 * not: there are no asks here for a fence to guard, and the command
 * runs at home, where core's daemon gives one from another machine an
 * empty home of its own and nothing of that account's.
 */
export function askRoute(
	place: {
		readonly fenced: boolean;
		readonly runtimeDir: string | undefined;
		/** Whether this machine is a worker of a node on another. */
		readonly worker?: boolean;
	},
	reads: RouteReads = MACHINE,
):
	| { readonly folder: string }
	| { readonly home: true }
	| { readonly refused: string } {
	const runtime = place.runtimeDir;
	const answered = runtime ? asksAnswered(runtime, reads) : false;
	if (!answered && place.worker === true) return { home: true };
	if (!place.fenced) {
		return {
			refused:
				"secret_run is refused while this session's commands run outside the agent fence, since only the fence keeps them from the asks. Ask Joel in words instead.",
		};
	}
	if (!(runtime && answered)) {
		return {
			refused:
				"secret_run needs core's passwords or secret-asks daemon answering asks, and neither does on this machine. Ask Joel in words instead.",
		};
	}
	return { folder: join(runtime, "secret-asks") };
}

/**
 * `command`, preceded by a note on stderr saying secret_run is the way to
 * a secret when it names the daemon's program, which a fenced command
 * never reaches. Only a note: a command that merely names it, as a search
 * does, still runs.
 */
export function withSecretNote(command: string): string {
	if (!/(^|[^\w.-])secret-asks($|[^\w.-])/.test(command)) return command;
	return `printf '%s\\n' ${quoted(FENCED_NOTE)} >&2\n${command}`;
}

/**
 * Put an ask in the asks folder, made Joel's alone, written whole so the
 * daemon never reads half of it, and say its id and file.
 *
 * @throws When it is refused (`refusal`), saying why, with nothing written.
 */
export function putAsk(
	folder: string,
	ask: SecretAsk,
	now: () => number = Date.now,
): { id: string; file: string } {
	const why = refusal(ask);
	if (why) throw new Error(why);
	mkdirSync(folder, { recursive: true, mode: 0o700 });
	// A folder made before by something else keeps its mode; the asks in it
	// name items and commands, so it's held to Joel alone either way.
	chmodSync(folder, 0o700);
	const id = randomBytes(16).toString("hex");
	const file = join(folder, `${id}.ask.json`);
	const said = {
		version: ASK_VERSION,
		id,
		asked_ms: now(),
		session: ask.session,
		quest: ask.quest
			? {
					id: ask.quest.id,
					title: titleSaid(ask.quest.title) ?? ask.quest.id,
				}
			: null,
		item: ask.item,
		why: ask.why,
		argv: [...ask.argv],
		// An ask from another machine has no folder here, so it names none.
		...(ask.from === undefined ? { tree: ask.tree } : {}),
		given: ask.given,
		minutes: ask.minutes,
		...(ask.from === undefined ? {} : { from: ask.from }),
	};
	writeWhole(file, JSON.stringify(said));
	return { id, file };
}

/**
 * The ask's answer, once the daemon has written it: only the fields an
 * agent may see. Nothing while there's none, or when the file there isn't
 * this ask's answer.
 */
export function answerOf(folder: string, id: string): SecretAnswer | undefined {
	let said: unknown;
	try {
		said = JSON.parse(readFileSync(join(folder, `${id}.answer.json`), "utf8"));
	} catch {
		// Not written yet, or caught as it was being renamed into place.
		return undefined;
	}
	if (typeof said !== "object" || said === null) return undefined;
	const field = (name: string): unknown => Reflect.get(said, name);
	const state = field("state");
	if (field("version") !== ASK_VERSION || field("id") !== id) return undefined;
	if (typeof state !== "string") return undefined;
	const answer: {
		state: string;
		exit?: number | null;
		output?: string;
		cut?: boolean;
		why: string;
	} = {
		state,
		why: typeof field("why") === "string" ? String(field("why")) : "",
	};
	const exit = field("exit");
	if (typeof exit === "number" || exit === null) answer.exit = exit;
	const output = field("output");
	if (typeof output === "string") answer.output = output;
	const cut = field("cut");
	if (typeof cut === "boolean") answer.cut = cut;
	return answer;
}

/**
 * Take an ask back, its answer with it: on an abort, a stopped job or a
 * session's end, so its line leaves Joel's screen at once, and once its
 * answer is read.
 */
export function takeAsk(folder: string, id: string): void {
	rmSync(join(folder, `${id}.ask.json`), { force: true });
	rmSync(join(folder, `${id}.answer.json`), { force: true });
}
