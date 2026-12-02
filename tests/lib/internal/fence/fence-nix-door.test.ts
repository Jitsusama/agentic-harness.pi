/**
 * nix-offload's door for agents' builds: let through, and named as Nix's
 * store inside, only where a socket this account owns stands at its
 * path; the sandboxes' door serves everywhere else.
 */

import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fenceRules, nixDoor } from "../../../../lib/internal/fence/fence.ts";
import {
	AGENTS_NIX_DOOR,
	agentsNixDoor,
	NIX_DOOR_DISK,
} from "../../../../lib/internal/fence/fence-nix-door.ts";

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
	});
});
