/**
 * The config home where it lies outside what the agent fence keeps
 * read-only already: found at its real path, made before the fence,
 * bound read-only to every fenced command with the folders above it
 * pinned, and refused to pi's own file tools.
 */

import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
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

const RUNTIME = "/run/user/1000";

/** A reader granting nothing, so no case reads this machine's grants file. */
const GRANTING_NONE = () => ({ read: [], write: [] });

/** Whether `path` is `folder` or lies in it. */
const within = (path: string, folder: string) =>
	path === folder || path.startsWith(`${folder}/`);

// pi reads the commands a push runs from the config home, and git its
// settings, so a command that could write it runs as the person later.
describe("finding the config home the fence keeps", () => {
	let base: string;
	let home: string;
	beforeAll(() => {
		base = realpathSync(mkdtempSync(join(tmpdir(), "ch-")));
		home = join(base, "home");
		mkdirSync(join(home, ".config", "inner"), { recursive: true });
	});
	afterAll(() => rmSync(base, { recursive: true, force: true }));

	it("is the folder XDG_CONFIG_HOME names, made where it is missing", () => {
		const named = join(base, "elsewhere", "settings");
		expect(existsSync(named), "the folder was there already").toBe(false);
		expect(keptConfigHome(home, RUNTIME, { XDG_CONFIG_HOME: named })).toBe(
			named,
		);
		expect(existsSync(named), "a command could have made its own").toBe(true);
	});

	it("is where a link named for it leads, never the link", () => {
		const real = join(base, "led", "settings");
		mkdirSync(real, { recursive: true });
		const link = join(base, "link-to-settings");
		symlinkSync(real, link);
		expect(keptConfigHome(home, RUNTIME, { XDG_CONFIG_HOME: link })).toBe(real);
	});

	it("is nothing where the fence keeps it already, as the home's own .config", () => {
		expect(keptConfigHome(home, RUNTIME, {})).toBeUndefined();
		expect(
			keptConfigHome(home, RUNTIME, { XDG_CONFIG_HOME: "" }),
		).toBeUndefined();
		expect(
			keptConfigHome(home, RUNTIME, {
				XDG_CONFIG_HOME: join(home, ".config"),
			}),
		).toBeUndefined();
		expect(
			keptConfigHome(home, RUNTIME, {
				XDG_CONFIG_HOME: join(home, ".config", "inner"),
			}),
			"a folder in the home's .config was kept again",
		).toBeUndefined();
		const link = join(base, "link-to-home-config");
		symlinkSync(join(home, ".config"), link);
		expect(
			keptConfigHome(home, RUNTIME, { XDG_CONFIG_HOME: link }),
			"a link to the home's .config was kept again",
		).toBeUndefined();
	});

	it("is where the home's .config leads when that is a link out of the home", () => {
		const linked = join(base, "linked-home");
		const kept = join(base, "persist", "config");
		mkdirSync(linked);
		mkdirSync(kept, { recursive: true });
		symlinkSync(kept, join(linked, ".config"));
		expect(keptConfigHome(linked, RUNTIME, {})).toBe(kept);
	});

	it("is nothing in the runtime folder, which the fence empties", () => {
		const runtime = join(base, "run");
		const named = join(runtime, "settings");
		expect(
			keptConfigHome(home, runtime, { XDG_CONFIG_HOME: named }),
		).toBeUndefined();
	});

	it("is pi's own folder alone where the config home holds the home folder", () => {
		expect(keptConfigHome(home, RUNTIME, { XDG_CONFIG_HOME: base })).toBe(
			join(base, "pi"),
		);
		expect(existsSync(join(base, "pi")), "pi's folder wasn't made").toBe(true);
	});

	it("reads a name that isn't absolute from the folder pi runs in, as pi does", () => {
		const made: string[] = [];
		const kept = keptConfigHome(
			"/home/someone",
			RUNTIME,
			{ XDG_CONFIG_HOME: "settings" },
			{ make: (folder) => made.push(folder), real: (path) => path },
		);
		expect(kept).toBe(resolve("settings"));
		expect(made).toEqual([resolve("settings")]);
	});
});

describe("a config home handed to the fence", () => {
	const place = { home: "/home/someone", runtimeDir: RUNTIME };
	const folders = new Set([
		"/data",
		"/data/settings",
		"/data/settings/kept",
		"/home",
		"/home/someone",
		"/home/someone/.cache",
		"/home/someone/.cache/kept",
	]);
	const disk: Disk = {
		kind: (path) => (folders.has(path) ? "folder" : undefined),
		entries: (folder) => (folder === "/home/someone" ? [".cache"] : []),
	};

	it("is bound read-only over itself, and nowhere where it isn't named or isn't a folder", () => {
		const kept = "/data/settings/kept";
		const args = fenceArgs({ ...place, configHome: kept }, disk);
		const at = args.indexOf(kept);
		expect(args.slice(at - 1, at + 2)).toEqual(["--ro-bind", kept, kept]);
		expect(fenceArgs(place, disk)).not.toContain(kept);
		expect(
			fenceArgs({ ...place, configHome: "/data/settings/gone" }, disk),
		).not.toContain("/data/settings/gone");
	});

	it("is closed after every writable bind that holds it", () => {
		const kept = "/home/someone/.cache/kept";
		const mounts = mountsOf(fenceArgs({ ...place, configHome: kept }, disk));
		const closed = mounts
			.filter((mount) => mount.option === "--ro-bind" && mount.to === kept)
			.at(-1);
		expect(closed, "the config home wasn't bound read-only").toBeDefined();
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
		const kept = "/data/settings/kept";
		const mounts = mountsOf(fenceArgs({ ...place, configHome: kept }, disk));
		const closed = mounts.find((mount) => mount.to === kept)?.at ?? -1;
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
				`${above} was pinned over the config home`,
			).toBe(true);
		}
	});

	it("is kept from pi's own file tools", () => {
		const file = "/data/settings/kept/pi/agentic-harness.pi/config.json";
		expect(
			fenceRefusesWrite(
				file,
				{ ...place, configHome: "/data/settings/kept" },
				disk,
			),
			"pi's tools could write the settings pi reads",
		).toBe(true);
		expect(
			fenceRefusesWrite(file, place, disk),
			"a folder nobody named was refused",
		).toBe(false);
	});
});

describe("the config home in a session's fence", () => {
	let base: string;
	let kept: string;
	beforeAll(() => {
		base = realpathSync(mkdtempSync(join(tmpdir(), "chs-")));
		mkdirSync(join(base, "home"));
		mkdirSync(join(base, "work"));
		kept = join(base, "settings");
		mkdirSync(kept);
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
					return kept;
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
		const real = realpathSync(own);
		expect(rootOf(made)).toContain(`--ro-bind ${real} ${real}`);
	});

	it("is kept from pi's own write tool", () => {
		const file = join(kept, "pi", "agentic-harness.pi", "config.json");
		const place = {
			cwd: join(base, "work"),
			env: { PI_SANDBOX: "fence", XDG_RUNTIME_DIR: RUNTIME },
			home: join(base, "home"),
			grants: GRANTING_NONE,
		};
		const call = { toolName: "write", input: { path: file } };
		expect(
			fileToolRefusal(call, { ...place, configHome: () => kept }),
			"pi's write tool reached the settings pi reads",
		).toContain("didn't run");
		expect(
			fileToolRefusal(call, { ...place, configHome: () => undefined }),
			"a folder nobody keeps was refused",
		).toBeUndefined();
	});
});
