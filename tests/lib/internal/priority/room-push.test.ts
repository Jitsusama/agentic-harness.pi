/**
 * A push of World from a cloud room's own layout of it: given the
 * queue's push hooks, so it leaves out its LFS scan, and nothing else
 * of the queue's.
 */

import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Exec } from "../../../../lib/core/exec/index.ts";
import { queueFolder } from "../../../../lib/internal/priority/folder.ts";
import { pushesFolder } from "../../../../lib/internal/priority/pushes.ts";
import {
	pushesRoomWorld,
	pushesWorld,
} from "../../../../lib/internal/priority/queue.ts";
import { queuedExec } from "../../../../lib/internal/priority/queued-exec.ts";
import {
	queuedCommand,
	queueHeavyWork,
} from "../../../../lib/internal/priority/turn.ts";
import { ROOM_WORLD } from "../../../../lib/internal/priority/world-git-walks.ts";

/** A tree of World as a room's `dev tree add` cuts one. */
const TREE = "/world/home/world/trees/aq/src";

const home = homedir();

let root: string;
let dir: string;
let undo: (() => void) | undefined;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "room-push-"));
	dir = join(root, "jobs");
	mkdirSync(dir);
	writeFileSync(join(dir, "queue.json"), "{}\n");
});
afterEach(() => {
	undo?.();
	undo = undefined;
	rmSync(root, { recursive: true, force: true });
});

/** A kept queue with room for whatever asks. */
function keepQueue(): void {
	undo = queueHeavyWork({
		folder: queueFolder(dir, {
			isRunning: () => true,
			cgroupOf: () => undefined,
		}),
		session: "session-a",
		room: () => ({
			availableGib: 40,
			memoryPressure: 0,
			vms: 0,
			cpuPressure: 0,
			cores: 16,
			pressure: { cpu: 0, memory: 0, io: 0 },
		}),
		cgroupFor: () => undefined,
	});
}

/** The jobs the queue was asked for. */
const jobs = () => readdirSync(dir).filter((name) => name.endsWith(".job"));

/** The line that sets the queue's push hooks, as a pushing shell runs it. */
const hooksSet = () =>
	`"GIT_CONFIG_VALUE_$PI_PUSH_HOOKS_PRIOR=${pushesFolder(dir)}"`;

describe("a push read as one of a room's World", () => {
	it("keeps World where a room's tools do", () => {
		expect(ROOM_WORLD).toBe("/world/home/world");
	});

	it("is one run in a room's tree of World, by its folder, a cd or a -C", () => {
		const push = "git push origin HEAD:refs/heads/x";

		expect([
			pushesRoomWorld(push, { home, cwd: TREE }),
			pushesRoomWorld(`cd ${TREE} && ${push}`, { home, cwd: home }),
			pushesRoomWorld(`git -C ${TREE} push origin x`, { home }),
			pushesRoomWorld(`git fetch -q origin main && ${push}`, {
				home,
				cwd: TREE,
			}),
		]).toEqual([true, true, true, true]);
	});

	it("is none that only fetches or rebases there, nor a push anywhere else", () => {
		const push = "git push origin HEAD:refs/heads/x";

		expect([
			pushesRoomWorld("git fetch -q origin main", { home, cwd: TREE }),
			pushesRoomWorld("git rebase origin/main", { home, cwd: TREE }),
			// A tree the work tool cut, from a git that keeps no hooks.
			pushesRoomWorld(push, { home, cwd: "/world/trees/85pkb2/h-lfs" }),
			// A folder that only starts as the room's World does.
			pushesRoomWorld(push, { home, cwd: "/world/home/worldly/src" }),
			// World on a person's machine, which the queue takes whole.
			pushesRoomWorld(push, { home, cwd: join(home, "world/trees/a/src") }),
			pushesRoomWorld(`cd ~/world/trees/a/src && ${push}`, { home }),
		]).toEqual([false, false, false, false, false, false]);
		expect(
			[
				pushesWorld(push, { home, cwd: TREE }),
				pushesWorld(push, { home, cwd: join(home, "world/trees/a/src") }),
				pushesWorld(push, { home, cwd: join(home, "src/harness") }),
			],
			"the home's World is read as it was",
		).toEqual([false, true, false]);
	});
});

describe("a room's push of World through the queue", () => {
	it("runs behind the queue's push hooks, asking no turn", () => {
		keepQueue();
		const push = "git push origin HEAD:refs/heads/x";

		const shell = queuedCommand(push, TREE, (run) => `fenced ${run}`);

		const lines = shell.split("\n");
		expect(lines).toHaveLength(2);
		expect(lines[0]).toContain(hooksSet());
		expect(lines[0]).toContain("core.hooksPath");
		// The hooks are set outside the wrap, where the queue's folder is.
		expect(lines[1]).toBe(`fenced ${push}`);
		expect(shell).not.toContain("__queue=");
		expect(jobs(), "no job waits or holds a walk's place").toEqual([]);
		expect(readdirSync(pushesFolder(dir))).toContain("pre-push");
	});

	it("leaves every other command there, and a push with no queue kept, as it was", () => {
		const push = "git push origin HEAD:refs/heads/x";
		const unkept = queuedCommand(push, TREE);
		keepQueue();

		expect(unkept).toBe(push);
		expect(queuedCommand("git fetch -q origin main", TREE)).toBe(
			"git fetch -q origin main",
		);
		expect(queuedCommand("git status --short", TREE)).toBe(
			"git status --short",
		);
		expect(queuedCommand(push, "/world/trees/85pkb2/h-lfs")).toBe(push);
		expect(jobs()).toEqual([]);
	});

	it("still takes a push of the home's World for a walk, waiting its turn", () => {
		keepQueue();

		const shell = queuedCommand(
			"git push origin x",
			join(home, "world", "trees", "w-main", "src"),
		);

		expect(shell).toContain("__queue=");
		expect(shell).toContain(hooksSet());
		expect(jobs()).toHaveLength(1);
	});

	it("runs a tool's own push of it as a shell behind the hooks, and its other git as it was", async () => {
		keepQueue();
		const asked: [string, string[]][] = [];
		const direct: Exec = async (command, args) => {
			asked.push([command, args]);
			return { code: 0, stdout: "", stderr: "" };
		};
		const exec = queuedExec(direct);

		await exec("git", ["-C", TREE, "push", "origin", "x:refs/heads/x"]);
		await exec("git", ["-C", TREE, "rev-parse", "HEAD"]);

		expect(asked[0]?.[0]).toBe("bash");
		expect(asked[0]?.[1][0]).toBe("-c");
		expect(asked[0]?.[1][1]?.split("\n")).toEqual([
			expect.stringContaining(hooksSet()),
			`git -C ${TREE} push origin x:refs/heads/x`,
		]);
		expect(asked[1]).toEqual(["git", ["-C", TREE, "rev-parse", "HEAD"]]);
		expect(jobs()).toEqual([]);
	});
});
