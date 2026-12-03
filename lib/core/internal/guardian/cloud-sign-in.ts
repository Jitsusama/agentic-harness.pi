/**
 * The cloud calls that hand the sign-in itself to their caller, or run
 * a program of the caller's choosing as the account that keeps it: what
 * a door refuses where the sign-in is kept from the callers it serves.
 *
 * Where a token is kept under an account of its own, and gcloud and
 * kubectl run as that account for callers who can't read it, a caller
 * gets the token back by asking the tool for it (`gcloud auth
 * print-access-token`), by pointing the tool somewhere that receives it
 * (a proxy or an endpoint set with `gcloud config set`), or by having
 * the tool start something local (an editor, an interactive shell, a
 * component's installer, git). These are the ways known here. It is a
 * list, so it holds only what it names: a way it misses passes, and
 * what closes those is a door that puts the token on each request
 * itself and never runs the tool with it.
 *
 * A group is looked for among a call's first words: every word that
 * may be a flag's value, and the first that can't be. So `gcloud
 * --project x auth print-access-token` is found, and `gcloud compute
 * instances describe auth` isn't. A value that reads as a group is
 * refused in its place; written `--flag=value` it reads as itself.
 */

import { programName } from "./cloud-shell.ts";

/** gcloud's release tracks, which come before a group's name. */
const TRACK = /^(alpha|beta|preview)$/;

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

/**
 * Why a program run with `argv`, its own name first, isn't run where
 * the sign-in is kept from its caller, or nothing where no way known
 * here hands it over.
 */
export function handsOverSignIn(argv: readonly string[]): string | undefined {
	const program = programName(argv[0] ?? "");
	const words = argv.slice(1);
	if (program === "gcloud") return gcloudHandsOver(words);
	if (program === "kubectl") return kubectlHandsOver(words);
	return undefined;
}

/**
 * A call's words that aren't flags, each with whether it may be a
 * flag's value: the word straight after a flag written with no `=`.
 * Past a `--` every word is the command's own, so a group named
 * there is still found; gcloud 594 refuses a `--` before its command,
 * and a tool that took one would be read the same way.
 */
function bareWords(
	words: readonly string[],
): { word: string; at: number; maybeValue: boolean }[] {
	const bare: { word: string; at: number; maybeValue: boolean }[] = [];
	let after = false;
	let own = false;
	for (const word of words) {
		if (word === "--" && !own) {
			own = true;
			after = false;
			continue;
		}
		if (!own && word.startsWith("-") && word !== "-") {
			after = !word.includes("=");
			continue;
		}
		bare.push({ word, at: bare.length, maybeValue: after });
		after = false;
	}
	return bare;
}

/**
 * Where a call's command may start: each word that may be a flag's
 * value, and the first that can't be.
 */
function starts(
	bare: readonly { word: string; at: number; maybeValue: boolean }[],
): number[] {
	const found: number[] = [];
	for (const { at, maybeValue } of bare) {
		found.push(at);
		if (!maybeValue) break;
	}
	return found;
}

/** A gcloud call's group is read past any track that comes before it. */
function gcloudHandsOver(words: readonly string[]): string | undefined {
	const bare = bareWords(words);
	for (const at of starts(bare)) {
		const rest = bare
			.slice(at)
			.map((entry) => entry.word)
			.filter((word) => !TRACK.test(word));
		const why = gcloudGroupHandsOver(rest);
		if (why) return why;
	}
	return undefined;
}

/** Why a gcloud command, its group first, hands the sign-in over. */
function gcloudGroupHandsOver(path: readonly string[]): string | undefined {
	const [group, verb, third] = path;
	if (group === undefined) return undefined;
	if (group === "auth") {
		return verb === "list"
			? undefined
			: "`gcloud auth` prints, replaces or logs in the sign-in itself";
	}
	if (group === "config") return gcloudConfigHandsOver(verb, third);
	if (LOCAL_GROUPS.has(group)) {
		return group === "components" && verb === "list"
			? undefined
			: `\`gcloud ${group}\` starts a program on this machine or rewrites the tool`;
	}
	if (group === "source" && path.includes("clone")) {
		return "`gcloud source repos clone` runs git with the sign-in as its credential";
	}
	if (group === "sql" && path.includes("connect")) {
		return "`gcloud sql connect` starts a database client on this machine, which can run a shell";
	}
	return undefined;
}

function gcloudConfigHandsOver(
	verb: string | undefined,
	third: string | undefined,
): string | undefined {
	if (verb === undefined || CONFIG_READS.has(verb)) return undefined;
	if (verb === "config-helper") {
		return "`gcloud config config-helper` prints the sign-in's token";
	}
	if (verb === "set" || verb === "unset") {
		return third !== undefined && POINTING.has(third)
			? undefined
			: "`gcloud config set` of anything but a project, zone or region can send the token through a proxy or to another endpoint";
	}
	if (verb === "configurations") {
		return third === undefined || CONFIGURATION_READS.has(third)
			? undefined
			: "`gcloud config configurations` swaps the settings every later call is read by";
	}
	return `\`gcloud config ${verb}\` isn't a read of the settings`;
}

function kubectlHandsOver(words: readonly string[]): string | undefined {
	const bare = bareWords(words);
	const edits = starts(bare).some((at) => bare[at]?.word === "edit");
	return edits
		? "`kubectl edit` opens an editor on this machine, which can run a shell"
		: undefined;
}
