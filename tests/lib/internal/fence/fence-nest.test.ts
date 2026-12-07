/**
 * The fence's nest (lib/internal/fence/fence-nest.ts): which programs it
 * runs outside Landlock, how pi-fence is asked for it, and how a strict
 * run lays it only where the machine's grants ask. Real runs through it
 * are tests/scripts/pi-fence-nest.test.ts's.
 */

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
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NEVER_THROUGH } from "../../../../lib/internal/fence/fence.ts";
import {
	layNest,
	NEST_HIDES,
	NEST_SOCKET_VARIABLE,
	nestAsked,
	nestedProgram,
	nestSocket,
} from "../../../../lib/internal/fence/fence-nest.ts";
import {
	AGENTS_NIX_DOOR,
	type NixDoorDisk,
	ROOM_NIX_DOOR,
} from "../../../../lib/internal/fence/fence-nix-door.ts";
import { fenceRunText } from "../../../../lib/internal/fence/fence-run.ts";

/**
 * Bubblewrap's words in a fence's text: from the file it reads them
 * from, where it is handed one, else from the text.
 */
function argsOf(text: string): string[] {
	const file = /--args \d+ \d+<'([^']+)'/.exec(text)?.[1];
	return file === undefined
		? text.split(" ").map((word) => word.replaceAll("'", ""))
		: readFileSync(file, "utf8").split("\0");
}

/** A store path's hash, as Nix spells one. */
const HASH = "0123456789abcdfghijklmnpqrsvwxyz";

/** A machine's fence, granting what `nest` says, so no case reads this machine's file. */
const laid = (nest: boolean) => ({
	kind: "fence" as const,
	bwrap: "/run/current-system/sw/bin/bwrap",
	landrun: "/run/current-system/sw/bin/landrun",
	grants: () => ({ read: [], write: [], ...(nest ? { nest } : {}) }),
});

describe("the programs the nest runs", () => {
	let store: string;
	let outside: string;

	beforeAll(() => {
		const base = realpathSync(mkdtempSync(join(tmpdir(), "nest-")));
		store = join(base, "store");
		outside = join(base, "outside");
		for (const program of [
			`${HASH}-tec-1.2/bin/tec`,
			`${HASH}-world-testPartition3/bin/run`,
			`${HASH}-tec-1.2/bin/other`,
			`${HASH}-world-checks/bin/run`,
		]) {
			mkdirSync(join(store, program, ".."), { recursive: true });
			writeFileSync(join(store, program), "#!/bin/sh\n", { mode: 0o755 });
		}
		mkdirSync(join(outside, "bin"), { recursive: true });
		writeFileSync(join(outside, "bin", "tec"), "#!/bin/sh\n", { mode: 0o755 });
		symlinkSync(
			join(store, `${HASH}-tec-1.2/bin/tec`),
			join(outside, "linked"),
		);
	});

	afterAll(() => {
		rmSync(join(store, ".."), { recursive: true, force: true });
	});

	it("runs tec and a test partition's runner as the store has them", () => {
		for (const program of [
			`${HASH}-tec-1.2/bin/tec`,
			`${HASH}-world-testPartition3/bin/run`,
		]) {
			expect(nestedProgram(join(store, program), store)).toEqual({
				program: join(store, program),
			});
		}
	});

	it("runs a link to tec as the store's tec it leads to", () => {
		expect(nestedProgram(join(outside, "linked"), store)).toEqual({
			program: join(store, `${HASH}-tec-1.2/bin/tec`),
		});
	});

	it("refuses a tec outside the store, which runs only under Landlock", () => {
		const judged = nestedProgram(join(outside, "bin", "tec"), store);
		expect(judged).toHaveProperty("refused");
		expect(JSON.stringify(judged)).toContain("as Nix built them");
	});

	it("refuses the store's other programs, a runner that is no partition's among them", () => {
		for (const program of [
			`${HASH}-tec-1.2/bin/other`,
			`${HASH}-world-checks/bin/run`,
		]) {
			expect(
				nestedProgram(join(store, program), store),
				program,
			).toHaveProperty("refused");
		}
	});

	it("refuses a program that isn't there", () => {
		expect(nestedProgram(join(store, "missing"), store)).toEqual({
			refused: `${join(store, "missing")} isn't there`,
		});
	});
});

describe("asking pi-fence for the nest", () => {
	it("takes the program after nest's --", () => {
		expect(nestAsked(["nest", "--", "tec", "test", "--", "x"])).toEqual({
			nest: ["tec", "test", "--", "x"],
		});
	});

	it("takes the runner's socket, journal and store", () => {
		expect(
			nestAsked([
				"nest-serve",
				"--socket",
				"/run/s",
				"--journal-fd",
				"4",
				"--store",
				"/st",
				"--",
				"bash",
				"-c",
				"x",
			]),
		).toEqual({
			serve: {
				socket: "/run/s",
				journalFd: 4,
				store: "/st",
				words: ["bash", "-c", "x"],
			},
		});
	});

	it("says what is wrong with asking it wrongly", () => {
		for (const [args, said] of [
			[["nest"], "no program follows --"],
			[["nest", "--x", "--", "tec"], "nest takes no option"],
			[["nest-serve", "--", "bash"], "--socket is missing"],
			[
				["nest-serve", "--socket", "/s", "--journal-fd", "x", "--", "b"],
				"isn't a descriptor",
			],
			[
				["nest-serve", "--socket", "/s", "--socket", "/t", "--", "b"],
				"no option here",
			],
		] as const) {
			expect(JSON.stringify(nestAsked(args)), args.join(" ")).toContain(said);
		}
	});

	it("leaves every other asking to pi-fence's own", () => {
		expect(nestAsked(["--kind", "strict", "--", "nest"])).toBeUndefined();
	});
});

describe("a strict run laying the nest", () => {
	let own: string;
	let home: string;
	let work: string;
	let runtime: string;
	let journal: string;

	beforeAll(() => {
		own = realpathSync(mkdtempSync(join(tmpdir(), "nl-")));
		home = join(own, "home");
		work = join(home, "work");
		runtime = join(own, "run");
		journal = join(own, "state", "runs.jsonl");
		mkdirSync(work, { recursive: true });
		mkdirSync(runtime);
	});

	afterAll(() => {
		rmSync(own, { recursive: true, force: true });
	});

	const strict = (nest: boolean) =>
		fenceRunText(
			{ kind: "strict", folder: work, words: ["true"] },
			{
				env: { XDG_RUNTIME_DIR: runtime },
				home,
				sandbox: laid(nest),
				nest: { journal },
			},
		);

	it("lays none where the machine doesn't ask for it", () => {
		const made = strict(false);
		if (!("text" in made)) throw new Error(JSON.stringify(made));
		expect(made.text).not.toContain("nest-serve");
		expect(made.text).not.toContain(NEST_SOCKET_VARIABLE);
		expect(made.text).not.toContain(">>");
	});

	it("starts its runner before Landlock, journalling on a descriptor opened outside", () => {
		const made = strict(true);
		if (!("text" in made)) throw new Error(JSON.stringify(made));
		const runner = made.text.indexOf("nest-serve");
		expect(runner, "the runner").toBeGreaterThan(-1);
		expect(made.text.indexOf("landrun"), "Landlock after it").toBeGreaterThan(
			runner,
		);
		expect(made.text.endsWith(` 4>>'${journal}' )`), made.text).toBe(true);
	});

	it("starts bubblewrap, and so the runner, with only the variables the command may keep", () => {
		const made = strict(true);
		if (!("text" in made)) throw new Error(JSON.stringify(made));
		const cleared = made.text.indexOf("exec /usr/bin/env -i");
		expect(cleared, "the environment cleared").toBeGreaterThan(-1);
		expect(made.text.indexOf("bwrap"), "before bubblewrap").toBeGreaterThan(
			cleared,
		);
		expect(made.text).toContain("*TOKEN*");
	});

	it("lays the hidden list after the root's bind, so a hide is not bound back over", () => {
		const socket = join(own, "after.sock");
		writeFileSync(socket, "");
		const made = fenceRunText(
			{ kind: "strict", folder: work, words: ["true"] },
			{
				env: { XDG_RUNTIME_DIR: runtime },
				home,
				sandbox: laid(true),
				nest: { journal, hide: [socket] },
			},
		);
		if (!("text" in made)) throw new Error(JSON.stringify(made));
		const args = argsOf(made.text);
		const root = args.findIndex(
			(word, at) =>
				(word === "--bind" || word === "--ro-bind") &&
				args[at + 1] === "/" &&
				args[at + 2] === "/",
		);
		expect(root, "the root's bind").toBeGreaterThan(-1);
		expect(args.lastIndexOf(socket), "the hide").toBeGreaterThan(root);
	});

	it("lets the command reach the socket's own folder, and names the socket to it", () => {
		const made = strict(true);
		if (!("text" in made)) throw new Error(JSON.stringify(made));
		const folder = join(runtime, "pi-nest");
		expect(nestSocket(runtime)).toBe(join(folder, "sock"));
		// Landlock's rules sit quoted twice more, inside two bash -c's.
		const unquoted = made.text.replaceAll(/[\\']/g, "");
		expect(unquoted).toContain(`--unix ${folder} `);
		expect(made.text).toContain(NEST_SOCKET_VARIABLE);
	});

	it("hides in bubblewrap what only Landlock kept shut: a folder under an empty one, anything else under the null device", () => {
		const socket = join(own, "a.sock");
		writeFileSync(socket, "");
		const folder = join(own, "daemon");
		mkdirSync(folder);
		const nest = layNest({ read: [], write: [], nest: true }, runtime, {
			journal,
			hide: [socket, folder, join(own, "not-there")],
		});
		if (nest === undefined || "refused" in nest) throw new Error("no nest");
		expect(nest.hidden).toEqual([
			"--ro-bind",
			"/dev/null",
			socket,
			"--tmpfs",
			folder,
		]);
	});

	it("hides the Nix daemon's own socket and the absolute doors the fence keeps out, where they lie", () => {
		const nest = layNest({ read: [], write: [], nest: true }, runtime, {
			journal,
		});
		if (nest === undefined || "refused" in nest) throw new Error("no nest");
		for (const path of [
			"/nix/var/nix/daemon-socket",
			...NEVER_THROUGH.filter((name) => name.startsWith("/")),
		]) {
			expect(nest.hidden.includes(path), path).toBe(existsSync(path));
		}
	});

	it("hides a room's gcloud door whole, which the ordinary fence reaches", () => {
		expect(NEST_HIDES, "what a nest hides where it lies").toContain(
			"/run/gcloud-door",
		);
	});

	// Our own council: only Landlock shut a room's door to Nix in a
	// strict run, and a nested program runs outside Landlock.
	it("hides a room's door to Nix whole, which a strict run reaches only on a word", () => {
		expect(NEST_HIDES, "what a nest hides where it lies").toContain(
			"/run/nix-untrusted",
		);
	});

	it("leaves the folder of the door its run took unhidden, and hides any other's", () => {
		const folder = join(own, "doors");
		mkdirSync(folder);
		const hidden = (nixDoor?: string) => {
			const nest = layNest({ read: [], write: [], nest: true }, runtime, {
				journal,
				hide: [folder],
				...(nixDoor === undefined ? {} : { nixDoor }),
			});
			if (nest === undefined || "refused" in nest) throw new Error("no nest");
			return nest.hidden;
		};

		expect(hidden()).toEqual(["--tmpfs", folder]);
		expect(hidden(join(own, "elsewhere", "worker.sock"))).toEqual([
			"--tmpfs",
			folder,
		]);
		expect(hidden(join(folder, "worker.sock"))).toEqual([]);
		// A door one folder above what is hidden is no door in it.
		expect(hidden(join(own, "worker.sock"))).toEqual(["--tmpfs", folder]);
		// Nor is one in a folder below it.
		expect(hidden(join(folder, "deeper", "worker.sock"))).toEqual([
			"--tmpfs",
			folder,
		]);
	});

	// Our own council: the nest follows the door the run took, never
	// the one it asked for, and a door taken in a folder above what is
	// hidden, as the agents' door at home is, uncovers nothing.
	it("hides a room's door from a nested program unless its run took that door", () => {
		const rooms: NixDoorDisk = {
			ownSocket: (path) => path === ROOM_NIX_DOOR,
			rootsAlone: () => true,
		};
		const hidden = (nixDoor: boolean, nixDoors: NixDoorDisk = rooms) => {
			const made = fenceRunText(
				{
					kind: "strict",
					folder: work,
					words: ["true"],
					...(nixDoor ? { nixDoor } : {}),
				},
				{
					env: { XDG_RUNTIME_DIR: runtime },
					home,
					sandbox: { ...laid(true), nixDoors },
					// A room's door stands on no machine these cases run on.
					nest: { journal, standing: () => "folder" },
				},
			);
			if (!("text" in made)) throw new Error(JSON.stringify(made));
			const args = argsOf(made.text);
			return args.filter((_, at) => args[at - 1] === "--tmpfs");
		};

		expect(hidden(false)).toContain("/run/nix-untrusted");
		expect(hidden(true)).not.toContain("/run/nix-untrusted");
		expect(hidden(true)).toContain("/run/gcloud-door");
		// Asked for, and not given: its folder is not root's alone.
		expect(
			hidden(true, {
				...rooms,
				rootsAlone: (folder) => folder !== "/run/nix-untrusted",
			}),
		).toContain("/run/nix-untrusted");
		// The agents' door stands in the folder the others are below.
		const agents = hidden(true, {
			ownSocket: (path) => path === AGENTS_NIX_DOOR,
			rootsAlone: () => true,
		});
		expect(agents).toContain("/run/nix-untrusted");
		expect(agents).toContain("/run/gcloud-door");
	});

	it("lays none without a runtime folder to put its socket in", () => {
		expect(
			layNest({ read: [], write: [], nest: true }, undefined),
		).toBeUndefined();
	});
});
