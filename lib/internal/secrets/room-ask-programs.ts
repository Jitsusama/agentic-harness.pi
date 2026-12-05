/**
 * The programs a session on another machine may ask to run with a
 * secret, and what it may ask of each (room-ask.ts).
 *
 * Until 4 December any program could be asked for, and what its words
 * might do was sought in how they were spelled. Six rounds of review
 * each found another spelling, because what a program does with its
 * words is the program's to say: git runs an alias, tmux and make
 * hand a word to a shell, python reads one as a script. So the door
 * now opens the other way. A room asks only for a program listed
 * here, named bare, as the command itself or as the one plain command
 * of `sh -c` (room-ask-plain.ts), and every other is refused by name.
 * The list is asked first (room-ask-command.ts), and the rules that
 * sought a tool's or a shell's name by its spelling are gone.
 *
 * To let rooms ask for another program, add its name to
 * `MAY_BE_ASKED` with `{}`: one line, and no rule to write; it takes
 * no option until some are listed for it (room-ask-options.ts). What a
 * room asked for and was refused is counted at home by its name
 * (room-ask-unlisted.ts), so the list grows from what rooms asked.
 * A publish is the likeliest first: npm, cargo, cachix and nix are
 * not here yet, since none was asked for and each runs what a folder
 * holds, where the ask's own folder is empty.
 *
 * A listed program is held to three things more, each a principle
 * with the instances known (HBZALA's ruling on the door, 4 December):
 *
 * - No verb hands a credential of Joel's back to the room: the
 *   command's output is the room's to read, and only the secret asked
 *   for is masked in it.
 * - No verb changes how a program is set up at home: an ask leaves
 *   home as it found it.
 * - No option names a program to run at home, and no first word is
 *   one a program would look for a plugin by.
 * - No option names the server or daemon a program speaks to, since
 *   it would be sent the credential the program keeps for its own.
 *
 * A rule reads a word where the program reads it. A word after an
 * option may be that option's value or the program's next word, and
 * only the program knows which, so a call is read both ways and held
 * by every reading: `kubectl -n get config view --raw` is `config
 * view` in the namespace `get` (HBZALA's finding on #2758).
 *
 * A room writes only the options listed for a program
 * (room-ask-options.ts), each by its whole name; a rule still reads a
 * call both ways, so a row there that says an option takes no value
 * where it takes one moves no verb.
 *
 * A program that fetches is asked only for an https address of a host
 * named with a dot and none at home, and an image tool only for a
 * registry that is none of home's (room-ask-reaches.ts).
 *
 * And no word names a path outside the ask's own folder: the room has
 * no files at home, so a path from the root, from a home folder or
 * through `..`, and a `file:` address, could only be one of Joel's.
 *
 * Left off, each for its reason: git (its verbs take options that
 * name a program, it reads an option's name cut short, and nothing
 * run in an empty folder at home needs it), terraform, tofu and
 * pulumi (they run what a folder's files say). A shell, `env` and
 * a program that runs its words (`timeout`, `watch`, `xargs`, `ssh`)
 * are off it for good (room-ask-plain.ts), and the answer to each is
 * the call written bare. The count will name them all the same,
 * since rooms ask for them, but for sh, bash and dash, which are
 * counted never (room-ask-command.ts).
 *
 * What the production reading refuses of a listed call is not said
 * twice: wget's `--use-askpass` and `-e`, and curl's `-K`, are
 * room-ask-production.ts's.
 */

import { GCLOUD } from "./room-ask-gcloud.ts";
import {
	breaks,
	HANDS_BACK,
	OPENS,
	READS_UNSAID,
	RUNS,
	SETS_UP,
	verbsOf,
} from "./room-ask-held.ts";
import type { Listed } from "./room-ask-listed.ts";
import { optionsOf, readCall, said, unreadSays } from "./room-ask-options.ts";
import { namesOutside } from "./room-ask-outside.ts";
import { addressesOf, reaches } from "./room-ask-reaches.ts";
import { methodSent } from "./room-ask-sends.ts";
import { dataOf, joined, joinedBare } from "./room-ask-sent-words.ts";

/**
 * An image tool: what it does with a registry and nothing more, since
 * after `run`, `exec` or `build` its words are a program's the image
 * holds. `login` and `logout` change what home's registries take.
 */
const REGISTRY: Listed = {
	verbs: [
		"pull",
		"push",
		"tag",
		"images",
		"manifest",
		"inspect",
		"search",
		"image",
	],
	held: [
		{
			at: ["image"],
			only: ["pull", "push", "tag", "inspect", "ls", "list", "history"],
			why: RUNS,
		},
	],
	images: true,
	registries: "named",
};

/** docker, whose daemon is asked only for a registry listed for it (room-ask-reaches.ts). */
const DAEMON: Listed = { ...REGISTRY, registries: "listed" };

/** The options of kubectl's that have a command print more than its table. */
const OUTPUT = ["--output", "-o", "--template", "--show-managed-fields"];

/** curl and wget: each word that is no option is an address. */
const FETCHES: Listed = { fetches: "every" };

/** httpie and xh: one word is the address, the rest what is sent. */
const FETCHES_ONE: Listed = { fetches: "one" };

const MAY_BE_ASKED: Readonly<Record<string, Listed>> = {
	curl: FETCHES,
	wget: FETCHES,
	xh: FETCHES_ONE,
	http: FETCHES_ONE,
	https: FETCHES_ONE,
	// gh's own commands, so no alias or extension is run by a first
	// word; `auth` prints Joel's token, `config` and `alias` write his
	// settings, `repo` and `gist` hand words to git, `codespace` runs
	// commands elsewhere. `pr checkout`, `pr create` and `issue
	// develop` run git or an editor, and `--web` a browser.
	gh: {
		verbs: [
			"api",
			"release",
			"pr",
			"issue",
			"run",
			"workflow",
			"search",
			"secret",
			"variable",
			"label",
		],
		held: [
			{
				at: ["pr"],
				not: ["checkout", "co", "create", "new"],
				anywhere: true,
				why: RUNS,
			},
			{ at: ["issue"], not: ["develop"], anywhere: true, why: RUNS },
			// A key or an address put on Joel's own account signs in, or
			// signs, as him wherever he may, names no repo and outlasts
			// the ask: the write `gh ssh-key add` makes, which is on
			// no list, made by `api` (HBZALA's ruling of 4 December).
			// A call with no method and no field only lists them.
			{
				at: ["api"],
				naming:
					/(?:^|\/)user\/(?:keys|gpg_keys|ssh_signing_keys|emails)(?:[/?#]|$)/i,
				namedWith: [
					"--method",
					"-X",
					"--field",
					"-F",
					"--raw-field",
					"-f",
					"--input",
				],
				why: HANDS_BACK,
			},
			// A token that registers a runner, or takes one away, is
			// printed in the answer (the same ruling).
			{
				at: ["api"],
				naming:
					/(?:^|\/)actions\/runners\/(?:registration-token|remove-token|generate-jitconfig)(?:[/?#]|$)/i,
				why: HANDS_BACK,
			},
		],
	},
	gcloud: GCLOUD,
	gsutil: {
		held: [
			{ at: [], not: ["config", "update"], why: SETS_UP },
			{ at: ["hmac"], not: ["create"], why: HANDS_BACK },
			{ at: [], not: ["signurl"], why: HANDS_BACK },
		],
	},
	bq: {
		held: [
			{ at: [], not: ["init"], why: SETS_UP },
			{ at: [], not: ["shell"], why: RUNS },
		],
	},
	// kubectl's own commands: any other first word is a plugin it looks
	// for on the path. `edit` and `edit-last-applied` run an editor,
	// and `proxy` and `port-forward` open Joel's access to whatever
	// is on this machine, on a port no room can reach.
	kubectl: {
		verbs: [
			"get",
			"describe",
			"logs",
			"top",
			"explain",
			"api-resources",
			"api-versions",
			"version",
			"config",
			"auth",
			"cluster-info",
			"diff",
			"events",
			"wait",
			"apply",
			"create",
			"delete",
			"patch",
			"replace",
			"scale",
			"rollout",
			"annotate",
			"label",
			"set",
			"exec",
			"run",
			"attach",
			"cp",
			"debug",
			"drain",
			"cordon",
			"uncordon",
			"taint",
			"expose",
			"autoscale",
			"certificate",
		],
		held: [
			{
				at: ["config"],
				only: ["view", "get-contexts", "current-context"],
				why: SETS_UP,
			},
			{ at: [], not: ["edit-last-applied"], anywhere: true, why: RUNS },
			{ at: ["create"], not: ["token"], why: HANDS_BACK },
			// An approved request is a client certificate under Joel's
			// rights (the round on #2771, D).
			{ at: ["certificate"], not: ["approve"], why: HANDS_BACK },
			// HBZALA's ruling on the same round. Joel's own cluster
			// credentials, in a shape of the room's choosing.
			{ at: ["config", "view"], given: OUTPUT, why: HANDS_BACK },
			// What is read is named in a file, not in the command.
			{ at: ["get"], given: ["--filename", "-f"], why: READS_UNSAID },
			{ at: ["describe"], given: ["--filename", "-f"], why: READS_UNSAID },
			{
				at: ["apply", "view-last-applied"],
				given: ["--filename", "-f"],
				why: READS_UNSAID,
			},
			// Where a pod keeps its service account's token, as it is
			// plainly written: a catch, not a wall, since a pattern or a
			// folder above it names it too. What a program run in a pod
			// reads is the pod's own road.
			{ at: [], naming: /(?:^|[/:])run\/secrets(?:\/|$)/i, why: HANDS_BACK },
		],
		keeps: {
			names: /(?:^|,)secrets?(?:[./,]|$)/i,
			what: "a secret of the cluster's",
			but: ["create", "delete"],
			about: ["explain", "auth"],
			lists: "get",
			// A label is a place a value may have been copied to by an
			// earlier ask (`patch` by a file), so its columns are held
			// with the output options.
			shown: [...OUTPUT, "--sort-by", "--label-columns", "-L", "--show-labels"],
			unsaid: ["--filename", "-f"],
			// `--list` prints a file's object's annotations, the last
			// applied among them, which holds a secret's values.
			printed: [...OUTPUT, "--list"],
			plain: "name",
			handsOn: ["exec", "run", "debug", "attach"],
		},
	},
	// helm's own commands, less those that work on a folder's files:
	// any other first word is a plugin's.
	helm: {
		verbs: [
			"env",
			"get",
			"history",
			"install",
			"list",
			"ls",
			"pull",
			"push",
			"repo",
			"rollback",
			"search",
			"show",
			"status",
			"template",
			"test",
			"uninstall",
			"upgrade",
			"version",
		],
		held: [
			{ at: ["repo"], only: ["list", "ls"], why: SETS_UP },
			// A release's Secret objects printed whole, as `kubectl get
			// secret -o yaml` would. `values` stays: what a person typed
			// at install, the grade of a deployment's settings (HBZALA's
			// ruling of 4 December).
			{
				at: ["get"],
				only: ["values", "notes", "metadata"],
				why: HANDS_BACK,
			},
			// A chart of the room's own may `lookup` any Secret and print
			// it with nothing deployed, where helm asks the cluster while
			// rendering: by `--dry-run=server`, helm 3.13's. A bare
			// `--dry-run` asks no cluster by helm's own page on lookup,
			// which answers empty there; no helm was run to see it (the
			// same ruling, and the round on #2801).
			{ at: [], naming: /^--dry-run=.*server/i, why: HANDS_BACK },
			// As json or yaml, `status` prints the release whole, its
			// manifest and hooks among it; its table prints neither and
			// is what it shows unasked (HBZALA's probe of #2801).
			{ at: ["status"], given: ["--output", "-o"], why: HANDS_BACK },
		],
		registries: "oci",
	},
	crane: {
		held: [
			{ at: [], not: ["auth"], why: HANDS_BACK },
			// `registry serve` is a registry on a port at home.
			{ at: [], not: ["registry"], why: OPENS },
		],
		registries: "named",
	},
	skopeo: {
		held: [{ at: [], not: ["login", "logout"], why: SETS_UP }],
		images: true,
		registries: "named",
	},
	docker: DAEMON,
	podman: REGISTRY,
	nerdctl: REGISTRY,
	buildah: REGISTRY,
};

/** The programs a room may ask for, as a refusal lists them. */
const LISTED = Object.keys(MAY_BE_ASKED).join(", ");

/** The most steps taken in reading a call's words every way. */
const READ_MOST = 20_000;

/**
 * Every way the first `depth` words of a call that aren't options may
 * be read, the one that takes no word for an option's value first; or
 * nothing where there are more ways than are read. A word that starts
 * with no dash after an option written with no `=` is read both as
 * that option's value and as the call's next word, and every word past
 * `--` is the call's.
 */
function readings(
	words: readonly string[],
	depth: number,
): string[][] | undefined {
	const found = new Map<string, string[]>();
	const ahead: { at: number; path: string[] }[] = [{ at: 0, path: [] }];
	for (let steps = 0; ahead.length > 0; steps += 1) {
		if (steps > READ_MOST) return undefined;
		const here = ahead.pop();
		if (here === undefined) break;
		const { at, path } = here;
		const word = words[at];
		if (path.length >= depth || word === undefined) {
			found.set(JSON.stringify(path), path);
		} else if (word === "--") {
			const whole = [...path, ...words.slice(at + 1)].slice(0, depth);
			found.set(JSON.stringify(whole), whole);
		} else if (!word.startsWith("-")) {
			ahead.push({ at: at + 1, path: [...path, word] });
		} else {
			const next = words[at + 1];
			if (!word.includes("=") && next !== undefined && !next.startsWith("-")) {
				ahead.push({ at: at + 2, path });
			}
			ahead.push({ at: at + 1, path });
		}
	}
	return [...found.values()];
}

/** How many of a call's words the rules for `program` read. */
function depthOf(program: string, listed: Listed): number {
	const deepest = Math.max(
		0,
		...(listed.held ?? []).map((held) => held.at.length),
	);
	return deepest + (program === "gcloud" ? 2 : 1);
}

/** Why a command isn't one a room may ask for, and the program where that is why. */
export interface NotAsked {
	readonly why: string;
	/**
	 * The program asked for, where it is refused for being on no list
	 * and is named as a program is: what the count at home is kept by.
	 */
	readonly unlisted?: string;
}

/** What a refusal says where a word after an option was read two ways. */
const APART =
	"a word after an option is read both as its value and as the program's next word, so a value is written against its option (--namespace=x)";

/** A program's name as one is written: no path, no option, nothing to show oddly. */
const NAMES_A_PROGRAM = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,63}$/;

/** What a fetching program's call sends, by this list's reading of it. */
export interface Fetched {
	readonly program: string;
	/** Its method, or nothing where httpie or xh is written none. */
	readonly method: string | undefined;
	readonly addresses: readonly string[];
	/**
	 * curl's data as it joins it, a body or what `--get` puts in the
	 * address: as written, and with a piece read from a file as nothing.
	 */
	readonly data: readonly string[];
	/** Whether it is httpie or xh, which take one address. */
	readonly one: boolean;
}

/**
 * What `call` sends where its program is one that fetches and its
 * options can be read, or nothing: the method by this list's own
 * reading (`methodSent`, room-ask-sends.ts) and the addresses it is
 * sent to, with curl's data as curl joins it.
 */
export function fetched(call: readonly string[]): Fetched | undefined {
	const [program = "", ...words] = call;
	const listed = Object.hasOwn(MAY_BE_ASKED, program)
		? MAY_BE_ASKED[program]
		: undefined;
	if (listed?.fetches === undefined) return undefined;
	const read = readCall(words, optionsOf(program));
	if (!("words" in read)) return undefined;
	return {
		program,
		method: methodSent(program, listed.fetches === "one", read),
		addresses: addressesOf(listed, read),
		data:
			program === "curl"
				? [joined(dataOf(read)), joinedBare(dataOf(read))]
				: [],
		one: listed.fetches === "one",
	};
}

/**
 * Why `call`, the words of a command's one call, isn't what a room
 * may ask for, or nothing where it is: a listed program named bare,
 * with a first word and options the list lets by, and no word naming
 * a path outside the ask's own folder.
 */
export function notAsked(call: readonly string[]): NotAsked | undefined {
	const [program = "", ...words] = call;
	if (program.includes("/")) {
		return {
			why: `its command names its program by a path (${said(program)}), and a room may ask for one only by its name, one of ${LISTED}`,
		};
	}
	const listed = Object.hasOwn(MAY_BE_ASKED, program)
		? MAY_BE_ASKED[program]
		: undefined;
	if (listed === undefined) {
		return {
			why: `its command runs ${said(program)}, which isn't among the programs a room may ask to run with a secret (${LISTED}); one is added by a line in lib/internal/secrets/room-ask-programs.ts`,
			...(NAMES_A_PROGRAM.test(program) ? { unlisted: program } : {}),
		};
	}
	const options = optionsOf(program);
	const read = readCall(words, options);
	if (!("words" in read)) return { why: unreadSays(program, read) };
	const ways =
		listed.verbs || listed.held
			? readings(words, depthOf(program, listed))
			: [[]];
	if (ways === undefined) {
		return {
			why: `its command writes more options apart from their values than are read; ${APART}`,
		};
	}
	// More ways than one: a refusal of a word that may not be the one
	// the room meant says how to write the one it did.
	const apart = ways.length > 1 ? `; ${APART}` : "";
	const [asWritten] = ways;
	for (const path of ways) {
		const verb = verbsOf(program, path)[0];
		if (listed.verbs && !(verb !== undefined && listed.verbs.includes(verb))) {
			return {
				why: `its command has ${program} run ${verb === undefined ? "with no word after it" : said(verb)}, which isn't among what a room may ask of ${program} (${listed.verbs.join(", ")})${apart}`,
			};
		}
		for (const held of listed.held ?? []) {
			const why = breaks(program, held, path, words, read.given);
			if (why !== undefined) {
				return { why: path === asWritten ? why : `${why}${apart}` };
			}
		}
	}
	// Among the call's own words: those past the `--` that ended its
	// options are a program's in the cluster only for a verb that
	// hands them on, and are what the verb works on for every other
	// (the round on #2777: `get -o yaml -- secret x` passed). A call is
	// held by every reading of its first word.
	const { keeps } = listed;
	const handed = ways.every((path) =>
		keeps?.handsOn.includes(verbsOf(program, path)[0] ?? ""),
	);
	const kept = read.words
		.slice(0, read.words.length - (handed ? read.past : 0))
		.find((word) => keeps?.names.test(word));
	const shown = read.given.find((one) => keeps?.shown.includes(one.name));
	const reads = ways
		.map((path) => verbsOf(program, path)[0] ?? "")
		.find(
			(verb) =>
				!(
					keeps?.but.includes(verb) ||
					keeps?.about.includes(verb) ||
					(verb === keeps?.lists && shown === undefined)
				),
		);
	// A file's object, a secret perhaps, printed whole by the verb
	// that wrote it: the second `apply` of a token's secret prints
	// the token.
	const unsaid = read.given.find((one) => keeps?.unsaid.includes(one.name));
	const printed = read.given.find(
		(one) => keeps?.printed.includes(one.name) && one.value !== keeps.plain,
	);
	if (keeps && unsaid !== undefined && printed !== undefined) {
		return {
			why: `its command gives ${program} ${unsaid.name} with ${printed.name}, which ${READS_UNSAID}; what a file names is printed by its name alone (--output=${keeps.plain})`,
		};
	}
	if (keeps && kept !== undefined && reads !== undefined) {
		const how = reads === keeps.lists && shown ? ` with ${shown.name}` : "";
		return {
			why: `its command has ${program} ${said(reads)} ${keeps.what} (${said(kept)})${how}, which ${HANDS_BACK}; a room's ask may ${keeps.but.join(" or ")} one, or ${keeps.lists} one with no output option, and has ${program} print no value of one`,
		};
	}
	const outside = words.find(namesOutside);
	if (outside !== undefined) {
		return {
			why: `its command names a path outside its own folder (${said(outside)}), and a room has no files at home; an address's path is written with no / before it (gh api repos/o/r)`,
		};
	}
	const why = reaches(program, listed, options, read);
	return why === undefined ? undefined : { why };
}
