/**
 * mesh_sense as registered: the command that reads the tray is told
 * which session asks, the one whose tool call it is.
 */
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { fixture, session, startSession } from "./support/mesh.ts";

afterEach(() => {
	vi.unstubAllEnvs();
});

/** A `mycelium` first on PATH that writes down who it was asked as. */
function standInMycelium(): string {
	const bin = join(fixture.root, "bin");
	const asked = join(fixture.root, "asked-as");
	mkdirSync(bin, { recursive: true });
	writeFileSync(
		join(bin, "mycelium"),
		'#!/bin/sh\nprintf \'%s %s\' "$PI_SESSION_ID" "$*" > "$SENSED_ASKED_AS"\n',
	);
	chmodSync(join(bin, "mycelium"), 0o755);
	vi.stubEnv("PATH", `${bin}${delimiter}${process.env.PATH ?? ""}`);
	vi.stubEnv("SENSED_ASKED_AS", asked);
	return asked;
}

it("asks the node as the session whose call it is, over what pi inherited", async () => {
	const asked = standInMycelium();
	vi.stubEnv("PI_SESSION_ID", "another-sessions");
	const started = await startSession();

	await started.tools
		.get("mesh_sense")
		?.execute(
			"call-1",
			{ action: "want", said: "changes/git.example/jsama/tern/12" },
			undefined,
			undefined,
			{
				sessionManager: { getSessionId: () => session },
			},
		);

	expect(readFileSync(asked, "utf8")).toMatch(
		new RegExp(`^${session} sensed --cell [A-Z0-9]{6,8}$`),
	);
});
