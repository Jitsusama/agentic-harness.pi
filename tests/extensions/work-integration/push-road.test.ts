/**
 * Publishing a branch through the work tool in a checkout whose owner
 * names a push road in the package config, against a bare origin: the
 * road carries the push and the answer says so, a remote's refusal is
 * said as the road gave it, and a road that fails leaves the push to
 * git, said too.
 */

import {
	chmodSync,
	existsSync,
	mkdirSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GLYPH } from "../../../extensions/work-integration/render.ts";
import { publish } from "../../../extensions/work-integration/tools/push.ts";
import { spawnExec } from "../../../lib/core/exec/index.ts";
import type { HeldTree } from "../../../lib/core/work/broker.ts";
import { createGitHistory } from "../../../lib/core/work/history.ts";
import { packageConfigPath } from "../../../lib/internal/paths.ts";
import { fakePi } from "../../support/fake-pi.ts";
import { git } from "../../support/git-fixture.ts";
import { cut, scratchDir, work } from "./worked.ts";

describe("push, in a checkout with a push road", () => {
	let savedConfig: string | undefined;

	beforeEach(() => {
		savedConfig = process.env.XDG_CONFIG_HOME;
		process.env.XDG_CONFIG_HOME = join(scratchDir(), "config");
	});

	afterEach(() => {
		if (savedConfig === undefined) delete process.env.XDG_CONFIG_HOME;
		else process.env.XDG_CONFIG_HOME = savedConfig;
	});

	/**
	 * A tree with a commit of its own and an empty bare origin, whose
	 * checkout's push road is a script holding `lines`; answers the
	 * tree's path and the road's run text.
	 */
	async function roadTree(
		lines: readonly string[],
	): Promise<{ path: string; run: string }> {
		const { path } = await cut();
		const origin = join(scratchDir(), "origin.git");
		await git(scratchDir(), "init", "-q", "--bare", origin);
		await git(path, "remote", "add", "origin", origin);
		await git(path, "commit", "-q", "--allow-empty", "-m", "work");
		const run = join(scratchDir(), "road.sh");
		writeFileSync(run, ["#!/usr/bin/env bash", ...lines, ""].join("\n"));
		chmodSync(run, 0o755);
		const gitDir = await git(
			path,
			"rev-parse",
			"--path-format=absolute",
			"--git-common-dir",
		);
		const config = packageConfigPath();
		mkdirSync(dirname(config), { recursive: true });
		writeFileSync(
			config,
			JSON.stringify({
				version: 1,
				sections: { work: { pushRoads: { [gitDir]: { run, seconds: 30 } } } },
			}),
		);
		return { path, run };
	}

	/** What the origin holds of `topic`, or nothing. */
	async function originHolds(path: string): Promise<string> {
		const read = await git(path, "ls-remote", "origin", "refs/heads/topic");
		return read.split("\t")[0] ?? "";
	}

	it("goes by the road and says so", async () => {
		const { path, run } = await roadTree([
			'git -C "$1" push -q origin "$2:refs/heads/$2"',
		]);

		const pushed = await work({ action: "push" });

		expect(pushed.text).toBe(
			`${GLYPH.tree} topic published to origin by its push road (${run}), tracking it from now on.`,
		);
		expect(pushed.details).toMatchObject({ published: true, byRoad: run });
		expect(await originHolds(path)).toBe(await git(path, "rev-parse", "HEAD"));
		await expect(
			git(path, "rev-parse", "--abbrev-ref", "topic@{upstream}"),
		).resolves.toBe("origin/topic");
	});

	it("says the remote already has it, running no road, when nothing is new", async () => {
		await roadTree([
			`echo ran >> '${join(scratchDir(), "ran")}'`,
			'git -C "$1" push -q origin "$2:refs/heads/$2"',
		]);
		await work({ action: "push" });

		expect(await work({ action: "push" })).toEqual({
			text: `${GLYPH.clean} origin/topic already has this. Nothing to publish.`,
			details: { ok: true, branch: "topic", published: false },
		});
		expect(
			readFileSync(join(scratchDir(), "ran"), "utf8"),
			"the road's runs",
		).toBe("ran\n");
	});

	it("says what the remote refused, as the road gave it, and pushes nothing", async () => {
		const { path } = await roadTree([
			"echo ' ! [remote rejected] topic -> topic (protected)'",
			"exit 10",
		]);

		const pushed = await work({ action: "push" });

		expect(pushed.text).toContain(
			"topic was not pushed: origin refused it, as its push road says.",
		);
		expect(pushed.text).toContain(
			" ! [remote rejected] topic -> topic (protected)",
		);
		expect(pushed.details).toHaveProperty("error");
		expect(await originHolds(path)).toBe("");
	});

	it("leaves the push to git where the road fails, and says that it did", async () => {
		const { path, run } = await roadTree(["echo no carrier", "exit 9"]);

		const pushed = await work({ action: "push" });

		expect(pushed.text).toBe(
			[
				`${GLYPH.tree} topic published to origin, tracking it from now on.`,
				`   ${GLYPH.dirty} Git pushed it itself, since its push road (${run}) exited 9, and origin does not hold the commit. Its last lines:`,
				"",
				"no carrier",
			].join("\n"),
		);
		expect(pushed.details).toMatchObject({ published: true });
		expect(await originHolds(path)).toBe(await git(path, "rev-parse", "HEAD"));
	});

	it("publishes a first push asked with replace where the road fails", async () => {
		const { path } = await roadTree(["echo no carrier", "exit 9"]);

		const pushed = await work({ action: "push", replace: true });

		expect(pushed.details).toMatchObject({ published: true });
		expect(await originHolds(path)).toBe(await git(path, "rev-parse", "HEAD"));
	});

	it("replaces nothing the tree never saw after a road that fetched and failed", async () => {
		// A bare lease is read when git runs: the road's fetch has by
		// then made the record, and git would replace another's branch.
		const { path } = await roadTree(['git -C "$1" fetch -q origin', "exit 9"]);
		const theirs = await git(
			path,
			"-c",
			"user.name=Someone Else",
			"-c",
			"user.email=else@example.com",
			"commit-tree",
			"-m",
			"theirs",
			"HEAD^{tree}",
		);
		await git(path, "push", "-q", "origin", `${theirs}:refs/heads/topic`);
		await git(path, "update-ref", "-d", "refs/remotes/origin/topic");

		const refused = await work({ action: "push", replace: true });

		expect(refused.text).toContain("lease was refused");
		expect(refused.details).toHaveProperty("error");
		expect(await originHolds(path)).toBe(theirs);
	});

	it("takes no road in a fenced session, and says that git pushed", async () => {
		// A road runs git of its own in the tree, by settings a fenced
		// session's commands can write, and it runs outside that fence.
		// Git is given plainly, as for the fenced push check's case.
		const ran = join(scratchDir(), "ran");
		const { path, run } = await roadTree([
			`touch '${ran}'`,
			'git -C "$1" push -q origin "$2:refs/heads/$2"',
		]);
		const exec = spawnExec();
		const found: HeldTree = {
			identity: { key: "test:worked/repo@topic" } as HeldTree["identity"],
			path,
			providerId: "copying",
		};
		const savedSandbox = process.env.PI_SANDBOX;
		process.env.PI_SANDBOX = "fence";
		try {
			const pushed = await publish(
				fakePi(),
				exec,
				createGitHistory({ exec }),
				found,
				undefined,
			);
			const text = pushed.content
				.map((part) => (part.type === "text" ? part.text : ""))
				.join("");
			expect(text).toContain(
				`Git pushed it itself, since its push road (${run}) was not taken: this session's commands are fenced`,
			);
			expect(pushed.details).toMatchObject({ published: true });
			expect(pushed.details).not.toHaveProperty("byRoad");
			expect(existsSync(ran), "the road ran").toBe(false);
			expect(await originHolds(path)).toBe(
				await git(path, "rev-parse", "HEAD"),
			);
		} finally {
			if (savedSandbox === undefined) delete process.env.PI_SANDBOX;
			else process.env.PI_SANDBOX = savedSandbox;
		}
	});
});
