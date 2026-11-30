/**
 * What a command started through `keptOnlyExec` is handed: only the
 * variables a strict command may keep, and the session's mark.
 */

import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { keptOnlyExec } from "../../../../lib/internal/sandbox/sandbox.ts";

/** The environment `env` printed when started through keptOnlyExec, by name. */
function handed(env: Record<string, string>): Map<string, string> {
	// No input: bash reads a socket there, which node's pipes are, as a
	// remote shell's, and sources the system's bashrc, setting PATH anew.
	const printed = execFileSync("bash", ["-c", keptOnlyExec("env")], {
		env,
		encoding: "utf8",
		stdio: ["ignore", "pipe", "pipe"],
	});
	return new Map(
		printed
			.split("\n")
			.filter((line) => line.includes("="))
			.map((line) => {
				const at = line.indexOf("=");
				return [line.slice(0, at), line.slice(at + 1)];
			}),
	);
}

describe.skipIf(process.platform === "win32")(
	"a command started with only what it may keep",
	() => {
		const given = {
			PATH: process.env.PATH ?? "/usr/bin:/bin",
			HOME: "/home/someone",
			XDG_RUNTIME_DIR: "/run/user/1000",
			PI_SESSION_ID: "s-1",
			FOO_TOKEN: "secret",
			GH_AUTH: "secret",
			UNLISTED_ELSE: "kept from it",
			// A kept pattern's, *_HOME, that a token's word still stops.
			VAULT_TOKEN_HOME: "secret",
		};

		it("keeps the variables a strict command may keep", () => {
			const kept = handed(given);
			expect(kept.get("PATH")).toBe(given.PATH);
			expect(kept.get("HOME")).toBe(given.HOME);
			expect(kept.get("XDG_RUNTIME_DIR")).toBe(given.XDG_RUNTIME_DIR);
		});

		it("keeps the session's mark, though its name reads as a secret's", () => {
			expect(handed(given).get("PI_SESSION_ID")).toBe("s-1");
		});

		it("hands it no token and nothing unlisted", () => {
			const kept = handed(given);
			expect(kept.has("FOO_TOKEN"), "a token is not kept").toBe(false);
			expect(kept.has("GH_AUTH"), "an auth is not kept").toBe(false);
			expect(kept.has("UNLISTED_ELSE"), "an unlisted name is not kept").toBe(
				false,
			);
			expect(
				kept.has("VAULT_TOKEN_HOME"),
				"a token's longer name is not kept",
			).toBe(false);
		});
	},
);
