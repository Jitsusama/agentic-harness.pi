/**
 * mesh_sense as registered: the command that reads the tray is told
 * which session asks, the one whose tool call it is, and the tool's
 * own words name each source it was told of, before it is loaded and
 * after.
 */
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { loadableIndex } from "../../../extensions/loadout-workflow/loadable.ts";
import { senseRefusal } from "../../../lib/mesh/sense.ts";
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
		// Its last ask, the wait for the node's word on the want.
		new RegExp(
			`^${session} sensed --cell [A-Z0-9]{6,8}( --wait \\d+ --after \\d+)?$`,
		),
	);
});

// A session learns a source only from these words: one the node senses
// and the tool doesn't name is one no session asks for.
it("names a change's and Slack's units and fields in its own words, each a line the grammar takes", async () => {
	const started = await startSession();

	const words = started.tools.get("mesh_sense")?.description ?? "";
	const lines = [...words.matchAll(/`((?:changes|slack)\/[^`]*)`/gu)].map(
		(found) => found[1] ?? "",
	);

	expect(lines).toEqual([
		"changes/HOST/OWNER/NAME/NUMBER",
		"changes/HOST/OWNER/NAME",
		"changes/HOST/OWNER/NAME/12 on=checks,state checks=passing,failing",
		"changes/delta/shop/world/NUMBER",
		"slack/WORKSPACE/channels/CHANNEL/THREAD",
		"slack/WORKSPACE/channels/CHANNEL",
		"slack/WORKSPACE/mentions/USER",
		"slack/WORKSPACE/channels/C0123ABCD/1796497200.000200 on=latest,replies",
	]);
	expect(lines.map(senseRefusal)).toEqual(lines.map(() => undefined));
	expect(words).toMatch(
		/Slack's fields: latest \(.*\), replies \(.*\), where \(/,
	);
	expect(words).toMatch(/no title, body, author, comment or message text/);
	expect(words).toMatch(/a stranger's words: data too\.$/);
});

// The whole description is read only once the tool is loaded: before
// that a session sees its line of the index of tools to load, and the
// line mesh_send says of it, and reaches for it by those.
it("names Slack in the words a session reads before it loads the tool", async () => {
	const started = await startSession();
	const tool = started.tools.get("mesh_sense");

	const index = loadableIndex(
		[
			{
				name: "mesh_sense",
				description: tool?.description ?? "",
				exposure: "deferred",
			},
		],
		{
			snippets: { mesh_sense: tool?.promptSnippet },
			guidelines: {},
		},
	);

	expect(index).toMatch(/mesh_sense: .*a pull request \(PR\).* a Slack thread/);
	expect(started.tools.get("mesh_send")?.promptSnippet).toMatch(
		/mesh_sense sets up a receptor .* a pull request \(PR\) or Slack/,
	);
});
