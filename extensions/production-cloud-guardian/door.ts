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
 * It judges by a list it can read whole or not at all. A list that is
 * missing, half-saved, short an entry or empty refuses every call,
 * where the guard in a session judges by what is left: a session's
 * guard says what it dropped to a person, and a door has nobody to
 * tell.
 */

import { readFileSync } from "node:fs";
import { judgeCloudArgv } from "../../lib/core/internal/guardian/cloud-argv.ts";
import { handsOverSignIn } from "../../lib/core/internal/guardian/cloud-sign-in.ts";
import {
	type CloudAmbient,
	type ProductionFindings,
	type ProductionProject,
	READ_EXAMPLE,
} from "../../lib/core/internal/guardian/production-cloud-gate.ts";
import { isRecord } from "../../lib/internal/record.ts";
import { PRODUCTION_CLOUD_SLUG, parseProductionProjects } from "./config.ts";
import { changeName } from "./record.ts";

/** How the door is asked, said on `--help`. */
export const DOOR_HELP = `pi-cloud-judge: says whether a cloud program may run with the arguments it is about to get.

  node scripts/pi-cloud-judge.ts [--list FILE] [--record FILE] -- PROGRAM [ARGUMENT...]

  --list FILE    the settings file naming the production projects
                 (sections["production-cloud"].projects); the caller's own
                 pi settings when left out
  --record FILE  where a production change that runs is recorded, one JSON
                 line each, in a folder that is already there; the guard's
                 own record when left out

It exits 0 when the program may run, 1 when the call deletes, or changes
access or keys, in a production project, or would hand the sign-in itself
to its caller, and 2 when it can't judge: asked wrongly, or a list it
can't read whole. On anything but 0 don't run the
program. One line on stderr says why, or says what was recorded.

Run it in the environment the program will run in: where gcloud's active
configuration and kubectl's current context point is read from
CLOUDSDK_CONFIG, CLOUDSDK_CORE_PROJECT, CLOUDSDK_ACTIVE_CONFIG_NAME,
KUBECONFIG and the home folder, as the tools read them.
`;

/** What the door was asked: help, a wrong asking, or a call to judge. */
export type DoorAsked =
	| { readonly help: true }
	| { readonly wrong: string }
	| {
			readonly argv: readonly string[];
			readonly list?: string;
			readonly record?: string;
	  };

/** The options the door takes before `--`, each with a value. */
const OPTIONS = new Set(["--list", "--record"]);

/**
 * What `words` ask of the door. Only the words before the first `--`
 * are the door's own; every word after it is the program's, a `--help`
 * or a second `--` among them.
 */
export function doorAsked(words: readonly string[]): DoorAsked {
	const end = words.indexOf("--");
	const own = end < 0 ? words : words.slice(0, end);
	if (own.includes("--help") || own.includes("-h")) return { help: true };
	if (end < 0) {
		return { wrong: "the program and its arguments go after a `--`" };
	}
	const said = new Map<string, string>();
	for (let at = 0; at < own.length; at += 2) {
		const option = own[at] ?? "";
		const value = own[at + 1];
		if (!OPTIONS.has(option)) return { wrong: `${option} is no option of it` };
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
	return {
		argv,
		...(list === undefined ? {} : { list }),
		...(record === undefined ? {} : { record }),
	};
}

/** The projects a list names, or why it can't be judged by. */
export type ListedProjects =
	| { readonly projects: readonly ProductionProject[] }
	| { readonly unread: string };

/**
 * The production projects the settings file at `path` names, when it
 * reads whole: the file is there and is JSON, its section's list is a
 * list, every entry has its id and a number that reads as one, and at
 * least one project is named.
 */
export function listedProjects(path: string): ListedProjects {
	let text: string;
	try {
		text = readFileSync(path, "utf8");
	} catch {
		// Missing or unreadable: either way there is no list to judge by.
		return { unread: "it isn't there or can't be read" };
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
	return { projects: read.value };
}

/**
 * The door's answer: run, with what to record when the call changes
 * production; or don't, for what the call does (`refused`) or because
 * it couldn't be judged at all.
 */
export type DoorVerdict =
	| { readonly run: true; readonly recorded?: ProductionFindings }
	| { readonly run: false; readonly refused: boolean; readonly why: string };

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
		return {
			run: false,
			refused: false,
			why: `Not run: the production projects in ${list} can't be judged by (${listed.unread}), so no cloud call passes here.`,
		};
	}
	const handsOver = handsOverSignIn(argv);
	if (handsOver !== undefined) {
		return {
			run: false,
			refused: true,
			why: `Not run: ${handsOver}, and the sign-in is kept from the callers of this door. If the word is a flag's value, write it as --flag=value.`,
		};
	}
	const findings = judgeCloudArgv(argv, {
		projects: listed.projects,
		ambient,
	});
	if (findings === null) return { run: true };
	if (findings.grave.length === 0) return { run: true, recorded: findings };
	return {
		run: false,
		refused: true,
		why: `Not run: this deletes, or changes access or keys, in production cloud project ${findings.projects.join(", ")} as the person's own account, and nobody can approve it here; the person runs it themselves. If you only need to look, use ${READ_EXAMPLE}.`,
	};
}

/** The line that says a production change ran and was recorded. */
export function recordedLine(findings: ProductionFindings): string {
	const changes = findings.writes.map(changeName).filter((name) => name !== "");
	return `Recorded: a change in production cloud project ${findings.projects.join(", ")} (${changes.join("; ")}).`;
}
