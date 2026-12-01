/**
 * The cgroup a fenced command sees (`fence-cgroup.ts`), through a real
 * bubblewrap and the fence's own shell text: its own cgroup, read-only,
 * and nothing of any other session's. A stand-in landrun runs what
 * follows its `--`. It skips where no bubblewrap can make a namespace,
 * as inside another sandbox, or where the machine keeps no cgroup v2.
 */

import { spawnSync } from "node:child_process";
import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { OWN_CGROUP_READ } from "../../../../lib/internal/fence/fence-cgroup.ts";
import { fencedCommand } from "../../../../lib/internal/fence/fence-command.ts";
import { fenceRunText } from "../../../../lib/internal/fence/fence-run.ts";

/** A bubblewrap on `PATH` that can make a namespace here, or nothing. */
function workingBwrap(): string | undefined {
	const found = spawnSync("bash", ["-c", "command -v bwrap"], {
		encoding: "utf8",
	}).stdout.trim();
	if (!found) return undefined;
	const tried = spawnSync(found, [
		"--unshare-user",
		"--ro-bind",
		"/",
		"/",
		"true",
	]);
	return tried.status === 0 ? found : undefined;
}

/** This process's cgroup, from its `0::` line, or nothing without cgroup v2. */
function ownCgroup(): string | undefined {
	if (!existsSync("/proc/self/cgroup")) return undefined;
	return /^0::(\/.*)$/m.exec(readFileSync("/proc/self/cgroup", "utf8"))?.[1];
}

const bwrap = workingBwrap();
const own = ownCgroup();
const CGROUPS = "/sys/fs/cgroup";

describe.skipIf(
	bwrap === undefined ||
		own === undefined ||
		!existsSync(join(CGROUPS, own ?? "")),
)("the cgroup a fenced command sees", () => {
	const folder = mkdtempSync(join(tmpdir(), "fence-cgroup-"));
	// Runs what follows its first `--`, as landrun does once it has laid
	// its rules.
	const landrun = join(folder, "landrun");
	writeFileSync(
		landrun,
		'#!/usr/bin/env bash\nwhile [ "$#" -gt 0 ] && [ "$1" != "--" ]; do shift; done; shift; exec "$@"\n',
	);
	chmodSync(landrun, 0o755);
	afterAll(() => rmSync(folder, { recursive: true, force: true }));

	/**
	 * What `script` prints, run in the fence as pi's shell runs it, its
	 * cgroup read from `cgroupLines` in place of `/proc/self/cgroup` when
	 * given.
	 */
	function fenced(script: string, cgroupLines?: string) {
		const made = fencedCommand(script, {
			bwrap: bwrap ?? "bwrap",
			landrun,
			args: [
				"--unshare-user",
				"--unshare-pid",
				"--ro-bind",
				"/",
				"/",
				"--dev",
				"/dev",
				"--proc",
				"/proc",
				// As the fence lays it, beneath the shell's own.
				"--ro-bind",
				CGROUPS,
				CGROUPS,
			],
			rules: [],
		});
		const text =
			cgroupLines === undefined
				? made
				: made.replace(
						OWN_CGROUP_READ,
						OWN_CGROUP_READ.replaceAll("/proc/self/cgroup", cgroupLines),
					);
		return spawnSync("bash", ["-c", text], { encoding: "utf8" });
	}

	it("keeps the whole tree read-only where it can't read its own, or it stands at the root", () => {
		const atRoot = join(folder, "at-root");
		writeFileSync(atRoot, "0::/\n");
		const climbing = join(folder, "climbing");
		writeFileSync(climbing, `0::${own}/..\n`);
		for (const lines of [join(folder, "missing"), atRoot, climbing]) {
			const ran = fenced(
				`[ -e ${CGROUPS}/cgroup.procs ] && echo tree; mkdir ${CGROUPS}/made 2>/dev/null && echo made; :`,
				lines,
			);
			expect(ran.stderr, lines).toBe("");
			expect(
				ran.stdout,
				`${lines}: the tree as the fence laid it, unwritten`,
			).toBe("tree\n");
		}
	});

	it("reads its own cgroup's figures where it stands", () => {
		const ran = fenced(
			`c=$(sed -n 's/^0:://p' /proc/self/cgroup); echo "$c"; cat "${CGROUPS}$c/memory.current" >/dev/null && echo read`,
		);
		expect(ran.stderr).toBe("");
		expect(ran.stdout, "its own cgroup and its memory").toBe(`${own}\nread\n`);
	});

	it("sees no other cgroup beside its own or above it", () => {
		const parent = dirname(own ?? "/");
		const siblings = readdirSync(join(CGROUPS, parent), {
			withFileTypes: true,
		})
			.filter((entry) => entry.isDirectory())
			.map((entry) => entry.name)
			.filter((name) => join(parent, name) !== own);
		const ran = fenced(
			`ls -A ${CGROUPS}${parent}; [ -e ${CGROUPS}/cgroup.procs ] && echo root-seen; [ -e ${CGROUPS}${parent}/memory.current ] && echo parent-seen; :`,
		);
		expect(ran.stderr).toBe("");
		expect(
			ran.stdout.split("\n").filter(Boolean),
			`its parent holds only its own, though outside it holds ${siblings.length} more`,
		).toEqual([own?.split("/").pop()]);
	});

	it("sees no other cgroup in the strict fence either", () => {
		const home = join(folder, "home");
		const work = join(home, "work");
		mkdirSync(work, { recursive: true });
		const made = fenceRunText(
			{
				kind: "strict",
				folder: work,
				words: ["bash", "-c", `ls -A ${CGROUPS}${dirname(own ?? "/")}`],
			},
			{
				env: { PATH: process.env.PATH ?? "" },
				home,
				sandbox: {
					kind: "fence",
					bwrap: bwrap ?? "bwrap",
					landrun,
					grants: () => ({ read: [], write: [] }),
				},
			},
		);
		if (!("text" in made)) throw new Error(JSON.stringify(made));
		const ran = spawnSync("bash", ["-c", made.text], {
			cwd: work,
			encoding: "utf8",
		});
		expect(ran.stderr).toBe("");
		expect(ran.stdout, "its parent holds only its own").toBe(
			`${own?.split("/").pop()}\n`,
		);
	});

	it("moves no process and changes no limit, even in its own", () => {
		const ran = fenced(
			`c=$(sed -n 's/^0:://p' /proc/self/cgroup); echo $$ > "${CGROUPS}$c/cgroup.procs" && echo moved; h=$(cat "${CGROUPS}$c/memory.high"); echo "$h" > "${CGROUPS}$c/memory.high" && echo limited; mkdir ${CGROUPS}/made 2>/dev/null && echo made; :`,
		);
		expect(ran.stdout, "a write landed").toBe("");
		expect(ran.stderr).toContain("Read-only file system");
	});
});
