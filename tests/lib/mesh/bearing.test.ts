/**
 * A group's bearing: one note a group, laid by its keeper, kept on each
 * machine that laid or heard it, and read back whole.
 */

import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
	bearingHeard,
	bearingKept,
	bearingSaid,
	bearingsIn,
	keeperStands,
	keepHeard,
	keepsBearing,
	layBearing,
	MOST_BEARING_CHARS,
} from "../../../lib/mesh/bearing.ts";
import type { Message } from "../../../lib/mesh/message.ts";

let folder = "";
beforeEach(() => {
	folder = bearingsIn(mkdtempSync(join(tmpdir(), "bearing-")));
});

const at = (iso: string) => new Date(iso);
const everyone = () => true;
const nobody = () => false;

/** A message as the mesh carries one, laying what `text` says. */
function message(over: Partial<Message> = {}): Message {
	return {
		v: 1,
		id: "20261211T120000000-000001",
		at: "2026-12-11T12:00:00.000Z",
		from: "KEEPER",
		to: ["#portal"],
		intent: "fyi",
		text: "",
		pid: 1,
		...over,
	};
}

const first = {
	group: "#portal",
	version: 1,
	keeper: "KEEPER",
	when: "2026-12-11T12:00:00.000Z",
	text: "Open what he points at where he is.\nCloud and laptop the same.",
};

describe("laying a bearing", () => {
	it("keeps the first as version one under whoever laid it, read back whole", () => {
		const outcome = layBearing(
			folder,
			{ group: "#portal", by: "KEEPER", text: first.text },
			at(first.when),
			everyone,
		);

		expect(outcome).toEqual({ laid: first });
		expect(bearingKept(folder, "#portal")).toEqual(first);
	});

	it("replaces it whole with its keeper's next, one version on", () => {
		layBearing(
			folder,
			{ group: "#portal", by: "KEEPER", text: first.text },
			at(first.when),
			everyone,
		);

		const outcome = layBearing(
			folder,
			{ group: "#portal", by: "KEEPER", text: "Only this now." },
			at("2026-12-11T13:00:00.000Z"),
			everyone,
		);

		expect(outcome).toEqual({
			laid: {
				group: "#portal",
				version: 2,
				keeper: "KEEPER",
				when: "2026-12-11T13:00:00.000Z",
				text: "Only this now.",
			},
		});
		expect(bearingKept(folder, "#portal")?.text).toBe("Only this now.");
	});

	it("writes nothing for another peer while its keeper is on the mesh", () => {
		layBearing(
			folder,
			{ group: "#portal", by: "KEEPER", text: first.text },
			at(first.when),
			everyone,
		);

		const outcome = layBearing(
			folder,
			{ group: "#portal", by: "OTHERS", text: "Mine instead." },
			at("2026-12-11T13:00:00.000Z"),
			(address) => address === "KEEPER",
		);

		expect(outcome).toEqual({ keptBy: first });
		expect(bearingKept(folder, "#portal")).toEqual(first);
	});

	it("makes another peer its keeper once the keeper is no longer on the mesh", () => {
		layBearing(
			folder,
			{ group: "#portal", by: "KEEPER", text: first.text },
			at(first.when),
			everyone,
		);

		const outcome = layBearing(
			folder,
			{ group: "#portal", by: "OTHERS", text: "Carried on." },
			at("2026-12-11T13:00:00.000Z"),
			nobody,
		);

		expect(outcome).toEqual({
			laid: {
				group: "#portal",
				version: 2,
				keeper: "OTHERS",
				when: "2026-12-11T13:00:00.000Z",
				text: "Carried on.",
			},
		});
	});

	it("keeps a group's and its part's apart, each in one file", () => {
		layBearing(
			folder,
			{ group: "#optimus", by: "KEEPER", text: "The whole." },
			at(first.when),
			everyone,
		);
		layBearing(
			folder,
			{ group: "#optimus/power", by: "OTHERS", text: "The part." },
			at(first.when),
			everyone,
		);

		expect(bearingKept(folder, "#optimus")?.text).toBe("The whole.");
		expect(bearingKept(folder, "#optimus/power")?.text).toBe("The part.");
		const files = readdirSync(folder).filter((name) => !name.startsWith("."));
		expect(files.sort()).toEqual(["optimus.json", "optimus.power.json"]);
	});
});

describe("a bearing kept", () => {
	it("is nothing where none was laid", () => {
		expect(bearingKept(folder, "#portal")).toBeUndefined();
	});

	it.each([
		["no JSON", "not json"],
		["another group's", JSON.stringify({ ...first, group: "#harness" })],
		["no version", JSON.stringify({ ...first, version: 0 })],
		[
			"a keeper that is no address",
			JSON.stringify({ ...first, keeper: "person" }),
		],
		["no time", JSON.stringify({ ...first, when: "soon" })],
		["no words", JSON.stringify({ ...first, text: "  " })],
		[
			"words past the most it holds",
			JSON.stringify({ ...first, text: "a".repeat(MOST_BEARING_CHARS + 1) }),
		],
	])("is nothing where its file holds %s", (_what, content) => {
		mkdirSync(folder, { recursive: true });
		writeFileSync(join(folder, "portal.json"), content);

		expect(bearingKept(folder, "#portal")).toBeUndefined();
	});

	it.each([
		["@KEEPER"],
		["#all"],
		["portal"],
		["#Portal"],
		[`#${"a".repeat(120)}`],
	])("is kept by no %s", (group) => {
		expect(keepsBearing(group), `${group} keeps a bearing`).toBe(false);
		expect(bearingKept(folder, group)).toBeUndefined();
	});
});

describe("a bearing said and heard", () => {
	it("opens with its group, version, keeper and time, then its words whole", () => {
		expect(bearingSaid(first)).toBe(
			"BEARING of #portal, version 1, kept by KEEPER, laid 2026-12-11T12:00:00.000Z, replacing every earlier one:\nOpen what he points at where he is.\nCloud and laptop the same.",
		);
	});

	it("is heard whole from the message that says it", () => {
		expect(bearingHeard(message({ text: bearingSaid(first) }))).toEqual(first);
	});

	it.each([
		["one note", "[said on a-room, a worker machine] "],
		[
			"a note before a note, as a line carried twice has",
			"[said on a-room, a worker machine] [said on a-room, a worker machine] ",
		],
		[
			"a note of whose question it answers",
			"[said on a-room, a worker machine] [said on b-room's asker's question, from a-room, a worker machine] ",
		],
	])(
		"is heard behind a node's words of where it was said: %s",
		(_what, notes) => {
			expect(
				bearingHeard(message({ text: `${notes}${bearingSaid(first)}` })),
			).toEqual(first);
		},
	);

	it("is heard at the most words it holds, and at a version of fifteen digits", () => {
		const most = { ...first, text: "a".repeat(MOST_BEARING_CHARS) };
		const far = { ...first, version: 900_000_000_000_000 };

		expect(bearingHeard(message({ text: bearingSaid(most) }))).toEqual(most);
		expect(bearingHeard(message({ text: bearingSaid(far) }))).toEqual(far);
	});

	it.each([
		["every peer's group", "#all"],
		["a group whose name has an empty part", "#a//b"],
	])("is not heard for %s, which keeps none", (_what, group) => {
		const text = bearingSaid({ ...first, group });

		expect(bearingHeard(message({ to: [group], text }))).toBeUndefined();
		expect(
			keepHeard(folder, message({ to: [group], text }), everyone),
			"kept",
		).toBe(false);
		expect(existsSync(folder), "a file was written for it").toBe(false);
	});

	it.each([
		["a peer other than the keeper it names", { from: "OTHERS" }],
		["a group other than the one it went to", { to: ["#harness"] }],
		["a question", { intent: "question" as const }],
		["another realm", { fromRealm: "work" }],
	])("is not heard from %s", (_what, over) => {
		expect(
			bearingHeard(message({ text: bearingSaid(first), ...over })),
		).toBeUndefined();
	});

	it.each([
		["talk of one", "The BEARING of #portal, version 1, is what we follow."],
		[
			"an opening quoted after other words",
			`He laid this:\n${bearingSaid(first)}`,
		],
		[
			"an opening after more notes than a node writes",
			`${"[said on a-room, a worker machine] ".repeat(5)}${bearingSaid(first)}`,
		],
		[
			"a version past what a number holds whole",
			bearingSaid(first).replace("version 1", "version 99999999999999999999"),
		],
		["an opening with no words", bearingSaid({ ...first, text: " " })],
		[
			"words past the most it holds",
			bearingSaid({ ...first, text: "a".repeat(MOST_BEARING_CHARS + 1) }),
		],
		[
			"a version of nought",
			bearingSaid(first).replace("version 1", "version 0"),
		],
	])("is not heard in %s", (_what, text) => {
		expect(bearingHeard(message({ text }))).toBeUndefined();
	});
});

describe("keeping what was heard", () => {
	const said = (over: Partial<typeof first> = {}, from = "KEEPER") =>
		message({ from, text: bearingSaid({ ...first, ...over }) });

	it("keeps a bearing heard where none is kept", () => {
		expect(keepHeard(folder, said(), everyone), "kept").toBe(true);
		expect(bearingKept(folder, "#portal")).toEqual(first);
	});

	it("keeps its keeper's later version over the one kept", () => {
		keepHeard(folder, said(), everyone);

		const kept = keepHeard(
			folder,
			said({ version: 3, text: "Later." }),
			everyone,
		);

		expect(kept, "kept").toBe(true);
		expect(bearingKept(folder, "#portal")?.version).toBe(3);
		expect(bearingKept(folder, "#portal")?.text).toBe("Later.");
	});

	it.each([
		["the same version", 2],
		["an earlier version", 1],
	])("leaves what is kept on hearing %s", (_what, version) => {
		keepHeard(folder, said({ version: 2, text: "Kept." }), everyone);

		const kept = keepHeard(folder, said({ version, text: "Heard." }), everyone);

		expect(kept, "kept").toBe(false);
		expect(bearingKept(folder, "#portal")?.text).toBe("Kept.");
	});

	it("leaves what is kept on hearing another peer's while its keeper is on the mesh", () => {
		keepHeard(folder, said(), everyone);

		const kept = keepHeard(
			folder,
			said({ version: 2, keeper: "OTHERS", text: "Mine." }, "OTHERS"),
			(address) => address === "KEEPER",
		);

		expect(kept, "kept").toBe(false);
		expect(bearingKept(folder, "#portal")).toEqual(first);
	});

	it("keeps another peer's later version once the keeper is no longer on the mesh", () => {
		keepHeard(folder, said(), everyone);

		const kept = keepHeard(
			folder,
			said(
				{
					version: 2,
					keeper: "OTHERS",
					when: "2026-12-11T13:00:00.000Z",
					text: "Carried on.",
				},
				"OTHERS",
			),
			nobody,
		);

		expect(kept, "kept").toBe(true);
		expect(bearingKept(folder, "#portal")?.keeper).toBe("OTHERS");
	});

	it("keeps nothing of a message that lays none", () => {
		const kept = keepHeard(folder, message({ text: "hello" }), everyone);

		expect(kept, "kept").toBe(false);
		expect(bearingKept(folder, "#portal")).toBeUndefined();
	});
});

describe("which of two layings is kept", () => {
	const said = (over: Partial<typeof first> = {}) =>
		message({
			from: over.keeper ?? first.keeper,
			text: bearingSaid({ ...first, ...over }),
		});
	const later = "2026-12-11T13:00:00.000Z";

	it("keeps another's, laid later, once the keeper is gone, whatever its version", () => {
		keepHeard(folder, said({ version: 7 }), everyone);

		const kept = keepHeard(
			folder,
			said({ version: 2, keeper: "OTHERS", when: later, text: "Carried on." }),
			nobody,
		);

		expect(kept, "kept").toBe(true);
		expect(bearingKept(folder, "#portal")?.version).toBe(2);
	});

	it("leaves the gone keeper's where another's was laid no later", () => {
		keepHeard(folder, said({ when: later }), everyone);

		const kept = keepHeard(
			folder,
			said({ version: 9, keeper: "OTHERS", text: "From before." }),
			nobody,
		);

		expect(kept, "kept").toBe(false);
		expect(bearingKept(folder, "#portal")?.keeper).toBe("KEEPER");
	});

	it.each([
		["the smaller address heard second", "KEEPER", "AAAAAA"],
		["the smaller address heard first", "AAAAAA", "KEEPER"],
	])(
		"keeps one of two peers' layings at one version on every machine: %s",
		(_what, heardFirst, heardSecond) => {
			keepHeard(
				folder,
				said({ keeper: heardFirst, text: heardFirst }),
				everyone,
			);
			keepHeard(
				folder,
				said({ keeper: heardSecond, when: later, text: heardSecond }),
				everyone,
			);

			expect(bearingKept(folder, "#portal")?.keeper).toBe("AAAAAA");
		},
	);

	it("leaves the keeper's on hearing another's at a later version while it stands", () => {
		keepHeard(folder, said(), everyone);

		const kept = keepHeard(
			folder,
			said({ version: 2, keeper: "AAAAAA", when: later }),
			everyone,
		);

		expect(kept, "kept").toBe(false);
		expect(bearingKept(folder, "#portal")?.keeper).toBe("KEEPER");
	});

	it("keeps nothing for a group the hearer is not in", () => {
		const kept = keepHeard(folder, said(), everyone, () => false);

		expect(kept, "kept").toBe(false);
		expect(bearingKept(folder, "#portal")).toBeUndefined();
	});

	it("says it kept nothing where the folder can't be written, and throws nothing", () => {
		mkdirSync(join(folder, ".."), { recursive: true });
		writeFileSync(folder, "a file where the folder would be");

		expect(keepHeard(folder, said(), everyone), "kept").toBe(false);
	});
});

describe("whether a keeper still stands", () => {
	const stands = keeperStands([
		{ addresses: ["KEEPER", "KEEPR2"] },
		{ addresses: ["OTHERS"] },
	]);

	it("does against another peer while it is on the mesh", () => {
		expect(stands("KEEPER", "OTHERS"), "stands").toBe(true);
	});

	it("does not against itself under another of its addresses", () => {
		expect(stands("KEEPER", "KEEPR2"), "stands").toBe(false);
	});

	it("does not once no peer on the mesh answers to it", () => {
		expect(stands("GONE00", "OTHERS"), "stands").toBe(false);
	});
});

describe("a laying said before it is kept", () => {
	const laying = { group: "#portal", by: "KEEPER", text: first.text };

	it("is said with what will be kept, while nothing is kept yet", () => {
		const seen: unknown[] = [];

		layBearing(folder, laying, at(first.when), everyone, (bearing) => {
			seen.push(bearing, bearingKept(folder, "#portal"));
		});

		expect(seen).toEqual([first, undefined]);
		expect(bearingKept(folder, "#portal")).toEqual(first);
	});

	it("keeps nothing where saying it throws, and passes the throw on", () => {
		expect(() =>
			layBearing(folder, laying, at(first.when), everyone, () => {
				throw new Error("the send failed");
			}),
		).toThrow("the send failed");
		expect(bearingKept(folder, "#portal")).toBeUndefined();
	});

	it("is laid after the one it replaces where this machine's clock is behind it", () => {
		keepHeard(
			folder,
			message({
				text: bearingSaid({ ...first, when: "2026-12-11T13:00:00.000Z" }),
			}),
			everyone,
		);

		const outcome = layBearing(
			folder,
			{ ...laying, by: "OTHERS" },
			at(first.when),
			nobody,
		);

		expect(outcome).toMatchObject({
			laid: { version: 2, keeper: "OTHERS", when: "2026-12-11T13:00:00.001Z" },
		});
	});
});
