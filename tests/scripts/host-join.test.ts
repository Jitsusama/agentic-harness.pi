/**
 * host-join run as a window runs it, by node in a sealed environment of
 * its own: under no holder, a view or a release runs what comes next
 * itself and ends as that does, while a move, which only a holder can
 * carry on past, is refused. A holder's variables inherited from a shell
 * that runs under some other holder don't make it held: only a holder
 * whose record names host-join's own process takes its next words. After
 * a failed attach, it says so and waits longer the more failures its
 * words count.
 */

import { execFile } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import {
	ATTACH_FAILED_ENV,
	JOIN_QUIET,
} from "../../lib/internal/session/host-holds.ts";
import { PARKED_EXIT } from "../../lib/internal/session/park.ts";

const run = promisify(execFile);
const SCRIPT = join(import.meta.dirname, "..", "..", "scripts", "host-join.ts");
const PLAIN_PI = ["sh", "-c", "echo carried on as plain pi; exit 4"];
/** The flag that keeps node's module-type warning out of a window's join. */
const QUIET = "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON";
/** A conversation a host keeps on its roster, by pi's stable id. */
const KEPT = "01a1ecc3-3a52-76e8-8e98-0c71415e1697";

const made: string[] = [];
afterEach(() => {
	for (const dir of made.splice(0))
		rmSync(dir, { recursive: true, force: true });
});

/** A mycelium holder's files, as its record, wake and next command sit side by side. */
interface Holder {
	readonly record: string;
	readonly wake: string;
	readonly again: string;
}

/** A holder's folder in a fresh home, its record not yet written. */
function holderIn(home: string): Holder {
	const dir = join(home, "run", "mycelium", "work.held");
	mkdirSync(dir, { recursive: true });
	return {
		record: join(dir, "7df34a34.json"),
		wake: join(dir, "7df34a34.wake"),
		again: join(dir, "7df34a34.again"),
	};
}

/** A home of its own for one run. */
function home(): string {
	const dir = mkdtempSync(join(tmpdir(), "h2-host-join-"));
	made.push(dir);
	return dir;
}

/**
 * host-join's output and exit code, run by node under a sealed `env` in
 * `at`, under `holder`'s variables when given and `more` of them, through
 * `sh` so the shell can name its own pid before it becomes node, which
 * starts with `flags`: the join's own, as every window's words give it.
 * Given `remade`, the shell first enters that folder, then removes it and
 * makes it again, as a checkout does, so the join runs in a folder that
 * is gone while one stands at its path, which PWD names.
 */
async function hostJoin(
	args: readonly string[],
	at: string = home(),
	holder?: { readonly files: Holder; readonly recordsSelf: boolean },
	more: Readonly<Record<string, string>> = {},
	flags: readonly string[] = [JOIN_QUIET],
	remade?: string,
) {
	const env = {
		PATH: process.env.PATH,
		HOME: at,
		TMPDIR: at,
		XDG_RUNTIME_DIR: join(at, "run"),
		XDG_STATE_HOME: join(at, "state"),
		...(holder
			? {
					MYCELIUM_WAKE: holder.files.wake,
					MYCELIUM_AGAIN: holder.files.again,
				}
			: {}),
		...(remade === undefined ? {} : { PWD: remade }),
		...more,
	};
	// A holder runs its program itself, so its record names that pid: the
	// shell writes its own, then becomes node with it.
	const names = holder?.recordsSelf
		? `printf '{"id":"7df34a34","pid":%s}' "$$" > "$0"; `
		: "";
	// The shell's cd sets PWD itself, so a PWD of the test's own is set
	// again once the folder is made again.
	const remakes =
		remade === undefined
			? ""
			: `cd '${remade}' && rmdir '${remade}' && mkdir '${remade}' && ${more.PWD === undefined ? "" : `export PWD='${more.PWD}' && `}`;
	return run(
		"sh",
		[
			"-c",
			`${remakes}${names}exec "$@"`,
			holder?.files.record ?? "sh",
			process.execPath,
			...flags,
			SCRIPT,
			...args,
		],
		{ env, timeout: 20_000 },
	).then(
		(done) => ({ code: 0, stdout: done.stdout, stderr: done.stderr }),
		(failed: { code?: number; stdout?: string; stderr?: string }) => ({
			code: failed.code ?? -1,
			stdout: failed.stdout ?? "",
			stderr: failed.stderr ?? "",
		}),
	);
}

describe("host-join under no holder", () => {
	it("runs plain pi itself for a view no host holds, ending as it ends", async () => {
		const joined = await hostJoin([
			"--view",
			"--session",
			"01a1",
			"--",
			...PLAIN_PI,
		]);
		expect(joined.stdout, "the view ran plain pi itself").toBe(
			"carried on as plain pi\n",
		);
		expect(joined.code, "it ended as plain pi ended").toBe(4);
	});

	it("runs a view itself under a holder's variables it inherited from another program's shell, leaving that holder's files alone", async () => {
		const at = home();
		const files = holderIn(at);
		// The holder of the pi whose shell opened the window: it runs that pi.
		writeFileSync(files.record, JSON.stringify({ id: "7df34a34", pid: 1 }));
		const parked = files.wake.replace(/\.wake$/, ".parked");
		const joined = await hostJoin(
			["--view", "--session", "01a1", "--", ...PLAIN_PI],
			at,
			{ files, recordsSelf: false },
			{ MYCELIUM_PARKED: parked },
		);
		expect(joined.stdout, "the view ran plain pi itself").toBe(
			"carried on as plain pi\n",
		);
		expect(joined.code, "it ended as plain pi ended").toBe(4);
		expect(
			existsSync(files.wake),
			"no wake was left beside the other program's holder",
		).toBe(false);
		expect(
			existsSync(files.again),
			"no next command was named to the other program's holder",
		).toBe(false);
		expect(existsSync(parked), "nor told it parked, which it never did").toBe(
			false,
		);
	});

	it("after a failed attach, says so and waits by the failures its words count", async () => {
		// Its real pause, 4 s after one earlier failure, is what's measured.
		const began = Date.now();
		const joined = await hostJoin(
			["--released", "--failures", "1", "--session", "01a1", "--", ...PLAIN_PI],
			home(),
			undefined,
			{ [ATTACH_FAILED_ENV]: "1" },
		);
		expect(joined.stdout).toBe(
			"\r\nThe host couldn't show this conversation (attach ended 1); looking again in 4 s.\r\ncarried on as plain pi\n",
		);
		expect(joined.code).toBe(4);
		expect(Date.now() - began).toBeGreaterThanOrEqual(4_000);
	});

	it("prints no module-type warning, started as every window's words start it", async () => {
		const view = ["--view", "--session", "01a1", "--", ...PLAIN_PI];
		const bare = await hostJoin(view, home(), undefined, {}, []);
		expect(bare.stderr, "node warns without the flag").toContain(
			"MODULE_TYPELESS_PACKAGE_JSON",
		);
		const quiet = await hostJoin(view);
		expect(quiet.stderr, "the join's own flag keeps it out").not.toContain(
			"MODULE_TYPELESS_PACKAGE_JSON",
		);
		expect(quiet.code, "it still ran plain pi").toBe(4);
	});

	it("refuses a move, which only a holder carries on past", async () => {
		const joined = await hostJoin(["--session", "01a1", "--", ...PLAIN_PI]);
		expect(joined.code).not.toBe(0);
		expect(joined.stdout).toBe("");
		expect(joined.stderr).toContain("runs under a mycelium holder");
	});
});

describe("host-join under its own holder", () => {
	it("names its next words to the holder and exits as a park does", async () => {
		const at = home();
		const files = holderIn(at);
		const parked = files.wake.replace(/\.wake$/, ".parked");
		const joined = await hostJoin(
			["--view", "--session", "01a1", "--", ...PLAIN_PI],
			at,
			{ files, recordsSelf: true },
			{ MYCELIUM_PARKED: parked },
		);
		expect(joined.stdout, "it ran nothing itself").toBe("");
		expect(joined.code, "it exited as a park does").toBe(PARKED_EXIT);
		expect(
			JSON.parse(readFileSync(files.again, "utf8")),
			"the holder starts plain pi next",
		).toEqual(PLAIN_PI);
		expect(
			existsSync(files.wake),
			"its wake tells the holder to start it at once",
		).toBe(true);
		expect(
			readFileSync(parked, "utf8"),
			"its holder is told the 75 is a park, should its exit hang",
		).toBe("");
	});

	it("names the join again, started with no module-type warning, should the host's attach end", async () => {
		const at = home();
		const files = holderIn(at);
		const rosters = join(
			at,
			"state",
			"pi",
			"agentic-harness.pi",
			"host-rosters",
		);
		mkdirSync(rosters, { recursive: true });
		writeFileSync(
			join(rosters, "work-background.json"),
			JSON.stringify({
				v: 1,
				key: "work-background",
				sessions: [
					{
						sessionId: KEPT,
						file: "/logs/kept.jsonl",
						cwd: "/work",
						attended: false,
						since: "2026-11-18T14:25:00.000Z",
					},
				],
			}),
		);
		const joined = await hostJoin(
			["--view", "--session", KEPT, "--", ...PLAIN_PI],
			at,
			{ files, recordsSelf: true },
		);
		expect(joined.code, "it exited as a park does").toBe(PARKED_EXIT);
		const next: unknown = JSON.parse(readFileSync(files.again, "utf8"));
		// The carried join's node comes first, run only for a view whose
		// host left it a carried note; the join again is the last of them.
		const joinAt = Array.isArray(next)
			? next.lastIndexOf(process.execPath)
			: -1;
		expect(
			Array.isArray(next) ? next.slice(joinAt, joinAt + 4) : next,
			"after the attach, node starts the join quietly",
		).toEqual([process.execPath, QUIET, SCRIPT, "--released"]);
	});
});

/** Plain pi as a test runs it: it says the folder it starts in, by its inode. */
const WHERE_PI = ["sh", "-c", "pwd -P && echo carried on as plain pi"];

/** A folder of a fresh home, as its real path names it. */
function folderIn(at: string): string {
	const folder = join(realpathSync(at), "tree");
	mkdirSync(folder);
	return folder;
}

/** Words run from `folder` after it is removed and made again, as a holder in it runs them. */
function runInRemade(folder: string, words: readonly string[]) {
	return run(
		"sh",
		[
			"-c",
			`cd '${folder}' && rmdir '${folder}' && mkdir '${folder}' && exec "$@"`,
			"sh",
			...words,
		],
		{ env: { PATH: process.env.PATH, PWD: folder }, timeout: 20_000 },
	);
}

// Only a kernel that names a process's folder, through /proc, confirms
// PWD, so a Mac carries on in no folder made again, as before.
const kernelNamesFolders = existsSync("/proc/self/cwd");

describe.runIf(kernelNamesFolders)(
	"host-join in a folder made again under it",
	() => {
		it("runs plain pi itself in the folder at that path, under no holder", async () => {
			const at = home();
			const folder = folderIn(at);
			const joined = await hostJoin(
				["--view", "--session", "01a1", "--", ...WHERE_PI],
				at,
				undefined,
				{},
				[JOIN_QUIET],
				folder,
			);
			expect(joined.stdout).toBe(
				`\r\nThis window's folder was made again, so it carries on in ${folder}.\r\n${folder}\ncarried on as plain pi\n`,
			);
			expect(joined.code, "plain pi ended well").toBe(0);
		});

		it("names words to its holder that enter the folder at that path, then become plain pi", async () => {
			const at = home();
			const folder = folderIn(at);
			const files = holderIn(at);
			const joined = await hostJoin(
				["--view", "--session", "01a1", "--", ...WHERE_PI],
				at,
				{ files, recordsSelf: true },
				{},
				[JOIN_QUIET],
				folder,
			);
			expect(joined.code, "it exited as a park does").toBe(PARKED_EXIT);
			const next: unknown = JSON.parse(readFileSync(files.again, "utf8"));
			expect(Array.isArray(next) ? next.slice(-WHERE_PI.length) : next).toEqual(
				WHERE_PI,
			);
			const words = Array.isArray(next) ? next.map(String) : [];
			const ran = await runInRemade(folder, words);
			expect(
				ran.stdout,
				"the holder's next words start plain pi in the folder at that path",
			).toBe(`${folder}\ncarried on as plain pi\n`);
		});

		it("carries on nowhere else when PWD names another standing folder", async () => {
			// A stale or repointed PWD: the kernel names the removed folder,
			// not PWD's, so nothing is taken from it.
			const at = home();
			const folder = folderIn(at);
			const other = join(realpathSync(at), "other");
			mkdirSync(other);
			const joined = await hostJoin(
				["--view", "--session", "01a1", "--", ...WHERE_PI],
				at,
				undefined,
				{ PWD: other },
				[JOIN_QUIET],
				folder,
			);
			expect(joined.stdout).not.toContain("made again");
			expect(joined.stdout).not.toContain(other);
		});

		it("carries on in the folder at that path when PWD reaches it through a link", async () => {
			const at = home();
			const folder = folderIn(at);
			const link = join(realpathSync(at), "link");
			symlinkSync(folder, link);
			const joined = await hostJoin(
				["--view", "--session", "01a1", "--", ...WHERE_PI],
				at,
				undefined,
				{ PWD: link },
				[JOIN_QUIET],
				folder,
			);
			expect(joined.stdout).toBe(
				`\r\nThis window's folder was made again, so it carries on in ${link}.\r\n${folder}\ncarried on as plain pi\n`,
			);
		});

		it("leaves its next words as they are while its folder stands", async () => {
			const at = home();
			const files = holderIn(at);
			await hostJoin(
				["--view", "--session", "01a1", "--", ...WHERE_PI],
				at,
				{ files, recordsSelf: true },
				{ PWD: folderIn(at) },
			);
			expect(JSON.parse(readFileSync(files.again, "utf8"))).toEqual(WHERE_PI);
		});
	},
);
