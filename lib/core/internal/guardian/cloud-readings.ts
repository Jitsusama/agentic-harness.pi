/**
 * Every way a cloud program's arguments can be read, for a door that
 * judges words it can't ask about.
 *
 * A flag written `--flag word` either holds the word or stands alone
 * beside it, and only the program knows which. A session's guard picks
 * one and asks the person when it is unsure. A door has nobody to ask,
 * and its caller chooses the words: `kubectl --match-server-version
 * delete ns x` hides its verb from a reader that takes the flag to hold
 * it, and `gcloud auth --project list print-access-token` shows a
 * reader a `list` the program never runs. So a door reads such a call
 * both ways, each as a list of words with nothing left to choose, and
 * answers for the gravest.
 *
 * A flag whose arity is known is read the one way: written with `=`,
 * named here as holding a value in every command of its program, or
 * named here as standing alone before the command, where gsutil and bq
 * take a short set of flags of their own. Any other flag doubles the
 * readings wherever the word after it could be its value, up to a
 * bound past which the call isn't read at all. What could be a value
 * goes by the program's own parser: gcloud never gives a flag a word
 * that starts with a dash, and kubectl and bq give a flag that wants
 * one whatever comes next, another flag included.
 */

import { programName } from "./cloud-shell.ts";

/**
 * Flags that hold a value in every command of their program. A flag
 * goes here only when no command of the program takes it alone: one
 * wrongly here would hide the word after it.
 */
const VALUED_FLAGS: Readonly<Record<string, ReadonlySet<string>>> = {
	gcloud: new Set([
		"--project",
		"--zone",
		"--region",
		"--location",
		"--format",
		"--filter",
		"--limit",
		"--page-size",
		"--sort-by",
		"--flatten",
		"--account",
		"--configuration",
		"--verbosity",
		"--billing-project",
		"--impersonate-service-account",
		"--flags-file",
		"--command",
		"--machine-type",
		"--image",
		"--image-family",
		"--image-project",
		"--boot-disk-size",
		"--boot-disk-type",
		"--network",
		"--subnet",
		"--tags",
		"--metadata",
		"--metadata-from-file",
		"--service-account",
		"--scopes",
		"--labels",
		"--description",
		"--member",
		"--role",
		"--cluster",
		"--instance",
	]),
	bq: new Set(["--project_id", "--location", "--format", "--dataset_id"]),
	kubectl: new Set([
		"--context",
		"--namespace",
		"-n",
		"--cluster",
		"--user",
		"--kubeconfig",
		"--server",
		"--output",
		"-o",
		"--selector",
		"--field-selector",
		"--request-timeout",
		"--since",
		"--tail",
		"-v",
		"--v",
	]),
};

/**
 * kubectl's flags that stand alone in every command that has them. Its
 * parser gives a flag that wants a value the next word whatever it is,
 * so without these `--force --context=dev` would read a second way,
 * with the context swallowed. A flag goes here only when no command of
 * kubectl's gives it a value: one wrongly here would shift the command.
 */
const STANDS_ALONE: Readonly<Record<string, ReadonlySet<string>>> = {
	kubectl: new Set([
		"-A",
		"--all-namespaces",
		"--all",
		"--force",
		"--wait",
		"-w",
		"--watch",
		"-R",
		"--recursive",
		"--overwrite",
		"--server-side",
		"--force-conflicts",
		"--now",
		"--rm",
		"-i",
		"--stdin",
		"-t",
		"--tty",
		"-it",
		"-ti",
		"--previous",
		"--follow",
		"--timestamps",
		"--all-containers",
		"--ignore-not-found",
		"--no-headers",
		"--show-labels",
		"--prune",
		"--insecure-skip-tls-verify",
		"--minify",
	]),
};

/**
 * Flags that stand alone before the command, by program: the whole of
 * what a door reads there for gsutil and bq, whose other flags of their
 * own set headers, a proxy or another account, print requests whole or
 * start a debugger (`actsOnMoreThanItsWords`). gsutil's are `-m` and
 * `-q`, alone or run together; bq's are its booleans, which never take
 * the word after them. Past the command the same letters may be a
 * flag of the command's that holds a value, so they are known only here.
 */
const LEADS_ALONE: Readonly<Record<string, RegExp>> = {
	gsutil: /^-[mq]+$/,
	bq: /^--?(q|quiet|headless|sync|nosync|synchronous_mode|nosynchronous_mode)$/,
};

/**
 * bq's flags of its own that a door reads before the command, by name:
 * the ones above and those that say where a call goes and how its
 * answer is shown.
 */
const BQ_LEADS =
	/^(q|quiet|headless|sync|nosync|synchronous_mode|nosynchronous_mode|project_id|dataset_id|location|format|job_id)$/;

/** The flag that names where a program's call goes, by program. */
const NAMING_FLAG: Readonly<Record<string, string>> = {
	gcloud: "--project",
	bq: "--project_id",
	kubectl: "--context",
};

/** How many ways a call's flags may be read and the call still be read. */
export const MOST_READINGS = 256;

/**
 * One way a call's words read: the program's name and then its words,
 * with nothing left to choose, and the flags that stand before the
 * command's first word of its own, as they are written in the reading.
 */
export interface CloudReading {
	readonly words: readonly string[];
	readonly lead: readonly string[];
}

/** A call's readings, or that its flags read more ways than are read. */
export type CloudReadings =
	| { readonly readings: readonly CloudReading[] }
	| { readonly tooMany: true };

/** The flag that names where `program`'s call goes, where it has one. */
export function namingFlag(program: string): string | undefined {
	return NAMING_FLAG[programName(program)];
}

/**
 * Every value a reading gives its program's naming flag among the
 * program's own words, in the order said, an empty one for a flag that
 * holds nothing. bq takes its flags with one dash or two.
 */
function namings(reading: readonly string[]): string[] {
	const program = programName(reading[0] ?? "");
	const flag = NAMING_FLAG[program];
	if (flag === undefined) return [];
	const said: string[] = [];
	for (const word of reading.slice(1)) {
		if (word === "--") break;
		const spelled = program === "bq" ? word.replace(/^-(?!-)/, "--") : word;
		if (spelled === flag) said.push("");
		if (spelled.startsWith(`${flag}=`))
			said.push(spelled.slice(flag.length + 1));
	}
	return said;
}

/**
 * Whether a reading says where it goes more than once. A program takes
 * the last of a flag said twice, an empty last one leaving it on what
 * it points at, so such a call isn't judged by either.
 */
export function namesTwice(reading: readonly string[]): boolean {
	return namings(reading).length > 1;
}

/**
 * What a reading's naming flag holds, where the flag is said once
 * among the program's own words and holds something: the one place
 * the call goes whatever the program's settings point at.
 */
export function namedOnce(reading: readonly string[]): string | undefined {
	const [held, ...more] = namings(reading);
	return more.length === 0 && held !== "" ? held : undefined;
}

/**
 * Every reading of `argv`, a program's name and its arguments. In a
 * reading a flag that holds a value is written `--flag=value`, and one
 * that stands alone with a word after it is moved to the end of the
 * program's own words, so a reader that takes `--flag word` as a flag
 * and its value reads each the one way. The first reading takes every
 * unsure flag to hold the word after it. Words past a `--` are the
 * command's own and stay as they are.
 */
export function cloudReadings(argv: readonly string[]): CloudReadings {
	const program = programName(argv[0] ?? "");
	const words = argv.slice(1);
	const readings: CloudReading[] = [];
	const open: Partway[] = [
		{ at: 0, kept: [], moved: [], lead: [], begun: false },
	];
	for (let next = open.pop(); next !== undefined; next = open.pop()) {
		const read = readOn(program, words, next, open);
		readings.push({ words: [argv[0] ?? "", ...read.words], lead: read.lead });
		if (readings.length + open.length > MOST_READINGS) return { tooMany: true };
	}
	return { readings };
}

/** A reading's words apart: its flags, its command, and what follows a `--`. */
export interface ReadingParts {
	readonly program: string;
	readonly flags: readonly string[];
	readonly path: readonly string[];
	readonly after: readonly string[];
}

/**
 * The parts of `reading`, a program's name and then its words. The
 * words after a `--` are read on as the command's, since they are its
 * own: `kubectl -- edit deploy x` and `gcloud config -- set proxy/address
 * x` are read as the commands they spell, whatever each tool makes of
 * them.
 */
export function readingParts(reading: readonly string[]): ReadingParts {
	const words = reading.slice(1);
	const end = words.indexOf("--");
	const own = end < 0 ? words : words.slice(0, end);
	const after = end < 0 ? [] : words.slice(end + 1);
	return {
		program: programName(reading[0] ?? ""),
		flags: own.filter(isFlag),
		path: [...own.filter((word) => !isFlag(word)), ...after],
		after,
	};
}

/** Whether `flags` holds `name`, alone or with a value. */
export function hasFlag(flags: readonly string[], name: string): boolean {
	return flags.some((flag) => flag === name || flag.startsWith(`${name}=`));
}

/**
 * bq's flags that read more flags from a file, send its calls, and the
 * token with them, somewhere else, print its requests whole, or start
 * a debugger on the caller's input. bq takes a flag with one dash or
 * two, so each is known by its name alone.
 */
const BQ_ELSEWHERE =
	/^(flagfile|bigqueryrc|apilog|api|discovery_file|ca_certificates_file|disable_ssl_validation|proxy_\w+|\w*credential_file|httplib2_debuglevel|run_with_pdb|pdb|pdb_post_mortem|run_with_profiling|profile_file)$/;

/** A flag's name: no dashes before it, no value after it. */
function flagName(flag: string): string {
	return flag.replace(/^-+/, "").split("=")[0] ?? "";
}

/**
 * kubectl's short flags that stand alone in some command of its own,
 * so a run of them may end in `-s`, its server: `logs -fs URL`.
 */
const KUBE_SHORT_ALONE = /^-[itAwRqpfh]+s/;

/**
 * Why a reading's words aren't the whole of what its program will act
 * on, or nothing where they are: a flag that reads more flags from a
 * file, picks settings other than the ones a door reads, or sends the
 * call somewhere else. A door can't judge what such a call does, and
 * doesn't run it. `said` is the call the reading was made of, each
 * word as it was written and the program's name first. gcloud's
 * two are looked for there, word by word: gcloud finds each as a whole word before it
 * reads any, past a `--` and where another flag's value would stand
 * (`_ApplyFlagsFile`, calliope/cli.py, and `_FindFlagValue`,
 * named_configs.py, read in SDK 593). kubectl through 1.35 took any
 * word before the `--` that holds `--kuberc=` for its file
 * (`getExplicitKuberc`, pkg/kuberc/kuberc.go).
 */
export function actsOnMoreThanItsWords(
	reading: CloudReading,
	said: readonly string[],
): string | undefined {
	const { program, flags, path } = readingParts(reading.words);
	if (program === "gcloud") {
		if (hasFlag(flags, "--flags-file")) {
			return "`--flags-file` reads more flags from a file, which aren't seen here";
		}
		if (hasFlag(flags, "--configuration")) {
			return "`--configuration` points the call by settings that aren't read here; leave it out and name its project with --project=ID";
		}
		for (const name of ["--flags-file", "--configuration"]) {
			if (hasFlag(said, name)) {
				return `gcloud takes \`${name}\` for its own wherever it stands among a call's words, past a \`--\` and as another flag's value too, so leave it out; where it is a remote command's word, write that command as one quoted word`;
			}
		}
	}
	if (program === "kubectl") {
		if (hasFlag(flags, "--kubeconfig") || hasFlag(flags, "--kuberc")) {
			return "`--kubeconfig` and `--kuberc` have kubectl read a file of the caller's, which can name another server, a program to run or other words for the call";
		}
		const end = said.indexOf("--");
		if (
			said
				.slice(1, end < 0 ? undefined : end)
				.some((word) => word.includes("--kuberc="))
		) {
			return "kubectl through 1.35 takes any word that holds `--kuberc=` for a file of more words, so write that word without it";
		}
		if (flags.some((flag) => KUBE_SHORT_ALONE.test(flag))) {
			return "a run of kubectl's short flags with an `s` in it may end in `-s`, its server; write each flag apart";
		}
	}
	if (program === "bq") {
		if (path[0] === "shell") {
			return "`bq shell` takes its commands as they are typed, which aren't seen here";
		}
		if (flags.some((flag) => BQ_ELSEWHERE.test(flagName(flag)))) {
			return "a flag of bq's that reads more flags from a file, sends its calls somewhere else, prints its requests or starts a debugger isn't judged here";
		}
		if (reading.lead.some((flag) => !BQ_LEADS.test(flagName(flag)))) {
			return "of bq's own flags, before its command, only --project_id, --dataset_id, --location, --format, --job_id, --quiet, --headless and --sync are read here";
		}
	}
	if (program === "gsutil") {
		// Its others set a header, a proxy or another account (`-h`, `-o`,
		// `-i`, `-u`) or print its requests whole (`-d`, `-D`, `--debug`).
		if (reading.lead.some((flag) => !LEADS_ALONE.gsutil?.test(flag))) {
			return "of gsutil's own flags, before its command, only `-m` and `-q` are read here";
		}
		if (path[0] === "config") {
			return "`gsutil config` rewrites the settings its calls are read by";
		}
	}
	return undefined;
}

/** Whether a word is a flag: a dash and more, and not the `--` itself. */
function isFlag(word: string): boolean {
	return word.startsWith("-") && word !== "-" && word !== "--";
}

/**
 * Whether a flag's arity is known: it holds a value, or stands alone.
 * `begun` says the command's first word of its own has been read.
 */
function arity(
	program: string,
	flag: string,
	begun: boolean,
): "valued" | "alone" | "unsure" {
	if (flag.includes("=")) return "alone";
	if (VALUED_FLAGS[program]?.has(flag)) return "valued";
	if (STANDS_ALONE[program]?.has(flag)) return "alone";
	if (!begun && LEADS_ALONE[program]?.test(flag)) return "alone";
	return "unsure";
}

/**
 * Whether a flag of unknown arity could hold `next`, by its program's
 * parser. gcloud's gives a flag no word that starts with a dash, but
 * for a number or the `--` itself; the others' give a flag that wants
 * a value whatever comes next.
 */
function couldHold(program: string, next: string): boolean {
	if (program !== "gcloud") return true;
	return !isFlag(next) || /^-\d/.test(next);
}

/**
 * A short flag that always holds a value, written with its value run
 * on, as `-nstaging` or `-ojson`: the flag and its value, joined as a
 * reading writes them. Nothing for any other word.
 */
function runOn(program: string, word: string): string | undefined {
	if (word.length < 3 || word.startsWith("--") || word.includes("=")) {
		return undefined;
	}
	const flag = word.slice(0, 2);
	return VALUED_FLAGS[program]?.has(flag)
		? `${flag}=${word.slice(2)}`
		: undefined;
}

/** A reading part of the way through a call's words. */
interface Partway {
	readonly at: number;
	readonly kept: readonly string[];
	readonly moved: readonly string[];
	readonly lead: readonly string[];
	readonly begun: boolean;
}

/**
 * Reads on from `from` to the end of `words`, taking every unsure
 * flag met to hold the word after it, and leaving in `open` the
 * reading that parts from this one at each, where the flag stands
 * alone.
 */
function readOn(
	program: string,
	words: readonly string[],
	from: Partway,
	open: Partway[],
): { words: string[]; lead: string[] } {
	const kept = [...from.kept];
	const moved = [...from.moved];
	const lead = [...from.lead];
	let begun = from.begun;
	for (let at = from.at; at < words.length; at++) {
		const word = words[at] ?? "";
		if (word === "--") {
			return { words: [...kept, ...moved, ...words.slice(at)], lead };
		}
		if (!isFlag(word)) {
			kept.push(word);
			begun = true;
			continue;
		}
		const short = runOn(program, word);
		if (short !== undefined) {
			kept.push(short);
			if (!begun) lead.push(short);
			continue;
		}
		const known = arity(program, word, begun);
		const next = words[at + 1];
		if (word.includes("=") || next === undefined) {
			kept.push(word);
			if (!begun) lead.push(word);
			continue;
		}
		if (
			known === "alone" ||
			(known === "unsure" && !couldHold(program, next))
		) {
			moved.push(word);
			if (!begun) lead.push(word);
			continue;
		}
		if (known === "unsure") {
			open.push({
				at: at + 1,
				kept: [...kept],
				moved: [...moved, word],
				lead: begun ? [...lead] : [...lead, word],
				begun,
			});
		}
		kept.push(`${word}=${next}`);
		if (!begun) lead.push(`${word}=${next}`);
		at += 1;
	}
	return { words: [...kept, ...moved], lead };
}
