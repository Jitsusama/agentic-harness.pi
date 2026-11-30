/**
 * A machine's grants reach what strict runs and what pi's file tools may
 * touch, read for the session's own place: the home the fence lays for
 * it and its runtime folder, as the fence lays that folder.
 * Every case hands in its own reader, so none reads this machine's
 * `/etc/pi-sandbox/strict-grants.json` or the person's settings.
 */

import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type {
	GrantPlace,
	GrantsReader,
	MachineGrants,
} from "../../../../lib/internal/sandbox/machine-grants.ts";
import {
	type Sandbox,
	wrapFor,
} from "../../../../lib/internal/sandbox/sandbox.ts";
import { fileToolRefusal } from "../../../../lib/internal/sandbox/sandbox-files.ts";

let base: string;
let home: string;
let work: string;
let granted: MachineGrants;

beforeEach(() => {
	base = realpathSync(mkdtempSync(join(tmpdir(), "grants-passed-")));
	home = join(base, "home");
	work = join(base, "work");
	granted = { read: [join(base, "read")], write: [join(base, "write")] };
	for (const folder of [home, work, ...granted.read, ...granted.write]) {
		mkdirSync(folder, { recursive: true });
	}
});

afterEach(() => rmSync(base, { recursive: true, force: true }));

/** A reader granting `grants`, keeping each place it was asked for. */
function reading(grants: () => MachineGrants): GrantsReader & {
	asked: GrantPlace[];
} {
	const asked: GrantPlace[] = [];
	return Object.assign(
		(place: GrantPlace) => {
			asked.push(place);
			return grants();
		},
		{ asked },
	);
}

/** A bare repository made at `git`, as git's own look knows one. */
function bareAt(git: string): string {
	mkdirSync(join(git, "objects"), { recursive: true });
	mkdirSync(join(git, "refs"), { recursive: true });
	writeFileSync(join(git, "HEAD"), "ref: refs/heads/main\n");
	writeFileSync(join(git, "config"), "[core]\n\tbare = true\n");
	return git;
}

/** The strict sandbox, its grants read by `grants`. */
function strict(grants: GrantsReader, served = false): Sandbox {
	return {
		kind: "strict",
		landrun: "/bin/landrun",
		grants,
		...(served ? { served } : {}),
	};
}

/** The text a strict command runs as, in the work. */
function wrapped(sandbox: Sandbox, env: NodeJS.ProcessEnv = {}): string {
	const wrap = wrapFor(
		sandbox,
		{ cwd: work, env: { PATH: "/bin", ...env } },
		home,
	);
	if (!wrap) throw new Error("no wrap for a strict sandbox");
	return wrap("true");
}

describe("a strict command's grants", () => {
	it("are read for the session's home and runtime folder", () => {
		const grants = reading(() => granted);
		wrapped(strict(grants), { XDG_RUNTIME_DIR: join(base, "run") });
		expect(grants.asked, "asked once, for the session's place").toEqual([
			{ home, runtimeDir: join(base, "run") },
		]);
	});

	it.each([
		["a trailing slash", (at: string) => `${at}/run/`],
		["a doubled slash", (at: string) => `${at}//run`],
		["a dotted part", (at: string) => `${at}/./run`],
	])(
		"are read for the runtime folder named with %s in its plainest form",
		(_, named) => {
			const grants = reading(() => granted);
			wrapped(strict(grants), { XDG_RUNTIME_DIR: named(base) });
			expect(grants.asked, "the folder the fence lays").toEqual([
				{ home, runtimeDir: join(base, "run") },
			]);
		},
	);

	it("are read for no runtime folder where it is named relative", () => {
		const grants = reading(() => granted);
		wrapped(strict(grants), { XDG_RUNTIME_DIR: "run" });
		expect(grants.asked, "the home alone").toEqual([{ home }]);
	});

	it("reach landrun, read-only for a read and buildable for a write", () => {
		const text = wrapped(strict(reading(() => granted)));
		expect(text, "the read").toContain(`--ro '${granted.read[0]}'`);
		expect(text, "the write").toContain(`--rwx '${granted.write[0]}'`);
	});

	it("are none for a served command, its reader never asked", () => {
		const grants = reading(() => granted);
		const text = wrapped(strict(grants, true));
		expect(grants.asked, "never asked").toEqual([]);
		expect(text, "no read granted").not.toContain(granted.read[0]);
		expect(text, "no write granted").not.toContain(granted.write[0]);
	});
});

describe("a fenced command's grants", () => {
	/** The fence, its grants read by `grants`. */
	const fence = (grants: GrantsReader, served = false): Sandbox => ({
		kind: "fence",
		bwrap: "/bin/bwrap",
		landrun: "/bin/landrun",
		grants,
		...(served ? { served } : {}),
	});

	/** The arguments bubblewrap reads, from their file or the text. */
	const laid = (sandbox: Sandbox, run: string): string => {
		const text = wrapped(sandbox, { XDG_RUNTIME_DIR: run });
		const file = /--args 3 3<'([^']+)'/.exec(text)?.[1];
		return file
			? readFileSync(file, "utf8").split("\0").join(" ")
			: text.replaceAll("'", "");
	};

	it("bind back what lies in the runtime folder or /dev, which the fence hides, and nothing it shows already", () => {
		const run = join(base, "run");
		const token = join(run, "delta");
		mkdirSync(token, { recursive: true });
		const grants = reading(() => ({
			read: [token, ...granted.read],
			write: ["/dev/null", ...granted.write],
		}));
		const args = laid(fence(grants), run);
		expect(grants.asked, "asked for the session's place").toEqual([
			{ home, runtimeDir: run },
		]);
		expect(args, "the runtime folder's grant").toContain(
			`--ro-bind ${token} ${token}`,
		);
		expect(args, "the device").toContain("--dev-bind /dev/null /dev/null");
		expect(args, "a read shown already").not.toContain(
			`--ro-bind ${granted.read[0]}`,
		);
		expect(args, "a write shown already").not.toContain(
			`--bind ${granted.write[0]}`,
		);
	});

	it("bind back neither the runtime folder nor what meets a door it keeps out", () => {
		const run = join(base, "run");
		const kept = [
			run,
			join(run, "pi-github"),
			join(run, "pi-github/sessions/another"),
			join(run, "wayland-1"),
			join(run, "bus"),
		];
		for (const folder of kept) mkdirSync(folder, { recursive: true });
		const args = laid(fence(reading(() => ({ read: kept, write: [] }))), run);
		for (const folder of kept) {
			expect(args, folder).not.toContain(`--ro-bind ${folder} `);
		}
	});

	it("lay their grants before the doors the fence lays, so its doors win", () => {
		const run = join(base, "run");
		const token = join(run, "delta");
		const door = join(run, "pi-agent");
		for (const folder of [token, door]) mkdirSync(folder, { recursive: true });
		const args = laid(
			fence(reading(() => ({ read: [token], write: [] }))),
			run,
		);
		const grant = args.indexOf(`--ro-bind ${token} ${token}`);
		expect(grant, "the grant bound").toBeGreaterThan(-1);
		expect(grant, "before the door").toBeLessThan(
			args.indexOf(`--ro-bind ${door} ${door}`),
		);
	});

	// A grant the fence shows already binds nothing, yet the repository
	// it names is still kept, deeper than the fence's own look reaches.
	it("keep the bare repository they name read-only, at any depth below the work", () => {
		const git = bareAt(join(work, "a/b/deep.git"));
		const args = laid(
			fence(reading(() => ({ read: [git], write: [join(git, "objects")] }))),
			join(base, "run"),
		);
		expect(args, "kept read-only").toContain(`--ro-bind ${git} ${git}`);
		expect(args, "its objects bound back").toContain(
			`--bind ${join(git, "objects")} ${join(git, "objects")}`,
		);
	});

	// A served command's grants are read only for the repositories they
	// name, which a language server, running a repository's code, is kept
	// from too.
	it("are none for a served command, which keeps what they name", () => {
		const run = join(base, "run");
		const token = join(run, "delta");
		mkdirSync(token, { recursive: true });
		const git = bareAt(join(work, "a/b/deep.git"));
		const grants = reading(() => ({ read: [token, git], write: [] }));
		const args = laid(fence(grants, true), run);
		expect(args, "no grant bound").not.toContain(`--ro-bind ${token}`);
		expect(args, "the named one kept").toContain(`--ro-bind ${git} ${git}`);
	});
});

describe("pi's file tools under the machine's grants", () => {
	const env = { PI_SANDBOX: "strict" };
	const asking = (
		toolName: string,
		path: string,
		grants: GrantsReader,
		served = false,
	) =>
		fileToolRefusal(
			{ toolName, input: { path, content: "x" } },
			{ cwd: work, env, home, grants, ...(served ? { served } : {}) },
		);

	it("read and write what the machine grants, judged for the session's home", () => {
		const grants = reading(() => granted);
		const read = join(granted.read[0] ?? "", "notes.md");
		const written = join(granted.write[0] ?? "", "notes.md");
		expect(asking("read", read, grants), "the read").toBeUndefined();
		expect(asking("write", written, grants), "the write").toBeUndefined();
		expect(
			grants.asked.map((place) => place.home),
			"each judged for the session's home",
		).toEqual([home, home]);
	});

	it("judge for the runtime folder in its plainest form", () => {
		const grants = reading(() => granted);
		const read = join(granted.read[0] ?? "", "notes.md");
		fileToolRefusal(
			{ toolName: "read", input: { path: read } },
			{
				cwd: work,
				env: { ...env, XDG_RUNTIME_DIR: `${base}//run/` },
				home,
				grants,
			},
		);
		expect(grants.asked, "the folder the fence lays").toEqual([
			{ home, runtimeDir: join(base, "run") },
		]);
	});

	it("never write what the machine grants only to read", () => {
		const read = join(granted.read[0] ?? "", "notes.md");
		expect(
			asking(
				"write",
				read,
				reading(() => granted),
			),
			"refused",
		).toContain("didn't run");
	});

	it("never write a bare repository a fenced session's grants name, at any depth", () => {
		const git = bareAt(join(work, "a/b/deep.git"));
		const grants = () => ({ read: [git], write: [join(git, "objects")] });
		const fenced = (path: string) =>
			fileToolRefusal(
				{ toolName: "write", input: { path, content: "x" } },
				{ cwd: work, env: { PI_SANDBOX: "fence" }, home, grants },
			);
		expect(fenced(join(git, "config")), "its config").toContain("didn't run");
		expect(fenced(join(work, "notes.md")), "the work").toBeUndefined();
	});

	it("ask nothing for a fenced read, and keep a served session's write out of a named repository", () => {
		const git = bareAt(join(work, "a/b/deep.git"));
		const grants = reading(() => ({ read: [git], write: [] }));
		const fenced = (toolName: string, served: boolean) =>
			fileToolRefusal(
				{ toolName, input: { path: join(git, "config"), content: "x" } },
				{
					cwd: work,
					env: { PI_SANDBOX: "fence" },
					home,
					grants,
					...(served ? { served } : {}),
				},
			);
		expect(fenced("read", false), "the read").toBeUndefined();
		expect(grants.asked, "a read never asks").toEqual([]);
		// A language server's rename edit is written by pi's tools, so a
		// hostile server could otherwise reach a repository's config.
		expect(fenced("write", true), "the served write").toContain("keeps");
	});

	it("take none for a served session, its reader never asked", () => {
		const grants = reading(() => granted);
		const read = join(granted.read[0] ?? "", "notes.md");
		expect(asking("read", read, grants, true), "refused").toContain(
			"didn't run",
		);
		expect(grants.asked, "never asked").toEqual([]);
	});

	it.each([
		["write", { read: [], write: [] }, false],
		["write", { read: ["/srv/r"], write: [] }, false],
		["write", { read: [], write: ["/srv/w"] }, true],
		["read", { read: [], write: [] }, false],
		["read", { read: ["/srv/r"], write: [] }, true],
		["read", { read: [], write: ["/srv/w"] }, true],
	] as const)(
		"name the machine's grants in a %s's refusal only where they reach it: %j",
		(toolName, grants, named) => {
			const refusal = asking(toolName, join(base, "elsewhere"), () => grants);
			expect(refusal, "refused").toContain("didn't run");
			expect(
				refusal?.includes("what this machine grants"),
				`the grants named in: ${refusal}`,
			).toBe(named);
		},
	);
});
