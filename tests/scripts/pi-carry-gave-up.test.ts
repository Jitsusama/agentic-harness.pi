/**
 * What pi-carry's arrival leaves in the handover folder when it doesn't
 * come whole: one file the machine it left can read, since the hold the
 * arrival ran in ends with it and takes its output along.
 */

import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { folder, removeAll } from "../lib/internal/carry/support/machines.ts";

const SCRIPT = join(import.meta.dirname, "..", "..", "scripts", "pi-carry.ts");
const QUEST = "QEST-20261107-CARRY4";
const SESSION = "01a19111-gave-up";

const made: string[] = [];
afterEach(() => removeAll(made));

describe("pi-carry, arriving", () => {
	it("leaves why it gave up, and what it lacked, beside where its done file goes", {
		timeout: 30_000,
	}, async () => {
		// any time: a node process starts, says it waits, and is stopped.
		const home = folder(made, "arriving");
		const cache = folder(made, "cache");
		const arriving = spawn(
			"node",
			[
				"--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
				SCRIPT,
				"arrive",
				QUEST,
				"--from",
				"elsewhere-machine",
				"--session",
				SESSION,
			],
			{
				env: {
					PATH: process.env.PATH,
					HOME: home,
					XDG_STATE_HOME: join(home, ".local", "state"),
					XDG_DATA_HOME: join(home, ".local", "share"),
					XDG_CONFIG_HOME: join(home, ".config"),
					XDG_CACHE_HOME: cache,
				},
				stdio: ["ignore", "pipe", "pipe"],
			},
		);
		let said = "";
		arriving.stdout.on("data", (chunk) => {
			said += String(chunk);
		});
		// close, not exit: its stdout may still be in flight when it exits.
		const ended = new Promise<void>((done) =>
			arriving.once("close", () => done()),
		);

		try {
			await vi.waitFor(
				() => expect(said, "it waits for the done file").toContain('"waiting"'),
				{ timeout: 20_000, interval: 50 },
			);
			arriving.kill("SIGTERM");
			await ended;

			const left = JSON.parse(
				readFileSync(
					join(
						cache,
						"pi",
						"agentic-harness.pi",
						"quest-workspace",
						QUEST,
						"handover",
						"elsewhere-machine",
						`${SESSION}.arrival.json`,
					),
					"utf8",
				),
			);
			expect(left).toEqual({
				session: SESSION,
				at: expect.stringMatching(/^\d{4}-\d\d-\d\dT[\d:.]+Z$/),
				whole: false,
				why: expect.stringContaining("Stopped while waiting for"),
				lacking: [`${SESSION}.done.json`],
			});
		} finally {
			arriving.kill("SIGKILL");
		}
	});
});
