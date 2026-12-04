/**
 * What the command of a secret ask from another machine may do to a
 * cloud's production, judged before the ask is put to Joel
 * (room-ask.ts).
 *
 * What a command does to production is the production-cloud guard's
 * to judge (`judgeProductionCloud`), as it judges a command on this
 * machine: a read, or a call that reaches no production project, is put
 * to Joel as any ask is. Until 3 December a list of words stood in for
 * the guard and refused every ask naming a cloud tool, reads and other
 * projects' work alike. The guard says nothing of what it can't read,
 * which is right for a mistake and too little for a stranger, so three
 * things the words alone show are still refused: a cloud tool named
 * where the guard reads no call of it (in capitals, before a suffix or
 * a version, behind a dash, or inside another program's text), a
 * production project named only past quotes, backslashes or capitals,
 * and one named plainly outside every call the guard reads. None reads
 * through what a shell would build as it runs: a call naming production
 * may hold the secret's own variable, which is what an ask is for, so a
 * `$` in one can't be refused, and `curl $M` is a read to the guard
 * whatever `$M` holds. Joel's line shows the whole command.
 */

import { readFileSync } from "node:fs";
import {
	type CloudJudgement,
	cloudCallsRead,
	cloudProgramsRun,
	judgeProductionCloud,
	namedProjects,
	type ProductionProject,
} from "../../core/internal/guardian/production-cloud-gate.ts";
import { isRecord } from "../record.ts";

/**
 * Tools that change a cloud or move images. An ask from another machine
 * may name one only where the guard reads a call of it, and so judges
 * what that call does. Four the guard doesn't know (`buildx`,
 * `docker-buildx`, `oras`, `regctl`) are never read as calls, so an
 * ask naming one is refused whatever it asks of it.
 */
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
	"cloud_sql_proxy",
	"pulumi",
	"docker",
	"podman",
	"nerdctl",
	"crane",
	"skopeo",
	"buildx",
	"docker-buildx",
	"buildah",
	"oras",
	"regctl",
]);

/**
 * The tools' names, a longer one before any it holds, so a word is
 * said to name the longer.
 */
const TOOLS_LONGEST_FIRST = [...CLOUD_TOOLS].sort(
	(one, other) => other.length - one.length,
);

/** The most namings of a cloud tool, or of a project, one command is tried for. */
const MOST_NAMINGS = 32;

/** A word a shell reads as it is written, with no quoting. */
const BARE_WORD = /^[A-Za-z0-9_@%+=:,./-]+$/;

/**
 * A word as a shell would read it past its quotes, backticks and
 * backslashes, lower-cased.
 */
function unquoted(word: string): string {
	return word.toLowerCase().replace(/['"`\\]/g, "");
}

/** Where a word names a cloud tool: the tool, and its letters' places. */
interface Naming {
	readonly tool: string;
	/** Which of the command's words holds it. */
	readonly word: number;
	/** Where in that word each of the name's characters stands. */
	readonly at: readonly number[];
}

/** A quote, backtick or backslash, which a shell reads past. */
const READ_PAST = /['"`\\]/;

/**
 * Every naming of a cloud tool in a command's words, read past quotes,
 * backticks and backslashes and in any case. A name stands wherever no
 * letter touches it: a digit, dash, underscore, dot or plus may, so
 * `kubectl-1.29`, `helm3` and `gcloud_real` each name their tool, as a
 * versioned or wrapped program is named. So a tool is found by its
 * name alone: at the end of a path, inside a shell line or another
 * program's text, behind an option's dashes, or before a suffix.
 */
function namingsIn(argv: readonly string[]): Naming[] {
	const namings: Naming[] = [];
	for (const [word, text] of argv.entries()) {
		// The word as read past quotes, each character with where it stood.
		const read: { char: string; from: number }[] = [];
		for (const [from, char] of [...text].entries()) {
			if (READ_PAST.test(char)) continue;
			// One character each, so a place in the text read is a place
			// here; what isn't plain ASCII is part of no tool's name.
			const plain = char.length === 1 && char < "\u0080";
			read.push({ char: plain ? char.toLowerCase() : " ", from });
		}
		const plain = read.map((each) => each.char).join("");
		const letter = (char: string | undefined): boolean =>
			char !== undefined && /[a-z]/.test(char);
		for (const tool of TOOLS_LONGEST_FIRST) {
			let start = plain.indexOf(tool);
			for (; start !== -1; start = plain.indexOf(tool, start + 1)) {
				if (letter(plain[start - 1]) || letter(plain[start + tool.length])) {
					continue;
				}
				namings.push({
					tool,
					word,
					at: read.slice(start, start + tool.length).map((each) => each.from),
				});
			}
		}
	}
	return namings;
}

/**
 * The command a shell would run as `argv`: each word as it is, or
 * inside single quotes where a shell would read it as anything else.
 * So the guard reads the words the daemon will run, and a word that is
 * a script for `sh -c` is still read as one.
 */
function commandOf(argv: readonly string[]): string {
	return argv
		.map((word) =>
			BARE_WORD.test(word) ? word : `'${word.replaceAll("'", "'\\''")}'`,
		)
		.join(" ");
}

/** The words with one naming's letters written over, all else as it was. */
function without(argv: readonly string[], naming: Naming): string[] {
	const over = new Set(naming.at);
	return argv.map((word, at) =>
		at === naming.word
			? [...word].map((char, place) => (over.has(place) ? "x" : char)).join("")
			: word,
	);
}

/** How many calls of `tool` the guard finds in the command of `argv`. */
function callsOf(tool: string, argv: readonly string[]): number {
	return cloudProgramsRun(commandOf(argv)).filter((run) => run === tool).length;
}

/**
 * A cloud tool the words name where the guard reads no call of it, so
 * nothing judges what it would do. Each naming is tried in turn: its
 * letters are written over, its quotes and the rest of the command left
 * as they were, and the guard is asked again. A naming the guard read
 * as a call leaves it one call fewer; one it didn't leaves it the same.
 * Counting calls against namings wouldn't do: the guard reads a script
 * piped into a shell twice, and the second reading would stand in for a
 * naming it never read. A command naming more than `MOST_NAMINGS` is
 * taken as unread rather than tried that many times.
 */
function toolUnread(argv: readonly string[]): string | undefined {
	const namings = namingsIn(argv);
	if (namings.length > MOST_NAMINGS) return namings[0]?.tool;
	const found = new Map<string, number>();
	for (const naming of namings) {
		const before = found.get(naming.tool) ?? callsOf(naming.tool, argv);
		found.set(naming.tool, before);
		if (callsOf(naming.tool, without(argv, naming)) >= before) {
			return naming.tool;
		}
	}
	return undefined;
}

/**
 * Whether the words name a production project that the command as
 * written doesn't: one spelled past quotes, backslashes or capitals,
 * which the guard's own reading of the command misses.
 */
function projectDisguised(
	argv: readonly string[],
	command: string,
	projects: readonly ProductionProject[],
): boolean {
	const plain = namedProjects(command, projects);
	const words = argv.map(unquoted).join(" ");
	return projects.some(
		(project) =>
			!plain.includes(project.id) &&
			namedProjects(words, [
				project.number === undefined
					? { id: project.id.toLowerCase() }
					: { id: project.id.toLowerCase(), number: project.number },
			]).length > 0,
	);
}

/** A word of `argv` with `length` characters from `from` written over. */
function over(
	argv: readonly string[],
	word: number,
	from: number,
	length: number,
): string[] {
	return argv.map((text, at) =>
		at === word
			? text.slice(0, from) + "x".repeat(length) + text.slice(from + length)
			: text,
	);
}

/**
 * Whether the words name a production project, as written, outside
 * every call the guard reads: in a program's text it doesn't know, or
 * in a command that runs no cloud program at all. The guard judges
 * calls, so of such a naming it says nothing, and a stranger's line
 * naming production is not put to Joel on that silence. Each naming is
 * tried as a tool's is: written over, it changes the words of a call
 * the guard read it in, and changes nothing where the guard read none.
 * More than `MOST_NAMINGS` are taken as unread.
 */
function projectUnread(
	argv: readonly string[],
	projects: readonly ProductionProject[],
): boolean {
	const names = projects.flatMap((project) =>
		project.number === undefined ? [project.id] : [project.id, project.number],
	);
	const namings: { word: number; from: number; length: number }[] = [];
	for (const name of names) {
		if (name === "") continue;
		const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
		// As the guard takes a project for named: nothing of a longer name.
		const alone = new RegExp(
			`(?<![A-Za-z0-9-])${escaped}(?![A-Za-z0-9-])`,
			"g",
		);
		for (const [word, text] of argv.entries()) {
			for (const found of text.matchAll(alone)) {
				namings.push({ word, from: found.index, length: name.length });
			}
		}
	}
	if (namings.length > MOST_NAMINGS) return true;
	const read = JSON.stringify(cloudCallsRead(commandOf(argv)));
	return namings.some(
		(naming) =>
			JSON.stringify(
				cloudCallsRead(
					commandOf(over(argv, naming.word, naming.from, naming.length)),
				),
			) === read,
	);
}

/**
 * Why a command from another machine is refused unseen for what it may
 * do to a cloud's production, or nothing where it may be put to Joel.
 * The production-cloud guard judges the command as it would one run
 * here, and any change it finds to a production project refuses the
 * ask, grave or not. Three things it would let by are refused as well,
 * since the guard is silent on what it can't read: a cloud tool named
 * where it found no call of it, a production project named only past
 * quotes, backslashes or capitals, and one named plainly outside every
 * call it read. A read, and a call that reaches no production project,
 * are let through.
 */
export function reachesProduction(
	argv: readonly string[],
	judged: CloudJudgement,
): string | undefined {
	const command = commandOf(argv);
	const tool = toolUnread(argv);
	if (tool) {
		return `its command names ${tool} where what it would do can't be read`;
	}
	if (projectDisguised(argv, command, judged.projects)) {
		return "its command names a production project past quotes or capitals";
	}
	if (projectUnread(argv, judged.projects)) {
		return "its command names a production project outside any call that can be read";
	}
	const found = judgeProductionCloud(command, judged);
	if (found) return "its command would change a production project";
	return undefined;
}

/**
 * The production projects the person's settings list, in the section
 * the production-cloud guard reads
 * (`sections["production-cloud"].projects`), or nothing when they can't
 * be read as that, which refuses every ask rather than judging by no
 * list: a file that is missing, half-saved or not a record, one with no
 * such section, and a project with no id or with a number that is
 * neither digits nor a number. Only a section whose list is there and
 * empty lists none. The guard itself drops a bad entry and judges by
 * the rest; an ask from another machine is held to the whole list.
 */
export function productionProjects(
	path: string,
): readonly ProductionProject[] | undefined {
	let parsed: unknown;
	try {
		parsed = JSON.parse(readFileSync(path, "utf8"));
	} catch {
		// Missing, unreadable, half-saved or not JSON: no list to judge by.
		return undefined;
	}
	const sections = isRecord(parsed) ? parsed.sections : undefined;
	const section = isRecord(sections) ? sections["production-cloud"] : undefined;
	if (!isRecord(section) || !Array.isArray(section.projects)) return undefined;
	const projects: ProductionProject[] = [];
	for (const project of section.projects) {
		if (!isRecord(project) || typeof project.id !== "string") return undefined;
		const number = project.number;
		if (number === undefined) {
			projects.push({ id: project.id });
			continue;
		}
		if (typeof number !== "string" && typeof number !== "number") {
			return undefined;
		}
		projects.push({ id: project.id, number: String(number) });
	}
	return projects;
}
