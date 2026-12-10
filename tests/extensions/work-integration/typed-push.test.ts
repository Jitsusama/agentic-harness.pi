/**
 * A push typed as a command in a checkout whose machine names a push
 * road: refused once before git starts, naming the work tool and the
 * checkout it was read in, and run when the same call is made again;
 * let through for a fenced session, a checkout with no road, and a
 * command that pushes nothing there.
 */

import {
	mkdirSync,
	mkdtempSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { refuseTypedRoadPushes } from "../../../extensions/work-integration/typed-push.ts";
import { forgetRedirects } from "../../../lib/guardian/apply.ts";
import {
	restoreSessionModes,
	setSessionMode,
} from "../../../lib/guardian/policy.ts";
import { GUARDS } from "../../../lib/internal/guardian/guards.ts";

type Verdict = { block?: boolean; reason?: string } | undefined;
type Handler = (event: unknown, ctx: { cwd: string }) => Promise<Verdict>;

const RUN = "/opt/roads/carry-push --quiet";

let root: string;
let checkout: string;
let asked: number;

/**
 * The guard, on a machine whose config names a road for `folders`,
 * each holding the sentence `says` where one is given.
 */
function guard(
	folders: readonly string[] = [join(checkout, ".git")],
	says?: string,
	saysWrong?: string,
): Handler {
	let handler: Handler | undefined;
	const pi = {
		// Only the event a bash call is read at, so a guard wired to
		// another event registers nothing here.
		on: (name: string, fn: Handler) => {
			if (name === "tool_call") handler = fn;
		},
	} as unknown as Pick<ExtensionAPI, "on">;
	refuseTypedRoadPushes(pi, {
		roads: async () => {
			asked += 1;
			return Object.fromEntries(
				folders.map((folder) => [
					folder,
					{
						run: RUN,
						seconds: 300,
						...(says === undefined ? {} : { says }),
						...(saysWrong === undefined ? {} : { saysWrong }),
					},
				]),
			);
		},
	});
	if (!handler) throw new Error("no tool_call handler registered");
	return handler;
}

const bash = (command: string) => ({
	type: "tool_call",
	toolName: "bash",
	toolCallId: "t1",
	input: { command },
});

/** A checkout at `at` with a `.git` folder as git lays one. */
function repository(at: string): string {
	mkdirSync(join(at, ".git", "objects"), { recursive: true });
	mkdirSync(join(at, ".git", "refs"));
	writeFileSync(join(at, ".git", "HEAD"), "ref: refs/heads/main\n");
	mkdirSync(join(at, "src"));
	return at;
}

beforeEach(() => {
	restoreSessionModes({});
	forgetRedirects();
	root = realpathSync(mkdtempSync(join(tmpdir(), "typed-push-")));
	checkout = repository(join(root, "repo"));
	asked = 0;
});
afterEach(() => {
	vi.unstubAllEnvs();
	rmSync(root, { recursive: true, force: true });
});

describe("a push typed in a checkout whose machine names a push road", () => {
	it("is refused before git starts, naming the work tool and the checkout read", async () => {
		const verdict = await guard()(
			bash("git push origin HEAD:refs/heads/mine 2>&1"),
			{ cwd: join(checkout, "src") },
		);

		expect(verdict).toMatchObject({ block: true });
		expect(verdict?.reason).toContain("work push");
		expect(verdict?.reason).toContain(join(checkout, ".git"));
	});

	// Run by hand the road gets neither the push check before it nor
	// the remote, commit and lease it is run with (the council).
	it("names no way to run the road's command by hand", async () => {
		const reason =
			(await guard()(bash("git push"), { cwd: checkout }))?.reason ?? "";

		expect(reason).not.toContain(RUN);
	});

	// `work push` carries a held tree's branch under its own name: a
	// delete, a tag, another name or remote had no way through.
	it("runs when the same call is made again, and is said again after", async () => {
		const by = guard();
		const call = bash("git push origin --delete old");
		const there = { cwd: checkout };

		const first = await by(call, there);
		expect(first?.reason).toContain("make the same call again");
		expect(await by(call, there)).toBe(undefined);
		expect(await by(call, there)).toMatchObject({ block: true });
	});

	it("does not let another push through for one that was refused", async () => {
		const by = guard();
		const there = { cwd: checkout };

		await by(bash("git push --dry-run origin x"), there);

		expect(await by(bash("git push --force origin main"), there)).toMatchObject(
			{ block: true },
		);
	});

	it("names the checkout the push was read in, of two with a road", async () => {
		const other = repository(join(root, "other"));
		const by = guard([join(checkout, ".git"), join(other, ".git")]);

		const reason =
			(await by(bash("git push"), { cwd: join(other, "src") }))?.reason ?? "";

		expect(reason).toContain(join(other, ".git"));
		expect(reason).not.toContain(join(checkout, ".git"));
	});

	it("says what the road spares, so the refusal carries its worth", async () => {
		const reason =
			(await guard()(bash("git push"), { cwd: checkout }))?.reason ?? "";

		expect(reason).toContain("38 to 49 GB");
	});

	it("says the road's own sentence, where its entry holds one", async () => {
		const says = "What the work tool can't carry goes from another machine.";
		const reason =
			(await guard(undefined, says)(bash("git push"), { cwd: checkout }))
				?.reason ?? "";

		expect(reason).toContain(`Of this checkout its road's entry says: ${says}`);
	});

	it("says it after what the work tool does not carry, before the remote's reading", async () => {
		const reason =
			(
				await guard(undefined, "Go by another machine.")(bash("git push"), {
					cwd: checkout,
				})
			)?.reason ?? "";
		const [carries, says, reads] = [
			reason.indexOf("does not carry"),
			reason.indexOf("its road's entry says"),
			reason.indexOf("git ls-remote"),
		];

		expect(carries).toBeGreaterThan(-1);
		expect(says).toBeGreaterThan(carries);
		expect(reads).toBeGreaterThan(says);
	});

	it("says what was wrong with the entry's sentence, at its own checkout", async () => {
		const wrong =
			"work.pushRoads./w/.git: says is not text, so the road says none.";
		const reason =
			(
				await guard(
					undefined,
					undefined,
					wrong,
				)(bash("git push"), { cwd: checkout })
			)?.reason ?? "";

		expect(reason).toContain(wrong);
		expect(reason).not.toContain("its road's entry says");
	});

	it("says it under block as well, with no word of a second try", async () => {
		setSessionMode(GUARDS.roadPush.name, "block");
		const reason =
			(
				await guard(undefined, "Go by another machine.")(bash("git push"), {
					cwd: checkout,
				})
			)?.reason ?? "";

		expect(reason).toContain("Go by another machine.");
		expect(reason).not.toContain("make the same call again");
	});

	it("says no such line for a road whose entry holds none", async () => {
		const reason =
			(await guard()(bash("git push"), { cwd: checkout }))?.reason ?? "";

		expect(reason).toContain("Not run");
		expect(reason).not.toContain("its road's entry says");
	});

	it("is refused through -C and a cd, from a folder outside the checkout", async () => {
		const by = guard();
		const outside = { cwd: root };

		expect(
			await by(bash(`git -C ${checkout} push origin x`), outside),
		).toMatchObject({ block: true });
		expect(
			await by(bash(`cd ${checkout} && git push origin x`), outside),
		).toMatchObject({ block: true });
	});

	it("is refused as a dry push too, naming the read that costs nothing", async () => {
		const verdict = await guard()(bash("git push --dry-run origin x"), {
			cwd: checkout,
		});

		expect(verdict).toMatchObject({ block: true });
		expect(verdict?.reason).toContain("git ls-remote");
	});

	it("is refused in a worktree of the repository the road is named for", async () => {
		const own = join(checkout, ".git", "worktrees", "a");
		mkdirSync(own, { recursive: true });
		writeFileSync(join(own, "commondir"), "../..\n");
		const tree = join(root, "trees", "a");
		mkdirSync(tree, { recursive: true });
		writeFileSync(join(tree, ".git"), `gitdir: ${own}\n`);

		expect(await guard()(bash("git push"), { cwd: tree })).toMatchObject({
			block: true,
		});
	});

	it("goes through for a fenced session, which takes no road", async () => {
		vi.stubEnv("PI_SANDBOX", "fence");

		expect(await guard()(bash("git push"), { cwd: checkout })).toBe(undefined);
	});

	it("goes through where the guard is turned off", async () => {
		setSessionMode(GUARDS.roadPush.name, "off");

		expect(await guard()(bash("git push"), { cwd: checkout })).toBe(undefined);
	});
});

describe("a command where no road is named, or that pushes nothing there", () => {
	it("goes through in a checkout the config names no road for", async () => {
		const other = repository(join(root, "other"));

		expect(await guard()(bash("git push"), { cwd: other })).toBe(undefined);
	});

	it("goes through on a machine that names no road at all", async () => {
		expect(await guard([])(bash("git push"), { cwd: checkout })).toBe(
			undefined,
		);
	});

	it("goes through for git that is no push, and for another tool", async () => {
		const by = guard();
		const there = { cwd: checkout };

		expect(await by(bash("git status && git log -1"), there)).toBe(undefined);
		expect(await by(bash("echo git push"), there)).toBe(undefined);
		expect(await by({ ...bash("git push"), toolName: "read" }, there)).toBe(
			undefined,
		);
	});

	it("reads no config for a command that names no push", async () => {
		await guard()(bash("ls -la && git status"), { cwd: checkout });

		expect(asked).toBe(0);
	});
});
