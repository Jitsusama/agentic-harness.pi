/**
 * nix-offload's door for agents' builds: let through, and named as Nix's
 * store inside, only where a socket this account owns stands at its
 * path; the sandboxes' door serves everywhere else.
 */

import {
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
import { fenceRunText } from "../../../../lib/internal/fence/fence-run.ts";
import { wrapFor } from "../../../../lib/internal/sandbox/sandbox.ts";

const place = { home: "/home/someone", runtimeDir: "/run/user/1000" };

/** The sockets a fence's rules let a command reach. */
function sockets(rules: readonly string[]): string[] {
	return rules.flatMap((rule, at) =>
		rule === "--unix" ? [rules[at + 1] ?? ""] : [],
	);
}

describe("the agents' Nix door", () => {
	it("is the door only where a socket this account owns stands at its path", () => {
		expect(
			agentsNixDoor({ ownSocket: (path) => path === AGENTS_NIX_DOOR }),
		).toBe(AGENTS_NIX_DOOR);
		expect(agentsNixDoor({ ownSocket: () => false })).toBeUndefined();
	});

	// 5 December: a command the node ran on a room reached no Nix, so the
	// merge gate asked of one couldn't bring the hosts' runtime.
	it("is a cloud room's own door where no agents' door stands", () => {
		expect(agentsNixDoor({ ownSocket: (path) => path === ROOM_NIX_DOOR })).toBe(
			ROOM_NIX_DOOR,
		);
		expect(
			agentsNixDoor({ ownSocket: () => true }),
			"the agents' door first, where a machine has both",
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
						nixDoors: { ownSocket: (path) => path === ROOM_NIX_DOOR },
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
	// reaches the agents' door alone where it serves (council 000193, B).
	describe("a strict command", () => {
		let home: string;
		let cwd: string;
		const agents: NixDoorDisk = {
			ownSocket: (path) => path === AGENTS_NIX_DOOR,
		};
		const none: NixDoorDisk = { ownSocket: () => false };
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
		const fenceRun = (nixDoors: NixDoorDisk) => {
			const made = fenceRunText(
				{ kind: "strict", folder: cwd, words: ["nix", "build"] },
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
			return "text" in made ? made.text : JSON.stringify(made);
		};

		for (const [by, made] of [
			["a shell", shell],
			["pi-fence", fenceRun],
		] as const) {
			it(`from ${by} names the agents' door to Nix where it serves, and only there`, () => {
				expect(made(agents)).toContain(`NIX_REMOTE=unix://${AGENTS_NIX_DOOR}`);
				// Landlock's rule, however deep its quoting; a bind may still lay it.
				expect(made(agents)).not.toMatch(
					/--unix[\s'\\]+[^\s'\\]*nix-untrusted\.sock/,
				);
				expect(made(none)).toMatch(
					/--unix[\s'\\]+[^\s'\\]*nix-untrusted\.sock/,
				);
				expect(made(none)).not.toContain(AGENTS_NIX_DOOR);
			});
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
					nixDoors: { ownSocket: (path) => path === AGENTS_NIX_DOOR },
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
