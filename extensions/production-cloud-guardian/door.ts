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
 * person to ask. A call that would replace the kept sign-in, send it
 * elsewhere or start a program as its keeper is refused before any of
 * that, whatever project it names; one that prints a token to its
 * caller runs and is recorded, since curl, docker and kubectl's plugin
 * get theirs that way (cloud-sign-in.ts).
 *
 * A session's guard stops mistakes and asks a person when unsure. A
 * door's caller chooses its words and nobody is there to ask, so it
 * runs only what it can judge:
 *
 * - by a list it can read whole: one that is missing, half-saved,
 *   short an entry or a project's number, or empty refuses every call;
 * - one of the programs it knows, by words short enough to read; a
 *   script within its words is read eight scripts deep and no deeper;
 * - read every way its flags allow (cloud-readings.ts), answering for
 *   the gravest;
 * - with nothing among its flags that has the program act on more than
 *   its words;
 * - and, for a change, by the project or context it names, once: one
 *   that says it twice isn't run. One that leaves it unsaid is judged
 *   by where the tools point as it is asked, as a session's guard
 *   judges it, since the scripts a machine already runs leave it
 *   unsaid. Where they point is shared by every caller of the door and
 *   can move between the judging and the run; that is a limit.
 *
 * What it calls a read, a change and a grave change are the guard's
 * lists of words, and what hands the sign-in over is a list too
 * (cloud-sign-in.ts). A list holds what it names: a caller who means to
 * get round one can, and what closes that is a door that makes each
 * request itself and never runs the program with the sign-in.
 */

import { closeSync, fstatSync, openSync, readSync, writeSync } from "node:fs";
import {
	judgeCloudArgv,
	shellTextOf,
} from "../../lib/core/internal/guardian/cloud-argv.ts";
import {
	cutShort,
	tallied,
} from "../../lib/core/internal/guardian/cloud-read-budget.ts";
import {
	actsOnMoreThanItsWords,
	type CloudReading,
	cloudReadings,
	MOST_READINGS,
	namesTwice,
	namingFlag,
	readingParts,
} from "../../lib/core/internal/guardian/cloud-readings.ts";
import {
	programName,
	type ReadBudget,
	ReadBudgetSpent,
} from "../../lib/core/internal/guardian/cloud-shell.ts";
import {
	handsOverSignIn,
	printsSignIn,
} from "../../lib/core/internal/guardian/cloud-sign-in.ts";
import {
	type CloudAmbient,
	cloudCallReads,
	mostCloudChanges,
	type ProductionFindings,
	type ProductionProject,
	READ_EXAMPLE,
} from "../../lib/core/internal/guardian/production-cloud-gate.ts";
import { isRecord } from "../../lib/internal/record.ts";
import { PRODUCTION_CLOUD_SLUG, parseProductionProjects } from "./config.ts";
import {
	jsonFile,
	type Laid,
	laidFor,
	type Yes,
	yesTo,
} from "./door-granted.ts";

/** How the door is asked, said on `--help`. */
export const DOOR_HELP = `pi-cloud-judge: says whether a cloud program may run with the arguments it is about to get.

  node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/pi-cloud-judge.ts \\
    --list FILE --record FILE [--granted FILE] [--caller NAME] \\
    -- PROGRAM [ARGUMENT...]

  --list FILE    the settings file naming the production projects, each by
                 id and number (sections["production-cloud"].projects)
  --record FILE  where each call that changes production, prints a
                 token of the sign-in's, is refused or can't be judged is
                 recorded, one JSON line each, in a folder that is
                 already there; a call that can't be judged the same way
                 twice running is kept once
  --granted FILE the calls the person said yes to ahead, as
                 {"granted": [{"program", "words", "project", "said",
                 "until", "why"}]}: a delete, or a change to access or
                 keys, whose words are a grant's, word for word, and say
                 the grant's project in --project=, --project_id= or
                 --context=, and hold no second change, runs from when
                 the yes was said, seven days ahead at most, until it
                 ends, seven days on at most, and is recorded with its
                 reason; the yes said last by now answers; a zone,
                 region or cluster the words leave out is filled in
                 by the tools' settings at the run
  --caller NAME  who asked, kept in the record's line

PROGRAM is gcloud, gsutil, bq or kubectl, by that name or a path ending in
it, or docker-credential-gcloud, read as the gcloud auth docker-helper it
runs. It exits 0 when the program may run, 1 when the call deletes, or
changes access or keys, in a production project, or would replace the
sign-in, send it elsewhere or start a program as its keeper, and 2 when it
can't judge: asked wrongly, a list it can't read whole, a record it can't
write, a program it doesn't know, words it can't read one way, or a change
that names its project or context twice. A change that names neither is
judged by where the tools point as it is asked. Run the program only on 0,
and give the judge a time to answer in. One line on stderr says why not,
or that a production change was recorded.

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
			readonly granted?: string;
			readonly caller?: string;
	  };

/** The options the door takes before `--`, each with a value. */
const OPTIONS = new Set(["--list", "--record", "--granted", "--caller"]);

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
	const granted = said.get("--granted");
	const caller = said.get("--caller");
	if (list === undefined) return { wrong: "--list is needed" };
	if (record === undefined) return { wrong: "--record is needed" };
	if (caller !== undefined && !CALLER_NAME.test(caller)) {
		return { wrong: "--caller takes one plain word" };
	}
	return {
		argv,
		list,
		record,
		...(granted === undefined ? {} : { granted }),
		...(caller === undefined ? {} : { caller }),
	};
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
	const file = jsonFile(path);
	if ("unread" in file) return file;
	const sections = isRecord(file.parsed) ? file.parsed.sections : undefined;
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

/**
 * docker's credential helper for the cloud's registries, which is one
 * line that runs `gcloud auth docker-helper` with its own words, and
 * is judged as that.
 */
const DOCKER_HELPER = "docker-credential-gcloud";

/** How many words a call may hold and still be read. */
const MOST_WORDS = 512;

/** How many characters a call's words may hold together. */
const MOST_CHARACTERS = 32_768;

/**
 * How much reading a call's words may cost over all their readings
 * (`ReadBudget` in cloud-shell.ts): what a call of some thousands of
 * characters costs read the hundred ways a few `--flag value` pairs
 * give it. An `eval` or a shell's `-c` has the rest of its script
 * read again a level deeper, and each cloud program's name among a
 * command's words is a call of its own, so words chosen to nest or to
 * repeat would keep a judge busy for hours as the account that keeps
 * the sign-in.
 */
const MOST_READING = 6_000_000;

/** What a refusal says of words that cost more than that to read. */
const COSTS_MORE =
	"its words cost more to read, every way its flags read, than is read here. Write each flag's value as --flag=value; scripts within scripts, and cloud programs named over and over, cost the most.";

/**
 * What a refusal says of words read whole as they stand, with a
 * reading beside that left out for its cost: no way of writing a
 * flag mends that, so it names what does.
 */
const LEFT_OUT =
	"a script in its words costs more to read every way than is read here, so a part of it was left unread: what a brace, a here-document or a quoted stretch in it may run. Shorten the script, or name fewer cloud programs in it.";

/**
 * The flags a program looks for among its words before it reads them
 * as flags and values, each naming a file of more words: one that
 * stands where a flag's value would is still found by the program,
 * and reads here as that value. What main never stopped so is left
 * to the reading (`actsOnMoreThanItsWords`), where a grave call
 * stays grave: gcloud's own past a `--`, and a word that holds
 * kubectl's in its middle.
 */
const READ_FIRST: Readonly<Record<string, RegExp>> = {
	gcloud: /^--flags-file(=|$)/,
	kubectl: /^--kuberc(=|$)/,
	bq: /^--?(flagfile|bigqueryrc)(=|$)/,
};

/** A program's name as a door takes it: the letters of a path alone. */
const PLAIN_PROGRAM = /^[A-Za-z0-9_.+/-]+$/;

/** Why a call isn't run: what it does, or what kept it from judgement. */
export type DoorStop = "sign-in" | "grave" | "list" | "program" | "words";

/**
 * The door's answer: run, with what to record when the call changes
 * production or prints a token of the sign-in's to its caller; or
 * don't, for what the call does (`refused`) or because it couldn't be
 * judged at all.
 */
export type DoorVerdict =
	| {
			readonly run: true;
			readonly recorded?: ProductionFindings;
			/** The call prints a token of the sign-in's to its caller. */
			readonly handed?: true;
			readonly call?: string;
			/** Why the person said yes ahead to this grave call. */
			readonly granted?: string;
	  }
	| {
			readonly run: false;
			readonly refused: boolean;
			readonly stop: DoorStop;
			readonly why: string;
			readonly projects?: readonly string[];
			/** The call by the reading that stopped it, for the record. */
			readonly call?: string;
			/** Why a yes laid for a grave call's words wasn't taken. */
			readonly ungranted?: string;
	  };

/** A verdict that doesn't run, its line kept to one line. */
function stopped(
	stop: DoorStop,
	why: string,
	reading?: CloudReading,
	projects?: readonly string[],
	ungranted?: string,
): DoorVerdict {
	return {
		run: false,
		refused: stop === "sign-in" || stop === "grave",
		stop,
		// A word of the caller's may hold a line break, and this is one line.
		why: `Not run: ${why}`.replace(/\p{Cc}+/gu, " "),
		...(projects === undefined ? {} : { projects }),
		...(reading === undefined ? {} : { call: readingName(reading) }),
		...(ungranted === undefined ? {} : { ungranted }),
	};
}

/** How grave a verdict is, so the gravest of a call's readings answers. */
function weight(verdict: DoorVerdict): number {
	if (verdict.run) {
		// A token printed outweighs a change: another reading of the same
		// words may show one, and the record is read for the token.
		if (verdict.handed === true) return 2;
		return verdict.recorded === undefined ? 0 : 1;
	}
	return { words: 3, program: 3, list: 3, grave: 4, "sign-in": 5 }[
		verdict.stop
	];
}

/**
 * Whether a program run with `argv`, its own name first, may run,
 * judged against the list at `list` and where `ambient` says gcloud
 * and kubectl point. A grave call runs only by a grant in the list
 * `yes` names, taken as it stands at `yes.now` (door-granted.ts).
 */
export function doorVerdict(
	argv: readonly string[],
	list: string,
	ambient: CloudAmbient,
	yes?: { readonly granted: string; readonly now: Date },
): DoorVerdict {
	const listed = listedProjects(list);
	if ("unread" in listed) {
		return stopped(
			"list",
			`the production projects in ${list} can't be judged by (${listed.unread}), so no cloud call passes here.`,
		);
	}
	const asked = programName(argv[0] ?? "");
	const words =
		asked === DOCKER_HELPER
			? ["gcloud", "auth", "docker-helper", ...argv.slice(1)]
			: argv;
	const program = programName(words[0] ?? "");
	if (!DOOR_PROGRAMS.has(program)) {
		return stopped(
			"program",
			`${NAME_WORD.test(program) ? program : "a program with no plain name"} is none of the programs judged here (${[...DOOR_PROGRAMS].join(", ")}).`,
		);
	}
	if (!PLAIN_PROGRAM.test(argv[0] ?? "")) {
		return stopped(
			"program",
			"the program's name holds more than the letters of a path.",
		);
	}
	const unread = tooMuchToRead(words);
	if (unread !== undefined) return stopped("words", unread);
	const end = words.indexOf("--");
	const first = words
		.slice(1, end < 0 ? undefined : end)
		.find((word) => READ_FIRST[program]?.test(word));
	if (first !== undefined) {
		return stopped(
			"words",
			`${program} reads more words from the file \`${first.split("=")[0]}\` names, wherever it stands among them, and they aren't seen here.`,
		);
	}
	const read = cloudReadings(words);
	if ("tooMany" in read) {
		return stopped(
			"words",
			`its flags read more than ${MOST_READINGS} ways, since the word after a flag may be the flag's value or the command's own. Write each flag's value as --flag=value.`,
		);
	}
	const judgement = {
		projects: listed.projects,
		ambient,
		said: words,
		budget: { left: MOST_READING },
		grants: yes !== undefined,
		laid:
			yes === undefined
				? undefined
				: laidFor(argv, asked, read.readings.length, yes.granted, yes.now),
	};
	const verdicts: DoorVerdict[] = [];
	const heavier = (worst: DoorVerdict, verdict: DoorVerdict) =>
		weight(verdict) > weight(worst) ? verdict : worst;
	let spent: string | undefined;
	try {
		// Every pass over the words is heard by the one tally, the one
		// that only asks what the program's own call is too.
		const { ranOut } = tallied(() => {
			for (const reading of read.readings) {
				verdicts.push(readingVerdict(reading, judgement));
			}
		});
		// A reading as bash cut short left words nobody read, and so
		// did one left out where its sum ran out: either may hold the
		// very call a yes would be asked for.
		if (cutShort(judgement.budget) > 0) spent = COSTS_MORE;
		else if (ranOut > 0) spent = LEFT_OUT;
	} catch (error) {
		if (!(error instanceof ReadBudgetSpent)) throw error;
		spent = COSTS_MORE;
	}
	if (spent !== undefined) {
		// A refusal already found stands: the call isn't run either way,
		// and the record keeps the graver word for it.
		const refusals = verdicts.filter((found) => !found.run && found.refused);
		const [refusal, ...others] = refusals;
		if (refusal !== undefined) return others.reduce(heavier, refusal);
		return stopped("words", spent);
	}
	const gravest = verdicts.reduce(heavier);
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
		readonly said: readonly string[];
		readonly budget: ReadBudget;
		readonly laid: Laid | undefined;
		/** Whether this door takes grants at all. */
		readonly grants: boolean;
	},
): DoorVerdict {
	const words = reading.words;
	const handsOver = handsOverSignIn(words);
	if (handsOver !== undefined) {
		return stopped(
			"sign-in",
			`${handsOver}, and every caller of this door shares the one sign-in.`,
			reading,
		);
	}
	const findings = judgeCloudArgv(words, judgement);
	const more = actsOnMoreThanItsWords(reading, judgement.said);
	let granted: string | undefined;
	if (findings !== null && findings.grave.length > 0) {
		// A call that prints a token is kept in the record as that, and
		// a grant would have it kept as a change.
		const answer = yesTo(
			printsSignIn(words) ? undefined : judgement.laid,
			words,
			{
				projects: findings.projects,
				pointed: findings.pointed,
				changes: () => mostCloudChanges(shellTextOf(words), judgement.budget),
			},
		);
		// A yes covers what the words say. Taken for a call a flag has
		// act on more, it was lost as words nobody judged: a lighter
		// refusal than the same call's with no yes laid.
		const yes: Yes =
			"why" in answer && more !== undefined
				? {
						notes: [
							`A yes is laid for these words, but ${more}, and no yes is taken for such a call: lay one for the call once it is written otherwise.`,
						],
					}
				: answer;
		if ("notes" in yes) {
			// A grant is named as the way past only where one can be: at a
			// door that takes them, for a call one is taken for.
			const takesOne =
				judgement.grants && !printsSignIn(words) && more === undefined;
			const wayPast = takesOne
				? "The way past is a grant: the person's yes for these exact words, laid beside the door's list by whoever keeps the door."
				: "No grant is taken for this call at this door.";
			return stopped(
				"grave",
				[
					`this deletes, or changes access or keys, in production cloud project ${findings.projects.join(", ")} as the person's own account, and nobody can approve it here, so that nothing there is deleted, and no access or key changed, under their sign-in without their yes. ${wayPast} If you only need to look, use ${READ_EXAMPLE}.`,
					...yes.notes,
				].join(" "),
				reading,
				findings.projects,
				yes.notes.length === 0 ? undefined : yes.notes.join(" "),
			);
		}
		granted = yes.why;
	}
	if (more !== undefined) return stopped("words", `${more}.`, reading);
	if (printsSignIn(words)) {
		return { run: true, handed: true, call: readingName(reading) };
	}
	// The program's own call is the first the guard finds in its
	// words. With a yes they aren't read for it: a yes is taken only
	// where the flag is said once, and a sum that ended on that read
	// lost the yes as words nobody judged.
	const [own] =
		granted === undefined
			? cloudCallReads(shellTextOf(words), judgement.budget)
			: [];
	if (own?.read !== true && namesTwice(words)) {
		return stopped(
			"words",
			`this isn't a read, and it says ${namingFlag(words[0] ?? "")} more than once. The program takes the last, which may hold nothing, so say it once.`,
			reading,
		);
	}
	return findings === null
		? { run: true }
		: {
				run: true,
				recorded: findings,
				call: readingName(reading),
				...(granted === undefined ? {} : { granted }),
			};
}

/** The line that says a production change ran and was recorded. */
export function recordedLine(
	findings: ProductionFindings,
	call: string,
	granted?: string,
): string {
	return `Recorded: a change in production cloud project ${findings.projects.join(", ")} (${call})${granted === undefined ? "" : `, granted ahead: ${granted}`}.`;
}

/** How many words name what a call does, its program's among them. */
const NAMING_WORDS = 5;

/** A word that can be kept as a name: plain letters, nothing more. */
const NAME_WORD = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;

/** A program and the plain words of `words` up to the first that isn't. */
function named(program: string, words: readonly string[]): string {
	const name = programName(program);
	const kept = [NAME_WORD.test(name) ? name : "unnamed"];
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
 * and neither changes production nor prints a token. A call is kept
 * by the reading that decided it, or by its leading words where none
 * did. A call that doesn't run is kept by why, so the person the
 * record is for sees an attempt on the sign-in, and a list that
 * stopped every call, without a caller choosing to say so; a yes laid
 * for a grave call's words and not taken is kept with why, so a grant
 * that never works is found by who laid it. A token
 * printed is kept by who asked for it. A line for a call that runs is
 * written before the program does: it says the call was given leave,
 * not that it ran.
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
			...(verdict.ungranted === undefined
				? {}
				: { ungranted: verdict.ungranted }),
		});
	}
	if (verdict.handed === true) {
		return JSON.stringify({
			at: at.toISOString(),
			...who,
			handed: "token",
			call,
		});
	}
	if (verdict.recorded === undefined) return undefined;
	return JSON.stringify({
		at: at.toISOString(),
		...who,
		projects: verdict.recorded.projects,
		pointed: verdict.recorded.pointed,
		changes: [call],
		...(verdict.granted === undefined ? {} : { granted: verdict.granted }),
	});
}

/**
 * The record's line for a judge that broke before it answered: who
 * asked, and the error's name alone, since its words may hold the
 * call's.
 */
export function doorFailureLine(
	error: unknown,
	at: Date,
	caller?: string,
): string {
	return JSON.stringify({
		at: at.toISOString(),
		...(caller === undefined ? {} : { caller }),
		unjudged: "failed",
		error: error instanceof Error ? error.name : typeof error,
	});
}

/**
 * Why no line can be added to the record at `path`, as the system's
 * code for it, or nothing where one can.
 */
export function recordRefuses(path: string): string | undefined {
	try {
		// Opened as a line is added, which reads the record's end first.
		closeSync(openSync(path, "a+"));
		return undefined;
	} catch (error) {
		const code = isRecord(error) ? error.code : undefined;
		return typeof code === "string" ? code : "unknown";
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
			// A disk that fills mid-line takes part of it and says so only
			// by its count.
			const added = `${whole ? "" : "\n"}${line}\n`;
			return writeSync(file, added) === Buffer.byteLength(added);
		} finally {
			closeSync(file);
		}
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
