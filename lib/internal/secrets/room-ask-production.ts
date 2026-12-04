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
 * which is right for a mistake and too little for a stranger, so four
 * things the words alone show are still refused: a cloud tool named
 * where the guard reads no call of it (in capitals, before a suffix or
 * a version, behind a dash, or inside another program's text), a
 * production project named past quotes, backslashes or capitals, one
 * named plainly anywhere but among the words given to a cloud program
 * its command starts with, and a curl that takes its options from a
 * file. None reads
 * through what a shell would build as it runs: a call naming production
 * may hold the secret's own variable, which is what an ask is for, so a
 * `$` in one can't be refused, and `curl $M` is a read to the guard
 * whatever `$M` holds. Joel's line shows the whole command.
 */

import { readFileSync } from "node:fs";
import {
	type CloudJudgement,
	cloudCallsFound,
	cloudProgramsRun,
	judgeProductionCloud,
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

/** Where a word holds a name: the word, and the name's letters' places. */
interface Named {
	/** Which of the command's words holds it. */
	readonly word: number;
	/** Where in that word each of the name's characters stands. */
	readonly at: readonly number[];
}

/** Where a word names a cloud tool: the tool, and its letters' places. */
interface Naming extends Named {
	readonly tool: string;
}

/** A quote, backtick or backslash, which a shell reads past. */
const READ_PAST = /['"`\\]/;

/**
 * A word as read past quotes, backticks and backslashes and in lower
 * case, each character with where it stood. One character each, so a
 * place in the text read is a place here; what isn't plain ASCII is
 * part of no name, and reads as a space.
 */
function readPast(text: string): { char: string; from: number }[] {
	const read: { char: string; from: number }[] = [];
	for (const [from, char] of [...text].entries()) {
		if (READ_PAST.test(char)) continue;
		const plain = char.length === 1 && char < "\u0080";
		read.push({ char: plain ? char.toLowerCase() : " ", from });
	}
	return read;
}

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
		const read = readPast(text);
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
function without(argv: readonly string[], naming: Named): string[] {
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

/** Where a word names a production project, and whether as it is written. */
interface ProjectNaming extends Named {
	/**
	 * Whether the word spells the project's id or number as the list
	 * does, letter for letter and unbroken. One that doesn't is spelled
	 * past quotes, backslashes or capitals.
	 */
	readonly plain: boolean;
}

/**
 * Every naming of a production project in a command's words, read past
 * quotes, backticks and backslashes and in any case, as the guard
 * takes a project for named: nothing of a longer name.
 */
function projectNamings(
	argv: readonly string[],
	projects: readonly ProductionProject[],
): ProjectNaming[] {
	const names = projects
		.flatMap((project) =>
			project.number === undefined
				? [project.id]
				: [project.id, project.number],
		)
		.filter((name) => name !== "");
	const namings: ProjectNaming[] = [];
	const joins = (char: string | undefined): boolean =>
		char !== undefined && /[a-z0-9-]/.test(char);
	for (const [word, text] of argv.entries()) {
		const read = readPast(text);
		const plain = read.map((each) => each.char).join("");
		const written = [...text];
		for (const name of names) {
			const sought = name.toLowerCase();
			let start = plain.indexOf(sought);
			for (; start !== -1; start = plain.indexOf(sought, start + 1)) {
				if (joins(plain[start - 1]) || joins(plain[start + sought.length])) {
					continue;
				}
				const at = read
					.slice(start, start + sought.length)
					.map((each) => each.from);
				const first = at[0] ?? 0;
				namings.push({
					word,
					at,
					// Unbroken too, where it reads so: a name holds nothing read past.
					plain: written.slice(first, first + at.length).join("") === name,
				});
			}
		}
	}
	return namings;
}

/**
 * The words given to each cloud program its command starts with, named
 * bare: the calls a shell is sure to make as the guard read them. A
 * cloud program named later in a command is read by the guard as a
 * call too, so that what it would do is judged, but the command's
 * first word may hand it on as no more than a word, as
 * `python3 -c "..." curl` hands `curl` to the script; and one run by
 * a path is whatever file lies there.
 */
function wordsGiven(argv: readonly string[]): string {
	return JSON.stringify(
		cloudCallsFound(commandOf(argv))
			.filter((call) => call.starts && call.named === call.program)
			.map((call) => call.words),
	);
}

/**
 * Whether the words name a production project, as written, anywhere
 * but among the words given to a cloud program its command starts
 * with: in a program's text the guard doesn't know, in a command that
 * runs no cloud program at all, or before a cloud program's name. The
 * guard judges calls, so of such a naming it says nothing, and a
 * stranger's line naming production is not put to Joel on that
 * silence. Each naming is tried as a tool's is: written over, it
 * changes the words such a program is given, and changes nothing
 * where none is given it.
 *
 * Until 4 December the whole of a call's command was compared, and the
 * guard keeps a command's words whole for its first call, so a bare
 * cloud word after any program made that program's own text read as
 * the call's: `python3 -c "delete('prod-project')" curl` passed (the
 * round on #2730, A).
 */
function projectUnread(
	argv: readonly string[],
	namings: readonly ProjectNaming[],
): boolean {
	const given = wordsGiven(argv);
	return namings.some((naming) => wordsGiven(without(argv, naming)) === given);
}

/** A word of curl's that has it read its options from a file. */
const CURL_CONFIG = /^(-[A-Za-z0-9#:]*K|--config(=.*)?$)/;

/**
 * Whether a curl the guard reads takes its options from a file. The
 * guard reads a curl's method and address from its words, and a config
 * file can set both, so what such a call would do can't be read (the
 * round on #2730, F).
 */
function curlConfigured(argv: readonly string[]): boolean {
	return cloudCallsFound(commandOf(argv)).some(
		(call) =>
			call.program === "curl" &&
			call.words.some((word) => CURL_CONFIG.test(word)),
	);
}

/**
 * Why a command from another machine is refused unseen for what it may
 * do to a cloud's production, or nothing where it may be put to Joel.
 * The production-cloud guard judges the command as it would one run
 * here, and any change it finds to a production project refuses the
 * ask, grave or not. Four things it would let by are refused as well,
 * since the guard is silent on what it can't read: a cloud tool named
 * where it found no call of it, a production project named past
 * quotes, backslashes or capitals, wherever else it is named plainly
 * (the round on #2730, E), one named plainly anywhere but among the
 * words given to a cloud program its command starts with, and a curl
 * that takes its options from a file. A read, and a call that reaches
 * no production project, are let through.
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
	if (curlConfigured(argv)) {
		return "its command has curl take its options from a file, so what it would do can't be read";
	}
	const namings = projectNamings(argv, judged.projects);
	if (namings.some((naming) => !naming.plain)) {
		return "its command names a production project past quotes or capitals";
	}
	// A change the guard finds is said as one, wherever its project is named.
	const found = judgeProductionCloud(command, judged);
	if (found) return "its command would change a production project";
	if (namings.length > MOST_NAMINGS || projectUnread(argv, namings)) {
		return "its command names a production project outside any call that can be read";
	}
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
