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
 * which is right for a mistake and too little for a stranger, so five
 * things the words alone show are still refused: a cloud tool named
 * where the guard reads no call of it (in capitals, before a suffix or
 * a version, behind a dash, or inside another program's text), a tool
 * or a production project named by what a word would be made into (a
 * list in braces, a range, a pattern: room-ask-built.ts), a
 * production project named past quotes, backslashes or capitals, one
 * named plainly anywhere but among the words given to a cloud program
 * its command starts with, and a program that fetches (curl, wget, xh
 * or httpie) told what to do where the guard doesn't read it: by a
 * file, a variable or an option's name cut short.
 *
 * Until 4 December each of those was sought as the command wrote it,
 * and none read through what a shell would build as it runs, so each
 * round of review found a name spelled another way. Now no word of an
 * ask holds more for a shell to fill in than the secret's own
 * variable, a shell is only the command itself handed one plain
 * command, and a cloud program the guard reads a call of must be the
 * command's one call (room-ask-plain.ts): then what the guard read is
 * what runs, with nothing before it to set a home, a path or a
 * variable for it. An option of a program that takes a verb must hold
 * its own value, be one the guard knows to take none, or end the
 * call, since the guard takes the word after an option for its value
 * and the program may take another.
 * What stays unread is another program's own text and what a file
 * holds: Joel's line shows the whole command.
 */

import { readFileSync } from "node:fs";
import {
	type CloudCallFound,
	type CloudJudgement,
	cloudCallReads,
	cloudCallsFound,
	cloudProgramsRun,
	judgeProductionCloud,
	type ProductionProject,
	takesNoValue,
} from "../../core/internal/guardian/production-cloud-gate.ts";
import { isRecord } from "../record.ts";
import { madeFrom, patternOf } from "./room-ask-built.ts";
import { namedAbove } from "./room-ask-gcloud.ts";
import { ABOVE } from "./room-ask-held.ts";
import { said } from "./room-ask-options.ts";
import {
	isReadPast,
	oneCall,
	shellUnread,
	standsAlone,
} from "./room-ask-plain.ts";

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

/**
 * A word as read past quotes, backticks and backslashes and in lower
 * case, each character with where it stood. One character each, so a
 * place in the text read is a place here; what isn't plain ASCII is
 * part of no name, and reads as a space. A line's end after a
 * backslash is read past with it, as a shell joins the two lines:
 * until 4 December it stayed, so a name broken across lines in a
 * script for `sh -c` was found by nothing (the round on #2736, C).
 */
function readPast(text: string): { char: string; from: number }[] {
	const read: { char: string; from: number }[] = [];
	const chars = [...text];
	for (const [from, char] of chars.entries()) {
		if (isReadPast(chars, from)) continue;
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

/** The tools that run images, which the guard reads as one kind. */
const IMAGE_TOOLS: ReadonlySet<string> = new Set([
	"docker",
	"podman",
	"nerdctl",
	"buildah",
]);

/**
 * What an image tool does with a registry and nothing else, said as
 * its first word: the rest of its words are then its own to read.
 */
const REGISTRY_VERBS: ReadonlySet<string> = new Set([
	"pull",
	"push",
	"tag",
	"images",
	"manifest",
	"inspect",
	"login",
	"logout",
	"search",
]);

/** The same, said after `image`: `docker image inspect`. */
const IMAGE_VERBS: ReadonlySet<string> = new Set([
	"pull",
	"push",
	"tag",
	"inspect",
	"ls",
	"list",
	"history",
]);

/** An option that holds its own value, so the word after it is no value of its. */
const HOLDS_ITS_VALUE = /^--[a-z][a-z0-9-]*=/;

/**
 * Whether a call's words are its program's own to read. An image
 * tool's are only where its verb is a registry's: after `run`,
 * `exec` or `build` the words are a program's the image holds, and
 * the guard takes any image tool's call but a push for a read, so a
 * project named among them was read by nothing (the round on #2736,
 * A). The verb is the tool's first word past options that hold their
 * own value, or the word after `image`. Until 4 December it was the
 * first word alone, so `docker image inspect` and `docker
 * --context=x pull` of a production registry were refused unseen (the
 * round on #2738, D). An option written apart from its value still is:
 * which of a tool's options take a word is the tool's to say, and
 * `docker -D run pull x` runs the image `pull`.
 *
 * helm's are not its own where it is given a post-renderer, a program
 * it runs with words of the command's choosing, whatever its verb
 * (the same round, B).
 */
function readsItsWords(call: CloudCallFound): boolean {
	if (call.program === "helm") {
		return !call.words.some((word) => word.startsWith("--post-renderer"));
	}
	if (!IMAGE_TOOLS.has(call.program)) return true;
	const from = call.words.findIndex((word) => !HOLDS_ITS_VALUE.test(word));
	const [verb = "", next = ""] = from < 0 ? [] : call.words.slice(from);
	return verb === "image" ? IMAGE_VERBS.has(next) : REGISTRY_VERBS.has(verb);
}

/**
 * The words given to each cloud program its command starts with, named
 * bare, that are the program's own to read: the calls a shell is sure
 * to make as the guard read them. A cloud program named later in a
 * command is read by the guard as a call too, so that what it would do
 * is judged, but the command's first word may hand it on as no more
 * than a word, as `python3 -c "..." curl` hands `curl` to the
 * script; and one run by a path is whatever file lies there.
 */
function wordsGiven(argv: readonly string[]): string {
	return JSON.stringify(
		cloudCallsFound(commandOf(argv))
			.filter(
				(call) =>
					call.starts && call.named === call.program && readsItsWords(call),
			)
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

/** How a program that fetches is told what to do where the guard doesn't read. */
interface Fetches {
	/** A short option that names a file of its options, in a cluster. */
	readonly file?: RegExp;
	/** Long options that name such a file. */
	readonly files: readonly string[];
	/** Long options that make its words from variables, or run a setting. */
	readonly made: RegExp;
	/** A short option that does, in a cluster. */
	readonly makes?: RegExp;
	/** Long options that name a program for it to run. */
	readonly runs?: readonly string[];
	/** What a file of its options is named, beyond those any of them reads. */
	readonly named?: readonly string[];
	/**
	 * The long options the guard reads by name, and those above: one of
	 * these cut short is still the option to the program, and nothing to
	 * the guard.
	 */
	readonly whole: readonly string[];
}

/** xh and httpie, which read one file of settings. */
const HTTPIE: Fetches = {
	files: [],
	made: /^$/,
	named: ["config.json"],
	whole: ["raw"],
};

/**
 * The programs the guard reads a method and an address from by their
 * words. curl's short options before `K` in a cluster take no value;
 * wget's that take one end the cluster, so its `e` is looked for only
 * before them. Until 4 December only curl and wget were here (the
 * round on #2738, C).
 */
const FETCHES: Readonly<Record<string, Fetches>> = {
	curl: {
		file: /^-[A-Za-z0-9#:]*K/,
		files: ["config"],
		made: /^(variable$|expand-)/,
		whole: [
			"config",
			"variable",
			"request",
			"data",
			"json",
			"form",
			"upload-file",
			"get",
		],
	},
	wget: {
		files: ["config"],
		made: /^execute$/,
		makes: /^-[^-aABDIilOoPQRTtUwXe]*e/,
		runs: ["use-askpass"],
		whole: [
			"config",
			"execute",
			"use-askpass",
			"method",
			"post-data",
			"post-file",
			"body-data",
			"body-file",
		],
	},
	xh: HTTPIE,
	http: HTTPIE,
	https: HTTPIE,
};

/**
 * The files those programs take their options from, whichever of them
 * a call is of: one may write the file another reads (the round on
 * #2743, I). httpie's and xh's are named by their folders, since a
 * folder and a file's name may be told in two words (`wget -P`,
 * `curl --output-dir`) (the round on #2748, D).
 */
const SETTINGS_FILES: readonly string[] = [
	"curlrc",
	"wgetrc",
	"wget2rc",
	"httpie",
	"config/xh",
];

/**
 * Why what a program that fetches would do can't be read from its
 * words, or nothing where it can. The guard reads a method and an
 * address from the words, so it reads nothing of one that takes its
 * options from a file (the round on #2730, F): by `-K` or `--config`,
 * or from a file its command names as the program does (`.curlrc`,
 * `.wgetrc`, httpie's `config.json`), which it may be writing. Nor of
 * one that makes its options from variables (curl's `--variable` and
 * `--expand-`), runs a line of its settings (wget's `-e`) or a
 * program (wget's `--use-askpass`), or is told a method or a body by
 * an option's name cut short, which the program may take for the whole
 * name (the round on #2736, B). A home set for one (`CURL_HOME`,
 * `WGETRC`) needs no seeking: a call the guard reads is its command's
 * one call, with nothing set before it.
 */
function fetchUnread(argv: readonly string[]): string | undefined {
	const calls = cloudCallsFound(commandOf(argv)).filter(
		(call) => FETCHES[call.program] !== undefined,
	);
	for (const call of calls) {
		const fetches = FETCHES[call.program];
		if (!fetches) continue;
		const plain = argv.map((word) =>
			readPast(word)
				.map((each) => each.char)
				.join(""),
		);
		const named = [...SETTINGS_FILES, ...(fetches.named ?? [])];
		if (named.some((name) => plain.some((w) => w.includes(name)))) {
			return "its command names a file a program that fetches takes its options from";
		}
		if (call.program === "curl" && call.words.some((w) => /#\d/.test(w))) {
			return "its command has curl name a file from parts of its address";
		}
		for (const word of call.words) {
			const long = /^--([^=]+)/.exec(word)?.[1];
			if (long === undefined) {
				if (fetches.file?.test(word)) {
					return `its command has ${call.program} take its options from a file`;
				}
				if (fetches.makes?.test(word)) {
					return `its command has ${call.program} run a line of its settings`;
				}
				continue;
			}
			if (fetches.files.includes(long)) {
				return `its command has ${call.program} take its options from a file`;
			}
			if (fetches.made.test(long)) {
				return call.program === "curl"
					? "its command has curl make its options from variables"
					: `its command has ${call.program} run a line of its settings`;
			}
			if (fetches.runs?.includes(long)) {
				return `its command has ${call.program} run a program for it`;
			}
			if (
				fetches.whole.some((name) => name !== long && name.startsWith(long))
			) {
				return `its command cuts an option of ${call.program}'s short`;
			}
		}
	}
	return undefined;
}

/** The programs the guard reads a call of with a reader of their own options. */
const READS_OWN_OPTIONS: ReadonlySet<string> = new Set(["curl", "wget"]);

/**
 * Whether a call writes an option that may take the word after it.
 * The guard takes the word after an option it doesn't know for the
 * option's value, so `kubectl --disable-compression run logs` read as
 * `kubectl logs`, and `http --check-status DELETE` as a GET until the
 * guard looked for a method in every word (the round on #2741, B).
 * Where the next word is an option the guard takes neither, and
 * kubectl, helm and docker take it all the same, so
 * `--namespace --context=other` named a context to the guard and a
 * namespace to kubectl, which went on to this machine's own (the round
 * on #2743, F). Written `--name=value`, as one the guard knows to take
 * no value, or as the call's last word, an option takes nothing the
 * guard reads otherwise.
 */
function optionApart(call: CloudCallFound): boolean {
	if (READS_OWN_OPTIONS.has(call.program)) return false;
	const last = call.words.length - 1;
	for (const [at, word] of call.words.entries()) {
		if (word === "--") return false;
		if (!word.startsWith("-") || word === "-" || word.includes("=")) continue;
		if (at < last && !takesNoValue(call.program, word)) return true;
	}
	return false;
}

/**
 * Why the words name a cloud tool or a production project by what
 * they would be made into rather than as they are written: by a list
 * or a run in braces, a range in brackets as curl reads one in an
 * address, or a shell's pattern for a file's name. Each part of a word
 * set apart by spaces is read so, quotes read past, whoever would
 * read it (room-ask-built.ts).
 */
function builtNaming(
	argv: readonly string[],
	projects: readonly ProductionProject[],
	listed: boolean,
): string | undefined {
	const tokens = argv.flatMap((word) =>
		readPast(word)
			.map((each) => each.char)
			.join("")
			.split(/\s+/),
	);
	for (const token of tokens) {
		const pattern = listed ? undefined : patternOf(token);
		const matched = pattern
			? TOOLS_LONGEST_FIRST.find((tool) => pattern.test(tool))
			: undefined;
		if (matched) return `its command names ${matched} by a pattern`;
		const made = madeFrom(token);
		if (made === undefined) {
			return "its command makes more words from a list or a range than are read";
		}
		if (made.length === 1 && made[0] === token) continue;
		const tool = listed ? undefined : namingsIn(made)[0]?.tool;
		if (tool) return `its command names ${tool} by a list or a range`;
		if (projectNamings(made, projects).length > 0) {
			return "its command names a production project by a list or a range";
		}
	}
	return undefined;
}

/**
 * Why a command from another machine is refused unseen for what it may
 * do to a cloud's production, or nothing where it may be put to Joel.
 * The production-cloud guard judges the command as it would one run
 * here, and any change it finds to a production project refuses the
 * ask, grave or not. What it would let by is refused as well, since
 * the guard is silent on what it can't read: a cloud tool named where
 * it found no call of it, a word holding more for a shell to fill in
 * than `given`, the secret's own variable, a shell run as anything but
 * the command itself with one plain command, a cloud program's call
 * that isn't the command's one call or writes an option that may take
 * the word after it, a
 * program that fetches told what to do where the guard doesn't read
 * it, a production project named past quotes, backslashes or capitals,
 * wherever else it is named plainly (the round on #2730, E), and one
 * named plainly anywhere but among the words given to the call. A
 * read, and a call that reaches no production project, are let
 * through.
 *
 * Where the command's one call is `listed`, a program a room may ask
 * for held to its own words (room-ask-programs.ts), a cloud tool or a
 * program that runs its words is not sought by its name among them:
 * such a call runs none of its words, so a name there is a mention
 * and no call. Until 4 December `gh api repos/docker/cli`, a comment
 * that said kubectl and an address under registry.terraform.io were
 * each refused for it. A production project is still sought in every
 * word.
 */
export function reachesProduction(
	argv: readonly string[],
	judged: CloudJudgement,
	given = "SECRET",
	listed = false,
): string | undefined {
	const command = commandOf(argv);
	const tool = listed ? undefined : toolUnread(argv);
	if (tool) {
		return `its command names ${tool} where what it would do can't be read`;
	}
	const built = builtNaming(argv, judged.projects, listed);
	if (built) return `${built}, so what it would do can't be read`;
	const namings = projectNamings(argv, judged.projects);
	if (namings.some((naming) => !naming.plain)) {
		return "its command names a production project past quotes or capitals";
	}
	// A change the guard finds is said as one, whatever else is unread.
	if (judgeProductionCloud(command, judged)) {
		return "its command would change a production project";
	}
	// So is one to what stands over every project, which names none
	// for the guard: a gcloud call the guard reads as no read, with a
	// word that names an organization, a folder or a billing account
	// (HBZALA's probe of #2804).
	const above = namedAbove(oneCall(argv, given));
	if (
		above !== undefined &&
		cloudCallReads(command).some(
			(call) => call.program === "gcloud" && !call.read,
		)
	) {
		// The way out is said only of a word that may be a file's name:
		// a list and an address are none (the round on #2808, F6).
		const file = /,|\/\//.test(above)
			? ""
			: "; a file of that name is written with ./ before it";
		return `its command names ${said(above)} in a call of gcloud's that is no read, and a write there ${ABOVE}${file}`;
	}
	const shell = shellUnread(argv, given, listed);
	if (shell) return `${shell}, so what it would do can't be read`;
	const calls = cloudCallsFound(command);
	const [call] = calls;
	const own = call !== undefined && standsAlone(argv, call.program, given);
	// A listed call runs none of its words, so a call the guard reads
	// among them is a mention, or a program's in a pod (`kubectl exec
	// pod -- helm ls`): judged above for what it would change all the
	// same, and held to no shape.
	if (call && !listed && (calls.length > 1 || !own)) {
		return `its command runs ${call.program} as more than its one plain call, so what it would do can't be read`;
	}
	if (call && own && optionApart(call)) {
		return `its command writes an option apart from its value in ${call.program}'s call, so what it would do can't be read`;
	}
	const unread = fetchUnread(argv);
	if (unread) return `${unread}, so what it would do can't be read`;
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
