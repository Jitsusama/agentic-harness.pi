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
 * named by the gate as standing alone, or named here as holding a
 * value in every command of its program. Any other flag with a word
 * after it doubles the readings, up to a bound past which the call
 * isn't read at all.
 */

import { programName } from "./cloud-shell.ts";
import { BARE_FLAGS } from "./production-cloud-gate.ts";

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
	helm: new Set(["--kube-context", "--namespace", "-n", "--kubeconfig"]),
};

/** The flag that names where a program's call goes, by program. */
const NAMING_FLAG: Readonly<Record<string, string>> = {
	gcloud: "--project",
	bq: "--project_id",
	kubectl: "--context",
	helm: "--kube-context",
};

/** How many flags of unknown arity a call may hold and still be read. */
export const MOST_UNSURE_FLAGS = 12;

/** A call's readings, or how many unsure flags put it past reading. */
export type CloudReadings =
	| { readonly readings: readonly (readonly string[])[] }
	| { readonly unsure: number };

/** The flag that names where `program`'s call goes, where it has one. */
export function namingFlag(program: string): string | undefined {
	return NAMING_FLAG[programName(program)];
}

/**
 * What a reading names as where it goes: the value of its program's
 * naming flag, when the flag stands among the program's own words and
 * holds something.
 */
export function namedTarget(reading: readonly string[]): string | undefined {
	const flag = namingFlag(reading[0] ?? "");
	if (flag === undefined) return undefined;
	for (const word of reading.slice(1)) {
		if (word === "--") return undefined;
		if (word.startsWith(`${flag}=`) && word.length > flag.length + 1) {
			return word.slice(flag.length + 1);
		}
	}
	return undefined;
}

/**
 * Every reading of `argv`, a program's name and its arguments. In a
 * reading a flag that holds a value is written `--flag=value`, and one
 * of unknown arity read as standing alone is moved to the end of the
 * program's own words, so a reader that takes `--flag word` as a flag
 * and its value reads each the one way. The first reading takes every
 * unsure flag to hold the word after it. Words past a `--` are the
 * command's own and stay as they are.
 */
export function cloudReadings(argv: readonly string[]): CloudReadings {
	const program = programName(argv[0] ?? "");
	const words = argv.slice(1);
	const unsure = unsureFlags(program, words);
	if (unsure.length > MOST_UNSURE_FLAGS) return { unsure: unsure.length };
	const readings: string[][] = [];
	for (let alone = 0; alone < 2 ** unsure.length; alone++) {
		const standsAlone = new Set(
			unsure.filter((_, bit) => (alone & (2 ** bit)) !== 0),
		);
		readings.push([argv[0] ?? "", ...reading(program, words, standsAlone)]);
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
 * bq's flags that read more flags from a file, or send its calls, and
 * the token with them, somewhere else. bq takes a flag with one dash or
 * two, so each is known by its name alone.
 */
const BQ_ELSEWHERE =
	/^(flagfile|bigqueryrc|apilog|api|discovery_file|ca_certificates_file|proxy_\w+|\w*credential_file)$/;

/**
 * Why a reading's words aren't the whole of what its program will act
 * on, or nothing where they are: a flag that reads more flags from a
 * file, picks settings other than the ones a door reads, or sends the
 * call somewhere else. A door can't judge what such a call does, and
 * doesn't run it.
 */
export function actsOnMoreThanItsWords(
	reading: readonly string[],
): string | undefined {
	const { program, flags, path } = readingParts(reading);
	if (program === "gcloud") {
		if (hasFlag(flags, "--flags-file")) {
			return "`--flags-file` reads more flags from a file, which aren't seen here";
		}
		if (hasFlag(flags, "--configuration")) {
			return "`--configuration` points the call by settings that aren't read here; name its project with --project=ID";
		}
	}
	if (program === "kubectl" && hasFlag(flags, "--kubeconfig")) {
		return "`--kubeconfig` has kubectl read a file of the caller's, which can name another server or a program to run";
	}
	if (program === "bq") {
		const named = flags.map((flag) => flag.replace(/^-+/, "").split("=")[0]);
		if (named.some((name) => BQ_ELSEWHERE.test(name ?? ""))) {
			return "a flag of bq's that reads more flags from a file, or sends its calls somewhere else, isn't judged here";
		}
	}
	if (program === "gsutil") {
		// `-o` sets any of gsutil's settings, a proxy among them, and `-D`
		// prints its requests whole.
		if (flags.some((flag) => /^-[A-Za-z]*[oD]/.test(flag))) {
			return "gsutil's `-o` and `-D` set a proxy or print its requests whole";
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

/** Whether a flag's arity is known: it holds a value, or stands alone. */
function arity(program: string, flag: string): "valued" | "alone" | "unsure" {
	if (flag.includes("=")) return "alone";
	if (VALUED_FLAGS[program]?.has(flag)) return "valued";
	if (BARE_FLAGS[program]?.has(flag)) return "alone";
	return "unsure";
}

/**
 * Whether a word after an unsure flag makes its arity matter: a word
 * that isn't a flag, the `--`, or the flag that names where the call
 * goes, each of which reads differently once the flag has taken it.
 */
function matters(program: string, next: string | undefined): boolean {
	if (next === undefined) return false;
	if (!isFlag(next)) return true;
	const naming = NAMING_FLAG[program];
	return (
		naming !== undefined && (next === naming || next.startsWith(`${naming}=`))
	);
}

/**
 * Where the flags of unknown arity stand among `words`, each with a
 * word after it that its arity decides. It walks as the first reading
 * does: a word a flag before it may hold is still looked at as a flag
 * of its own, since in another reading it is one.
 */
function unsureFlags(program: string, words: readonly string[]): number[] {
	const found: number[] = [];
	for (let at = 0; at < words.length; at++) {
		const word = words[at] ?? "";
		if (word === "--") {
			// One an unsure flag may hold doesn't end the program's own words.
			if (found.at(-1) === at - 1) continue;
			break;
		}
		if (!isFlag(word)) continue;
		const known = arity(program, word);
		if (known === "valued") at += 1;
		if (known === "unsure" && matters(program, words[at + 1])) found.push(at);
	}
	return found;
}

/** One reading of `words`: the unsure flags in `standsAlone` hold nothing. */
function reading(
	program: string,
	words: readonly string[],
	standsAlone: ReadonlySet<number>,
): string[] {
	const kept: string[] = [];
	const moved: string[] = [];
	for (let at = 0; at < words.length; at++) {
		const word = words[at] ?? "";
		if (word === "--") return [...kept, ...moved, ...words.slice(at)];
		if (!isFlag(word)) {
			kept.push(word);
			continue;
		}
		const known = arity(program, word);
		const next = words[at + 1];
		const holds =
			next !== undefined &&
			(known === "valued" ||
				(known === "unsure" && matters(program, next) && !standsAlone.has(at)));
		if (holds) {
			kept.push(`${word}=${next}`);
			at += 1;
		} else if (known === "unsure") {
			moved.push(word);
		} else {
			kept.push(word);
		}
	}
	return [...kept, ...moved];
}
