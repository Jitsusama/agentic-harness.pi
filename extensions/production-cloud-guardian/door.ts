/**
 * The production cloud guard as a door: the judgement a wrapper asks
 * for where a cloud program runs, on the program's own arguments.
 *
 * The guard reads the shell text a session's command is, so it stops
 * the mistake typed there and misses a call made by a script, an
 * interpreter or a second pi. Where the cloud sign-in is kept under an
 * account of its own, every such call still has to pass the one wrapper
 * that may use it, and the wrapper asks here (`scripts/pi-cloud-judge.ts`)
 * with the words the program is about to get. The answer is the guard's:
 * a read or a call that reaches no production project runs, any other
 * change in production runs and is recorded, and a delete or a change
 * to access or keys there is refused, since a door has no screen and no
 * person to ask. A call that would hand the kept sign-in back to its
 * caller is refused before any of that, whatever project it names.
 *
 * A session's guard stops mistakes and asks a person when unsure. A
 * door's caller chooses its words and nobody is there to ask, so it
 * runs only what it can judge:
 *
 * - by a list it can read whole: one that is missing, half-saved,
 *   short an entry or a project's number, or empty refuses every call;
 * - one of the programs it knows, by words short enough to read, with
 *   no more scripts within scripts than a bound allows;
 * - read every way its flags allow (cloud-readings.ts), answering for
 *   the gravest;
 * - with nothing among its flags that has the program act on more than
 *   its words;
 * - and, for a change, by the project or context it names itself.
 *   Where the tools point is shared by every caller of the door and can
 *   move between the judging and the run, so a change that leaves it
 *   unsaid, or says it twice, isn't run.
 *
 * What it calls a read, a change and a grave change are the guard's
 * lists of words, and what hands the sign-in over is a list too
 * (cloud-sign-in.ts). A list holds what it names: a caller who means to
 * get round one can, and what closes that is a door that makes each
 * request itself and never runs the program with the sign-in.
 */

import {
	closeSync,
	fstatSync,
	openSync,
	readFileSync,
	readSync,
	writeSync,
} from "node:fs";
import {
	judgeCloudArgv,
	shellTextOf,
} from "../../lib/core/internal/guardian/cloud-argv.ts";
import {
	actsOnMoreThanItsWords,
	type CloudReading,
	cloudReadings,
	MOST_READINGS,
	namedTarget,
	namesTwice,
	namingFlag,
	readingParts,
} from "../../lib/core/internal/guardian/cloud-readings.ts";
import {
	programName,
	type ReadBudget,
	ReadBudgetSpent,
} from "../../lib/core/internal/guardian/cloud-shell.ts";
import { handsOverSignIn } from "../../lib/core/internal/guardian/cloud-sign-in.ts";
import {
	type CloudAmbient,
	cloudCallReads,
	GCLOUD_TRACK,
	type ProductionFindings,
	type ProductionProject,
	READ_EXAMPLE,
} from "../../lib/core/internal/guardian/production-cloud-gate.ts";
import { isRecord } from "../../lib/internal/record.ts";
import { PRODUCTION_CLOUD_SLUG, parseProductionProjects } from "./config.ts";

/** How the door is asked, said on `--help`. */
export const DOOR_HELP = `pi-cloud-judge: says whether a cloud program may run with the arguments it is about to get.

  node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/pi-cloud-judge.ts \\
    --list FILE --record FILE [--caller NAME] -- PROGRAM [ARGUMENT...]

  --list FILE    the settings file naming the production projects, each by
                 id and number (sections["production-cloud"].projects)
  --record FILE  where each call that changes production, is refused or
                 can't be judged is recorded, one JSON line each, in a
                 folder that is already there; a call that can't be
                 judged the same way twice running is kept once
  --caller NAME  who asked, kept in the record's line

PROGRAM is gcloud, gsutil, bq or kubectl, by that name or a path ending in
it. It exits 0 when the program may run, 1 when the call deletes, or
changes access or keys, in a production project, or would hand the sign-in
itself to its caller, and 2 when it can't judge: asked wrongly, a list it
can't read whole, a record it can't write, a program it doesn't know,
words it can't read one way, or a change that doesn't name its project or
context once. Run the program only on 0, and give the judge a time to
answer in. One line on stderr says why not, or what was recorded.

Keep the list and the record where the program's callers can't write, and
keep the record from growing without end. Run the program with none of
its caller's environment: CLOUDSDK_*, KUBECONFIG, BOTO_CONFIG, a proxy or
an editor each point it somewhere this never sees. Set PAGER=cat rather
than leaving it unset, and give the program no terminal of its caller's:
with no pager named, gcloud and gsutil show their help through less, which
starts a shell.
`;

/** What the door was asked: help, a wrong asking, or a call to judge. */
export type DoorAsked =
	| { readonly help: true }
	| { readonly wrong: string }
	| {
			readonly argv: readonly string[];
			readonly list: string;
			readonly record: string;
			readonly caller?: string;
	  };

/** The options the door takes before `--`, each with a value. */
const OPTIONS = new Set(["--list", "--record", "--caller"]);

/** A caller's name as the record keeps it: one plain word. */
const CALLER_NAME = /^[A-Za-z0-9._@-]{1,64}$/;

/**
 * What `words` ask of the door. Only the words before the first `--`
 * are the door's own; every word after it is the program's, a `--help`
 * or a second `--` among them. Help is answered only where no program
 * is named, so no asking that names one ends as a call that may run.
 * The list and the record are always named: a default would be read
 * from an environment the program's caller may have shaped.
 */
export function doorAsked(words: readonly string[]): DoorAsked {
	const end = words.indexOf("--");
	if (end < 0) {
		return words.includes("--help") || words.includes("-h")
			? { help: true }
			: { wrong: "the program and its arguments go after a `--`" };
	}
	const own = words.slice(0, end);
	const said = new Map<string, string>();
	for (let at = 0; at < own.length; at += 2) {
		const option = own[at] ?? "";
		const value = own[at + 1];
		if (!OPTIONS.has(option)) {
			return { wrong: "a word before the `--` is no option of it" };
		}
		if (value === undefined || value === "") {
			return { wrong: `${option} needs a value` };
		}
		if (said.has(option)) return { wrong: `${option} is said twice` };
		said.set(option, value);
	}
	const argv = words.slice(end + 1);
	if (argv.length === 0 || argv[0] === "") {
		return { wrong: "no program is named after the `--`" };
	}
	const list = said.get("--list");
	const record = said.get("--record");
	const caller = said.get("--caller");
	if (list === undefined) return { wrong: "--list is needed" };
	if (record === undefined) return { wrong: "--record is needed" };
	if (caller !== undefined && !CALLER_NAME.test(caller)) {
		return { wrong: "--caller takes one plain word" };
	}
	return { argv, list, record, ...(caller === undefined ? {} : { caller }) };
}

/** The projects a list names, or why it can't be judged by. */
export type ListedProjects =
	| { readonly projects: readonly ProductionProject[] }
	| { readonly unread: string };

/**
 * The production projects the settings file at `path` names, when it
 * reads whole: the file is there and is JSON, its section's list is a
 * list, every entry has its id and its number in digits, and at least
 * one project is named. The number is needed here, where a session's
 * guard does without: gcloud takes a project's number wherever it takes
 * its id, so a list short of one would pass the project by that name.
 */
export function listedProjects(path: string): ListedProjects {
	let text: string;
	try {
		text = readFileSync(path, "utf8");
	} catch (error) {
		const code =
			isRecord(error) && typeof error.code === "string" ? error.code : "";
		return { unread: `it can't be read${code === "" ? "" : `, ${code}`}` };
	}
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		// A half-saved file reads as no list, never as an empty one.
		return { unread: "it isn't JSON" };
	}
	const sections = isRecord(parsed) ? parsed.sections : undefined;
	const section = isRecord(sections)
		? sections[PRODUCTION_CLOUD_SLUG]
		: undefined;
	const read = parseProductionProjects(section);
	if (!read.ok) return { unread: read.error };
	if (read.dropped !== undefined) return { unread: read.dropped };
	if (read.value.length === 0) return { unread: "it names no project" };
	const short = read.value.find(
		(project) => !/^\d+$/.test(project.number ?? ""),
	);
	if (short !== undefined) {
		return { unread: `${short.id} has no project number in digits` };
	}
	return { projects: read.value };
}

/** The programs a door judges, by the name a call runs them under. */
const DOOR_PROGRAMS = new Set(["gcloud", "gsutil", "bq", "kubectl"]);

/** How many words a call may hold and still be read. */
const MOST_WORDS = 512;

/** How many characters a call's words may hold together. */
const MOST_CHARACTERS = 32_768;

/**
 * How much reading a call's words may cost over all their readings
 * (`ReadBudget` in cloud-shell.ts): a few hundred times what a long
 * call costs. An `eval` or a shell's `-c` has the rest of its script
 * read again a level deeper, so words chosen to nest would keep a
 * judge busy for hours as the account that keeps the sign-in.
 */
const MOST_READING = 2_000_000;

/** A program's name as a door takes it: the letters of a path alone. */
const PLAIN_PROGRAM = /^[A-Za-z0-9_.+/-]+$/;

/** Why a call isn't run: what it does, or what kept it from judgement. */
export type DoorStop =
	| "sign-in"
	| "grave"
	| "list"
	| "program"
	| "words"
	| "unnamed";

/**
 * The door's answer: run, with what to record when the call changes
 * production; or don't, for what the call does (`refused`) or because
 * it couldn't be judged at all.
 */
export type DoorVerdict =
	| {
			readonly run: true;
			readonly recorded?: ProductionFindings;
			readonly call?: string;
	  }
	| {
			readonly run: false;
			readonly refused: boolean;
			readonly stop: DoorStop;
			readonly why: string;
			readonly projects?: readonly string[];
			/** The call by the reading that stopped it, for the record. */
			readonly call?: string;
	  };

/** A verdict that doesn't run, its line kept to one line. */
function stopped(
	stop: DoorStop,
	why: string,
	reading?: CloudReading,
	projects?: readonly string[],
): DoorVerdict {
	return {
		run: false,
		refused: stop === "sign-in" || stop === "grave",
		stop,
		// A word of the caller's may hold a line break, and this is one line.
		why: `Not run: ${why}`.replace(/\p{Cc}+/gu, " "),
		...(projects === undefined ? {} : { projects }),
		...(reading === undefined ? {} : { call: readingName(reading) }),
	};
}

/** How grave a verdict is, so the gravest of a call's readings answers. */
function weight(verdict: DoorVerdict): number {
	if (verdict.run) return verdict.recorded === undefined ? 0 : 1;
	return { unnamed: 2, words: 3, program: 3, list: 3, grave: 4, "sign-in": 5 }[
		verdict.stop
	];
}

/**
 * Whether a program run with `argv`, its own name first, may run,
 * judged against the list at `list` and where `ambient` says gcloud
 * and kubectl point.
 */
export function doorVerdict(
	argv: readonly string[],
	list: string,
	ambient: CloudAmbient,
): DoorVerdict {
	const listed = listedProjects(list);
	if ("unread" in listed) {
		return stopped(
			"list",
			`the production projects in ${list} can't be judged by (${listed.unread}), so no cloud call passes here.`,
		);
	}
	const program = programName(argv[0] ?? "");
	if (!DOOR_PROGRAMS.has(program)) {
		return stopped(
			"program",
			`${program || "a program with no name"} is none of the programs judged here (${[...DOOR_PROGRAMS].join(", ")}).`,
		);
	}
	if (!PLAIN_PROGRAM.test(argv[0] ?? "")) {
		return stopped(
			"program",
			"the program's name holds more than the letters of a path.",
		);
	}
	const unread = tooMuchToRead(argv);
	if (unread !== undefined) return stopped("words", unread);
	const read = cloudReadings(argv);
	if ("tooMany" in read) {
		return stopped(
			"words",
			`its flags read more than ${MOST_READINGS} ways, since the word after a flag may be the flag's value or the command's own. Write each flag's value as --flag=value.`,
		);
	}
	const judgement = {
		projects: listed.projects,
		ambient,
		budget: { left: MOST_READING },
	};
	let verdicts: DoorVerdict[];
	try {
		verdicts = read.readings.map((reading) =>
			readingVerdict(reading, judgement),
		);
	} catch (error) {
		if (!(error instanceof ReadBudgetSpent)) throw error;
		return stopped(
			"words",
			"its words hold more scripts within scripts than are read here.",
		);
	}
	const gravest = verdicts.reduce((worst, verdict) =>
		weight(verdict) > weight(worst) ? verdict : worst,
	);
	const agree = verdicts.every(
		(verdict) => weight(verdict) === weight(gravest),
	);
	return gravest.run || agree
		? gravest
		: {
				...gravest,
				why: `${gravest.why} That is one way its words read: where a word after a flag is the flag's value, write it as --flag=value.`,
			};
}

/** Why a call's words are more than a door reads, or nothing. */
function tooMuchToRead(argv: readonly string[]): string | undefined {
	const characters = argv.reduce((sum, word) => sum + word.length, 0);
	return argv.length > MOST_WORDS || characters > MOST_CHARACTERS
		? `its ${argv.length} words, ${characters} characters, are more than are read here (${MOST_WORDS} and ${MOST_CHARACTERS}).`
		: undefined;
}

/** The verdict for one reading of a call, with nothing left to choose. */
function readingVerdict(
	reading: CloudReading,
	judgement: {
		readonly projects: readonly ProductionProject[];
		readonly ambient: CloudAmbient;
		readonly budget: ReadBudget;
	},
): DoorVerdict {
	const words = reading.words;
	const handsOver = handsOverSignIn(words);
	if (handsOver !== undefined) {
		return stopped(
			"sign-in",
			`${handsOver}, and the sign-in is kept from the callers of this door.`,
			reading,
		);
	}
	const findings = judgeCloudArgv(words, judgement);
	if (findings !== null && findings.grave.length > 0) {
		return stopped(
			"grave",
			`this deletes, or changes access or keys, in production cloud project ${findings.projects.join(", ")} as the person's own account, and nobody can approve it here; the person runs it themselves. If you only need to look, use ${READ_EXAMPLE}.`,
			reading,
			findings.projects,
		);
	}
	const more = actsOnMoreThanItsWords(reading);
	if (more !== undefined) return stopped("words", `${more}.`, reading);
	// The program's own call is the first the guard finds in its words.
	const [own] = cloudCallReads(shellTextOf(words), judgement.budget);
	const flag = namingFlag(words[0] ?? "");
	if (own?.read !== true && namesTwice(words)) {
		return stopped(
			"words",
			`this isn't a read, and it says ${flag} more than once. The program takes the last, which may hold nothing, so say it once.`,
			reading,
		);
	}
	if (own?.read !== true && namesNothing(words)) {
		return stopped(
			"unnamed",
			`this isn't a read, and it doesn't say where it goes. Where the tools point here is shared by every caller and can move before the call runs, so a change is judged by what it names: add ${flag}=... to it.`,
			reading,
		);
	}
	return findings === null
		? { run: true }
		: { run: true, recorded: findings, call: readingName(reading) };
}

/** gcloud's commands that only tell of the tool itself. */
const GCLOUD_OF_ITSELF = /^(version|help|info|topic)$/;

/**
 * Whether a reading that isn't a read leaves where it goes unsaid: its
 * program has a flag that names it, and the flag isn't there, holds
 * nothing, or holds another flag. A call for the tool's own settings
 * (`gcloud config set project`, `kubectl config use-context`) or for
 * word of the tool itself names nothing because it goes nowhere.
 */
function namesNothing(reading: readonly string[]): boolean {
	if (namingFlag(reading[0] ?? "") === undefined) return false;
	if (namedTarget(reading) !== undefined) return false;
	const { program, path } = readingParts(reading);
	const [first] =
		program === "gcloud" ? path.filter((w) => !GCLOUD_TRACK.test(w)) : path;
	if (first === undefined) return false;
	if (first === "config" && program !== "bq") return false;
	return !(program === "gcloud" && GCLOUD_OF_ITSELF.test(first));
}

/** The line that says a production change ran and was recorded. */
export function recordedLine(
	findings: ProductionFindings,
	call: string,
): string {
	return `Recorded: a change in production cloud project ${findings.projects.join(", ")} (${call}).`;
}

/** How many words name what a call does, its program's among them. */
const NAMING_WORDS = 5;

/** A word that can be kept as a name: plain letters, nothing more. */
const NAME_WORD = /^[A-Za-z][A-Za-z0-9_-]*$/;

/** A program and the plain words of `words` up to the first that isn't. */
function named(program: string, words: readonly string[]): string {
	const kept = [programName(program)];
	for (const word of words.slice(0, NAMING_WORDS - 1)) {
		if (!NAME_WORD.test(word)) break;
		kept.push(word);
	}
	return kept.join(" ");
}

/**
 * A reading as the record keeps it: its program and the first words of
 * its command, flags set aside, so a flag put first hides nothing of
 * what was asked.
 */
function readingName(reading: CloudReading): string {
	return named(reading.words[0] ?? "", readingParts(reading.words).path);
}

/**
 * The record's line for a judged call, or nothing for one that runs
 * and changes nothing in production. A call is kept by the reading
 * that decided it, or by its leading words where none did. A call that
 * doesn't run is kept by why, so the person the record is for sees an
 * attempt on the sign-in, and a list that stopped every call, without
 * a caller choosing to say so. A change's line is written before the
 * program runs: it says the call was given leave, not that it ran.
 */
export function doorRecordLine(
	verdict: DoorVerdict,
	argv: readonly string[],
	at: Date,
	caller?: string,
): string | undefined {
	const who = caller === undefined ? {} : { caller };
	const call = verdict.call ?? named(argv[0] ?? "", argv.slice(1));
	if (!verdict.run) {
		return JSON.stringify({
			at: at.toISOString(),
			...who,
			[verdict.refused ? "refused" : "unjudged"]: verdict.stop,
			call,
			...(verdict.projects === undefined ? {} : { projects: verdict.projects }),
		});
	}
	if (verdict.recorded === undefined) return undefined;
	return JSON.stringify({
		at: at.toISOString(),
		...who,
		projects: verdict.recorded.projects,
		pointed: verdict.recorded.pointed,
		changes: [call],
	});
}

/** Whether lines can be added to the record at `path`. */
export function recordTakesLines(path: string): boolean {
	try {
		closeSync(openSync(path, "a"));
		return true;
	} catch {
		return false;
	}
}

/** How much of a record's end is read to find its last line. */
const LAST_LINE_WITHIN = 4096;

/**
 * Adds `line` to the record at `path`, and says whether the record
 * holds it. A call that couldn't be judged, the same way as the line
 * before it, isn't added again: a list left broken, or a script that
 * tries one call over and over, is one thing for the person to read,
 * and thousands of lines would bury the refusals beside it. A record
 * cut short mid-line, as a full disk leaves it, gets its line break
 * first, so the next line still reads.
 */
export function keepInRecord(path: string, line: string): boolean {
	try {
		const file = openSync(path, "a+");
		try {
			const size = fstatSync(file).size;
			const tail = Buffer.alloc(Math.min(size, LAST_LINE_WITHIN));
			readSync(file, tail, 0, tail.length, size - tail.length);
			const text = tail.toString("utf8");
			const whole = size === 0 || text.endsWith("\n");
			if (whole && repeats(text.trimEnd().split("\n").at(-1), line))
				return true;
			writeSync(file, `${whole ? "" : "\n"}${line}\n`);
		} finally {
			closeSync(file);
		}
		return true;
	} catch {
		return false;
	}
}

/** Whether `line` says of a call that couldn't be judged what `last` did. */
function repeats(last: string | undefined, line: string): boolean {
	const apart = (text: string | undefined): string | undefined => {
		try {
			const read: unknown = JSON.parse(text ?? "");
			if (!isRecord(read) || read.unjudged === undefined) return undefined;
			return JSON.stringify({ ...read, at: undefined });
		} catch {
			return undefined;
		}
	};
	const said = apart(line);
	return said !== undefined && said === apart(last);
}
