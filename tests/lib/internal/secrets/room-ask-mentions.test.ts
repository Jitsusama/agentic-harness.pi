/**
 * An ask from another machine whose words only name a cloud tool or a
 * program that runs its words: where the command's one call is a
 * listed program's, held to its own words, a name among them is a
 * mention and no call. Until 4 December each was refused unseen, so a
 * room could ask gh nothing of a repository named for docker.
 */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	type Filing,
	fileRoomAsk,
} from "../../../../lib/internal/secrets/room-ask.ts";
import { eachNamedAbove } from "../../../../lib/internal/secrets/room-ask-gcloud.ts";

/** What an ask is refused with once the guard has let it by: no daemon is here to answer. */
const LET_BY =
	"refused before it reached Joel: nothing answers asks on the machine it was sent to";

let runtime: string;
beforeEach(() => {
	runtime = mkdtempSync(join(tmpdir(), "room-ask-mentions-"));
});
afterEach(() => {
	rmSync(runtime, { recursive: true, force: true });
});

const RUNS = "would run a program at home that the command doesn't show";
/** The refusal of gcloud's ssh, by the row that holds it. */
const SSH = `its command has gcloud run ssh, which ${RUNS}`;
const HANDS_BACK = "would hand a credential of Joel's back to the room";
const ABOVE =
	"would change what stands over every project, production among them";

/** A body a session on another machine sends, asking for `argv`. */
function body(argv: readonly string[]): string {
	return JSON.stringify({
		kind: "secret-ask",
		item: "op://Work/Registry/token",
		argv,
		why: "To read the registry's list.",
		given: "TOKEN",
		minutes: 2,
	});
}

/** A made-up production project, as the person's settings would name one. */
const LISTED = [{ id: "prod-project", number: "123456789012" }];

/** Where an ask is filed in these cases: nothing answers asks there. */
function filing(projects: Filing["projects"]): Filing {
	return {
		machine: "room-8",
		session: "ABC123",
		runtimeDir: runtime,
		projects,
		signal: new AbortController().signal,
		waitsMs: 5_000,
	};
}

/** Why `argv` is refused before Joel sees it, the guard's own words. */
async function refusal(
	argv: readonly string[],
	projects: Filing["projects"] = LISTED,
): Promise<string | undefined> {
	return (await fileRoomAsk(body(argv), filing(projects))).why;
}

describe("a word that only names a cloud tool or a program that runs its words", () => {
	it.each([
		[["gh", "api", "repos/docker/cli"]],
		[["gh", "pr", "list", "--repo=helm/helm"]],
		[["gh", "issue", "comment", "1", "--body", "kubectl get pods fails"]],
		[["gh", "issue", "create", "--title", "fish and bash support"]],
		[["gh", "run", "watch", "123"]],
		[["gh", "release", "create", "v1", "--notes", "built with docker buildx"]],
		[["curl", "--fail", "https://registry.terraform.io/v1/providers"]],
		[["curl", "--fail", "https://api.github.com/repos/kubernetes/kubectl"]],
		[["kubectl", "get", "pods", "--selector=app=helm"]],
		[["helm", "status", "kubectl-proxy"]],
		[["sh", "-c", "gh issue comment 1 --body 'see the gcloud docs'"]],
		[["sh", "-c", "gh run watch 123"]],
		// The words are run as words, with no shell between (core's
		// daemon), so gh is handed a `;` and starts nothing with it.
		[["gh", "api", "user", ";", "kubectl", "delete", "ns", "x"]],
		// A program's in a pod, which the guard reads as a second call.
		[["kubectl", "exec", "pod", "--", "helm", "ls"]],
		[["kubectl", "exec", "pod", "--", "sh", "-c", "kubectl get pods"]],
		[["gh", "issue", "comment", "1", "--body=x", "kubectl", "get"]],
		// Beside the refusals below: the same words naming a project
		// that is no production one (the round on #2785, A and B).
		[["kubectl", "exec", "pod", "--", "helm", "ls", "--kube-context=dev"]],
		[
			[
				"gh",
				"issue",
				"comment",
				"1",
				"--body=x",
				"gcloud",
				"projects",
				"delete",
				"dev-project",
			],
		],
		// By a list in braces or a pattern, which nothing here expands.
		[["gh", "issue", "comment", "1", "--body", "use {helm,kubectl}"]],
		[["gh", "issue", "comment", "1", "--body", "see ./kubect?"]],
	])("is no call of a listed program's, and %j is let by", async (argv) => {
		expect(await refusal(argv)).toBe(LET_BY);
	});

	it.each([
		[
			["python3", "-c", "run('gcloud')"],
			"its command runs python3, which isn't among the programs a room may ask to run with a secret",
		],
		[
			["watch", "gh", "run", "list"],
			"its command runs watch, which isn't among the programs a room may ask to run with a secret",
		],
		[
			["xargs", "-n1", "echo", "kubectl"],
			"its command runs xargs, which isn't among the programs a room may ask to run with a secret",
		],
		[
			["sh", "-c", "watch gh run list"],
			"its command runs watch, which isn't among the programs a room may ask to run with a secret",
		],
	])(
		"is refused for its program where the call is no listed program's: %j",
		async (argv, why) => {
			expect(await refusal(argv)).toContain(why);
		},
	);

	it.each([
		[
			["gh", "issue", "comment", "1", "--body", "prod-project is down"],
			"its command names a production project outside any call that can be read",
		],
		[
			// With --globoff, or the list's own refusal of a list in
			// curl's address is said first.
			["curl", "--fail", "-g", "https://example.com/{prod,dev}-project"],
			"its command names a production project by a list or a range",
		],
		[
			["gh", "issue", "comment", "1", "--body", "Prod-Project is down"],
			"its command names a production project past quotes or capitals",
		],
		[
			["gh", "api", "user", "--jq", "$OTHER"],
			"its command holds more than $TOKEN for a shell to fill in",
		],
		[
			[
				"kubectl",
				"exec",
				"pod",
				"--",
				"gcloud",
				"projects",
				"delete",
				"prod-project",
			],
			"its command would change a production project",
		],
		// HBZALA's terms on the door (62dcf293): a naming past exec's
		// `--` is sought.
		[
			[
				"kubectl",
				"exec",
				"pod",
				"--",
				"helm",
				"ls",
				"--kube-context=prod-project",
			],
			"its command would change a production project",
		],
		// A call that is only mentioned is judged for what it would
		// change all the same: a delete there is a change, and a read
		// there is a production project named where no call is read.
		[
			[
				"gh",
				"issue",
				"comment",
				"1",
				"--body=x",
				"gcloud",
				"projects",
				"delete",
				"prod-project",
			],
			"its command would change a production project",
		],
		[
			[
				"gh",
				"issue",
				"comment",
				"1",
				"--body=x",
				"gcloud",
				"projects",
				"describe",
				"prod-project",
			],
			"its command names a production project outside any call that can be read",
		],
		// The call that runs is still held to the shape the guard reads.
		[
			["kubectl", "get", "pods", "--namespace", "x"],
			"its command writes an option apart from its value in kubectl's call",
		],
	])(
		"shelters no production project and no word a shell fills in: %j",
		async (argv, why) => {
			expect(await refusal(argv)).toContain(why);
		},
	);

	it.each([
		// A call its program's rows refuse is said by the row.
		[
			["gcloud", "compute", "ssh", "vm", "--", "kubectl", "delete", "ns", "x"],
			`its command gives gcloud words past --, which ${RUNS}`,
		],
		[
			["gh", "pr", "checkout", "1"],
			"would run a program at home that the command doesn't show",
		],
		[
			["kubectl", "get", "secret", "x", "--output=yaml"],
			"a secret of the cluster's",
		],
		// The same terms: the path rule holds past exec's `--` too.
		[
			["kubectl", "exec", "pod", "--", "cat", "/var/run/secrets/token"],
			"would hand a credential of Joel's back to the room",
		],
	])("is still held by the program's own rows: %j", async (argv, why) => {
		expect(await refusal(argv)).toContain(why);
	});

	// HBZALA's probe of #2804: a write to what stands over every
	// project names no project for the guard, in a group no row holds.
	// With no production project listed the guard has nothing to
	// say, and this reading decides.
	it.each([
		[
			[
				"gcloud",
				"network-security",
				"security-profiles",
				"delete",
				"organizations/1/locations/global/securityProfiles/x",
			],
			"organizations/1/locations/global/securityProfiles/x",
		],
		[
			["gcloud", "beta", "iam", "policy-bindings", "delete", "folders/1/x/y"],
			"folders/1/x/y",
		],
		[
			["gcloud", "logging", "sinks", "delete", "billingAccounts/1/sinks/s"],
			"billingAccounts/1/sinks/s",
		],
		[
			["gcloud", "logging", "sinks", "delete", "ORGANIZATIONS/1/sinks/s"],
			"ORGANIZATIONS/1/sinks/s",
		],
		[
			["sh", "-c", "gcloud logging sinks delete folders/1/sinks/s"],
			"folders/1/sinks/s",
		],
		// As the value of an option a room may write: the name is
		// said, since ./ goes before it and not before the option.
		[
			[
				"gcloud",
				"logging",
				"sinks",
				"update",
				"s",
				"--description=folders/1/x",
			],
			"folders/1/x",
		],
		// Only a role is let by as --role's value, and only there.
		[
			[
				"gcloud",
				"projects",
				"add-iam-policy-binding",
				"dev-x",
				"--member=user:a@b.c",
				"--role=folders/1/roles/r",
			],
			"folders/1/roles/r",
		],
		[
			[
				"gcloud",
				"projects",
				"add-iam-policy-binding",
				"dev-x",
				"--member=user:a@b.c",
				"--role=organizations/1/roles/r/x",
			],
			"organizations/1/roles/r/x",
		],
		[
			["gcloud", "logging", "sinks", "delete", "organizations/1/roles/r"],
			"organizations/1/roles/r",
		],
		[
			[
				"gcloud",
				"logging",
				"sinks",
				"update",
				"s",
				"--description=organizations/1/roles/r",
			],
			"organizations/1/roles/r",
		],
		// A number, and then what ends a name.
		[["gcloud", "logging", "sinks", "delete", "folders/5:x"], "folders/5:x"],
		[
			["gcloud", "logging", "sinks", "delete", "organizations/1?x"],
			"organizations/1?x",
		],
		[
			["gcloud", "logging", "sinks", "delete", "organizations/1#x"],
			"organizations/1#x",
		],
		[
			["gcloud", "logging", "sinks", "delete", "organizations/1 "],
			"organizations/1 ",
		],
		[
			["gcloud", "logging", "sinks", "delete", "folders/1\n/sinks/s"],
			"folders/1\n/sinks/s",
		],
		// A folder of the room's own named by a number is written
		// with ./ first.
		[["gcloud", "storage", "cp", "folders/5", "gs://bucket/x"], "folders/5"],
		[["gcloud", "builds", "submit", "--source=folders/5"], "folders/5"],
	])(
		"is refused where %j names what stands over every project and is no read",
		async (argv, word) => {
			expect(await refusal(argv, [])).toContain(
				`its command names ${word} in a call of gcloud's that is no read, and a write there ${ABOVE}; a file of that name is written with ./ before it`,
			);
		},
	);

	// With one listed, the guard asks of a change above every project
	// itself, and its words come first.
	it.each([
		[
			[
				"gcloud",
				"network-security",
				"security-profiles",
				"delete",
				"organizations/1/locations/global/securityProfiles/x",
			],
		],
		[["gcloud", "beta", "iam", "policy-bindings", "delete", "folders/1/x/y"]],
		[["gcloud", "logging", "sinks", "delete", "billingAccounts/1/sinks/s"]],
		[["gcloud", "logging", "sinks", "delete", "ORGANIZATIONS/1/sinks/s"]],
		[["sh", "-c", "gcloud logging sinks delete folders/1/sinks/s"]],
		[["gcloud", "logging", "sinks", "update", "s", "--log-filter=folders/1/x"]],
		[
			[
				"gcloud",
				"projects",
				"add-iam-policy-binding",
				"dev-x",
				"--member=user:a@b.c",
				"--role=folders/1/roles/r",
			],
		],
		[
			[
				"gcloud",
				"projects",
				"add-iam-policy-binding",
				"dev-x",
				"--member=user:a@b.c",
				"--role=organizations/1/roles/r/x",
			],
		],
		[["gcloud", "logging", "sinks", "delete", "organizations/1/roles/r"]],
		[
			[
				"gcloud",
				"logging",
				"sinks",
				"update",
				"s",
				"--description=organizations/1/roles/r",
			],
		],
		[
			[
				"gcloud",
				"scc",
				"findings",
				"update-marks",
				"organizations/1/sources/2/findings/3",
			],
		],
		[["gcloud", "storage", "cp", "folders/5", "gs://bucket/x"]],
		[["gcloud", "builds", "submit", "--source=folders/5"]],
		[["gcloud", "logging", "sinks", "delete", "a,folders/1/sinks/s"]],
		[
			[
				"gcloud",
				"logging",
				"sinks",
				"update",
				"s",
				"--description=a,organizations/1",
			],
		],
		[
			[
				"gcloud",
				"asset",
				"feeds",
				"delete",
				"//cloudasset.googleapis.com/organizations/1/feeds/f",
			],
		],
	])(
		"is refused by the guard's words where a production project is listed: %j",
		async (argv) => {
			expect(await refusal(argv)).toContain(
				"its command would change a production project",
			);
		},
	);

	// What the guard reads no name above in is still this reading's.
	it.each([
		[["gcloud", "logging", "sinks", "delete", "folders/5:x"]],
		[["gcloud", "logging", "sinks", "delete", "organizations/1?x"]],
		[["gcloud", "logging", "sinks", "delete", "organizations/1#x"]],
		[["gcloud", "logging", "sinks", "delete", "organizations/1 "]],
		[["gcloud", "logging", "sinks", "delete", "folders/1\n/sinks/s"]],
		[
			[
				"gcloud",
				"compute",
				"things",
				"delete",
				"https://compute.googleapis.com/compute/v1/locations/global/firewallPolicies/1",
			],
		],
		[
			[
				"gcloud",
				"logging",
				"sinks",
				"delete",
				"https://logging.googleapis.com/v2/organizations/1/sinks/s",
			],
		],
	])(
		"is refused by its own reading with one listed, where the guard reads none: %j",
		async (argv) => {
			expect(await refusal(argv)).toContain(
				`in a call of gcloud's that is no read, and a write there ${ABOVE}`,
			);
		},
	);

	// A list and an address are no file's name, so the way out by
	// ./ is not said of them (the round on #2808, F6).
	it.each([
		// One of a list written with commas.
		[["gcloud", "logging", "sinks", "delete", "a,folders/1/sinks/s"]],
		[
			[
				"gcloud",
				"logging",
				"sinks",
				"update",
				"s",
				"--description=a,organizations/1",
			],
		],
		[
			[
				"gcloud",
				"compute",
				"things",
				"delete",
				"https://compute.googleapis.com/compute/v1/locations/global/firewallPolicies/1",
			],
		],
		[
			[
				"gcloud",
				"compute",
				"things",
				"delete",
				"https://compute.googleapis.com/compute/v1/locations/./global//firewallPolicies/1",
			],
		],
		// And one of a list written as an address with no scheme,
		// which the path rule reads only at a word's start (the
		// round on #2815).
		[
			[
				"gcloud",
				"asset",
				"feeds",
				"delete",
				"a,//cloudasset.googleapis.com/organizations/1/feeds/f",
			],
		],
		[
			[
				"gcloud",
				"logging",
				"sinks",
				"update",
				"s",
				"--description=a,//logging.googleapis.com/folders/1",
			],
		],
		[
			[
				"gcloud",
				"logging",
				"sinks",
				"delete",
				"a,b,//logging.googleapis.com/billingAccounts/0X0X0X/sinks/s",
			],
		],
		// Named by its whole address, which gcloud takes too.
		[
			[
				"gcloud",
				"logging",
				"sinks",
				"delete",
				"https://logging.googleapis.com/v2/organizations/1/sinks/s",
			],
		],
		[
			[
				"gcloud",
				"logging",
				"sinks",
				"delete",
				"HTTPS://logging.googleapis.com/v2/folders/1/sinks/s",
			],
		],
		// A line's end in it is no end of the address.
		[
			[
				"gcloud",
				"compute",
				"things",
				"delete",
				"https://logging.googleapis.com/v2/x\n/organizations/1/sinks/s",
			],
		],
	])(
		"refuses the gcloud write %j, and says no way out by a file's name",
		async (argv) => {
			expect(await refusal(argv, [])).toContain(
				`in a call of gcloud's that is no read, and a write there ${ABOVE}, and nothing that may reach production`,
			);
		},
	);

	// The door refuses an ask that holds such a character before any
	// of this is asked; the reading stands without it.
	it.each([
		[
			"https://compute.googleapis.com/v1/x\u2028/locations/global/firewallPolicies/1",
		],
		["https://logging.googleapis.com/v2/x\u2029/organizations/1/sinks/s"],
	])("reads an address past a line's end in it: %j", (address) => {
		expect(eachNamedAbove(["gcloud", "x", "delete", address])).toEqual([
			address,
		]);
	});

	// An address with no scheme at a word's start is a path outside
	// the ask's folder to the list. The guard reads a delete above
	// every project in it first, so the room is told it tried a
	// change; the reading for what stands above holds it all the same.
	it("refuses an address above at a word's start as a change to production", async () => {
		const address = "//cloudasset.googleapis.com/organizations/1/feeds/f";
		const argv = ["gcloud", "asset", "feeds", "delete", address];
		expect(await refusal(argv)).toContain(
			"its command would change a production project, and nothing that may reach production is asked for from another machine",
		);
		expect(eachNamedAbove(argv)).toEqual([address]);
	});

	// The row refuses such a call itself, ahead of this reading.
	it("takes a row's reads for no cover of the group's other words", () => {
		const name = "organizations/1/sources/2/findings/3";
		const marks = ["gcloud", "scc", "findings", "update-marks", name];
		expect(eachNamedAbove(marks)).toEqual([name]);
		expect(eachNamedAbove(["gcloud", "scc", "findings", name])).toEqual([name]);
		expect(
			eachNamedAbove(["gcloud", "scc", "findings", "list-marks", name]),
		).toEqual([]);
	});

	it("says an organization's role written apart from --role is an option apart", async () => {
		const argv = [
			"gcloud",
			"projects",
			"add-iam-policy-binding",
			"dev-x",
			"--member=user:a@b.c",
			"--role",
			"organizations/1/roles/r",
		];
		expect(await refusal(argv)).toContain(
			"its command writes an option apart from its value in gcloud's call",
		);
	});

	it.each([
		[["gcloud", "logging", "sinks", "describe", "organizations/1/sinks/s"]],
		[
			[
				"gcloud",
				"network-security",
				"security-profiles",
				"describe",
				"organizations/1/locations/global/securityProfiles/x",
			],
		],
		[["gcloud", "logging", "read", "resource.labels.x=organizations/1"]],
		// A name someone gave a thing of a project's.
		[["gcloud", "storage", "cp", "x.txt", "gs://bucket/folders/y"]],
		[["gcloud", "storage", "rm", "gs://bucket/organizations/1"]],
		[["gcloud", "logging", "sinks", "delete", "projects/dev-x/sinks/folders"]],
		// An organization's own role, granted on one project.
		[
			[
				"gcloud",
				"projects",
				"add-iam-policy-binding",
				"dev-x",
				"--member=user:a@b.c",
				"--role=organizations/123/roles/r",
			],
		],
		// Reads the guard takes for none, which a row holds to a read:
		// `group`, where the two after them read to the guard as well.
		[["gcloud", "scc", "findings", "group", "organizations/1", "--filter=x"]],
		[["gcloud", "scc", "assets", "group", "organizations/1"]],
		[["gcloud", "beta", "scc", "findings", "group", "folders/1"]],
		[
			[
				"gcloud",
				"scc",
				"findings",
				"list-marks",
				"organizations/1/sources/2/findings/3",
			],
		],
		[["gcloud", "scc", "muteconfigs", "get", "organizations/1/muteConfigs/m"]],
		// A whole address that names a project first, or is read.
		[
			[
				"gcloud",
				"logging",
				"sinks",
				"delete",
				"https://logging.googleapis.com/v2/projects/dev-x/sinks/folders/s",
			],
		],
		[
			[
				"gcloud",
				"compute",
				"network-firewall-policies",
				"delete",
				"https://compute.googleapis.com/compute/v1/projects/dev-x/global/firewallPolicies/p",
			],
		],
		[
			[
				"gcloud",
				"logging",
				"sinks",
				"describe",
				"https://logging.googleapis.com/v2/organizations/1/sinks/s",
			],
		],
		// A folder of the room's own: no number names it.
		[["gcloud", "storage", "cp", "folders/a.txt", "gs://bucket/"]],
		[["gcloud", "builds", "submit", "folders/app"]],
		[["gcloud", "functions", "deploy", "fn", "--source=Folders/fn"]],
		[["gcloud", "builds", "submit", "--source=organizations/x"]],
		[["gcloud", "storage", "cp", "folders/5x/a", "gs://bucket/"]],
		[["gcloud", "storage", "cp", "folders/5.txt", "gs://bucket/"]],
		[["gcloud", "storage", "cp", "folders/5-a/b", "gs://bucket/"]],
		// A file of the room's own, written so.
		[["gcloud", "storage", "cp", "./folders/5", "gs://bucket/x"]],
		[["gcloud", "builds", "submit", "--source=./folders/5"]],
	])(
		"is let by where %j reads what stands above, or names a project's own thing",
		async (argv) => {
			expect(await refusal(argv)).toBe(LET_BY);
		},
	);

	// The hold on #2785: gcloud starts ssh and scp at home itself, as
	// Joel and on his keys, and runs a room's words on another
	// machine. The mention rule let `compute ssh` by, which main
	// refused for the word; gcloud's rows hold it, and since 5 December
	// the refusal is the row's own.
	it.each([
		[["gcloud", "compute", "ssh", "vm", "--command=uptime"], SSH],
		[["gcloud", "compute", "ssh", "vm"], SSH],
		[["sh", "-c", "gcloud compute ssh vm --command=uptime"], SSH],
		[["gcloud", "app", "instances", "ssh", "i"], SSH],
		[["gcloud", "compute", "scp", "vm:log.txt", "log.txt"], RUNS],
		[["gcloud", "compute", "connect-to-serial-port", "vm"], RUNS],
		[["gcloud", "compute", "copy-files", "vm:log.txt", "log.txt"], RUNS],
		[["gcloud", "compute", "diagnose", "routes"], RUNS],
		[["gcloud", "compute", "diagnose", "sosreport", "vm", "--zone=z"], RUNS],
		[
			["gcloud", "compute", "os-login", "ssh-keys", "add", "--key=ssh-ed25519"],
			HANDS_BACK,
		],
		[["gcloud", "app", "browse"], RUNS],
		[["gcloud", "spanner", "cli", "db"], RUNS],
		[["gh", "api", "user/keys", "-f", "key=ssh-ed25519 AAAA"], HANDS_BACK],
		[
			[
				"gh",
				"api",
				"-X",
				"POST",
				"repos/o/r/actions/runners/registration-token",
			],
			HANDS_BACK,
		],
	])(
		"is no mention where the call itself starts it at home: %j",
		async (argv, why) => {
			expect(await refusal(argv)).toContain(why);
		},
	);

	it.each([
		[["gcloud", "compute", "instances", "list", "--filter=name=ssh"]],
		// The other verb of `diagnose`, and routes read anywhere else.
		[["gcloud", "compute", "diagnose", "export-logs", "vm"]],
		[["gcloud", "compute", "routes", "list"]],
		[["gh", "api", "user/keys"]],
	])("is a mention still, or no such verb, and %j is let by", async (argv) => {
		expect(await refusal(argv)).toBe(LET_BY);
	});
});
