/**
 * The cloud calls that take the sign-in out of its keeper's hands: what
 * a door refuses, and what it runs and records, where one sign-in is
 * kept under an account of its own for every caller it serves.
 *
 * Where a token is kept under an account of its own, and gcloud and
 * kubectl run as that account for callers who can't read it, a caller
 * can ask the tool for a token outright (`gcloud auth
 * print-access-token`, the helpers docker and kubectl's plugin call).
 * That is how curl, docker and kubectl get theirs on such a machine
 * today, so a door runs those calls and records them
 * (`printsSignIn`): refusing them would stop that work and keep the
 * token from nobody who means to have it. What it refuses is the rest:
 * a call that replaces or removes the sign-in every caller shares, one
 * that points the tool somewhere that receives the token (a proxy or
 * an endpoint set with `gcloud config set`, a `--server`, a default
 * written with `kubectl kuberc`), one that
 * has the tool start something local as the keeper (an editor, an
 * interactive shell, a component's installer, git, ssh with a flag of
 * the caller's, a program kustomize is told to run), one that prints
 * its requests with the token in them, one that has the tool read a
 * file of the keeper's and print it (a kubectl output whose template
 * is a file), and one that serves the
 * account's reach on a local port (`kubectl proxy`). These are the
 * ways known here. It is a list, so it holds only what it names: a way
 * it misses passes, and what closes those is a door that puts the
 * token on each request itself and never runs the tool with it.
 *
 * It judges one reading of a call (cloud-readings.ts): words with
 * nothing left to choose, where no word that isn't a flag is a flag's
 * value. A door asks it of every reading, so `gcloud auth --project
 * list print-access-token` is refused for the reading the program
 * takes, and `gcloud compute instances describe auth` isn't.
 */

import { hasFlag, type ReadingParts, readingParts } from "./cloud-readings.ts";
import { GCLOUD_TRACK } from "./production-cloud-gate.ts";

/** What `gcloud config set` and `unset` may change: where calls point. */
const POINTING = new Set([
	"project",
	"core/project",
	"compute/zone",
	"compute/region",
	"run/region",
	"functions/region",
	"container/cluster",
]);

/** `gcloud config` subcommands that only read. */
const CONFIG_READS = new Set(["list", "get", "get-value"]);

/** `gcloud config configurations` subcommands that only read. */
const CONFIGURATION_READS = new Set(["list", "describe"]);

/**
 * gcloud groups that start something local or rewrite the tool itself:
 * `meta` holds a debugger, `interactive` a shell, `components` and
 * `init` installers and a login, `feedback` and `survey` a browser or
 * a pager, `emulators` and `docker` local programs.
 */
const LOCAL_GROUPS = new Set([
	"meta",
	"interactive",
	"components",
	"init",
	"feedback",
	"survey",
	"emulators",
	"docker",
]);

/** gcloud's flag that prints the token with each request it logs. */
const SHOWS_TOKEN = /^--(no-)?log-http-redact-token(=|$)/;

/**
 * kubectl's flags that have its kustomize start a program. kubectl
 * takes a flag's name with `_` for `-`, so each is known either way.
 */
const KUSTOMIZE_RUNS =
	/^--(helm[-_]command|enable[-_]helm|enable[-_]exec|enable[-_]alpha[-_]plugins)(=|$)/;

/**
 * The flags `kubectl config view` is passed with: the ones that pick
 * what is shown and how. Any other isn't passed, since `--raw` and
 * `--flatten` both print the credentials whole.
 */
const VIEW_FLAGS =
	/^(--(minify|merge|output|context|namespace)(=.*)?|-[on].*)$/;

/** gcloud's commands that run this machine's ssh or scp. */
const SSH = /^(ssh|scp|copy-files)$/;

/**
 * `kubectl config` subcommands that read, or that point kubectl at a
 * context it already holds. The rest write the settings every later
 * call is read by: a renamed context hides its cluster from a judge
 * that knows production by a context's name, `set-cluster` sends the
 * token to another server, and `set-credentials` names a program to
 * run for a token.
 */
const KUBE_CONFIG_PASSES = new Set([
	"view",
	"get-contexts",
	"get-clusters",
	"get-users",
	"current-context",
	"use-context",
]);

/**
 * `kubectl kuberc` subcommands that only show its preferences. The
 * rest write them, and every later call of every caller reads them: a
 * default or an alias there can name the server a command goes to,
 * so one call would have each later call send the token to a server
 * of its caller's choosing. Shown on 11 December with kubectl's own
 * binary: a later plain `get` went to the server such a write named.
 */
const KUBERC_PASSES = new Set(["view"]);

/**
 * Whether a kubectl call's words may write its preferences: `kuberc`
 * with anything after it but one word that only shows them. It is
 * looked for at every place among the words, not the first alone,
 * and a look is taken only where nothing follows it: kubectl finds
 * its command past a word it gives a flag, so `--overwrite x kuberc
 * set` and `kuberc --overwrite view set` may each run the write, and
 * the command stood under `alpha` in earlier builds. A thing named
 * `kuberc` with nothing after it, as in `get pods kuberc`, passes.
 */
function writesKuberc(path: readonly string[]): boolean {
	return path.some((word, at) => {
		if (word !== "kuberc") return false;
		const after = path.slice(at + 1);
		const [next] = after;
		return (
			next !== undefined && !(after.length === 1 && KUBERC_PASSES.has(next))
		);
	});
}

/**
 * kubectl's outputs that take their template from a file of this
 * machine, as an output's value says one: the name alone, or the
 * name, a `=` and the file. kubectl reads the file as the keeper,
 * past what its caller may read, and one that is no template is
 * printed as it stands, once for each thing listed: a listing would
 * print any file the keeper can read. The name is matched in any
 * case, since a refusal of a spelling kubectl would itself turn
 * down costs nothing. An output whose template is in the call's own
 * words (`go-template=`, `jsonpath=`, `custom-columns=`) does the
 * same work and passes. kubectl 1.35 reads a file for an output in
 * these four alone, and takes a `--template` given with no output
 * as the template's own words (cli-runtime, print_flags.go), unless
 * a preferences file of the keeper's gives the output: nothing here
 * reads that file. kubectl reads other files as the keeper too,
 * `--from-file`, `--from-env-file`, `-f`, `-k`, `--patch-file`,
 * `--cert`, `--key` and `cp` among them, and this list names none
 * of those: whatever runs the program must refuse a path of the
 * keeper's in any argument, behind a `=` as well as at its start.
 */
const KUBE_FILE_OUTPUT =
	/^(?:go-template-file|templatefile|jsonpath-file|custom-columns-file)(?:=|$)/i;

/**
 * kubectl's short flags that hold a value wherever they are given.
 * In a run of short flags what follows one of these is its value
 * and no further flag, so `-lrepo=x` is a selector and holds no
 * `-o`. Anything else in a run, a letter that is not here or what
 * is no letter at all, is taken to stand alone, which reads an `o`
 * after it as the output: the refusing side.
 */
const KUBE_SHORT_HOLDS = /[lnLv]/;

/**
 * What `flag` gives kubectl as its output, or nothing where it is no
 * output: the value of `--output`, or what follows the first `o` of
 * a run of short flags none of which holds a value before it. A
 * reading writes an output and its value as one word
 * (cloud-readings.ts), so a word that is no flag is never one, and
 * kubectl takes none from past a `--`.
 */
function kubeOutput(flag: string): string | undefined {
	const long = /^--output=(.*)$/s.exec(flag);
	if (long) return long[1];
	const short = /^-([^-=]*?)o=?(.*)$/s.exec(flag);
	if (!short || KUBE_SHORT_HOLDS.test(short[1] ?? "")) return undefined;
	return short[2];
}

/** `gcloud auth` commands that print a token of the sign-in's. */
const AUTH_PRINTS = new Set([
	"print-access-token",
	"print-identity-token",
	"docker-helper",
]);

/** Whether a gcloud command, read past any track, prints such a token. */
function gcloudPrints(path: readonly string[]): boolean {
	const [group, verb, third] = path;
	if (group === "auth") {
		return verb === "application-default"
			? third === "print-access-token"
			: AUTH_PRINTS.has(verb ?? "");
	}
	if (group === "config") return verb === "config-helper";
	return group === "sql" && verb === "generate-login-token";
}

/**
 * Whether a program run with the words of `reading` prints a token of
 * the sign-in's to its caller: what a door runs and records.
 */
export function printsSignIn(reading: readonly string[]): boolean {
	const parts = readingParts(reading);
	return (
		parts.program === "gcloud" &&
		gcloudPrints(parts.path.filter((word) => !GCLOUD_TRACK.test(word)))
	);
}

/**
 * Why a program run with the words of `reading`, its own name first,
 * isn't run where one sign-in is kept for every caller, or nothing
 * where no way known here takes it out of its keeper's hands.
 */
export function handsOverSignIn(
	reading: readonly string[],
): string | undefined {
	const parts = readingParts(reading);
	if (parts.program === "gcloud") return gcloudHandsOver(parts);
	if (parts.program === "kubectl") return kubectlHandsOver(parts);
	return undefined;
}

/** Why a gcloud command, read past any track, hands the sign-in over. */
function gcloudHandsOver(parts: ReadingParts): string | undefined {
	const path = parts.path.filter((word) => !GCLOUD_TRACK.test(word));
	const [group, verb, third] = path;
	if (parts.flags.some((flag) => SHOWS_TOKEN.test(flag))) {
		return "`--no-log-http-redact-token` prints the sign-in's token with each request";
	}
	if (group === undefined) return undefined;
	if (group === "cloud-shell") {
		return "`gcloud cloud-shell` reaches the person's own Cloud Shell, which is signed in as them";
	}
	if (group === "run" && verb === "services" && third === "proxy") {
		return "`gcloud run services proxy` serves the account's reach to a service on a port of this machine, past this door";
	}
	if (gcloudPrints(path)) return undefined;
	if (group === "auth") {
		// Bare, the group prints its help: `gcloud auth --quiet
		// print-access-token` reads that way with the flag holding the verb.
		const bare = verb === "application-default" ? third : verb;
		return verb === "list" || bare === undefined
			? undefined
			: "`gcloud auth` replaces, removes or logs in the sign-in itself, but for its `list` and the calls that print a token";
	}
	if (group === "config") return gcloudConfigHandsOver(verb, third);
	if (LOCAL_GROUPS.has(group)) {
		return group === "components" && verb === "list"
			? undefined
			: "this group of gcloud's starts a program on this machine or rewrites the tool";
	}
	if (group === "source" && verb === "repos" && third === "clone") {
		return "`gcloud source repos clone` runs git with the sign-in as its credential";
	}
	if (group === "sql" && verb === "connect") {
		return "`gcloud sql connect` starts a database client on this machine, which can run a shell";
	}
	const command = path.slice(1, 4);
	if (command.includes("config-ssh")) {
		return "`gcloud compute config-ssh` rewrites the ssh settings of the account that keeps the sign-in";
	}
	return command.some((word) => SSH.test(word))
		? gcloudSshHandsOver(parts)
		: undefined;
}

/**
 * gcloud's ssh and scp run this machine's own, as the account that
 * keeps the sign-in. A plain login or a `--command` runs on the far
 * machine; a flag handed to ssh itself (`-oProxyCommand=...`) runs a
 * program on this one.
 */
function gcloudSshHandsOver(parts: ReadingParts): string | undefined {
	const handed =
		parts.flags.some((flag) => /^--(ssh|scp)-flag(=|$)/.test(flag)) ||
		(parts.after[0] ?? "").startsWith("-");
	return handed
		? "a flag handed to this machine's ssh or scp (`--ssh-flag`, or one straight after `--`) can start a program here; a login or a `--command` takes none"
		: undefined;
}

function gcloudConfigHandsOver(
	verb: string | undefined,
	third: string | undefined,
): string | undefined {
	if (verb === undefined || CONFIG_READS.has(verb)) return undefined;
	if (verb === "set" || verb === "unset") {
		return third !== undefined && POINTING.has(third)
			? undefined
			: "`gcloud config set` and `unset` of anything but a project, a zone, a region or a cluster can send the token through a proxy or to another endpoint";
	}
	if (verb === "configurations") {
		return third === undefined || CONFIGURATION_READS.has(third)
			? undefined
			: "`gcloud config configurations` swaps the settings every later call is read by";
	}
	return "`gcloud config` is asked for something other than a read of the settings";
}

function kubectlHandsOver(parts: ReadingParts): string | undefined {
	const [verb, second] = parts.path;
	// `-s` alone, with `=`, or with its value run on. A run of short
	// flags that may end in it is told apart in cloud-readings.ts, since
	// `-ojson` and `-nstaging` hold an `s` too.
	const serves =
		hasFlag(parts.flags, "--server") ||
		parts.flags.some((flag) => /^-s/.test(flag));
	if (serves) {
		return "`kubectl --server` sends the sign-in's token to a server of the caller's choosing";
	}
	if (verb === "edit" || second === "edit-last-applied") {
		return "`kubectl edit` opens an editor on this machine, which can run a shell";
	}
	if (hasFlag(parts.flags, "--edit")) {
		return "`kubectl --edit` opens an editor on this machine, which can run a shell";
	}
	if (verb === "proxy") {
		return "`kubectl proxy` serves the account's reach on a port of this machine, past this door";
	}
	if (parts.flags.some((flag) => KUSTOMIZE_RUNS.test(flag))) {
		return "this flag has kubectl's kustomize start a program on this machine";
	}
	// Among the call's own flags alone: a reading joins an output to
	// its flag, and the words past a `--` are no flags of kubectl's.
	const fromFile = parts.flags.some((flag) =>
		KUBE_FILE_OUTPUT.test(kubeOutput(flag) ?? ""),
	);
	if (fromFile) {
		return "this output reads a file of this machine as the keeper and prints it (say the template in the call itself, with `-o go-template=`, `-o jsonpath=` or `-o custom-columns=`)";
	}
	if (writesKuberc(parts.path)) {
		return "`kubectl kuberc` writes change the preferences every later call is read by, and can name a server for the token";
	}
	if (verb !== "config") return undefined;
	if (second !== undefined && !KUBE_CONFIG_PASSES.has(second)) {
		return "`kubectl config` writes other than `use-context` change the settings every later call is read by, or name a server or a program for the token";
	}
	return second === "view" && parts.flags.some((flag) => !VIEW_FLAGS.test(flag))
		? "`kubectl config view` is passed with `--minify` and `--output` alone: `--raw` and `--flatten` print the credentials kubectl keeps"
		: undefined;
}
