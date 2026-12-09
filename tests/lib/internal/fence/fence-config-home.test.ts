/**
 * pi's folder and git's in a config home that lies outside what the
 * agent fence keeps read-only already: found at their real paths, made
 * before the fence, bound read-only to every fenced command with the
 * folders above them pinned, and refused to pi's own file tools.
 */

import { spawnSync } from "node:child_process";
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
import { dirname, join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
	fenceArgs,
	fenceRefusesWrite,
} from "../../../../lib/internal/fence/fence.ts";
import { keptConfigHome } from "../../../../lib/internal/fence/fence-config-home.ts";
import type { Disk } from "../../../../lib/internal/fence/fence-disk.ts";
import { mountsOf } from "../../../../lib/internal/fence/fence-pins.ts";
import { wrapFor } from "../../../../lib/internal/sandbox/sandbox.ts";
import { fileToolRefusal } from "../../../../lib/internal/sandbox/sandbox-files.ts";

import { workingBwrap } from "./support/working-bwrap.ts";

const bwrap = workingBwrap();

const RUNTIME = "/run/user/1000";

/** A reader granting nothing, so no case reads this machine's grants file. */
const GRANTING_NONE = () => ({ read: [], write: [] });

/** Whether `path` is `folder` or lies in it. */
const within = (path: string, folder: string) =>
	path === folder || path.startsWith(`${folder}/`);

// pi reads the commands a push runs from its folder in the config home,
// and git outside the fence its settings from its own, so a command
// that could write either runs as the person later.
describe("finding what the fence keeps of the config home", () => {
	let base: string;
	let home: string;
	/** pi's folder and git's in `whole`. */
	const both = (whole: string) => [join(whole, "pi"), join(whole, "git")];
	beforeAll(() => {
		base = realpathSync(mkdtempSync(join(tmpdir(), "ch-")));
		home = join(base, "home");
		mkdirSync(join(home, ".config", "inner"), { recursive: true });
	});
	afterAll(() => rmSync(base, { recursive: true, force: true }));

	it("is pi's folder and git's in the folder XDG_CONFIG_HOME names, made where missing", () => {
		const named = join(base, "elsewhere", "settings");
		expect(existsSync(named), "the folder was there already").toBe(false);
		expect(keptConfigHome(home, RUNTIME, { XDG_CONFIG_HOME: named })).toEqual(
			both(named),
		);
		for (const kept of both(named)) {
			expect(existsSync(kept), `a command could have made ${kept}`).toBe(true);
		}
	});

	it("is where a link named for it leads, never the link", () => {
		const real = join(base, "led", "settings");
		mkdirSync(real, { recursive: true });
		const link = join(base, "link-to-settings");
		symlinkSync(real, link);
		expect(keptConfigHome(home, RUNTIME, { XDG_CONFIG_HOME: link })).toEqual(
			both(real),
		);
	});

	it("is where a link in it leads, and one folder where both lead to it", () => {
		const whole = join(base, "linked-within");
		const real = join(base, "led", "pi-settings");
		mkdirSync(whole);
		mkdirSync(real, { recursive: true });
		symlinkSync(real, join(whole, "pi"));
		symlinkSync(real, join(whole, "git"));
		expect(keptConfigHome(home, RUNTIME, { XDG_CONFIG_HOME: whole })).toEqual([
			real,
		]);
	});

	it("is nothing where the fence keeps it already, as the home's own .config", () => {
		expect(keptConfigHome(home, RUNTIME, {})).toEqual([]);
		expect(keptConfigHome(home, RUNTIME, { XDG_CONFIG_HOME: "" })).toEqual([]);
		expect(
			keptConfigHome(home, RUNTIME, {
				XDG_CONFIG_HOME: join(home, ".config"),
			}),
		).toEqual([]);
		expect(
			keptConfigHome(home, RUNTIME, {
				XDG_CONFIG_HOME: join(home, ".config", "inner"),
			}),
			"a folder in the home's .config was kept again",
		).toEqual([]);
		const link = join(base, "link-to-home-config");
		symlinkSync(join(home, ".config"), link);
		expect(
			keptConfigHome(home, RUNTIME, { XDG_CONFIG_HOME: link }),
			"a link to the home's .config was kept again",
		).toEqual([]);
		expect(
			existsSync(join(home, ".config", "git")),
			"a folder was made in what a command can't write",
		).toBe(false);
	});

	it("is where the home's .config leads when that is a link out of the home", () => {
		const linked = join(base, "linked-home");
		const kept = join(base, "persist", "config");
		mkdirSync(linked);
		mkdirSync(kept, { recursive: true });
		symlinkSync(kept, join(linked, ".config"));
		expect(keptConfigHome(linked, RUNTIME, {})).toEqual(both(kept));
	});

	it("is nothing in the runtime folder, which the fence empties", () => {
		const runtime = join(base, "run");
		const named = join(runtime, "settings");
		expect(keptConfigHome(home, runtime, { XDG_CONFIG_HOME: named })).toEqual(
			[],
		);
	});

	it("is nothing where it is the home folder itself, whose entries no command makes", () => {
		expect(keptConfigHome(home, RUNTIME, { XDG_CONFIG_HOME: home })).toEqual(
			[],
		);
		expect(existsSync(join(home, "pi")), "a folder was made in the home").toBe(
			false,
		);
	});

	it("reads a name that isn't absolute from the folder pi runs in, as pi does", () => {
		const made: string[] = [];
		const kept = keptConfigHome(
			"/home/someone",
			RUNTIME,
			{ XDG_CONFIG_HOME: "settings" },
			{ make: (folder) => made.push(folder), real: (path) => path },
		);
		expect(kept).toEqual(both(resolve("settings")));
		expect(made).toEqual([resolve("settings"), ...both(resolve("settings"))]);
	});
});

describe("what is kept of a config home, handed to the fence", () => {
	const place = { home: "/home/someone", runtimeDir: RUNTIME };
	const folders = new Set([
		"/data",
		"/data/settings",
		"/data/settings/pi",
		"/data/settings/git",
		"/home",
		"/home/someone",
		"/home/someone/.cache",
		"/home/someone/.cache/settings",
		"/home/someone/.cache/settings/pi",
	]);
	const disk: Disk = {
		kind: (path) => (folders.has(path) ? "folder" : undefined),
		entries: (folder) => (folder === "/home/someone" ? [".cache"] : []),
	};
	const elsewhere = ["/data/settings/pi", "/data/settings/git"];

	it("is bound read-only over itself, and nowhere where it isn't named or isn't a folder", () => {
		const args = fenceArgs(
			{ ...place, configHome: [...elsewhere, "/data/settings/gone"] },
			disk,
		);
		for (const kept of elsewhere) {
			const at = args.indexOf(kept);
			expect(args.slice(at - 1, at + 2)).toEqual(["--ro-bind", kept, kept]);
		}
		expect(args).not.toContain("/data/settings/gone");
		expect(fenceArgs(place, disk)).not.toContain(elsewhere[0]);
	});

	it("is closed after every writable bind that holds it", () => {
		const kept = "/home/someone/.cache/settings/pi";
		const mounts = mountsOf(fenceArgs({ ...place, configHome: [kept] }, disk));
		const closed = mounts
			.filter((mount) => mount.option === "--ro-bind" && mount.to === kept)
			.at(-1);
		expect(closed, "pi's folder wasn't bound read-only").toBeDefined();
		const opened = mounts.filter(
			(mount) =>
				mount.option === "--bind" &&
				mount.to !== undefined &&
				within(kept, mount.to),
		);
		expect(
			opened.map((mount) => mount.to),
			"the entry holding it was never bound writable, so nothing was tried",
		).toContain("/home/someone/.cache");
		expect(
			opened.every((mount) => mount.at < (closed?.at ?? -1)),
			"a writable bind laid after it opened it again",
		).toBe(true);
	});

	// A read-only bind keeps its own folder; a folder above it that a
	// command can write could be moved aside and another put in its place.
	it("has the folders above it pinned, up to the disk's top", () => {
		const mounts = mountsOf(
			fenceArgs({ ...place, configHome: elsewhere }, disk),
		);
		const closed = mounts.find((mount) => mount.to === elsewhere[0])?.at ?? -1;
		for (const above of ["/data", "/data/settings"]) {
			const pin = mounts.find(
				(mount) =>
					mount.option === "--bind" &&
					mount.from === above &&
					mount.to === above,
			);
			expect(pin, `${above} could be moved aside`).toBeDefined();
			expect(
				(pin?.at ?? closed) < closed,
				`${above} was pinned over what it holds`,
			).toBe(true);
		}
	});

	it("is kept from pi's own file tools, and the rest of the config home is not", () => {
		const file = "/data/settings/pi/agentic-harness.pi/config.json";
		const kept = { ...place, configHome: elsewhere };
		expect(
			fenceRefusesWrite(file, kept, disk),
			"pi's tools could write the settings pi reads",
		).toBe(true);
		expect(
			fenceRefusesWrite("/data/settings/git/config", kept, disk),
			"pi's tools could write the settings git reads",
		).toBe(true);
		expect(
			fenceRefusesWrite("/data/settings/other/settings.json", kept, disk),
			"another program's settings there were refused",
		).toBe(false);
		expect(
			fenceRefusesWrite(file, place, disk),
			"a folder nobody named was refused",
		).toBe(false);
	});
});

describe.skipIf(bwrap === undefined)(
	"what a fenced command can do to a config home elsewhere",
	() => {
		let base: string;
		let home: string;
		let whole: string;
		let own: string;
		let inOwn: string;
		/** pi's folder and git's in `settings`. */
		const both = (settings: string) => [
			join(settings, "pi"),
			join(settings, "git"),
		];

		/** Whether `script` succeeds as a fenced command, `settings` its config home. */
		function fenced(script: string, settings = whole): boolean {
			const args = fenceArgs({
				home,
				runtimeDir: undefined,
				scratch: { root: dirname(own), own },
				configHome: both(settings),
			});
			const ran = spawnSync(
				bwrap ?? "bwrap",
				["--unshare-user", ...args, "sh", "-c", script],
				{ encoding: "utf8" },
			);
			return ran.status === 0;
		}

		beforeAll(() => {
			base = realpathSync(mkdtempSync(join(tmpdir(), "chb-")));
			home = join(base, "home");
			whole = join(base, "elsewhere", "settings");
			own = join(home, ".cache", "scratches", "QEST-20261209-AAAAAA");
			inOwn = join(own, "tmp", "settings");
			for (const settings of [whole, inOwn]) {
				for (const kept of both(settings)) {
					mkdirSync(kept, { recursive: true });
					writeFileSync(join(kept, "config"), "{}");
				}
			}
			mkdirSync(join(base, "beside"));
		});
		afterAll(() => rmSync(base, { recursive: true, force: true }));

		it("writes, renames and replaces nothing in pi's folder or git's, and still reads them", () => {
			for (const kept of both(whole)) {
				const file = join(kept, "config");
				expect(fenced(`echo x > ${file}`), `${file} written`).toBe(false);
				expect(fenced(`echo x > ${kept}/new`), `made in ${kept}`).toBe(false);
				expect(fenced(`mv ${file} ${file}.old`), `${file} renamed`).toBe(false);
				expect(fenced(`cat ${file}`), `${file} no longer read`).toBe(true);
				expect(readFileSync(file, "utf8")).toBe("{}");
			}
		});

		it("moves neither, nor a folder above them, so none stands in its place", () => {
			for (const folder of [...both(whole), whole, dirname(whole), base]) {
				expect(fenced(`mv ${folder} ${folder}-moved`), `${folder} moved`).toBe(
					false,
				);
			}
			expect(
				existsSync(join(whole, "pi", "config")),
				"the settings are gone",
			).toBe(true);
		});

		it("still writes the rest of the config home, and beside it, as before", () => {
			for (const made of [join(whole, "other"), join(base, "beside", "made")]) {
				expect(fenced(`echo x > ${made}`), `${made} not written`).toBe(true);
				expect(readFileSync(made, "utf8")).toBe("x\n");
			}
		});

		it("writes nothing in one the session's own scratch holds, and still writes that scratch", () => {
			const file = join(inOwn, "pi", "config");
			expect(fenced(`echo x > ${file}`, inOwn), "a setting written").toBe(
				false,
			);
			expect(
				fenced(`mv ${inOwn}/pi ${inOwn}/pi-moved`, inOwn),
				"pi's folder moved",
			).toBe(false);
			expect(
				fenced(`echo x > ${own}/made`, inOwn),
				"the scratch itself was closed",
			).toBe(true);
			expect(readFileSync(file, "utf8")).toBe("{}");
		});
	},
);

describe("the config home in a session's fence", () => {
	let base: string;
	let kept: string;
	beforeAll(() => {
		base = realpathSync(mkdtempSync(join(tmpdir(), "chs-")));
		mkdirSync(join(base, "home"));
		mkdirSync(join(base, "work"));
		kept = join(base, "settings", "pi");
		mkdirSync(kept, { recursive: true });
	});
	afterAll(() => rmSync(base, { recursive: true, force: true }));

	/** The root's arguments bubblewrap reads, from a file or the text. */
	const rootOf = (text: string) => {
		const file = /--args 3 3<'([^']+)'/.exec(text)?.[1];
		return file
			? readFileSync(file, "utf8").split("\0").join(" ")
			: text.replaceAll("'", "");
	};
	const fence = {
		kind: "fence" as const,
		bwrap: "/bin/bwrap",
		landrun: "/bin/landrun",
		grants: GRANTING_NONE,
	};

	it("is read-only to every fenced command, found for the session's home and runtime folder", () => {
		const asked: (string | undefined)[][] = [];
		const wrap = wrapFor(
			{
				...fence,
				configHome: (home, runtimeDir) => {
					asked.push([home, runtimeDir]);
					return [kept];
				},
			},
			{
				cwd: join(base, "work"),
				env: { PATH: "/bin", XDG_RUNTIME_DIR: RUNTIME },
			},
			join(base, "home"),
		);
		const made = wrap ? wrap("true") : "";
		expect(rootOf(made)).toContain(`--ro-bind ${kept} ${kept}`);
		expect(asked).toEqual([[join(base, "home"), RUNTIME]]);
	});

	it("is this pi's own where nothing else is handed in", () => {
		const own = process.env.XDG_CONFIG_HOME ?? "";
		expect(own, "the suite names no config home of its own").not.toBe("");
		const wrap = wrapFor(
			fence,
			{ cwd: join(base, "work"), env: { PATH: "/bin" } },
			join(base, "home"),
		);
		const made = wrap ? wrap("true") : "";
		for (const name of ["pi", "git"]) {
			const real = join(realpathSync(own), name);
			expect(rootOf(made)).toContain(`--ro-bind ${real} ${real}`);
		}
	});

	it("is kept from pi's own write tool", () => {
		const file = join(kept, "agentic-harness.pi", "config.json");
		const place = {
			cwd: join(base, "work"),
			env: { PI_SANDBOX: "fence", XDG_RUNTIME_DIR: RUNTIME },
			home: join(base, "home"),
			grants: GRANTING_NONE,
		};
		const call = { toolName: "write", input: { path: file } };
		expect(
			fileToolRefusal(call, { ...place, configHome: () => [kept] }),
			"pi's write tool reached the settings pi reads",
		).toContain("didn't run");
		expect(
			fileToolRefusal(call, { ...place, configHome: () => [] }),
			"a folder nobody keeps was refused",
		).toBeUndefined();
	});
});
