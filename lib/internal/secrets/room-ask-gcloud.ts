/**
 * What a room's ask may have gcloud do: the one program of
 * room-ask-programs.ts's table with rows enough for a file of its own.
 */

import {
	ABOVE,
	flattened,
	HANDS_BACK,
	type Held,
	OPENS,
	RUNS,
	SETS_UP,
	verbsOf,
} from "./room-ask-held.ts";
import type { Listed } from "./room-ask-listed.ts";

/**
 * A row that holds the calls beginning with `at` to `only`, the words
 * that read what stands over every project and change none of it.
 */
function reads(at: readonly string[], only: readonly string[]): Held {
	return { at, only, why: ABOVE };
}

/** What reads a thing that has a policy of who may reach it. */
const READS = ["list", "describe", "get-iam-policy"];

/** What reads a module of Security Command Center's, its own or one handed down. */
const MODULE_READS = [
	"list",
	"get",
	"get-effective",
	"list-descendant",
	"list-effective",
];

/**
 * How a word of gcloud's names what stands over every project: an
 * organization, a folder or a billing account at the start of a
 * thing's name, bare or as an address (`//host/organizations/1`).
 * An organization and a folder are named by a number, so a folder of
 * the room's own called `folders/app` or `folders/5.txt` is none
 * (the round on #2804, F13); one called by a number alone is written
 * with `./` before it, as the refusal says. One further in
 * (`gs://bucket/folders/x`, `projects/x/…/folders/y`) is a name
 * someone gave a thing of a project's. A word that starts with such an
 * address is refused first, as a path outside the ask's folder; one
 * further on in a list (`a,//host/organizations/1`) is read here (the
 * round on #2815).
 */
const NAMED_ABOVE =
	/^(?:\/\/[A-Za-z0-9.-]+\/)?(?:(?:organizations|folders)\/\d+(?![\w.-])|billingAccounts\/[^/])/i;

/** A thing's name written as its whole address, which gcloud takes too: what follows the host. */
const ADDRESS = /^https?:\/\/[^/]+(\/.*)$/is;

/**
 * How an address's path names what stands over every project: the
 * three above, and the rules compute keeps for an organization or a
 * folder, which its address names by a number alone.
 */
const ADDRESS_ABOVE =
	/\/(?:(?:organizations|folders|billingAccounts)\/[^/]|locations\/global\/(?:firewallPolicies|securityPolicies)(?:\/|$))/i;

/** Where an address goes on to name one project, and what follows is that project's. */
const IN_A_PROJECT = /\/projects\/[^/]/i;

/**
 * A role an organization made for itself. Granted on one project
 * with `--role`, it changes that project alone (HBZALA's probe of
 * #2804).
 */
const ORGANIZATION_ROLE = /^organizations\/[^/]+\/roles\/[^/]+$/i;

/**
 * Whether `name`, a word or an option's value or one of a list
 * written with commas, names what stands over every project.
 */
function isAbove(name: string): boolean {
	return name.split(",").some(isOneAbove);
}

/** Whether `name`, one thing's, names what stands over every project. */
function isOneAbove(name: string): boolean {
	const written = ADDRESS.exec(name)?.[1];
	if (written === undefined) return NAMED_ABOVE.test(name);
	const path = flattened(written);
	const within = IN_A_PROJECT.exec(path);
	return ADDRESS_ABOVE.test(within ? path.slice(0, within.index) : path);
}

/**
 * Whether a row below holds the call to a word that reads what
 * stands over every project: the row that begins deepest into its
 * words, and a word it lets by. Such a call is read by the row, which
 * knows reads the guard takes for none (`scc findings group`).
 */
function isReadByARow(words: readonly string[]): boolean {
	const verbs = verbsOf(
		"gcloud",
		words.filter((word) => !word.startsWith("-")),
	);
	const [deepest] = (GCLOUD.held ?? [])
		.filter(
			(held) =>
				held.why === ABOVE &&
				held.only !== undefined &&
				held.at.every((word, at) => verbs[at] === word),
		)
		.sort((one, other) => other.at.length - one.at.length);
	const next = verbs[deepest?.at.length ?? 0];
	return next !== undefined && deepest?.only?.includes(next) === true;
}

/**
 * The word of a gcloud call that names what stands over every
 * project, itself or as the value an option holds, or nothing where
 * none does or the call is no gcloud's. Whether the call changes it
 * is the production reading's to say (room-ask-production.ts): a
 * group the rows here don't hold may write there too
 * (`network-security security-profiles delete organizations/1/…`).
 * Nothing is named by a call a row here holds to a read, nor by the
 * role `--role` grants.
 */
export function namedAbove(call: readonly string[]): string | undefined {
	return eachNamedAbove(call)[0];
}

/** Every word {@link namedAbove} may answer, in the call's order. */
export function eachNamedAbove(call: readonly string[]): string[] {
	const [program, ...words] = call;
	if (program !== "gcloud" || isReadByARow(words)) return [];
	return words.filter((word, at) => {
		const option = word.startsWith("-");
		const name = option ? word.slice(word.indexOf("=") + 1) : word;
		const granted = option
			? word.startsWith("--role=")
			: words[at - 1] === "--role";
		return isAbove(name) && !(granted && ORGANIZATION_ROLE.test(name));
	});
}

/**
 * gcloud's products, less those that run a program at home
 * (`emulators`, `ai-platform`, `cloud-shell`, `docker`, `source`,
 * `interactive`) or change it (`components`, `init`).
 */
export const GCLOUD: Listed = {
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
		// A grant on the organization, a folder or a billing account
		// holds every project under it and names none, so the
		// production check never sees it: a production write,
		// refused as one (HBZALA's ruling of 4 December). An
		// organization's policy has no row: above the project it is
		// set only with `--organization` or `--folder`, which no
		// room may write (room-ask-options.ts), and listing either
		// there would open it; with `--project` it is one project's,
		// and the production check's to judge (the round on #2801).
		reads(["organizations"], READS),
		reads(["resource-manager", "folders"], READS),
		reads(["billing", "accounts"], READS),
		// The smaller groups that stand there too (HBZALA's ruling on
		// the round on #2801, E): a tag's key and value, a billing
		// account's budget, a pool of people from outside, the
		// organization's groups, and what Security Command Center
		// keeps for it. Each is named down to the words that read, so
		// a group or a verb added to gcloud later is refused until
		// someone reads what it does.
		reads(["billing", "budgets"], ["list", "describe"]),
		reads(
			["resource-manager", "tags"],
			["keys", "values", "holds", "bindings"],
		),
		reads(["resource-manager", "tags", "keys"], READS),
		reads(["resource-manager", "tags", "values"], READS),
		reads(["resource-manager", "tags", "holds"], ["list"]),
		reads(["resource-manager", "tags", "bindings"], ["list"]),
		reads(["iam", "workforce-pools"], [...READS, "providers", "operations"]),
		reads(["iam", "workforce-pools", "operations"], ["describe"]),
		reads(
			["iam", "workforce-pools", "providers"],
			["list", "describe", "keys", "operations"],
		),
		reads(["iam", "workforce-pools", "providers", "operations"], ["describe"]),
		reads(
			["iam", "workforce-pools", "providers", "keys"],
			["list", "describe", "operations"],
		),
		reads(
			["iam", "workforce-pools", "providers", "keys", "operations"],
			["describe"],
		),
		reads(["identity"], ["groups"]),
		reads(
			["identity", "groups"],
			["describe", "search", "preview", "memberships"],
		),
		reads(
			["identity", "groups", "memberships"],
			[
				"list",
				"describe",
				"search-transitive-groups",
				"search-transitive-memberships",
				"check-transitive-membership",
				"get-membership-graph",
			],
		),
		reads(
			["scc"],
			[
				"findings",
				"assets",
				"sources",
				"notifications",
				"muteconfigs",
				"bqexports",
				"operations",
				"custom-modules",
			],
		),
		reads(["scc", "findings"], ["list", "group", "list-marks"]),
		reads(
			["scc", "assets"],
			["list", "group", "list-marks", "describe", "get-parent", "get-project"],
		),
		reads(["scc", "sources"], ["describe", "get-iam-policy"]),
		reads(["scc", "custom-modules"], ["sha", "etd"]),
		reads(["scc", "custom-modules", "sha"], MODULE_READS),
		reads(["scc", "custom-modules", "etd"], MODULE_READS),
		reads(["scc", "notifications"], ["list", "describe"]),
		reads(["scc", "muteconfigs"], ["list", "get"]),
		reads(["scc", "bqexports"], ["list", "get"]),
		reads(["scc", "operations"], ["describe"]),
		// Rules for every project under an organization or a folder,
		// named there by a number alone, which no rule for a word
		// would know (HBZALA's probe of #2804). What the address
		// groups of `network-security` keep for an organization is
		// held with them, and any group written `org-` that no row
		// here has read.
		reads(
			["compute", "firewall-policies"],
			["list", "describe", "list-rules", "rules", "associations"],
		),
		reads(["compute", "firewall-policies", "rules"], ["describe"]),
		reads(["compute", "firewall-policies", "associations"], ["list"]),
		reads(
			["compute", "org-security-policies"],
			["list", "describe", "list-rules", "rules", "associations"],
		),
		reads(["compute", "org-security-policies", "rules"], ["describe"]),
		reads(["compute", "org-security-policies", "associations"], ["list"]),
		reads(
			["network-security", "org-address-groups"],
			["list", "describe", "list-references"],
		),
		{
			at: ["network-security"],
			unlike: /^org-(?!address-groups$)/,
			why: ABOVE,
		},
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
		// (the hold on #2785, and HBZALA's ruling on it). The
		// refusal is this row's own.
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
		// A browser started on Joel's desktop, and a database's own
		// client as `sql connect` is (HBZALA's ruling of 4
		// December); `migrate` runs spanner's migration tool at home
		// and serves its pages there (the round on #2799).
		{
			at: ["app"],
			not: ["browse", "open-console"],
			anywhere: true,
			why: RUNS,
		},
		{ at: ["spanner"], not: ["cli", "migrate"], why: RUNS },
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
		// A key made for a service account, or the room's own put on
		// one (HBZALA's ruling of 4 December): either signs as it
		// after the ask.
		{
			at: ["iam", "service-accounts", "keys"],
			not: ["create", "upload"],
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
};
