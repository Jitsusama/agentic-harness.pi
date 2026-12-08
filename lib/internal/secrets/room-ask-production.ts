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
 * things the words alone show are still refused: a production project
 * named by what a word would be made into (a list in braces, a range:
 * room-ask-built.ts), a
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
 * variable, and a shell is only the command itself handed one plain
 * command (room-ask-plain.ts). An option of a program that takes a
 * verb must hold its own value, be one the guard knows to take none,
 * or end the call, since the guard takes the word after an option for
 * its value and the program may take another.
 *
 * Until 5 December a cloud tool named where the guard read no call of
 * it was refused too, and a cloud program's call had to be the
 * command's one call. A room now asks only for a listed program, and
 * this is asked only of a call the list lets by (room-ask-command.ts):
 * such a call is the command's one call already and runs none of its
 * words, so a tool's name among them is a mention.
 * What stays unread is another program's own text and what a file
 * holds: Joel's line shows the whole command.
 */

import { readFileSync } from "node:fs";
import { unreadSaid } from "../../core/internal/guardian/cloud-unread.ts";
import {
	type CloudCallFound,
	type CloudJudgement,
	cloudCallReads,
	cloudCallsFound,
	namedAsWritten,
	type ProductionProject,
	takesNoValue,
} from "../../core/internal/guardian/production-cloud-gate.ts";
import { isRecord } from "../record.ts";
import { madeFrom } from "./room-ask-built.ts";
import { eachNamedAbove } from "./room-ask-gcloud.ts";
import { ABOVE } from "./room-ask-held.ts";
import { said } from "./room-ask-options.ts";
import {
	isReadPast,
	lineUnread,
	oneCall,
	shellUnread,
	standsAlone,
} from "./room-ask-plain.ts";
import { fetched } from "./room-ask-programs.ts";
import { asAServerReads, asReadEachWay } from "./room-ask-readings.ts";
import { COSTS_MORE, changeWithin, commandOf } from "./room-ask-within.ts";

/** The most namings of a production project one command is tried for. */
const MOST_NAMINGS = 32;

/** Where a word holds a name: the word, and the name's letters' places. */
interface Named {
	/** Which of the command's words holds it. */
	readonly word: number;
	/** Where in that word each of the name's characters stands. */
	readonly at: readonly number[];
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

/** The words with one naming's letters written over, all else as it was. */
function without(argv: readonly string[], naming: Named): string[] {
	const over = new Set(naming.at);
	return argv.map((word, at) =>
		at === naming.word
			? [...word].map((char, place) => (over.has(place) ? "x" : char)).join("")
			: word,
	);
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
 * silence. Each naming is tried in turn: written over, it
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
 * Why the words name a production project by what they would be
 * made into rather than as they are written: by a list or a run in
 * braces, or a range in brackets. Each part of a word set apart by
 * spaces is read so, quotes read past, whether or not anything would
 * read it so (room-ask-built.ts).
 */
function builtNaming(
	argv: readonly string[],
	projects: readonly ProductionProject[],
): string | undefined {
	const tokens = argv.flatMap((word) =>
		readPast(word)
			.map((each) => each.char)
			.join("")
			.split(/\s+/),
	);
	for (const token of tokens) {
		const made = madeFrom(token);
		if (made === undefined) {
			return "its command makes more words from a list or a range than are read";
		}
		if (made.length === 1 && made[0] === token) continue;
		if (projectNamings(made, projects).length > 0) {
			return "its command names a production project by a list or a range";
		}
	}
	return undefined;
}

/** What a refusal says of a production project named and not written out plainly. */
const PAST_CAPITALS =
	"its command names a production project past quotes or capitals";

/** What a refusal says of a command the guard finds a change to production in. */
const CHANGES = "its command would change a production project";

/**
 * Whether a word that names what stands over every project may be a
 * file's name, which the way out is said of: a list and an address
 * are none (the round on #2808, F6).
 */
const mayBeAFile = (word: string) => !/,|\/\//.test(word);

/** Names as a refusal says them in a row: `a`, `a and b`, `a, b and c`. */
function inARow(names: readonly string[]): string {
	const each = names.map(said);
	const last = each.pop() ?? "";
	return each.length === 0 ? last : `${each.join(", ")} and ${last}`;
}

/**
 * `text` with `./` before `name` wherever it stands as a word of
 * its own or as what an option holds, in a line handed to a shell
 * too: never where a longer word only ends in it, which is another
 * name or none.
 */
function asAFile(text: string, name: string): string {
	const [head = "", ...rest] = text.split(name);
	return rest.reduce((done, piece) => {
		const own = /(?:^|[\s'"=])$/.test(done) ? "./" : "";
		return `${done}${own}${name}${piece}`;
	}, head);
}

/**
 * What is said of a change to production the guard finds in `argv`,
 * or nothing where it finds none, with what it couldn't read of a
 * call where that is so. The guard reads a word of gcloud's such as
 * `folders/5` as a folder over every project, so where the call
 * holds one that may be a file's name the way out is said with it:
 * a room copying a folder of its own is told how to say so. It is
 * said of every such name, in a line handed to a shell too, and only
 * where the names are why: written as files, the call changes nothing.
 */
function changeSaid(
	argv: readonly string[],
	judged: CloudJudgement,
	given: string,
): string | undefined {
	const changes = changesProduction(argv, judged, given);
	// Unread for its cost, nothing more is read of it: said so, alone.
	if (changes === undefined) return COSTS_MORE;
	if (!changes) return undefined;
	const unread = unreadSaid(cloudCallsFound(commandOf(argv)));
	if (unread) return `${CHANGES}; ${unread}`;
	const names = eachNamedAbove(oneCall(argv, given));
	if (!names.every(mayBeAFile)) return CHANGES;
	const asFiles = names.reduce(
		(words, name) => words.map((each) => asAFile(each, name)),
		argv,
	);
	if (changesProduction(asFiles, judged, given) !== false) return CHANGES;
	const each = inARow(names);
	return names.length === 1
		? `${CHANGES}; if ${each} is a file of its own, that is written with ./ before it`
		: `${CHANGES}; if ${each} are files of their own, each is written with ./ before it`;
}

/**
 * Whether the guard finds a change to production in `argv`: as it is
 * written, or as a server reads it. A project named right after a
 * letter written by its number (`deploy%40prod-project`,
 * `projects%2Fprod-project`) is joined by that number's last digit
 * to a longer word, which names no project to the guard, and an
 * address needs those two escaped, so they are not refused where
 * it is written (room-ask-sends.ts; the first round on #2820). A
 * brace or a bracket a server reads from its number is no list or
 * range to curl, and is handed to the guard as itself. Nothing
 * where the first of them that isn't found to change none costs
 * more to read than is read (room-ask-within.ts).
 */
function changesProduction(
	argv: readonly string[],
	judged: CloudJudgement,
	given: string,
): boolean | undefined {
	const served = asAServerReads(argv, given);
	const read = served.map((words) =>
		words.map((word) => word.replace(/[{}[\]]/g, "\\$&")),
	);
	for (const each of [argv, ...read]) {
		const change = changeWithin(commandOf(each), judged);
		if (change !== false) return change;
	}
	// Each is read again below with its braces as they are, and with
	// no budget: so it is read so here first, for its cost alone.
	const costs = (each: readonly string[]) =>
		changeWithin(commandOf(each), judged) === undefined;
	return served.some(costs) ? undefined : false;
}

/**
 * Why a fetching program's call that names a production project is
 * more than a read of it, or nothing. The guard reads a method from
 * the words by rules of its own, which differ from the program's
 * (`methodSent`, room-ask-sends.ts, says where), so it is asked of
 * the call as this list reads it: the method, a body where one is
 * implied, and the addresses, with the projects the command names
 * as written, as a server reads it, and as curl joins its data, in
 * a body or where `--get` puts it in the address (`-d
 * projectId=prod- --json project` names one in no word; the fourth
 * and fifth rounds on #2820), an empty file's piece between them or
 * not, where a name past a capital is held as one in a word is. So a read by a POST
 * is still a read, by the guard's own list of them, and httpie's or
 * xh's OPTIONS one by its reading of those two, as on main. httpie
 * and xh written no method send a POST where anything is sent, a
 * piped input among it, so a call of theirs to production writes
 * its method.
 */
function sentToProduction(
	argv: readonly string[],
	readings: readonly (readonly string[])[],
	judged: CloudJudgement,
	given: string,
): string | undefined {
	const sent = fetched(oneCall(argv, given));
	if (sent === undefined) return undefined;
	const { program, method, addresses, data, one } = sent;
	const joinedUp = data.flatMap((each) => [each, ...asReadEachWay(each)]);
	if (projectNamings(joinedUp, judged.projects).some((each) => !each.plain)) {
		return PAST_CAPITALS;
	}
	const named = [...[argv, ...readings].map(commandOf), ...joinedUp].flatMap(
		(text) => namedAsWritten(text, judged.projects),
	);
	if (named.length === 0) return undefined;
	if (method === undefined) {
		return `its command has ${program} name a production project and writes no method before its address, where ${program} sends a POST if anything is sent; a read is written with GET or HEAD before its address`;
	}
	if (one && method === "OPTIONS") return undefined;
	const body = method === "POST" ? ["-d", "x"] : [];
	const asSent = commandOf(["curl", "-X", method, ...body, ...addresses]);
	return changeWithin(asSent, judged, named) !== false ? CHANGES : undefined;
}

/**
 * What is said ahead of the list's own words (room-ask-programs.ts)
 * of a command the list refuses, or nothing where the list's words
 * are the ones to say. A change to production the guard itself finds
 * is said as one, so a room that tried a production write is told
 * so by the answer home sends (HBZALA's ruling of 4 December).
 * And a shell handed anything but one plain command, a word that
 * holds more for it to fill in than the secret, or the secret joined
 * to a letter, is told that: a
 * shell is no listed program, and with one plain command it is let by
 * for the program that command runs.
 */
export function saidAhead(
	argv: readonly string[],
	judged: CloudJudgement,
	given: string,
): string | undefined {
	const change = changeSaid(argv, judged, given);
	if (change !== undefined) return change;
	const line = lineUnread(argv, given);
	return line === undefined
		? undefined
		: `${line}, so what it would do can't be read`;
}

/**
 * Why a command from another machine is refused unseen for what it may
 * do to a cloud's production, or nothing where it may be put to Joel.
 * The production-cloud guard judges the command as it would one run
 * here, and again in each way a server may read it
 * (room-ask-readings.ts), and any change it finds to a production project refuses
 * the ask, grave or not. What it would let by is refused as well, since
 * the guard is silent on what it can't read: a word holding more for
 * a shell to fill in than `given`, the secret's own variable, a
 * cloud program's call that writes an option that may take the word
 * after it, a
 * program that fetches told what to do where the guard doesn't read
 * it, a production project named past quotes, backslashes or capitals,
 * wherever else it is named plainly (the round on #2730, E), and one
 * named plainly anywhere but among the words given to the call. A
 * read, and a call that reaches no production project, are let
 * through.
 *
 * This is asked only of a command whose one call is a program a room
 * may ask for, held to its own words (room-ask-command.ts). Such a
 * call runs none of its words, so a cloud tool or a program that runs
 * its words is not sought by its name among them: a name there is a
 * mention and no call. Until 5 December it was asked of every command
 * and sought those names in one the list refused anyway. A production
 * project is sought in every word. A shell's line that is no one
 * plain command never comes here: the list refuses its shell, or
 * the line's first word where that is no program written out, and
 * `saidAhead` says why the line is unread.
 */
export function reachesProduction(
	argv: readonly string[],
	judged: CloudJudgement,
	given = "SECRET",
): string | undefined {
	const command = commandOf(argv);
	const built = builtNaming(argv, judged.projects);
	if (built) return `${built}, so what it would do can't be read`;
	const namings = projectNamings(argv, judged.projects);
	// As a server reads it too: a name past an escape is held to
	// all a name written out is, here and below.
	const readings = asAServerReads(argv, given).map((read) => ({
		read,
		past: projectNamings(read, judged.projects),
	}));
	const past = readings.flatMap((each) => each.past);
	if ([...namings, ...past].some((naming) => !naming.plain)) {
		return PAST_CAPITALS;
	}
	// A change the guard finds is said as one, whatever else is unread.
	const change = changeSaid(argv, judged, given);
	if (change !== undefined) return change;
	const sent = sentToProduction(
		argv,
		readings.map((each) => each.read),
		judged,
		given,
	);
	if (sent !== undefined) return sent;
	// So is one to what stands over every project, which names none
	// for the guard: a gcloud call the guard reads as no read, with a
	// word that names an organization, a folder or a billing account
	// (HBZALA's probe of #2804).
	const above = eachNamedAbove(oneCall(argv, given));
	if (
		above.length > 0 &&
		cloudCallReads(command).some(
			(call) => call.program === "gcloud" && !call.read,
		)
	) {
		// Each is named, so a room that mends one isn't refused for the next.
		const name = above.length === 1 ? "that name" : "any of those names";
		const file = above.every(mayBeAFile)
			? `; a file of ${name} is written with ./ before it`
			: "";
		return `its command names ${inARow(above)} in a call of gcloud's that is no read, and a write there ${ABOVE}${file}`;
	}
	const shell = shellUnread(argv, given);
	if (shell) return `${shell}, so what it would do can't be read`;
	const [call] = cloudCallsFound(command);
	const own = call !== undefined && standsAlone(argv, call.program, given);
	if (call && own && optionApart(call)) {
		return `its command writes an option apart from its value in ${call.program}'s call, so what it would do can't be read`;
	}
	const unread = fetchUnread(argv);
	if (unread) return `${unread}, so what it would do can't be read`;
	if (
		namings.length > MOST_NAMINGS ||
		readings.some((each) => each.past.length > MOST_NAMINGS) ||
		projectUnread(argv, namings) ||
		readings.some((each) => projectUnread(each.read, each.past))
	) {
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
