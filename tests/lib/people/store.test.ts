import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	clearHandleTypes,
	registerBuiltinHandleTypes,
} from "../../../lib/people/index.ts";
import {
	createPeopleStore,
	type PeopleStore,
} from "../../../lib/people/store.ts";

let dir: string;
let store: PeopleStore;

beforeEach(() => {
	clearHandleTypes();
	registerBuiltinHandleTypes();
	dir = mkdtempSync(join(tmpdir(), "people-store-"));
	store = createPeopleStore({ dir });
});

afterEach(() => {
	clearHandleTypes();
	rmSync(dir, { recursive: true, force: true });
});

describe("addIdentity", () => {
	it("creates a new identity with an explicit id", () => {
		const identity = store.addIdentity({
			id: "dana-okafor",
			names: ["Dana Okafor"],
			handles: ["slack:dana.okafor", "github:Jitsusama"],
		});
		expect(identity.id).toBe("dana-okafor");
		expect(identity.handles).toEqual([
			{ type: "slack", value: "dana.okafor" },
			{ type: "github", value: "Jitsusama" },
		]);
		expect(store.getIdentity("dana-okafor")).toEqual(identity);
	});

	it("derives an id from the first name when none is given", () => {
		const identity = store.addIdentity({ names: ["Dana Okafor"] });
		expect(identity.id).toBe("dana-okafor");
	});

	it("throws when no id can be derived and none is provided", () => {
		expect(() => store.addIdentity({})).toThrow(/needs either/);
	});

	it("rejects a duplicate derived id", () => {
		store.addIdentity({ names: ["Dana Okafor"] });
		expect(() => store.addIdentity({ names: ["Dana Okafor"] })).toThrow(
			/already exists/,
		);
	});

	it("allows overwrite when an explicit id is provided", () => {
		store.addIdentity({ id: "dana", names: ["Old Name"] });
		const updated = store.addIdentity({
			id: "dana",
			names: ["Dana Okafor"],
		});
		expect(updated.names).toEqual(["Dana Okafor"]);
	});

	it("rejects an unparseable handle", () => {
		expect(() =>
			store.addIdentity({
				id: "x",
				names: ["X"],
				handles: ["slack:"],
			}),
		).toThrow(/Cannot parse handle/);
	});

	it("rejects a handle whose type is not registered", () => {
		expect(() =>
			store.addIdentity({
				id: "x",
				names: ["X"],
				handles: ["graphite:something"],
			}),
		).toThrow(/Cannot parse handle/);
	});

	it("writes an actual markdown file to disk", () => {
		store.addIdentity({
			id: "dana-okafor",
			names: ["Dana Okafor"],
			handles: ["slack:dana.okafor"],
		});
		const file = readFileSync(join(dir, "dana-okafor.md"), "utf8");
		expect(file).toContain("id: dana-okafor");
		expect(file).toContain("slack:dana.okafor");
		expect(file).toContain("# Dana Okafor");
	});
});

describe("addHandle / addName / removeHandle / removeName", () => {
	beforeEach(() => {
		store.addIdentity({
			id: "dana-okafor",
			names: ["Dana Okafor"],
			handles: ["slack:dana.okafor"],
		});
	});

	it("addHandle adds a new handle and persists", () => {
		const identity = store.addHandle("dana-okafor", "github:Jitsusama");
		expect(identity.handles).toContainEqual({
			type: "github",
			value: "Jitsusama",
		});
		const reloaded = createPeopleStore({ dir });
		expect(reloaded.getIdentity("dana-okafor")?.handles).toContainEqual({
			type: "github",
			value: "Jitsusama",
		});
	});

	it("addHandle is idempotent on a duplicate", () => {
		const identity = store.addHandle("dana-okafor", "slack:dana.okafor");
		const handles = identity.handles.filter((h) => h.type === "slack");
		expect(handles).toHaveLength(1);
	});

	it("addName adds a nickname", () => {
		const identity = store.addName("dana-okafor", "Dana");
		expect(identity.names).toEqual(["Dana Okafor", "Dana"]);
	});

	it("removeHandle drops the handle", () => {
		store.addHandle("dana-okafor", "github:Jitsusama");
		const identity = store.removeHandle("dana-okafor", "github:Jitsusama");
		expect(identity.handles).not.toContainEqual({
			type: "github",
			value: "Jitsusama",
		});
	});

	it("removeName drops the nickname but keeps canonical", () => {
		store.addName("dana-okafor", "Dana");
		const identity = store.removeName("dana-okafor", "Dana");
		expect(identity.names).toEqual(["Dana Okafor"]);
	});
});

describe("metadata", () => {
	beforeEach(() => {
		store.addIdentity({
			id: "dana-okafor",
			names: ["Dana Okafor"],
		});
	});

	it("setMetadata and getMetadata round-trip", () => {
		store.setMetadata("dana-okafor", "quest-workflow", {
			lastSeenAs: "originator",
			touched: "2026-06-03",
		});
		expect(store.getMetadata("dana-okafor", "quest-workflow")).toEqual({
			lastSeenAs: "originator",
			touched: "2026-06-03",
		});
	});

	it("metadata is namespaced per extension", () => {
		store.setMetadata("dana-okafor", "quest-workflow", { a: 1 });
		store.setMetadata("dana-okafor", "mastery", { manager: "Mark" });
		expect(store.getMetadata("dana-okafor", "quest-workflow")).toEqual({
			a: 1,
		});
		expect(store.getMetadata("dana-okafor", "mastery")).toEqual({
			manager: "Mark",
		});
	});

	it("metadata persists across store instances", () => {
		store.setMetadata("dana-okafor", "quest-workflow", { a: 1 });
		const reloaded = createPeopleStore({ dir });
		expect(reloaded.getMetadata("dana-okafor", "quest-workflow")).toEqual({
			a: 1,
		});
	});

	it("getMetadata returns undefined for an absent namespace", () => {
		expect(store.getMetadata("dana-okafor", "no-such")).toBeUndefined();
	});

	it("getMetadata returns undefined for an absent identity", () => {
		expect(store.getMetadata("ghost", "anything")).toBeUndefined();
	});

	it("setMetadata throws for an absent identity", () => {
		expect(() => store.setMetadata("ghost", "ns", {})).toThrow(/No identity/);
	});
});

describe("lookup", () => {
	beforeEach(() => {
		store.addIdentity({
			id: "dana-okafor",
			names: ["Dana Okafor", "Dana"],
			handles: ["slack:dana.okafor", "github:Jitsusama"],
		});
		store.addIdentity({
			id: "xiao-li",
			names: ["Xiao Li"],
			handles: ["slack:xiao.li"],
		});
	});

	it("getIdentity returns by exact id", () => {
		expect(store.getIdentity("dana-okafor")?.names[0]).toBe("Dana Okafor");
	});

	it("findIdentity returns the highest-scoring identity", () => {
		expect(store.findIdentity("Dana")?.id).toBe("dana-okafor");
		expect(store.findIdentity("xiao")?.id).toBe("xiao-li");
	});

	it("findIdentity matches handle values", () => {
		expect(store.findIdentity("@dana.okafor")?.id).toBe("dana-okafor");
		expect(store.findIdentity("Jitsusama")?.id).toBe("dana-okafor");
	});

	it("findIdentity returns undefined when nothing matches", () => {
		expect(store.findIdentity("nobody")).toBeUndefined();
	});

	it("findIdentities returns all matches in score order", () => {
		store.addIdentity({
			id: "dana-other",
			names: ["Dana Other"],
		});
		const matches = store.findIdentities("Dana");
		expect(matches.map((i) => i.id)).toEqual(["dana-okafor", "dana-other"]);
	});

	it("listIdentities returns every identity", () => {
		const all = store.listIdentities();
		expect(all.map((i) => i.id).sort()).toEqual(["dana-okafor", "xiao-li"]);
	});
});

describe("deleteIdentity", () => {
	it("removes the identity from disk and memory", () => {
		store.addIdentity({ id: "dana", names: ["Dana"] });
		store.deleteIdentity("dana");
		expect(store.getIdentity("dana")).toBeUndefined();
		const reloaded = createPeopleStore({ dir });
		expect(reloaded.getIdentity("dana")).toBeUndefined();
	});

	it("is idempotent on a missing id", () => {
		expect(() => store.deleteIdentity("ghost")).not.toThrow();
	});

	it("refuses delete for ids that fail filename validation", () => {
		expect(() => store.deleteIdentity("../oops")).toThrow(/Invalid/);
		expect(() => store.deleteIdentity("UPPERCASE")).toThrow(/Invalid/);
	});
});

describe("round-trip preserves prose between known metadata blocks", () => {
	it("keeps prose around namespace JSON blocks across a metadata write", async () => {
		const writeFileSync = (await import("node:fs")).writeFileSync;
		writeFileSync(
			join(dir, "jane.md"),
			[
				"---",
				"id: jane",
				"names:",
				"  - Jane Doe",
				"handles: []",
				"---",
				"",
				"# Jane Doe",
				"",
				"Jane is on the privacy engineering team.",
				"",
				"## mastery",
				"",
				"Lead reviewer: Mark.",
				"",
				"```json",
				'{ "team": "Privacy Engineering" }',
				"```",
				"",
				"Notes after the block.",
				"",
			].join("\n"),
		);
		store.reload();
		store.setMetadata("jane", "mastery", { team: "Security Engineering" });
		const text = readFileSync(join(dir, "jane.md"), "utf8");
		expect(text).toContain("Jane is on the privacy engineering team.");
		expect(text).toContain("Notes after the block.");
		expect(text).toContain('"team": "Security Engineering"');
		expect(text).not.toContain('"team": "Privacy Engineering"');
	});
});

describe("reload", () => {
	it("picks up a file written outside the store after a prior load", async () => {
		const writeFileSync = (await import("node:fs")).writeFileSync;
		// Force the store to load (and cache) the initial
		// state. Without a prior load, the next read would
		// see the new file anyway and `reload` would be a
		// no-op.
		store.addIdentity({ id: "seed", names: ["Seed"] });
		store.listIdentities();

		writeFileSync(
			join(dir, "manual.md"),
			[
				"---",
				"id: manual",
				"names:",
				"  - Manual Entry",
				"handles: []",
				"---",
				"",
				"# Manual Entry",
				"",
			].join("\n"),
		);
		// Cache is stale; new file is invisible.
		expect(store.getIdentity("manual")).toBeUndefined();
		store.reload();
		expect(store.getIdentity("manual")?.names).toEqual(["Manual Entry"]);
	});
});
