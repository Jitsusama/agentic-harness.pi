/**
 * A question to the person whose ask's record doesn't fit: it goes all
 * the same, with a note saying why it carries none, since asks must not
 * block the tools that exist.
 */

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { folderTransport } from "../../../lib/mesh/transport.ts";
import {
	fixture,
	noNode,
	onQuest,
	peer,
	send,
	startSession,
} from "./support/mesh.ts";

// No question the tool can be given makes a record that doesn't fit,
// since its words and its asker's name are cut to fit: the branch is
// there for a record a later change makes larger.
vi.mock("../../../extensions/mesh-workflow/tools/ask.ts", () => ({
	questionAsk: () => ({
		unfit: "its omni is 9000 bytes, and a node carries at most 8192",
	}),
}));

describe("a question to the person whose record doesn't fit", () => {
	it("goes with its words whole and no record, and says why", async () => {
		onQuest();
		writeFileSync(
			join(fixture.paths.quests, "QEST-20261021-5GV2AH", "README.md"),
			"---\nid: QEST-20261021-5GV2AH\nkind: quest\nparent: null\nstatus: active\npriority: active\nrank: 1\nstarted: 2026-10-21\nupdated: 2026-10-21\nsteward: true\n---\n# QEST-20261021-5GV2AH\n",
		);
		peer("session-s", ["5GV2AH"], []);
		const { tools } = await startSession(noNode());
		const asking = "May Joel touch the key? His acts: 1; the fewest: 1.";

		const said = await send(tools, "person", "question", asking);

		const transport = folderTransport(join(fixture.paths.mesh, "messages"));
		const [message] = transport.ids().flatMap((id) => transport.read(id) ?? []);
		expect(said).toContain("Sent as");
		expect(said).toContain(
			"It carries no record of the ask, since its omni is 9000 bytes, and a node carries at most 8192; its words go as they are.",
		);
		expect(message?.text).toBe(asking);
		expect(message).not.toHaveProperty("omni");
	});
});
