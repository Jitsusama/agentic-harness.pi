/**
 * The machine's own door to Nix, nix-offload's for agents' builds or a
 * cloud room's for its worker: let through, and named as Nix's store
 * inside, only where a socket this account owns stands at its path,
 * and for a room's only under folders root alone may write; the
 * sandboxes' door serves everywhere else. A strict command reaches a
 * room's only where what started pi-fence asked for it.
 */

import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fenceRules, nixDoor } from "../../../../lib/internal/fence/fence.ts";
import {
	AGENTS_NIX_DOOR,
	agentsNixDoor,
	NIX_DOOR_DISK,
	type NixDoorDisk,
	nixDoorDisk,
	ROOM_NIX_DOOR,
} from "../../../../lib/internal/fence/fence-nix-door.ts";
import {
	fenceRunAsked,
	fenceRunText,
} from "../../../../lib/internal/fence/fence-run.ts";
import { wrapFor } from "../../../../lib/internal/sandbox/sandbox.ts";

const place = { home: "/home/someone", runtimeDir: "/run/user/1000" };

/** A machine whose only door stands at `door`, its folders root's alone. */
const doorAt = (door: string): NixDoorDisk => ({
	ownSocket: (path) => path === door,
	rootsAlone: () => true,
});
/** A machine with no door of its own. */
const none: NixDoorDisk = { ownSocket: () => false, rootsAlone: () => true };

/** A caller that takes a room's door where no agents' door stands. */
const ROOMS_TOO = { room: true };
/** A caller that takes the agents' door alone. */
const AGENTS_ALONE = { room: false };

/** The sockets a fence's rules let a command reach. */
function sockets(rules: readonly string[]): string[] {
	return rules.flatMap((rule, at) =>
		rule === "--unix" ? [rules[at + 1] ?? ""] : [],
	);
}

describe("the machine's own Nix door", () => {
	it("is the agents' door only where a socket this account owns stands at its path", () => {
		for (const take of [ROOMS_TOO, AGENTS_ALONE]) {
			expect(agentsNixDoor(doorAt(AGENTS_NIX_DOOR), take)).toBe(
				AGENTS_NIX_DOOR,
			);
			expect(agentsNixDoor(none, take)).toBeUndefined();
		}
	});

	// The security desk, 7 December: a room's door is for a run sent
	// to build there, never for a strict session, so a caller says
	// whether it takes one.
	it("is no room's door for a caller that takes the agents' alone", () => {
		expect(agentsNixDoor(doorAt(ROOM_NIX_DOOR), AGENTS_ALONE)).toBeUndefined();
		expect(
			agentsNixDoor(
				{ ownSocket: () => true, rootsAlone: () => true },
				AGENTS_ALONE,
			),
			"the agents' door, where a machine has both",
		).toBe(AGENTS_NIX_DOOR);
	});

	// 5 December: a command the node ran on a room reached no Nix, so the
	// merge gate asked of one couldn't bring the hosts' runtime.
	it("is a cloud room's own door where no agents' door stands", () => {
		expect(agentsNixDoor(doorAt(ROOM_NIX_DOOR), ROOMS_TOO)).toBe(ROOM_NIX_DOOR);
		expect(
			agentsNixDoor(
				{ ownSocket: () => true, rootsAlone: () => true },
				ROOMS_TOO,
			),
			"the agents' door first, where a machine has both",
		).toBe(AGENTS_NIX_DOOR);
	});

	// Council 000027: a room's door sits one folder below /run, and a
	// fenced command writes wherever its account may, so a folder the
	// account could write would let it stand a socket of its own there.
	it("is no room's door where a folder above it is anybody's but root's to write", () => {
		const asked: string[] = [];
		const under = (open: string): NixDoorDisk => ({
			ownSocket: (path) => path === ROOM_NIX_DOOR,
			rootsAlone: (folder) => {
				asked.push(folder);
				return folder !== open;
			},
		});

		expect(
			agentsNixDoor(under("/run/nix-untrusted"), ROOMS_TOO),
		).toBeUndefined();
		expect(agentsNixDoor(under("/run"), ROOMS_TOO)).toBeUndefined();
		expect(agentsNixDoor(under("/"), ROOMS_TOO)).toBeUndefined();
		expect(new Set(asked), "every folder above it is read").toEqual(
			new Set(["/run/nix-untrusted", "/run", "/"]),
		);
		expect(
			agentsNixDoor(
				{
					ownSocket: (path) => path === AGENTS_NIX_DOOR,
					rootsAlone: () => false,
				},
				ROOMS_TOO,
			),
			"the agents' door stands in /run itself and asks nothing more",
		).toBe(AGENTS_NIX_DOOR);
	});

	it("has pi-fence hand a room's door to Landlock and name it as Nix's", () => {
		const home = realpathSync(mkdtempSync(join(tmpdir(), "nix-door-room-")));
		try {
			const folder = join(home, "project");
			mkdirSync(folder);
			const made = fenceRunText(
				{ kind: "fence", folder, words: ["nix-store", "-r", "/x"] },
				{
					env: { XDG_RUNTIME_DIR: join(home, "run") },
					home,
					platform: "linux",
					sandbox: {
						kind: "fence",
						bwrap: "/fenced/bwrap",
						landrun: "/fenced/landrun",
						grants: () => ({ read: [], write: [] }),
						nixDoors: doorAt(ROOM_NIX_DOOR),
					},
				},
			);
			const text = "text" in made ? made.text : JSON.stringify(made);

			expect(text).toContain(`NIX_REMOTE=unix://${ROOM_NIX_DOOR}`);
			expect(text).toMatch(/--unix[\s'\\]+\/run\/nix-untrusted\/worker\.sock/);
		} finally {
			rmSync(home, { recursive: true, force: true });
		}
	});

	it("points Nix inside at it where there is one, else at the sandboxes' door", () => {
		expect(nixDoor("/run/user/1000", AGENTS_NIX_DOOR)).toBe(
			`unix://${AGENTS_NIX_DOOR}`,
		);
		expect(nixDoor("/run/user/1000")).toBe(
			"unix:///run/user/1000/nix-untrusted.sock",
		);
	});

	it("is a socket the fence lets a command reach only when it is the door", () => {
		expect(sockets(fenceRules(place))).not.toContain(AGENTS_NIX_DOOR);
		expect(
			sockets(fenceRules({ ...place, nixAgents: AGENTS_NIX_DOOR })),
		).toContain(AGENTS_NIX_DOOR);
	});

	// Council 000019, A: a strict command, from a shell or from pi-fence,
	// reaches the agents' door alone where it serves (council 000193,
	// B). A room's it reaches only from a pi-fence whose starter asked
	// for it (the security desk, 7 December).
	describe("a strict command", () => {
		let home: string;
		let cwd: string;
		const granting = () => ({ read: [], write: [] });

		beforeAll(() => {
			home = realpathSync(mkdtempSync(join(tmpdir(), "nix-door-strict-")));
			cwd = join(home, "project");
			mkdirSync(cwd);
		});
		afterAll(() => rmSync(home, { recursive: true, force: true }));

		const shell = (nixDoors: NixDoorDisk) =>
			wrapFor(
				{ kind: "strict", landrun: "/fenced/landrun", nixDoors },
				{ cwd, env: { XDG_RUNTIME_DIR: join(home, "run") } },
				home,
			)?.("nix build") ?? "";
		const run = (nixDoors: NixDoorDisk, nixDoor: boolean) =>
			fenceRunText(
				{
					kind: "strict",
					folder: cwd,
					words: ["nix", "build"],
					...(nixDoor ? { nixDoor } : {}),
				},
				{
					env: { XDG_RUNTIME_DIR: join(home, "run") },
					home,
					platform: "linux",
					sandbox: {
						kind: "fence",
						bwrap: "/fenced/bwrap",
						landrun: "/fenced/landrun",
						grants: granting,
						nixDoors,
					},
				},
			);
		const fenceRun = (nixDoors: NixDoorDisk, nixDoor = false) => {
			const made = run(nixDoors, nixDoor);
			return "text" in made ? made.text : JSON.stringify(made);
		};
		/** What pi-fence is to say beside running it, if anything. */
		const noted = (nixDoors: NixDoorDisk, nixDoor = true) => {
			const made = run(nixDoors, nixDoor);
			if (!("text" in made)) return JSON.stringify(made);
			return "note" in made ? made.note : undefined;
		};

		const asked = (nixDoors: NixDoorDisk) => fenceRun(nixDoors, true);

		for (const [by, made, whose, door] of [
			["a shell", shell, "the agents'", AGENTS_NIX_DOOR],
			["pi-fence", fenceRun, "the agents'", AGENTS_NIX_DOOR],
			["pi-fence asked for a room's", asked, "the agents'", AGENTS_NIX_DOOR],
			["pi-fence asked for a room's", asked, "a room's", ROOM_NIX_DOOR],
		] as const) {
			it(`from ${by} names ${whose} door to Nix where it serves, and only there`, () => {
				const through = made(doorAt(door));
				expect(through).toContain(`NIX_REMOTE=unix://${door}`);
				expect(through, "Landlock is told of it").toContain(door);
				// Landlock's rule, however deep its quoting; a bind may still lay it.
				expect(through).not.toMatch(
					/--unix[\s'\\]+[^\s'\\]*nix-untrusted\.sock/,
				);
				expect(made(none)).toMatch(
					/--unix[\s'\\]+[^\s'\\]*nix-untrusted\.sock/,
				);
				expect(made(none)).not.toContain(door);
			});
		}

		// The security desk, 7 December: since 5 December a room's door
		// went through every strict fence by its kind, a strict
		// session's among them.
		for (const [by, made] of [
			["a strict session's own shell", shell],
			["pi-fence by its kind alone", fenceRun],
		] as const) {
			it(`from ${by} reaches no room's door, and is pointed at the sandboxes'`, () => {
				const through = made(doorAt(ROOM_NIX_DOOR));

				expect(through).not.toContain(ROOM_NIX_DOOR);
				expect(through).toContain(
					`NIX_REMOTE=unix://${join(home, "run", "nix-untrusted.sock")}`,
				);
				expect(through).toMatch(/--unix[\s'\\]+[^\s'\\]*nix-untrusted\.sock/);
			});
		}

		// Our own council: a launcher that said the word and wasn't
		// given the door was told nothing, and its build failed minutes
		// later on a socket a room lacks.
		/** A room's door whose folder `open` doesn't read as root's alone. */
		const openAt = (open: string): NixDoorDisk => ({
			...doorAt(ROOM_NIX_DOOR),
			rootsAlone: (folder) => folder !== open,
		});
		const NO_SOCKET = `no socket of this account's stands at ${ROOM_NIX_DOOR}`;
		const NOT_ROOTS =
			"doesn't read here as root's alone to write, as no folder does from inside a sandbox";
		it.each([
			["no socket of this account's stands there", none, NO_SOCKET],
			[
				"neither the socket nor its folder stands, as on most machines",
				{ ownSocket: () => false, rootsAlone: () => false },
				NO_SOCKET,
			],
			[
				"the folder it stands in is not root's alone",
				openAt("/run/nix-untrusted"),
				`/run/nix-untrusted ${NOT_ROOTS}`,
			],
			[
				"a folder further above it is not root's alone",
				openAt("/run"),
				`/run ${NOT_ROOTS}`,
			],
		])(
			"from pi-fence says that the door asked for was not taken where %s",
			(_where, nixDoors, why) => {
				expect(noted(nixDoors)).toBe(
					`--nix-door was asked for and no door of the machine's to Nix was taken: ${why}. The run goes on by the sandboxes' door alone; where the machine has none, as a cloud room has none, a build in it fails.`,
				);
			},
		);

		// Our own council: the note is said of the door this run took,
		// never of the disk read a second time.
		it("from pi-fence says nothing of a door it took that is gone a moment later", () => {
			let reads = 0;
			const gone: NixDoorDisk = {
				ownSocket: (path) => path === ROOM_NIX_DOOR && ++reads === 1,
				rootsAlone: () => true,
			};

			expect(fenceRun(gone, true)).toContain(ROOM_NIX_DOOR);
			reads = 0;
			expect(noted(gone)).toBeUndefined();
		});

		it("from pi-fence says so of a door it didn't take whose checks pass a moment later", () => {
			let reads = 0;
			const late: NixDoorDisk = {
				...doorAt(ROOM_NIX_DOOR),
				rootsAlone: () => ++reads > 1,
			};

			expect(noted(late)).toContain(
				`was taken: the checks of ${ROOM_NIX_DOOR} pass now and didn't as the run was laid. The run`,
			);
		});

		it("from pi-fence says nothing where a door was taken, or none was asked for", () => {
			expect(noted(doorAt(ROOM_NIX_DOOR))).toBeUndefined();
			expect(noted(doorAt(AGENTS_NIX_DOOR))).toBeUndefined();
			expect(noted(none, false)).toBeUndefined();
		});
	});

	describe("the word that asks for a room's door", () => {
		it("is taken before --, where a run's own words can't put it", () => {
			expect(
				fenceRunAsked(
					["--kind", "strict", "--nix-door", "--", "nix", "build"],
					"/work",
				),
			).toEqual({
				kind: "strict",
				folder: "/work",
				words: ["nix", "build"],
				nixDoor: true,
			});
		});

		it("is the program's own after --, and asks for nothing", () => {
			expect(
				fenceRunAsked(["--kind", "strict", "--", "nix", "--nix-door"], "/work"),
			).toEqual({
				kind: "strict",
				folder: "/work",
				words: ["nix", "--nix-door"],
			});
		});

		it("is refused with the fence kind, which reaches a room's door by itself", () => {
			expect(
				fenceRunAsked(["--kind", "fence", "--nix-door", "--", "nix"], "/work"),
			).toEqual({
				wrong: expect.stringContaining(
					"--nix-door goes with --kind strict alone",
				),
			});
		});
	});

	// A fenced session on a room builds there: its door stays.
	it("hands a fenced command's Landlock a room's door, and names it as Nix's", () => {
		const home = realpathSync(mkdtempSync(join(tmpdir(), "nix-door-home-")));
		try {
			const cwd = join(home, "project");
			mkdirSync(cwd);
			const wrapped = wrapFor(
				{
					kind: "fence",
					bwrap: "/fenced/bwrap",
					landrun: "/fenced/landrun",
					nixDoors: doorAt(ROOM_NIX_DOOR),
				},
				{ cwd, env: { XDG_RUNTIME_DIR: join(home, "run") } },
				home,
			)?.("nix build");

			expect(wrapped).toContain(`'--unix' '${ROOM_NIX_DOOR}'`);
			expect(wrapped).toContain(`NIX_REMOTE=unix://${ROOM_NIX_DOOR}`);
		} finally {
			rmSync(home, { recursive: true, force: true });
		}
	});

	// Council 000193, A: beside it, a command naming the sandboxes' door
	// would still build on this machine.
	it("lets a command reach the sandboxes' door only where the agents' door doesn't serve", () => {
		const sandboxes = "/run/user/1000/nix-untrusted.sock";
		expect(sockets(fenceRules(place))).toContain(sandboxes);
		expect(
			sockets(fenceRules({ ...place, nixAgents: AGENTS_NIX_DOOR })),
		).not.toContain(sandboxes);
	});

	// Council 000193, A: the rules reach the command a shell wraps.
	it("hands a fenced command's Landlock the agents' door, and names it as Nix's", () => {
		const home = realpathSync(mkdtempSync(join(tmpdir(), "nix-door-home-")));
		try {
			const cwd = join(home, "project");
			mkdirSync(cwd);
			const wrapped = wrapFor(
				{
					kind: "fence",
					bwrap: "/fenced/bwrap",
					landrun: "/fenced/landrun",
					nixDoors: doorAt(AGENTS_NIX_DOOR),
				},
				{ cwd, env: { XDG_RUNTIME_DIR: join(home, "run") } },
				home,
			)?.("nix build");

			expect(wrapped, "no wrap was made").toBeDefined();
			expect(wrapped).toContain(`'--unix' '${AGENTS_NIX_DOOR}'`);
			expect(wrapped).toContain(`NIX_REMOTE=unix://${AGENTS_NIX_DOOR}`);
			expect(wrapped).not.toMatch(/'--unix' '[^']*nix-untrusted\.sock'/);
		} finally {
			rmSync(home, { recursive: true, force: true });
		}
	});

	describe("on the disk as it is", () => {
		let folder: string;
		let server: Server;
		let socket: string;

		beforeAll(async () => {
			folder = mkdtempSync(join(tmpdir(), "nix-door-"));
			socket = join(folder, "door.sock");
			server = createServer();
			await new Promise<void>((done) => server.listen(socket, done));
		});

		afterAll(async () => {
			await new Promise<void>((done) => server.close(() => done()));
			rmSync(folder, { recursive: true, force: true });
		});

		it("takes a socket this account owns, and nothing else at the path", () => {
			expect(NIX_DOOR_DISK.ownSocket(socket), "its own socket").toBe(true);
			const file = join(folder, "file");
			writeFileSync(file, "");
			expect(NIX_DOOR_DISK.ownSocket(file), "a plain file").toBe(false);
			const link = join(folder, "link.sock");
			symlinkSync(socket, link);
			expect(NIX_DOOR_DISK.ownSocket(link), "a link to a socket").toBe(false);
			expect(NIX_DOOR_DISK.ownSocket(join(folder, "none")), "nothing").toBe(
				false,
			);
		});

		// Council 000027: judged with this account standing in for root,
		// as a test can make no folder of root's.
		it("takes a folder as root's alone only when root owns it, nobody else may write it, and it is no link", () => {
			const uid = process.getuid?.() ?? 0;
			const kept = join(folder, "kept");
			mkdirSync(kept, { mode: 0o755 });
			chmodSync(kept, 0o755);
			const open = join(folder, "open");
			mkdirSync(open);
			chmodSync(open, 0o775);
			const link = join(folder, "kept-link");
			symlinkSync(kept, link);
			const disk = nixDoorDisk(uid, uid);

			expect(disk.rootsAlone(kept), "root's, 0755").toBe(true);
			expect(disk.rootsAlone(open), "its group may write it").toBe(false);
			expect(disk.rootsAlone(link), "a link to one").toBe(false);
			expect(disk.rootsAlone(join(folder, "none")), "nothing").toBe(false);
			expect(disk.rootsAlone(socket), "a socket").toBe(false);
			expect(
				nixDoorDisk(uid, uid + 1).rootsAlone(kept),
				"another account's folder",
			).toBe(false);
		});

		// Council 000193, D: the owner half, judged for another account.
		it("takes no socket another account owns", () => {
			const uid = process.getuid?.() ?? 0;
			expect(nixDoorDisk(uid).ownSocket(socket), "this account's").toBe(true);
			expect(nixDoorDisk(uid + 1).ownSocket(socket), "another account's").toBe(
				false,
			);
		});
	});
});
