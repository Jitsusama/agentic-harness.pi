import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	createPresences,
	type Presence,
	presenceFileName,
} from "../../../lib/mesh/presence.ts";
import {
	heldBefore,
	PRESENCE_KEPT,
	presenceKeptIn,
	presentedPresences,
} from "../../../lib/mesh/worker-presences.ts";
import { presence } from "../../support/worker-node.ts";

let root: string;
let folder: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "worker-presences-"));
	folder = join(root, "presence");
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

/** Presences over a link that keeps what it was told, in a folder kept as `nodeKeeps` says. */
function presented(nodeKeeps?: () => boolean) {
	const said: Presence[] = [];
	const link = { present: (one: Presence) => void said.push(one) };
	const presences =
		nodeKeeps === undefined
			? presentedPresences(createPresences(folder), link)
			: presentedPresences(createPresences(folder), link, nodeKeeps);
	return { presences, said };
}

/** This session's presence with `over` laid on. */
const saying = (over: Partial<Presence> = {}): Presence => ({
	...presence(),
	...over,
});

/** The node's process, as its file of a session names it. */
const NODE = { pid: 4242, startedAt: 1 };

/** This session's own process, as it publishes itself. */
const OWN = { pid: 77, startedAt: 2 };

/** The file the node writes of a session, naming its own process. */
function nodeWrites(one: Presence): void {
	mkdirSync(folder, { recursive: true });
	writeFileSync(
		join(folder, presenceFileName(one.session)),
		JSON.stringify({ ...one, owner: NODE, worksOn: "as the node wrote it" }),
	);
}

/** What the folder holds, its staging folder among it; nothing where there is none. */
function inFolder(): string[] {
	return existsSync(folder) ? readdirSync(folder).sort() : [];
}

describe("a worker's presences in a folder of its own", () => {
	it("writes each presence it publishes and says it to the node too", () => {
		const { presences, said } = presented();

		presences.publish(presence());
		presences.settle();

		expect(said).toEqual([presence()]);
		expect(inFolder()).toContain(presenceFileName("sess-1"));
		expect(presences.of("sess-1")?.addresses).toEqual(["W0RK3R"]);
	});

	it("removes the file of a presence it forgets", () => {
		const { presences } = presented(() => false);
		presences.publish(presence());
		presences.settle();

		presences.forget("sess-1");

		expect(inFolder()).not.toContain(presenceFileName("sess-1"));
		expect(presences.of("sess-1")).toBeUndefined();
	});

	it("lets go of a file nobody can read once it is old", () => {
		const { presences } = presented(() => false);
		mkdirSync(folder, { recursive: true });
		const garbled = join(folder, presenceFileName("sess-9"));
		writeFileSync(garbled, "{ not a presence");
		utimesSync(garbled, new Date(1000), new Date(1000));

		presences.expire(Date.now());

		expect(inFolder()).not.toContain(presenceFileName("sess-9"));
	});
});

describe("a worker's presences in a folder the node keeps", () => {
	it("says a presence to the node and writes nothing in the folder", () => {
		const { presences, said } = presented(() => true);

		presences.publish(presence());
		presences.settle();

		expect(said).toEqual([presence()]);
		expect(inFolder(), "neither a file nor a staging folder").toEqual([]);
	});

	it("answers its own presence as it published it, whatever the folder holds", () => {
		const { presences } = presented(() => true);

		presences.publish({ ...presence(), worksOn: "first" });
		nodeWrites(presence());
		presences.publish({ ...presence(), worksOn: "second" });

		expect(presences.of("sess-1")?.worksOn).toBe("second");
	});

	it("reads another session's presence from the node's file", () => {
		const { presences } = presented(() => true);
		nodeWrites(presence("sess-2"));

		expect(presences.of("sess-2")?.worksOn).toBe("as the node wrote it");
	});

	it("lists its own beside the folder's until the node has written it, then once", async () => {
		const { presences } = presented(() => true);
		nodeWrites(presence("sess-2"));
		presences.publish(presence());

		expect(presences.all().map((one) => one.session)).toEqual([
			"sess-2",
			"sess-1",
		]);
		expect((await presences.listed()).map((one) => one.session)).toEqual([
			"sess-2",
			"sess-1",
		]);

		nodeWrites(presence());
		const listed = await presences.listed();

		expect(listed.map((one) => one.session).sort()).toEqual([
			"sess-1",
			"sess-2",
		]);
	});

	// The round on #2883: a peer finds itself in the listing and says its
	// presence again when the owner there is not its own process, so the
	// node's writing of it listed would have it say one at every look.
	it("lists its own as it published it, not as the node wrote it", async () => {
		const { presences } = presented(() => true);
		presences.publish({ ...presence(), owner: OWN });
		nodeWrites(presence());
		nodeWrites(presence("sess-2"));

		const own = (listed: Presence[]) =>
			listed.find((one) => one.session === "sess-1");

		expect(own(presences.all())).toEqual({ ...presence(), owner: OWN });
		expect(own(await presences.listed())).toEqual({
			...presence(),
			owner: OWN,
		});
		expect(presences.of("sess-2")?.owner, "another's is the node's").toEqual(
			NODE,
		);
	});

	it("lists the folder's presences as they are while it holds none of its own", () => {
		const { presences } = presented(() => true);
		nodeWrites(presence("sess-2"));

		expect(presences.all().map((one) => one.session)).toEqual(["sess-2"]);
	});

	it("leaves the node's file standing when it forgets a presence", () => {
		const { presences } = presented(() => true);
		presences.publish(presence());
		nodeWrites(presence());

		presences.forget("sess-1");

		expect(inFolder()).toEqual([presenceFileName("sess-1")]);
	});

	// The round on #2883: a session carried on from an earlier one forgets
	// that one so nobody signs with its addresses, and with the node's
	// file still standing it read its own predecessor as another peer.
	it("reads a presence it forgot as gone, though the node's file still stands", async () => {
		const { presences } = presented(() => true);
		nodeWrites(presence("sess-0"));
		nodeWrites(presence("sess-2"));

		presences.forget("sess-0");

		expect(presences.of("sess-0")).toBeUndefined();
		expect(presences.all().map((one) => one.session)).toEqual(["sess-2"]);
		expect((await presences.listed()).map((one) => one.session)).toEqual([
			"sess-2",
		]);
	});

	it("reads as gone one it held and forgot, whichever of the two the node wrote last", () => {
		const { presences } = presented(() => true);
		nodeWrites(presence());
		presences.publish({ ...presence(), at: "2026-11-24T06:05:00.000Z" });

		presences.forget("sess-1");
		expect(presences.of("sess-1"), "the node's older file").toBeUndefined();

		nodeWrites({ ...presence(), at: "2026-11-24T06:05:00.000Z" });
		expect(presences.of("sess-1"), "the last it said").toBeUndefined();
	});

	it("reads a forgotten session again once it is said later, here or elsewhere", () => {
		const { presences } = presented(() => true);
		nodeWrites(presence("sess-0"));
		presences.forget("sess-0");

		nodeWrites({ ...presence("sess-0"), at: "2026-11-24T07:00:00.000Z" });
		expect(presences.of("sess-0")?.at, "said later elsewhere").toBe(
			"2026-11-24T07:00:00.000Z",
		);

		nodeWrites(presence());
		presences.forget("sess-1");
		presences.publish({ ...presence(), worksOn: "again" });
		expect(presences.all().map((one) => one.worksOn)).toContain("again");
	});

	it("reads one the node removed and wrote again as there, whenever it was said", () => {
		const { presences } = presented(() => true);
		nodeWrites(presence("sess-0"));
		presences.forget("sess-0");
		rmSync(join(folder, presenceFileName("sess-0")));
		expect(presences.all()).toEqual([]);

		nodeWrites(presence("sess-0"));

		expect(presences.of("sess-0")?.session).toBe("sess-0");
	});

	it("leaves an old file nobody can read for the node to sweep", () => {
		const { presences } = presented(() => true);
		mkdirSync(folder, { recursive: true });
		const garbled = join(folder, presenceFileName("sess-9"));
		writeFileSync(garbled, "{ not a presence");
		utimesSync(garbled, new Date(1000), new Date(1000));

		presences.expire(Date.now());

		expect(inFolder()).toEqual([presenceFileName("sess-9")]);
	});

	it("writes the folder again once it is the session's own", () => {
		let nodes = true;
		const { presences, said } = presented(() => nodes);
		presences.publish({ ...presence(), worksOn: "held" });

		nodes = false;
		presences.publish({ ...presence(), worksOn: "written" });
		presences.settle();

		expect(said.map((one) => one.worksOn)).toEqual(["held", "written"]);
		expect(inFolder()).toContain(presenceFileName("sess-1"));
		expect(presences.of("sess-1")?.worksOn).toBe("written");
	});
});

describe("the presence a session's log keeps", () => {
	const kept = (data: unknown) => ({
		type: "custom",
		customType: PRESENCE_KEPT,
		data,
	});

	it("is the newest one kept, read as a presence", () => {
		const entries = [
			kept({ presence: saying({ groups: ["#old"] }) }),
			{ type: "message" },
			kept({ presence: saying({ groups: ["#harness"] }) }),
			{ type: "custom", customType: "mesh-leases-kept", data: {} },
		];

		expect(presenceKeptIn(entries, "sess-1")?.groups).toEqual(["#harness"]);
	});

	it("is none where the log keeps none", () => {
		expect(presenceKeptIn([{ type: "message" }], "sess-1")).toBeUndefined();
	});

	it("is none where the newest names another session, an older one of its own or not", () => {
		const entries = [
			kept({ presence: presence() }),
			kept({ presence: saying({ session: "sess-2" }) }),
		];

		expect(presenceKeptIn(entries, "sess-1")).toBeUndefined();
	});

	it.each([
		["no data", undefined],
		["words", "nonsense"],
		["no presence", {}],
		["a presence with no session", { presence: { groups: [] } }],
	])("is none where the newest holds %s", (_what, data) => {
		const entries = [kept({ presence: presence() }), kept(data)];

		expect(presenceKeptIn(entries, "sess-1")).toBeUndefined();
	});
});

describe("a session starting again where the node keeps the folder", () => {
	const before = saying({
		groups: ["#harness"],
		at: "2026-11-24T05:00:00.000Z",
	});

	it("takes up from what its log kept where the folder holds no file of it", () => {
		const { presences } = presented(() => true);
		const starting = heldBefore(presences, "sess-1", before);

		expect(starting.of("sess-1")).toEqual(before);
		expect(starting.all(), "said to nobody, so listed nowhere").toEqual([]);
		expect(starting.of("sess-2"), "its own alone").toBeUndefined();
	});

	it("takes up from the node's file where that still stands", () => {
		const { presences } = presented(() => true);
		nodeWrites(saying({ groups: ["#standing"] }));
		const starting = heldBefore(presences, "sess-1", before);

		expect(starting.of("sess-1")?.groups).toEqual(["#standing"]);
	});

	it("reads what it says from then on, not what its log kept", () => {
		const { presences, said } = presented(() => true);
		const starting = heldBefore(presences, "sess-1", before);

		starting.publish(saying({ groups: [] }));

		expect(starting.of("sess-1")?.groups).toEqual([]);
		expect(said.map((one) => one.groups)).toEqual([[]]);
		starting.forget("sess-1");
		expect(starting.of("sess-1"), "nor once it lets that go").toBeUndefined();
	});

	it("keeps what its log kept while it says another session's presence", () => {
		const { presences } = presented(() => true);
		const starting = heldBefore(presences, "sess-1", before);

		starting.publish(saying({ session: "sess-2" }));
		starting.forget("sess-2");

		expect(starting.of("sess-1")).toEqual(before);
	});

	it("reads its own as gone once it lets it go unsaid", () => {
		const { presences } = presented(() => true);
		const starting = heldBefore(presences, "sess-1", before);

		starting.forget("sess-1");

		expect(starting.of("sess-1")).toBeUndefined();
	});

	it("is the presences themselves where its log kept nothing", () => {
		const { presences } = presented(() => true);

		expect(heldBefore(presences, "sess-1", undefined)).toBe(presences);
	});
});
