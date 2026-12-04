/**
 * Hearing a line whose sender's pid is this process's own: another
 * pi's, where each runs in a pid namespace of its own, and this very
 * process's, where the pid names it.
 */

import { describe, expect, it, vi } from "vitest";
import { takePidNamespaceAs } from "../../../lib/internal/process/pid-namespace.ts";
import { crossedIn, fromElsewhere, startSession } from "./support/mesh.ts";

describe("a line that carries this process's own pid", () => {
	// On 4 December every room's pi was pid 2 in a pid namespace of its
	// own, so each line from another room carried the listener's own pid
	// and was taken for one it had sent: no room heard another.
	it("starts a turn where the process is in a pid namespace of its own, as a question from another room's pi", async () => {
		takePidNamespaceAs(true);
		const { sent } = await startSession({}, { isIdle: () => true });

		crossedIn({ intent: "question", text: "why?", pid: process.pid });

		await vi.waitFor(() => expect(sent).toHaveLength(1));
		expect(sent[0]?.options).toEqual({ triggerTurn: true });
	});

	it("is this process's own where the pid names its process, as on a desktop, and is not heard", async () => {
		const { sent } = await startSession({}, { isIdle: () => true });

		crossedIn({ intent: "question", text: "mine", pid: process.pid });
		fromElsewhere({ intent: "question", to: ["@7M6JKG"], text: "why?" });

		// Read in the order written, so the later line heard means the
		// earlier was read and passed over.
		await vi.waitFor(() => expect(JSON.stringify(sent)).toContain("why?"));
		expect(JSON.stringify(sent), "its own line").not.toContain("mine");
	});
});
