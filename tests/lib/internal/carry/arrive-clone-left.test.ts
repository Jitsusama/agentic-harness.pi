/**
 * An arriving tree's clone the disk won't move into place or take out:
 * the tree is refused saying so, and where its clone is left, never
 * thrown out of the arrival. The disk is faked for the clone's own
 * folder, or one folder a test names, so it gets a file of its own: a
 * mock of `node:fs`, for the rename, and of `remove-tree.ts`, which
 * every removal goes through, covers every test in its file.
 */

import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Exec } from "../../../../lib/core/exec/index.ts";
import { CLONING } from "../../../../lib/internal/carry/twin.ts";
import type { Brought } from "../../../../lib/internal/fence/brought-code.ts";
import { git } from "../../../support/git-fixture.ts";
import { arrivals, fakeClock } from "./support/arriving.ts";
import { cloneAt, exec, folder, removeAll } from "./support/machines.ts";

/**
 * What the disk refuses of an arriving clone's own folder, and with what;
 * or, for its removal, of the folders `removing` takes where it is given.
 */
const refusing = vi.hoisted(() => ({
	rename: undefined as string | undefined,
	remove: undefined as string | undefined,
	removing: undefined as ((path: string) => boolean) | undefined,
}));

/** A failure as node's own fs throws it, code and all. */
const refused = vi.hoisted(
	() => (code: string, call: string, path: string) =>
		Object.assign(new Error(`${code}: refused, ${call} '${path}'`), { code }),
);

/** Whether `path` is a clone's own folder, not a file within one. */
const aClone = vi.hoisted(
	() => (path: string) => /\.cloning-[^/]+$/.test(path),
);

vi.mock(
	"../../../../lib/internal/files/remove-tree.ts",
	async (importOriginal) => {
		const real =
			await importOriginal<
				typeof import("../../../../lib/internal/files/remove-tree.ts")
			>();
		return {
			...real,
			removeTree: (path: string, folders?: readonly string[]) => {
				const named =
					refusing.removing === undefined
						? aClone(path)
						: refusing.removing(path);
				if (refusing.remove !== undefined && named) {
					throw refused(refusing.remove, "rm", path);
				}
				real.removeTree(path, folders);
			},
		};
	},
);

vi.mock("node:fs", async (importOriginal) => {
	const real = await importOriginal<typeof import("node:fs")>();
	return {
		...real,
		renameSync: (...args: Parameters<typeof real.renameSync>) => {
			const from = String(args[0]);
			if (refusing.rename !== undefined && aClone(from)) {
				throw refused(refusing.rename, "rename", from);
			}
			real.renameSync(...args);
		},
	};
});

const made: string[] = [];
afterEach(() => {
	refusing.rename = undefined;
	refusing.remove = undefined;
	refusing.removing = undefined;
	removeAll(made);
});

const { carried, arriveAt } = arrivals(made);

/** What a clone left beside the tree's place asks. */
const BY_HAND =
	"take it out by hand, since no arrival takes out a clone it didn't make";

/** What is in `folder`, or nothing where it was never made. */
const leftIn = (at: string) => (existsSync(at) ? readdirSync(at) : []);

describe("an arriving clone the disk won't put in place", () => {
	it("refuses its tree saying why, and takes the clone out", async () => {
		const { from } = await carried();
		const home = folder(made, "arriving");
		refusing.rename = "EACCES";

		const { whole, said } = await arriveAt(home, from);

		expect(whole, "a refused tree leaves the arrival not whole").toBe(false);
		expect(said[0]).toMatchObject({
			did: "refused",
			why: expect.stringMatching(
				/^Its clone couldn't be put in place: EACCES: refused, rename '.*\.cloning-[^']+'$/,
			),
		});
		expect(leftIn(join(home, "src")), "nothing of the clone").toEqual([]);
	});

	it("says where its clone is left when it can't be taken out either, rather than throwing", async () => {
		const { from } = await carried();
		const home = folder(made, "arriving");
		refusing.rename = "EACCES";
		refusing.remove = "EBUSY";

		const { whole, said } = await arriveAt(home, from);

		expect(whole, "the arrival is not whole").toBe(false);
		const [clone] = leftIn(join(home, "src"));
		expect(clone, "the clone stays, since it couldn't go").toContain(CLONING);
		const at = join(home, "src", clone ?? "");
		expect(said[0]).toMatchObject({
			did: "refused",
			why: `Its clone couldn't be put in place: EACCES: refused, rename '${at}'. And its clone is left at ${at}, since it couldn't be taken out: EBUSY: refused, rm '${at}'; ${BY_HAND}.`,
		});
	});

	it("says where its clone is left when something arrived there meanwhile", async () => {
		const { from } = await carried();
		const home = folder(made, "arriving");
		const path = join(home, "src", "app");
		refusing.remove = "EBUSY";
		const racing: Exec = async (command, args) => {
			const done = await exec(command, args);
			if (command === "git" && args.includes("clone")) {
				mkdirSync(path);
				writeFileSync(join(path, "theirs"), "kept\n");
			}
			return done;
		};

		const { said } = await arriveAt(home, from, fakeClock(), [], {}, racing);

		const clone = leftIn(join(home, "src")).find((one) =>
			one.includes(CLONING),
		);
		const at = join(home, "src", clone ?? "");
		expect(said[0]).toMatchObject({
			did: "refused",
			why: `Something arrived there while it was cloned. And its clone is left at ${at}, since it couldn't be taken out: EBUSY: refused, rm '${at}'; ${BY_HAND}.`,
		});
	});

	it("says where a clone of its twin is left when it can't be held to origin, never at the tree's own place", async () => {
		const { from, origin } = await carried();
		const home = folder(made, "arriving");
		await cloneAt(origin, join(home, "src", "twin"));
		refusing.remove = "EBUSY";
		const unpointed: Exec = async (command, args) =>
			args.includes("set-url")
				? { code: 128, stdout: "", stderr: "fatal: refused" }
				: await exec(command, args);

		const { whole, said } = await arriveAt(
			home,
			from,
			fakeClock(),
			[],
			{},
			unpointed,
		);

		expect(whole, "the arrival is not whole").toBe(false);
		const [clone, ...others] = leftIn(join(home, "src")).filter(
			(one) => one !== "twin",
		);
		expect(others, "nothing at the tree's own place").toEqual([]);
		expect(clone).toContain(CLONING);
		const at = join(home, "src", clone ?? "");
		expect(said[0]).toMatchObject({
			did: "refused",
			why: `git couldn't point it at ${origin}: fatal: refused. And its clone is left at ${at}, since it couldn't be taken out: EBUSY: refused, rm '${at}'; ${BY_HAND}.`,
		});
	});

	it("arrives from its twin though the files it feeds git can't be taken out", async () => {
		const { from, origin, head } = await carried();
		const home = folder(made, "arriving");
		await cloneAt(origin, join(home, "src", "twin"));
		const fed: string[] = [];
		refusing.remove = "EBUSY";
		refusing.removing = (at) => {
			const feeding = /\/\.git\/carry-in-[^/]+$/.test(at);
			if (feeding) fed.push(at);
			return feeding;
		};

		const { whole, said } = await arriveAt(home, from);

		expect(fed.length, "git was fed lines through a file").toBeGreaterThan(0);
		expect(whole, "every tree arrived whole").toBe(true);
		expect(said[0]).toMatchObject({ did: "cloned" });
		expect(
			(
				await exec("git", ["-C", join(home, "src", "app"), "rev-parse", "HEAD"])
			).stdout.trim(),
		).toBe(head);
	});

	it("says where a cloned tree is left when settling it fails and it can't be taken out", async () => {
		const { from } = await carried();
		const home = folder(made, "arriving");
		const path = join(home, "src", "app");
		refusing.remove = "EBUSY";
		refusing.removing = (at) => at === path;
		const unsettled: Exec = async (command, args) =>
			args.includes("checkout") && args.includes("-B")
				? { code: 128, stdout: "", stderr: "fatal: refused" }
				: await exec(command, args);

		const { whole, said } = await arriveAt(
			home,
			from,
			fakeClock(),
			[],
			{},
			unsettled,
		);

		expect(whole, "the arrival is not whole").toBe(false);
		expect(said[0]).toMatchObject({
			did: "refused",
			why: `git couldn't check out topic: fatal: refused. And its clone is left at ${path}, since it couldn't be taken out: EBUSY: refused, rm '${path}'; take it out before arriving again, since the next arrival finds it there.`,
		});
	});

	// Its checkout ran, so it holds the carried code where the next plain
	// pi started there would load it, and nothing but the arrival ever
	// put a file in it.
	it("marks a cloned tree left at its place once its checkout ran, a file git ignores among what it holds", async () => {
		const { from } = await carried(undefined, {}, async (tree) => {
			mkdirSync(join(tree, ".pi", "extensions"), { recursive: true });
			writeFileSync(join(tree, ".pi", "extensions", "x.ts"), "code\n");
			writeFileSync(join(tree, ".gitignore"), ".pi/extensions/hidden.ts\n");
			await git(tree, "add", "-A");
			await git(tree, "commit", "-q", "-m", "an extension");
		});
		const home = folder(made, "arriving");
		const path = join(home, "src", "app");
		refusing.remove = "EBUSY";
		refusing.removing = (at) => at === path;
		// Its changes fail once they wrote a file git ignores.
		const unapplied: Exec = async (command, args) => {
			if (!args.includes("--binary")) return exec(command, args);
			writeFileSync(join(path, ".pi", "extensions", "hidden.ts"), "code\n");
			return { code: 1, stdout: "", stderr: "error: patch failed" };
		};
		const asked: [string, Brought][] = [];

		const { said } = await arriveAt(
			home,
			from,
			fakeClock(),
			[],
			{
				brought: (tree, brought) => {
					asked.push([tree, brought]);
					return brought;
				},
			},
			unapplied,
		);

		expect(said[0]).toMatchObject({
			did: "refused",
			why: expect.stringMatching(
				/^Its changes didn't apply: error: patch failed\. And its clone is left at /u,
			),
			piCode: expect.stringMatching(
				/^The carry brought \.pi code its repository's trunk doesn't hold \(\.pi\/extensions\/hidden\.ts, \.pi\/extensions\/x\.ts\), /u,
			),
		});
		expect(asked).toEqual([
			[path, { files: [".pi/extensions/hidden.ts", ".pi/extensions/x.ts"] }],
		]);
	});

	it("refuses a clone's name something already stands at, leaving what is there", async () => {
		const { from } = await carried();
		const home = folder(made, "arriving");
		const at = 1_700_000_000_000;
		const planted = join(home, "src", `app${CLONING}${process.pid}-${at}`);
		mkdirSync(planted, { recursive: true });
		writeFileSync(join(planted, "theirs"), "kept\n");
		const now = vi.spyOn(Date, "now").mockReturnValue(at);

		try {
			const { whole, said } = await arriveAt(home, from);

			expect(whole, "the arrival is not whole").toBe(false);
			expect(said[0]).toMatchObject({
				did: "refused",
				why: expect.stringMatching(
					/^Its clone couldn't be made at .*: EEXIST: file already exists/,
				),
			});
		} finally {
			now.mockRestore();
		}
		expect(leftIn(planted), "what stood there stays").toEqual(["theirs"]);
		expect(
			existsSync(join(home, "src", "app")),
			"nothing is cloned over what stands there",
		).toBe(false);
	});

	it("names the tree's own place where git's words about a twin's clone named its clone", async () => {
		const { from, origin } = await carried();
		const home = folder(made, "arriving");
		const path = join(home, "src", "app");
		await cloneAt(origin, join(home, "src", "twin"));
		// Origin can't be listed, and git's answer names the folder it ran in.
		const unlisted: Exec = async (command, args) => {
			const within = args.find((arg) => arg.includes(CLONING));
			return args.includes("ls-remote") &&
				args.includes("--heads") &&
				within !== undefined
				? { code: 128, stdout: "", stderr: `fatal: refused in ${within}` }
				: await exec(command, args);
		};

		const { said } = await arriveAt(home, from, fakeClock(), [], {}, unlisted);

		expect(said[0]).toMatchObject({
			did: "cloned",
			unsure: expect.stringContaining(`fatal: refused in ${path}`),
		});
		expect(JSON.stringify(said[0])).not.toContain(CLONING);
	});
});
