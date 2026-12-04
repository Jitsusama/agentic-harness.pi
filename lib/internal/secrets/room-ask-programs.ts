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
 * `MAY_BE_ASKED` with `ANY`: one line, and no rule to write. What a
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

/** Why a call is refused, said after what it would run. */
const HANDS_BACK = "would hand a credential of Joel's back to the room";
const SETS_UP = "would change how the program is set up at home";
const RUNS = "would run a program at home that the command doesn't show";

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
	/** Options the call may not hold, by name or by how one starts. */
	readonly without?: readonly string[];
	/** Whether nothing may follow `--`. */
	readonly endsAtDashes?: boolean;
	readonly why: string;
}

/** What a listed program may be asked for. */
interface Listed {
	/** The first words its call may have, where it is held to some. */
	readonly verbs?: readonly string[];
	readonly held?: readonly Held[];
}

/** A program asked for with any words: the line to add one by. */
const ANY: Listed = {};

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
};

const MAY_BE_ASKED: Readonly<Record<string, Listed>> = {
	curl: ANY,
	wget: ANY,
	xh: ANY,
	http: ANY,
	https: ANY,
	// gh's own commands, so no alias or extension is run by a first
	// word; `auth` prints Joel's token, `config` and `alias` write his
	// settings, `repo` and `gist` hand words to git, `codespace` runs
	// commands elsewhere. `pr checkout` and `pr create` run git or an
	// editor.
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
		],
	},
	gcloud: {
		held: [
			{ at: ["auth"], only: ["list"], why: HANDS_BACK },
			{ at: ["config"], not: ["config-helper"], why: HANDS_BACK },
			{
				at: ["config"],
				not: ["set", "unset", "configurations"],
				why: SETS_UP,
			},
			{
				at: ["container", "clusters"],
				not: ["get-credentials"],
				why: SETS_UP,
			},
			{ at: [], not: ["components", "init"], why: SETS_UP },
			{
				at: ["compute", "ssh"],
				without: ["--ssh-flag"],
				endsAtDashes: true,
				why: RUNS,
			},
			{
				at: ["compute", "scp"],
				without: ["--scp-flag"],
				endsAtDashes: true,
				why: RUNS,
			},
		],
	},
	gsutil: { held: [{ at: [], not: ["config"], why: SETS_UP }] },
	bq: { held: [{ at: [], not: ["init"], why: SETS_UP }] },
	// kubectl's own commands: any other first word is a plugin it looks
	// for on the path. `edit` runs an editor, `proxy` opens Joel's
	// access to whatever is on this machine.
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
			"port-forward",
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
			{ at: ["config"], without: ["--raw"], why: HANDS_BACK },
		],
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
			{ at: [], without: ["--post-renderer"], why: RUNS },
		],
	},
	crane: { held: [{ at: [], not: ["auth"], why: HANDS_BACK }] },
	skopeo: { held: [{ at: [], not: ["login", "logout"], why: SETS_UP }] },
	docker: REGISTRY,
	podman: REGISTRY,
	nerdctl: REGISTRY,
	buildah: REGISTRY,
};

/** The programs a room may ask for, as a refusal lists them. */
const LISTED = Object.keys(MAY_BE_ASKED).join(", ");

/** gcloud's release tracks, which come before a product's name. */
const TRACK = /^(alpha|beta|preview)$/;

/** The most of a word of the room's that a refusal says back. */
const SAID_MOST = 60;

/** A word of the room's as a refusal says it: its start, and that it was cut. */
function said(word: string): string {
	return word.length > SAID_MOST ? `${word.slice(0, SAID_MOST)}…` : word;
}

/**
 * A call's words that aren't options: those that start with no dash,
 * and every word past `--`. An option written apart from its value
 * leaves the value among them, which only ever refuses more.
 */
function positionals(words: readonly string[]): string[] {
	const dashes = words.indexOf("--");
	const before = dashes === -1 ? words : words.slice(0, dashes);
	return [
		...before.filter((word) => !word.startsWith("-")),
		...(dashes === -1 ? [] : words.slice(dashes + 1)),
	];
}

/** Why `words`, a call of `program`'s, breaks `held`, or nothing. */
function breaks(
	program: string,
	held: Held,
	words: readonly string[],
): string | undefined {
	const path = positionals(words);
	const verbs =
		program === "gcloud" && TRACK.test(path[0] ?? "") ? path.slice(1) : path;
	if (!held.at.every((word, at) => verbs[at] === word)) return undefined;
	const after = verbs.slice(held.at.length);
	const next = after[0];
	const begins = [program, ...held.at].join(" ");
	if (held.only && !(next !== undefined && held.only.includes(next))) {
		return `its command has ${begins} run ${next === undefined ? "with no word after it" : said(next)}, where only ${held.only.join(", ")} may be asked of it, and any other ${held.why}`;
	}
	const refused = (held.anywhere ? after : after.slice(0, 1)).find((word) =>
		held.not?.includes(word),
	);
	if (refused !== undefined) {
		return `its command has ${begins} run ${refused}, which ${held.why}`;
	}
	const option = words.find((word) => {
		const name = word.split("=")[0] ?? "";
		return held.without?.some((one) => name.startsWith(one));
	});
	if (option !== undefined) {
		return `its command gives ${begins} ${said(option.split("=")[0] ?? "")}, which ${held.why}`;
	}
	if (held.endsAtDashes && words.includes("--")) {
		return `its command gives ${begins} words past --, which ${held.why}`;
	}
	return undefined;
}

/** `/dev/null` and `/dev/stdin`, where either is all a word or its value names. */
const NOTHING_OF_HOMES = /(^|[=@]|^-[A-Za-z]+)\/dev\/(?:null|stdin)$/;

/**
 * How a word names a path outside the folder a command runs in: from
 * the root or a home folder, at the word's start, after `=` or `@`,
 * or after a short option written against it (`-o/etc/x`); after a
 * colon that begins no address (`dir:/x`, `pod:/x`); through a `..`
 * part; or as a `file:` address.
 */
const OUTSIDE: readonly RegExp[] = [
	/(?:^|[=@]|^-[A-Za-z]+)\//,
	/(?:^|[=@]|^-[A-Za-z]+)~[A-Za-z0-9._-]*(?:\/|$)/,
	/:\/(?!\/)/,
	/(?:^|[/=@:]|^-[A-Za-z]+)\.\.(?:\/|$)/,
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
	const verb = positionals(words)[0];
	if (listed.verbs && !(verb !== undefined && listed.verbs.includes(verb))) {
		return {
			why: `its command has ${program} run ${verb === undefined ? "with no word after it" : said(verb)}, which isn't among what a room may ask of ${program} (${listed.verbs.join(", ")})`,
		};
	}
	for (const held of listed.held ?? []) {
		const why = breaks(program, held, words);
		if (why !== undefined) return { why };
	}
	const outside = words.find(namesOutside);
	if (outside !== undefined) {
		return {
			why: `its command names a path outside its own folder (${said(outside)}), and a room has no files at home; an address's path is written with no / before it (gh api repos/o/r)`,
		};
	}
	return undefined;
}
