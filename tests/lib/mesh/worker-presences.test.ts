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
import { presentedPresences } from "../../../lib/mesh/worker-presences.ts";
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

/** The file the node writes of a session, naming its own process. */
function nodeWrites(one: Presence): void {
	mkdirSync(folder, { recursive: true });
	writeFileSync(
		join(folder, presenceFileName(one.session)),
		JSON.stringify({ ...one, worksOn: "as the node wrote it" }),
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
		expect(
			listed.find((one) => one.session === "sess-1")?.worksOn,
			"the folder's file is the one listed",
		).toBe("as the node wrote it");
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
		expect(
			presences.of("sess-1")?.worksOn,
			"what it held is let go, so the folder's file answers",
		).toBe("as the node wrote it");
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
