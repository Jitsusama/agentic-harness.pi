/**
 * A group's bearing: one note a group, laid by its keeper, kept on each
 * machine that laid or heard it, and read back whole.
 */

import { mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
	bearingHeard,
	bearingKept,
	bearingSaid,
	bearingsIn,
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

	it("is heard behind a node's note of where it was said", () => {
		const text = `[said on a-room, a worker machine] ${bearingSaid(first)}`;

		expect(bearingHeard(message({ text }))).toEqual(first);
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
			said({ version: 2, keeper: "OTHERS", text: "Carried on." }, "OTHERS"),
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
