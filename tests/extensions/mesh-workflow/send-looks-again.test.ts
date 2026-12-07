/**
 * A send to an address no presence names looks again before it refuses,
 * on a machine whose node keeps the presence folder, and a send that
 * was not sent is the tool's error.
 *
 * On 7 December seats on a loaded room were refused sends to hubs that
 * were listed in the same minute: the room's node took a presence file
 * away and made it again, and the hub's own lines, which would have
 * shown it spoke lately, reached that room hours late. The refusal was
 * the tool's plain answer, so a seat that read past it lost the line.
 */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { censusFor } from "../../../extensions/mesh-workflow/tools/send.ts";
import { createPresences } from "../../../lib/mesh/presence.ts";
import { folderTransport } from "../../../lib/mesh/transport.ts";
import {
	agreed,
	dir,
	node,
	useStandInNode,
} from "../../support/worker-node.ts";
import { noNode, peer, startSession } from "./support/mesh.ts";

useStandInNode();

afterEach(() => {
	vi.restoreAllMocks();
});

const linked = () => ({
	...noNode(),
	MYCELIUM_WORKER_SOCKET: join(dir, "worker.sock"),
});

/** A session on a room: linked to a node, which keeps its folders. */
async function onARoom() {
	await node(agreed());
	vi.spyOn(process, "getuid").mockReturnValue((process.getuid?.() ?? 0) + 1);
	return startSession(linked());
}

type Tools = Awaited<ReturnType<typeof startSession>>["tools"];

/** A send's whole answer, its error mark and how long it took with it. */
async function sent(tools: Tools, to: string, over: object = {}) {
	const began = Date.now();
	const answer = await tools
		.get("mesh_send")
		?.execute("call-1", { to, intent: "fyi", text: "the line", ...over });
	return {
		text: answer?.content[0]?.text ?? "",
		isError: answer === undefined ? undefined : Reflect.get(answer, "isError"),
		took: Date.now() - began,
	};
}

const NOBODY =
	"Not sent: no session in this realm goes by ZQ7K2M, there or ended.";

describe("a send to an address no presence names", () => {
	it("is written on a room where the presence shows again a moment on, as to any peer there", async () => {
		const { tools } = await onARoom();
		// A fixed time: the presence must be missing as the send first
		// looks and there before it gives up, a second and more on.
		setTimeout(() => peer("other-session", ["XP2B6K"], []), 200);

		const answer = await sent(tools, "XP2B6K");

		expect(answer.text).not.toContain("Not sent");
		expect(answer.text).toContain("XP2B6K");
		expect(answer.text).not.toContain("No peer goes by");
		expect(answer.isError).not.toEqual(true);
	});

	it("is refused on a room once it has looked again", async () => {
		const { tools } = await onARoom();

		const answer = await sent(tools, "ZQ7K2M");

		expect(answer.text).toContain(NOBODY);
		expect(answer.took).toBeGreaterThanOrEqual(1000);
	});

	// A second is far more than a send takes and less than the looks do.
	it("is refused at once where the folder is the sessions' own", async () => {
		const { tools } = await startSession(noNode());

		const answer = await sent(tools, "ZQ7K2M");

		expect(answer.text).toContain(NOBODY);
		expect(answer.took).toBeLessThan(1000);
	});

	// A worker socket alone doesn't say the node keeps the folder: no
	// presence blinks in one the session writes itself.
	it("is refused at once where a node is linked and the folder is still the session's own", async () => {
		await node(agreed());
		const { tools } = await startSession(linked());

		const answer = await sent(tools, "ZQ7K2M");

		expect(answer.text).toContain(NOBODY);
		expect(answer.took).toBeLessThan(1000);
	});
});

describe("a send on a room to an address that is there", () => {
	it("waits for nothing", async () => {
		const { tools } = await onARoom();
		peer("other-session", ["XP2B6K"], []);

		const answer = await sent(tools, "XP2B6K");

		expect(answer.text).not.toContain("Not sent");
		expect(answer.took).toBeLessThan(1000);
	});
});

describe("the peers a send decides by", () => {
	let root = "";
	afterEach(() => {
		rmSync(root, { recursive: true, force: true });
	});

	/**
	 * A mesh of its own, and how often a send waited on it. `shows` is
	 * the wait after which XP2B6K's presence is there.
	 */
	function mesh(shows?: number) {
		root = mkdtempSync(join(tmpdir(), "census-for-"));
		const presences = createPresences(join(root, "presence"));
		const transport = folderTransport(join(root, "messages"));
		const there = () =>
			presences.publish({
				session: "other-session",
				addresses: ["XP2B6K"],
				groups: [],
				worksOn: "",
				owns: [],
				busy: false,
				at: new Date().toISOString(),
			});
		if (shows === 0) there();
		let waits = 0;
		const blinkWait = async () => {
			waits++;
			if (waits === shows) there();
		};
		return {
			onARoom: { presences, transport, blinkWait },
			elsewhere: { presences, transport },
			// A host answers from a list it keeps, a second old at most.
			underAHost: {
				presences: { ...presences, all: () => [] },
				transport,
				blinkWait,
			},
			transport,
			waits: () => waits,
		};
	}

	const named = async (found: ReturnType<typeof censusFor>) =>
		(await found).present.flatMap((one) => one.addresses);

	it("reads the folder once for an address that is there", async () => {
		const { onARoom, waits } = mesh(0);

		expect(await named(censusFor(onARoom, ["@XP2B6K"]))).toEqual(["XP2B6K"]);
		expect(waits()).toBe(0);
	});

	it("reads it again until the address shows, and no more", async () => {
		const { onARoom, waits } = mesh(3);

		expect(await named(censusFor(onARoom, ["@XP2B6K"]))).toEqual(["XP2B6K"]);
		expect(waits()).toBe(3);
	});

	it("reads the folder itself each time after the first, past a list a host keeps", async () => {
		const { underAHost, waits } = mesh(2);

		expect(await named(censusFor(underAHost, ["@XP2B6K"]))).toEqual(["XP2B6K"]);
		expect(waits()).toBe(2);
	});

	it("gives up after four more reads", async () => {
		const { onARoom, waits } = mesh();

		expect(await named(censusFor(onARoom, ["@XP2B6K"]))).toEqual([]);
		expect(waits()).toBe(4);
	});

	it("waits for no group, and for nothing where no address is named", async () => {
		const { onARoom, waits } = mesh();

		await censusFor(onARoom, ["#quest/xp2b6k"]);
		await censusFor(onARoom, []);

		expect(waits()).toBe(0);
	});

	it("waits for no address that said something here lately, which is written to as it is", async () => {
		const { onARoom, transport, waits } = mesh();
		transport.send({
			from: "XP2B6K",
			to: ["@7M6JKG"],
			intent: "fyi",
			text: "a line of its own",
			pid: 1,
		});

		await censusFor(onARoom, ["@XP2B6K"]);

		expect(waits()).toBe(0);
	});

	it("reads the folder once where no node keeps it", async () => {
		const { elsewhere } = mesh();

		expect(await named(censusFor(elsewhere, ["@XP2B6K"]))).toEqual([]);
	});
});

describe("a send that was not sent", () => {
	it.each([
		["an address nobody goes by", "ZQ7K2M", {}, NOBODY],
		[
			"a group longer than one may run",
			`#${"g".repeat(300)}`,
			{},
			"Not sent: ",
		],
		[
			"a realm the node has no flow to",
			"XP2B6K",
			{ realm: "elsewhere" },
			"Not sent: this realm's node has no flow to elsewhere",
		],
	])(
		"is the tool's error, not its answer: %s",
		async (_how, to, over, said) => {
			const { tools } = await startSession(noNode());

			const answer = await sent(tools, to, over);

			expect(answer.text).toContain(said);
			expect(answer.isError).toEqual(true);
		},
	);

	it("is no error where it was sent", async () => {
		const { tools } = await startSession(noNode());
		peer("other-session", ["XP2B6K"], []);

		const answer = await sent(tools, "XP2B6K");

		expect(answer.text).toContain("Sent as");
		expect(answer.isError).not.toEqual(true);
	});
});
