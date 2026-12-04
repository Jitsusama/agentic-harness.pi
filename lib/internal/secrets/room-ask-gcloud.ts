/**
 * What a room's ask may have gcloud do: the one program of
 * room-ask-programs.ts's table with rows enough for a file of its own.
 */

import {
	ABOVE,
	HANDS_BACK,
	type Held,
	OPENS,
	RUNS,
	SETS_UP,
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
			],
		),
		reads(["scc", "findings"], ["list", "group", "list-marks"]),
		reads(
			["scc", "assets"],
			["list", "group", "list-marks", "describe", "get-parent", "get-project"],
		),
		reads(["scc", "sources"], ["describe"]),
		reads(["scc", "notifications"], ["list", "describe"]),
		reads(["scc", "muteconfigs"], ["list", "get"]),
		reads(["scc", "bqexports"], ["list", "get"]),
		reads(["scc", "operations"], ["describe"]),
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
