/**
 * pi's folder, git's and nix's in a config home that lies outside what
 * the agent fence keeps read-only already: found at their real paths,
 * made before the fence, bound read-only to every fenced command with
 * the folders above them pinned, and refused to pi's own file tools.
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
import {
	boundConfigHome,
	judgedConfigHome,
	keptConfigHome,
} from "../../../../lib/internal/fence/fence-config-home.ts";
import type { Disk } from "../../../../lib/internal/fence/fence-disk.ts";
import { mountsOf } from "../../../../lib/internal/fence/fence-pins.ts";
import { fenceRunText } from "../../../../lib/internal/fence/fence-run.ts";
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
// git outside the fence its settings from its own, and nix the plugins
// it loads from its own, so a command that could write any of them runs
// as the person later.
describe("finding what the fence keeps of the config home", () => {
	let base: string;
	let home: string;
	/** pi's folder, git's and nix's in `whole`. */
	const each = (whole: string) =>
		["pi", "git", "nix"].map((name) => join(whole, name));
	beforeAll(() => {
		base = realpathSync(mkdtempSync(join(tmpdir(), "ch-")));
		home = join(base, "home");
		mkdirSync(join(home, ".config", "inner"), { recursive: true });
	});
	afterAll(() => rmSync(base, { recursive: true, force: true }));

	it("is pi's folder, git's and nix's in the folder XDG_CONFIG_HOME names, made where missing", () => {
		const named = join(base, "elsewhere", "settings");
		expect(existsSync(named), "the folder was there already").toBe(false);
		expect(keptConfigHome(home, RUNTIME, { XDG_CONFIG_HOME: named })).toEqual(
			each(named),
		);
		for (const kept of each(named)) {
			expect(existsSync(kept), `a command could have made ${kept}`).toBe(true);
		}
	});

	it("is where a link named for it leads, never the link", () => {
		const real = join(base, "led", "settings");
		mkdirSync(real, { recursive: true });
		const link = join(base, "link-to-settings");
		symlinkSync(real, link);
		expect(keptConfigHome(home, RUNTIME, { XDG_CONFIG_HOME: link })).toEqual(
			each(real),
		);
	});

	it("is where a link in it leads, and one folder where all lead to it", () => {
		const whole = join(base, "linked-within");
		const real = join(base, "led", "pi-settings");
		mkdirSync(whole);
		mkdirSync(real, { recursive: true });
		symlinkSync(real, join(whole, "pi"));
		symlinkSync(real, join(whole, "git"));
		symlinkSync(real, join(whole, "nix"));
		expect(keptConfigHome(home, RUNTIME, { XDG_CONFIG_HOME: whole })).toEqual([
			real,
		]);
	});

	// A dotfiles manager links one folder at a time: the home's .config
	// is read-only inside, but where its link leads is not.
	it("is where a link in the home's own .config leads out of it, and nothing made beside it", () => {
		const linked = join(base, "stowed-home");
		const real = join(linked, ".dotfiles", "git");
		mkdirSync(join(linked, ".config"), { recursive: true });
		mkdirSync(real, { recursive: true });
		symlinkSync(real, join(linked, ".config", "git"));
		expect(keptConfigHome(linked, RUNTIME, {})).toEqual([real]);
		expect(
			existsSync(join(linked, ".config", "pi")),
			"a folder was made in what a command can't write",
		).toBe(false);
	});

	// The work tool's trees lie in pi's state, a read-only entry of the
	// home, and the fence binds each one a session holds back writable.
	it("is kept in another read-only entry of the home, where a tree may be bound back writable", () => {
		const tree = join(home, ".local", "state", "pi", "work", "trees", "t");
		const named = join(tree, "settings");
		expect(keptConfigHome(home, RUNTIME, { XDG_CONFIG_HOME: named })).toEqual(
			each(named),
		);
	});

	// A command can swap a link in a config home it can write, and a
	// bind laid last over the home or the runtime folder would show
	// again what the fence emptied there.
	it("is nothing where a link in it leads over the home folder or the runtime folder", () => {
		const whole = join(base, "aimed");
		const runtime = join(base, "aimed-run", "user", "1000");
		mkdirSync(whole);
		mkdirSync(runtime, { recursive: true });
		symlinkSync(base, join(whole, "pi"));
		symlinkSync(dirname(runtime), join(whole, "git"));
		expect(keptConfigHome(home, runtime, { XDG_CONFIG_HOME: whole })).toEqual([
			join(whole, "nix"),
		]);
	});

	it("is a folder that can't be made as it is named, for pi's tools to refuse", () => {
		const whole = join(base, "dangling");
		mkdirSync(whole);
		symlinkSync(join(base, "not-there-yet"), join(whole, "pi"));
		expect(keptConfigHome(home, RUNTIME, { XDG_CONFIG_HOME: whole })).toContain(
			join(whole, "pi"),
		);
	});

	it("is found for pi's file tools the same, with nothing made", () => {
		const named = join(base, "judged", "settings");
		expect(judgedConfigHome(home, RUNTIME, { XDG_CONFIG_HOME: named })).toEqual(
			each(named),
		);
		expect(existsSync(dirname(named)), "judging made a folder").toBe(false);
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
		expect(keptConfigHome(linked, RUNTIME, {})).toEqual(each(kept));
	});

	it("is nothing in the runtime folder, which the fence empties", () => {
		const runtime = join(base, "run");
		const named = join(runtime, "settings");
		expect(keptConfigHome(home, runtime, { XDG_CONFIG_HOME: named })).toEqual(
			[],
		);
		expect(existsSync(runtime), "a folder nobody keeps was made").toBe(false);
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
		expect(kept).toEqual(each(resolve("settings")));
		expect(made).toEqual(each(resolve("settings")));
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
		"/home/someone/.cache/scratches",
		"/home/someone/.cache/scratches/QEST-20261209-AAAAAA",
		"/home/someone/.cache/scratches/QEST-20261209-AAAAAA/settings",
		"/home/someone/.cache/scratches/QEST-20261209-AAAAAA/settings/pi",
		"/run",
		"/run/user",
		RUNTIME,
		`${RUNTIME}/inner`,
		"/w",
		"/w/cut",
		"/w/trees",
		"/w/trees/t",
		"/w/trees/t/settings",
		"/w/trees/t/settings/pi",
	]);
	const scratch = {
		root: "/home/someone/.cache/scratches",
		own: "/home/someone/.cache/scratches/QEST-20261209-AAAAAA",
	};
	const trees = { root: "/w/trees", records: "/w/cut", held: ["/w/trees/t"] };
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

	it.each([
		[
			"an entry of the home",
			"/home/someone/.cache/settings/pi",
			"/home/someone/.cache",
		],
		["the session's own scratch", `${scratch.own}/settings/pi`, scratch.own],
		["a tree the session holds", "/w/trees/t/settings/pi", "/w/trees/t"],
	])(
		"is closed after every writable bind that holds it, in %s",
		(_, kept, holder) => {
			const mounts = mountsOf(
				fenceArgs({ ...place, scratch, trees, configHome: [kept] }, disk),
			);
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
				"what holds it was never bound writable, so nothing was tried",
			).toContain(holder);
			expect(
				opened.every((mount) => mount.at < (closed?.at ?? -1)),
				"a writable bind laid after it opened it again",
			).toBe(true);
		},
	);

	// Bound last, one that held or lay in what the fence emptied would
	// show it again: the host's sockets back over the runtime folder.
	it("is bound nowhere where it holds, or lies in, what the fence laid", () => {
		const aimed = ["/run/user", RUNTIME, `${RUNTIME}/inner`, "/home"];
		const mounts = mountsOf(
			fenceArgs({ ...place, configHome: [...aimed, ...elsewhere] }, disk),
		);
		const closed = mounts
			.filter(({ option }) => option === "--ro-bind")
			.map(({ to }) => to);
		for (const one of aimed) {
			expect(closed, `${one} was laid back over the fence`).not.toContain(one);
		}
		expect(closed, "one that leads nowhere aside was dropped").toEqual(
			expect.arrayContaining(elsewhere),
		);
		// Each is named with why, for the fence to say once.
		const { left } = boundConfigHome(
			[...aimed, "/data/settings/gone"],
			mountsOf(fenceArgs(place, disk)),
			disk,
		);
		expect(left.map(({ path }) => path)).toEqual([
			...aimed,
			"/data/settings/gone",
		]);
		expect(left.at(-1)?.why).toBe("it is no folder there");
	});

	// A pin is a writable bind of the disk outside: laid for a folder of
	// a home reached through a link, by where it leads, it would cover
	// the home the fence just closed, which is laid as it is named.
	it("pins nothing by where a linked home leads", () => {
		const led = (path: string) =>
			within(path, "/home") ? `/data${path}` : path;
		const linked: Disk = {
			kind: (path) =>
				folders.has(path) || folders.has(path.replace(/^\/data/, ""))
					? "folder"
					: undefined,
			entries: disk.entries,
			real: led,
		};
		const kept = "/data/home/someone/.cache/settings/pi";
		const mounts = mountsOf(
			fenceArgs({ ...place, configHome: [kept] }, linked),
		);
		expect(
			mounts.some(({ option, to }) => option === "--ro-bind" && to === kept),
			"pi's folder wasn't bound read-only",
		).toBe(true);
		expect(
			mounts
				.filter(
					({ option, from, to }) =>
						option === "--bind" && from === to && within(to ?? "", "/data"),
				)
				.map(({ to }) => to),
			"a pin laid the disk outside back over the home",
		).toEqual([]);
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

	// A tree the session holds is its to write, though pi's state holds
	// it; pi's folder in a config home there is still not.
	it("is kept from pi's own file tools in a tree the session may write", () => {
		const held = { ...place, trees, configHome: ["/w/trees/t/settings/pi"] };
		expect(
			fenceRefusesWrite(
				"/w/trees/t/settings/pi/agentic-harness.pi/config.json",
				held,
				disk,
			),
			"pi's tools could write the settings pi reads",
		).toBe(true);
		expect(
			fenceRefusesWrite("/w/trees/t/src/main.ts", held, disk),
			"the tree's own files were refused",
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
		/** pi's folder, git's and nix's in `settings`. */
		const each = (settings: string) =>
			["pi", "git", "nix"].map((name) => join(settings, name));

		/** Whether `script` succeeds as a fenced command, `settings` its config home. */
		function fenced(script: string, settings = whole): boolean {
			const args = fenceArgs({
				home,
				runtimeDir: undefined,
				scratch: { root: dirname(own), own },
				configHome: each(settings),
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
				for (const kept of each(settings)) {
					mkdirSync(kept, { recursive: true });
					writeFileSync(join(kept, "config"), "{}");
				}
			}
			mkdirSync(join(base, "beside"));
			mkdirSync(join(base, "free"));
		});
		afterAll(() => rmSync(base, { recursive: true, force: true }));

		it("writes, renames and replaces nothing in pi's folder, git's or nix's, and still reads them", () => {
			for (const kept of each(whole)) {
				const file = join(kept, "config");
				expect(fenced(`echo x > ${file}`), `${file} written`).toBe(false);
				expect(fenced(`echo x > ${kept}/new`), `made in ${kept}`).toBe(false);
				expect(fenced(`mv ${file} ${file}.old`), `${file} renamed`).toBe(false);
				expect(fenced(`cat ${file}`), `${file} no longer read`).toBe(true);
				expect(readFileSync(file, "utf8")).toBe("{}");
			}
		});

		it("moves none of them, nor a folder above them, so none stands in its place", () => {
			expect(
				fenced(`mv ${base}/free ${base}/free-moved`),
				"no folder can be moved here, so a refused move shows nothing",
			).toBe(true);
			for (const folder of [...each(whole), whole, dirname(whole), base]) {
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
			for (const folder of [join(inOwn, "pi"), inOwn, dirname(inOwn)]) {
				expect(
					fenced(`mv ${folder} ${folder}-moved`, inOwn),
					`${folder} moved`,
				).toBe(false);
			}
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
		for (const name of ["pi", "git", "nix"]) {
			const real = join(realpathSync(own), name);
			expect(rootOf(made)).toContain(`--ro-bind ${real} ${real}`);
		}
	});

	it("is read-only in a strict run's root too, whose folder may hold it", () => {
		const made = fenceRunText(
			{ kind: "strict", folder: join(base, "work"), words: ["true"] },
			{
				env: { XDG_RUNTIME_DIR: join(base, "home", "run") },
				home: join(base, "home"),
				platform: "linux",
				sandbox: { ...fence, configHome: () => [kept] },
			},
		);
		const text = "text" in made ? made.text : JSON.stringify(made);
		expect(rootOf(text)).toContain(`--ro-bind ${kept} ${kept}`);
	});

	// Only a write is judged by them, and a Mac's commands are not kept
	// from them, so its tools aren't either.
	it("is not looked for to judge a read, nor on a Mac", () => {
		let asked = 0;
		const place = {
			cwd: join(base, "work"),
			env: { PI_SANDBOX: "fence", XDG_RUNTIME_DIR: RUNTIME },
			home: join(base, "home"),
			grants: GRANTING_NONE,
			configHome: () => {
				asked += 1;
				return [kept];
			},
		};
		const path = join(kept, "agentic-harness.pi", "config.json");
		fileToolRefusal({ toolName: "read", input: { path } }, place);
		expect(asked, "a read looked for the config home").toBe(0);
		fileToolRefusal(
			{ toolName: "write", input: { path } },
			{ ...place, mac: true },
		);
		expect(asked, "a Mac's write looked for the config home").toBe(0);
		fileToolRefusal({ toolName: "write", input: { path } }, place);
		expect(asked, "a write here never looked for it").toBe(1);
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
