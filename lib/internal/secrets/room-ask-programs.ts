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
 * The rules that sought a spelling still stand before this one; those
 * the list leaves nothing to reach are the next change's to take out.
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
 * pulumi (they run what a folder's files say).
 *
 * What main already refuses is not said twice: wget's `--use-askpass`
 * and `-e`, and curl's `-K`, are room-ask-production.ts's.
 */

import {
	type Given,
	optionsOf,
	readCall,
	said,
	unreadSays,
} from "./room-ask-options.ts";
import { type Reach, reaches } from "./room-ask-reaches.ts";

/** Why a call is refused, said after what it would run. */
const HANDS_BACK = "would hand a credential of Joel's back to the room";
const SETS_UP = "would change how the program is set up at home";
const RUNS = "would run a program at home that the command doesn't show";
const READS_UNSAID = `reads what a file names and the command doesn't, a secret perhaps, and so ${HANDS_BACK}`;
const OPENS =
	"would open a port on this machine that anything here could reach as Joel";

/** What a call may not be, where its words begin with `at`. */
interface Held {
	/** The words a call begins with for this to hold it; none holds every call. */
	readonly at: readonly string[];
	/** The only words that may follow them. */
	readonly only?: readonly string[];
	/** Words that may not follow them. */
	readonly not?: readonly string[];
	/**
	 * Whether a word of `not` is refused wherever it stands after them:
	 * for a program whose options may take the next word, so which word
	 * is its verb's can't be told.
	 */
	readonly anywhere?: boolean;
	/** Whether nothing may follow `--`. */
	readonly endsAtDashes?: boolean;
	/** Options, as written, that may not be given with them. */
	readonly given?: readonly string[];
	/** How a word is written that may stand nowhere in such a call. */
	readonly naming?: RegExp;
	readonly why: string;
}

/**
 * What a program keeps that a room may make or remove and the program
 * never prints for it: the cluster's secrets, for kubectl. What a
 * program the room starts in the cluster reads is not this rule's: a
 * pod may mount a secret and print it, by the cluster's own access
 * rules (the round on #2777). A token made as a secret
 * and read back is one of Joel's rights that doesn't expire, and any
 * secret read is a credential handed to the room (the round on
 * #2771, D, and HBZALA's ruling on it). `get` with no output option
 * stays: its table is a name, a type, a count and an age, and whether
 * a secret is there is what a room most often needs. `describe` is
 * held: it prints a service account's token whole. An order by a
 * field is held with the output options: beside secrets a room wrote,
 * the order tells a value a letter at a time.
 */
interface Keeps {
	/** How a word of the call's own names it: alone, in a list, by a name or by its group. */
	readonly names: RegExp;
	/** What it is, as a refusal says it. */
	readonly what: string;
	/** The only first words that may stand in a call that names it. */
	readonly but: readonly string[];
	/** First words that speak of its kind and read none of them. */
	readonly about: readonly string[];
	/** The first word that lists it and shows no value, given none of `shown`. */
	readonly lists: string;
	/** The options, as written, that have `lists` show more than its table. */
	readonly shown: readonly string[];
	/** The options that name what a call works on in a file. */
	readonly unsaid: readonly string[];
	/** The options that have a call print what it worked on, and the one value that prints its name alone. */
	readonly printed: readonly string[];
	readonly plain: string;
	/** The first words that hand the words past `--` to a program in the cluster. */
	readonly handsOn: readonly string[];
}

/** What a listed program may be asked for. */
interface Listed extends Reach {
	/** The first words its call may have, where it is held to some. */
	readonly verbs?: readonly string[];
	readonly held?: readonly Held[];
	readonly keeps?: Keeps;
}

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
		],
	},
	// gcloud's products, less those that run a program at home
	// (`emulators`, `ai-platform`, `cloud-shell`, `docker`, `source`,
	// `interactive`) or change it (`components`, `init`).
	gcloud: {
		verbs: [
			"auth",
			"config",
			"projects",
			"organizations",
			"iam",
			"services",
			"compute",
			"container",
			"run",
			"functions",
			"app",
			"storage",
			"secrets",
			"kms",
			"sql",
			"pubsub",
			"logging",
			"monitoring",
			"artifacts",
			"builds",
			"deploy",
			"dns",
			"scheduler",
			"tasks",
			"redis",
			"spanner",
			"firestore",
			"datastore",
			"bigtable",
			"dataflow",
			"dataproc",
			"composer",
			"endpoints",
			"api-gateway",
			"certificate-manager",
			"resource-manager",
			"asset",
			"billing",
			"eventarc",
			"workflows",
			"batch",
			"filestore",
			"memcache",
			"identity",
			"network-connectivity",
			"network-services",
			"network-security",
			"service-directory",
			"recommender",
			"scc",
			"info",
			"version",
		],
		held: [
			{ at: ["auth"], only: ["list"], why: HANDS_BACK },
			{ at: ["config"], not: ["config-helper"], why: HANDS_BACK },
			{
				at: ["config"],
				not: ["set", "unset", "configurations"],
				why: SETS_UP,
			},
			// Wherever gcloud takes them: `get-credentials` writes the
			// kubeconfig for a cluster of any kind, `config-ssh` writes
			// ssh's settings, and the words past `--` are handed to the
			// ssh or scp it runs (the round on #2758, C, D). `sql connect`
			// runs the database's own client.
			{
				at: [],
				not: ["get-credentials", "config-ssh"],
				anywhere: true,
				why: SETS_UP,
			},
			{ at: [], endsAtDashes: true, why: RUNS },
			{ at: ["sql"], not: ["connect"], why: RUNS },
			// Programs gcloud itself starts at home: its ssh and scp
			// run as Joel, on his keys and agent, and run a room's
			// words on another machine, a wider reach than a pod's
			// (the hold on #2785, and HBZALA's ruling on it). Refused
			// here, such a call is no listed one, so every word of it
			// is sought as a program's name, as before 4 December.
			// `copy-files` is scp by its older name, and `compute
			// diagnose` runs ssh into instances for every verb but the
			// one that asks the API for logs (HBZALA's probes of #2785,
			// and the round on #2796 for sosreport: main let all by).
			{
				at: [],
				not: ["ssh", "scp", "copy-files", "connect-to-serial-port"],
				anywhere: true,
				why: RUNS,
			},
			{ at: ["compute", "diagnose"], only: ["export-logs"], why: RUNS },
			// A key on Joel's own OS Login profile logs in as him on
			// every machine that takes it, names no project and
			// outlasts the ask (HBZALA's ruling on #2796).
			{
				at: ["compute", "os-login"],
				only: ["describe-profile", "ssh-keys"],
				why: HANDS_BACK,
			},
			{
				at: ["compute", "os-login", "ssh-keys"],
				only: ["list", "describe"],
				why: HANDS_BACK,
			},
			// A secret's value, which gcloud prints for no room, as
			// kubectl prints none of a cluster's.
			{ at: ["secrets", "versions"], not: ["access"], why: HANDS_BACK },
			// What a key within Joel's reach opens or signs (HBZALA's
			// rows on the round on #2777): the plaintext is printed, or
			// written where the room names, and a signature is what
			// iam's `sign-blob` makes. `decapsulate` is held with them
			// whatever it prints (HBZALA, the round on #2781).
			{
				at: ["kms"],
				not: [
					"decrypt",
					"asymmetric-decrypt",
					"raw-decrypt",
					"decapsulate",
					"asymmetric-sign",
					"mac-sign",
				],
				why: HANDS_BACK,
			},
			// Verbs that make a credential and print it (HBZALA's finding
			// on #2766): a token of Joel's own account, a key or a
			// signature of a service account's, a password.
			{
				at: [],
				not: [
					"generate-login-token",
					"sign-jwt",
					"sign-blob",
					"reset-windows-password",
					"get-auth-string",
					"get-key-string",
					"sign-url",
				],
				anywhere: true,
				why: HANDS_BACK,
			},
			{
				at: ["iam", "service-accounts", "keys"],
				not: ["create"],
				why: HANDS_BACK,
			},
			// The round on #2771, A: an API key, a storage key and a
			// database's client certificate are made and printed too.
			{ at: ["services", "api-keys"], not: ["create"], why: HANDS_BACK },
			{ at: ["storage", "hmac"], not: ["create"], why: HANDS_BACK },
			{
				at: ["sql", "ssl", "client-certs"],
				not: ["create"],
				why: HANDS_BACK,
			},
			{ at: ["sql", "ssl-certs"], not: ["create"], why: HANDS_BACK },
			// A port opened at home is no use to a room, and is Joel's
			// access for whatever else is here (the round on #2766, H).
			{
				at: [],
				not: ["proxy", "start-iap-tunnel"],
				anywhere: true,
				why: OPENS,
			},
		],
	},
	gsutil: {
		held: [
			{ at: [], not: ["config"], why: SETS_UP },
			{ at: ["hmac"], not: ["create"], why: HANDS_BACK },
			{ at: [], not: ["signurl"], why: HANDS_BACK },
		],
	},
	bq: { held: [{ at: [], not: ["init"], why: SETS_UP }] },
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
		held: [{ at: ["repo"], only: ["list", "ls"], why: SETS_UP }],
		registries: "oci",
	},
	crane: {
		held: [{ at: [], not: ["auth"], why: HANDS_BACK }],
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

/** gcloud's release tracks, which come before a product's name. */
const TRACK = /^(alpha|beta|preview)$/;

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

/** The words a call's rules begin at: past gcloud's release track. */
function verbsOf(program: string, path: readonly string[]): readonly string[] {
	return program === "gcloud" && TRACK.test(path[0] ?? "")
		? path.slice(1)
		: path;
}

/**
 * Why `words`, a call of `program`'s read as beginning with `path`,
 * breaks `held`, or nothing.
 */
function breaks(
	program: string,
	held: Held,
	path: readonly string[],
	words: readonly string[],
	given: readonly Given[],
): string | undefined {
	const verbs = verbsOf(program, path);
	if (!held.at.every((word, at) => verbs[at] === word)) return undefined;
	const after = verbs.slice(held.at.length);
	const next = after[0];
	const begins = [program, ...held.at].join(" ");
	if (held.only && !(next !== undefined && held.only.includes(next))) {
		return `its command has ${begins} run ${next === undefined ? "with no word after it" : said(next)}, where only ${held.only.join(", ")} may be asked of it, and any other ${held.why}`;
	}
	const refused = (held.anywhere ? words : after.slice(0, 1)).find((word) =>
		held.not?.includes(word),
	);
	if (refused !== undefined) {
		return `its command has ${begins} run ${refused}, which ${held.why}`;
	}
	if (held.endsAtDashes && words.includes("--")) {
		return `its command gives ${begins} words past --, which ${held.why}`;
	}
	const option = given.find((one) => held.given?.includes(one.name));
	if (option !== undefined) {
		return `its command gives ${begins} ${option.name}, which ${held.why}`;
	}
	// Read as a path is: `//` and `/./` are `/`.
	const named = words.find((word) =>
		held.naming?.test(word.replaceAll(/\/(?:\.?\/)+/g, "/")),
	);
	return named === undefined
		? undefined
		: `its command gives ${begins} ${said(named)}, which ${held.why}`;
}

/** `/dev/null` and `/dev/stdin`, where either is all a word or its value names. */
const NOTHING_OF_HOMES = /(^|[=@]|^-[A-Za-z0-9#:]+)\/dev\/(?:null|stdin)$/;

/**
 * How a word names a path outside the folder a command runs in: from
 * the root or a home folder, at the word's start, after `=` or `@`,
 * or after short options written against it (`-o/etc/x`, `-4o/x`:
 * until the round on #2758 only letters were read as such); after a
 * colon that begins no address (`dir:/x`, `pod:/x`); through a `..`
 * part; or as a `file:` address.
 */
const OUTSIDE: readonly RegExp[] = [
	/(?:^|[=@]|^-[A-Za-z0-9#:]+)\//,
	/(?:^|[=@]|^-[A-Za-z0-9#:]+)~[A-Za-z0-9._-]*(?:\/|$)/,
	/:\/(?!\/)/,
	/(?:^|[/=@:]|^-[A-Za-z0-9#:]+)\.\.(?:\/|$)/,
	/(?:^|[^A-Za-z])file:/i,
];

/** Whether `word` names a path outside the folder its command runs in. */
function namesOutside(word: string): boolean {
	const read = word.replace(NOTHING_OF_HOMES, "$1");
	return OUTSIDE.some((outside) => outside.test(read));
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
