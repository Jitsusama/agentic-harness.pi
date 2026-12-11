/**
 * mesh_bearing: a group's one bearing read and laid through the tool,
 * said whole in the group, kept where it is heard, and handed whole to
 * a peer as it joins.
 */

import { describe, expect, it, vi } from "vitest";
import {
	bearingKept,
	bearingSaid,
	bearingsIn,
	layBearing,
	MOST_BEARING_CHARS,
} from "../../../lib/mesh/bearing.ts";
import {
	fixture,
	fromElsewhere,
	peer,
	sentOut,
	startSession,
	stopping,
} from "./support/mesh.ts";

type Tools = Awaited<ReturnType<typeof startSession>>["tools"];

const kept = (group: string) =>
	bearingKept(bearingsIn(fixture.paths.mesh), group);

async function bearing(
	tools: Tools,
	params: { action: "read" | "lay"; group: string; text?: string },
): Promise<string> {
	const answer = await tools.get("mesh_bearing")?.execute("call-1", params);
	return answer?.content[0]?.text ?? "";
}

/** A bearing another peer laid, as this machine would keep it. */
function laidBy(keeper: string, text: string, group = "#harness") {
	const outcome = layBearing(
		bearingsIn(fixture.paths.mesh),
		{ group, by: keeper, text },
		new Date("2026-12-11T12:00:00.000Z"),
		() => true,
	);
	if (!("laid" in outcome)) throw new Error("the bearing was not laid");
	return outcome.laid;
}

describe("mesh_bearing", () => {
	it("lays a group's first bearing, keeps it and says it whole in the group", async () => {
		const { tools } = await startSession();

		const said = await bearing(tools, {
			action: "lay",
			group: "#harness",
			text: "Thinnest path first.\nThe writer merges.",
		});

		expect(said).toContain("Laid #harness's bearing as version 1");
		const laid = kept("#harness");
		expect(laid?.version).toBe(1);
		expect(laid?.text).toBe("Thinnest path first.\nThe writer merges.");
		const [message] = sentOut().filter((one) => one.to.includes("#harness"));
		expect(message?.intent).toBe("fyi");
		expect(message?.from).toBe(laid?.keeper);
		expect(message?.text).toBe(bearingSaid(laid as NonNullable<typeof laid>));
	});

	it("replaces its own bearing with the next version", async () => {
		const { tools } = await startSession();
		await bearing(tools, { action: "lay", group: "#harness", text: "One." });

		const said = await bearing(tools, {
			action: "lay",
			group: "#harness",
			text: "Two.",
		});

		expect(said).toContain("as version 2");
		expect(kept("#harness")?.text).toBe("Two.");
	});

	it("reads the bearing kept, whole, and says so where none is", async () => {
		const { tools } = await startSession();
		const laid = laidBy("WCJQSG", "Deliver in small steps.");

		expect(await bearing(tools, { action: "read", group: "#harness" })).toBe(
			bearingSaid(laid),
		);
		expect(
			await bearing(tools, { action: "read", group: "#skynet" }),
		).toContain("No bearing is kept on this machine for #skynet");
	});

	it("lays nothing over a keeper on the mesh, and names whom to send to", async () => {
		const { tools } = await startSession();
		peer("s-keeper", ["WCJQSG"], ["#harness"]);
		const laid = laidBy("WCJQSG", "Deliver in small steps.");

		const said = await bearing(tools, {
			action: "lay",
			group: "#harness",
			text: "Mine instead.",
		});

		expect(said).toContain("Nothing was laid for #harness");
		expect(said).toContain("Send WCJQSG what should change in it");
		expect(kept("#harness")).toEqual(laid);
		expect(sentOut().filter((one) => one.to.includes("#harness"))).toEqual([]);
	});

	it("takes a bearing over once its keeper is no longer on the mesh", async () => {
		const { tools } = await startSession();
		laidBy("WCJQSG", "Deliver in small steps.");

		const said = await bearing(tools, {
			action: "lay",
			group: "#harness",
			text: "Carried on.",
		});

		expect(said).toContain("as version 2");
		expect(kept("#harness")?.text).toBe("Carried on.");
		expect(kept("#harness")?.keeper).not.toBe("WCJQSG");
	});

	it.each([
		["a peer's home", "@WCJQSG", "x", "keeps no bearing"],
		["no words", "#harness", "  ", "is laid with its words whole"],
		[
			"words past the most it holds",
			"#harness",
			"a".repeat(MOST_BEARING_CHARS + 1),
			`holds at most ${MOST_BEARING_CHARS}`,
		],
	])("lays nothing for %s, and says why", async (_what, group, text, why) => {
		const { tools } = await startSession();

		const said = await bearing(tools, { action: "lay", group, text });

		expect(said).toContain(why);
		expect(kept("#harness")).toBeUndefined();
		expect(sentOut()).toEqual([]);
	});
});

describe("a bearing on the mesh", () => {
	it("is handed whole to a peer as it joins the group", async () => {
		const { tools } = await startSession();
		const laid = laidBy("WCJQSG", "Deliver in small steps.\nNo big bang.");

		const joined = await tools
			.get("mesh_join")
			?.execute("call-1", { group: "#harness" });

		expect(joined?.content[0]?.text).toContain(bearingSaid(laid));
	});

	it("is not spoken of to a peer joining a group that keeps none", async () => {
		const { tools } = await startSession();

		const joined = await tools
			.get("mesh_join")
			?.execute("call-1", { group: "#harness" });

		expect(joined?.content[0]?.text).not.toContain("bearing");
	});

	it("is kept on this machine once a peer here hears it laid", async () => {
		const { tools } = await startSession();
		await tools.get("mesh_join")?.execute("call-1", { group: "#harness" });
		const heard = {
			group: "#harness",
			version: 4,
			keeper: "WCJQSG",
			when: "2026-12-11T12:00:00.000Z",
			text: "Heard from afar.",
		};

		fromElsewhere({ to: ["#harness"], text: bearingSaid(heard) });

		await vi.waitFor(() => expect(kept("#harness")).toEqual(heard));
	});

	it("is not kept from a peer laying it in another's name", async () => {
		const { sent, tools } = await startSession();
		await tools.get("mesh_join")?.execute("call-1", { group: "#harness" });

		fromElsewhere({
			from: "ZZZZZZ",
			to: ["#harness"],
			text: bearingSaid({
				group: "#harness",
				version: 4,
				keeper: "WCJQSG",
				when: "2026-12-11T12:00:00.000Z",
				text: "Not theirs to lay.",
			}),
		});

		await vi.waitFor(() => expect(sent).toHaveLength(1));
		expect(kept("#harness")).toBeUndefined();
	});

	const heardLater = {
		group: "#harness",
		version: 2,
		keeper: "ZZZZZZ",
		when: "2026-12-11T13:00:00.000Z",
		text: "Carried on from afar.",
	};

	it("is kept from another peer once its keeper's session has ended, as the tool would lay it", async () => {
		peer("s-keeper", ["WCJQSG"], ["#harness"], true);
		const { tools } = await startSession();
		await tools.get("mesh_join")?.execute("call-1", { group: "#harness" });
		laidBy("WCJQSG", "Deliver in small steps.");

		fromElsewhere({
			from: "ZZZZZZ",
			to: ["#harness"],
			text: bearingSaid(heardLater),
		});

		await vi.waitFor(() => expect(kept("#harness")).toEqual(heardLater));
	});

	it("is left as kept on hearing another peer's while its keeper's session lives", async () => {
		peer("s-keeper", ["WCJQSG"], ["#harness"]);
		const { sent, tools } = await startSession();
		await tools.get("mesh_join")?.execute("call-1", { group: "#harness" });
		const laid = laidBy("WCJQSG", "Deliver in small steps.");

		fromElsewhere({
			from: "ZZZZZZ",
			to: ["#harness"],
			text: bearingSaid(heardLater),
		});

		await vi.waitFor(() => expect(sent).toHaveLength(1));
		expect(kept("#harness")).toEqual(laid);
	});

	it("is not kept for a group this peer is not in, though the message reached it", async () => {
		const { sent, tools } = await startSession();
		await tools.get("mesh_join")?.execute("call-1", { group: "#mine" });

		fromElsewhere({
			from: "ZZZZZZ",
			to: ["#harness", "#mine"],
			text: bearingSaid(heardLater),
		});

		await vi.waitFor(() => expect(sent).toHaveLength(1));
		expect(kept("#harness")).toBeUndefined();
	});

	it("is not kept from a peer this one stopped", async () => {
		peer("s-stopped", ["ZZZZZZ"], ["#harness"]);
		const { sent, tools } = await startSession();
		await tools.get("mesh_join")?.execute("call-1", { group: "#harness" });
		await stopping(tools, { peer: "ZZZZZZ", why: "it floods the group" });

		fromElsewhere({
			from: "ZZZZZZ",
			to: ["#harness"],
			text: bearingSaid(heardLater),
		});
		fromElsewhere({ from: "P9R1KI", to: ["#harness"], text: "After it." });

		await vi.waitFor(() => expect(sent).toHaveLength(1));
		expect(kept("#harness")).toBeUndefined();
	});

	it("is handed once: a peer already in the group is told its version and keeper", async () => {
		const { tools } = await startSession();
		const laid = laidBy("WCJQSG", "Deliver in small steps.");
		await tools.get("mesh_join")?.execute("call-1", { group: "#harness" });

		const again = await tools
			.get("mesh_join")
			?.execute("call-2", { group: "#harness" });

		expect(again?.content[0]?.text).not.toContain(laid.text);
		expect(again?.content[0]?.text).toContain(
			"#harness keeps a bearing, version 1, kept by WCJQSG: mesh_bearing reads it whole.",
		);
	});

	it("is said to be another peer's words, and whether its keeper is on the mesh", async () => {
		const { tools } = await startSession();
		laidBy("WCJQSG", "Deliver in small steps.");
		peer("s-keeper", ["P9R1KI"], ["#other"]);
		laidBy("P9R1KI", "Keep it level.", "#other");

		const gone = await tools
			.get("mesh_join")
			?.execute("call-1", { group: "#harness" });
		const there = await tools
			.get("mesh_join")
			?.execute("call-2", { group: "#other" });

		expect(gone?.content[0]?.text).toContain(
			"The group's bearing, whole, in its keeper's words and not the harness's; its keeper is no longer on the mesh, so any member may lay the next (mesh_bearing reads it again and lays the next):",
		);
		expect(there?.content[0]?.text).toContain(
			"The group's bearing, whole, in its keeper's words and not the harness's (mesh_bearing reads it again and lays the next):",
		);
	});

	it("is handed and laid with what a terminal would hide left out, its lines kept", async () => {
		const { tools } = await startSession();
		laidBy("WCJQSG", "First \u001b[2Kline.\nSecond\u202e line.");

		const joined = await tools
			.get("mesh_join")
			?.execute("call-1", { group: "#harness" });
		await bearing(tools, {
			action: "lay",
			group: "#mine",
			text: "Mine \u001b[2Kfirst.\nMine second.",
		});

		expect(joined?.content[0]?.text).toContain("First line.\nSecond line.");
		expect(kept("#mine")?.text).toBe("Mine first.\nMine second.");
	});

	it("is named to a peer brought into the group, which reads it with the tool", async () => {
		const { tools } = await startSession();
		peer("s-invited", ["P9R1KI"], []);
		laidBy("WCJQSG", "Deliver in small steps.");

		await tools
			.get("mesh_join")
			?.execute("call-1", { group: "#harness", invite: "P9R1KI" });

		const invite = sentOut().find((one) => one.invite === "#harness");
		expect(invite?.text).toContain(
			"#harness keeps a bearing, version 1, kept by WCJQSG: mesh_bearing reads it whole.",
		);
	});
});
