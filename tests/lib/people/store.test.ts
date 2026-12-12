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
			id: "dana-gerber",
			names: ["Dana Gerber"],
			handles: ["slack:dana.gerber", "github:Jitsusama"],
		});
		expect(identity.id).toBe("dana-gerber");
		expect(identity.handles).toEqual([
			{ type: "slack", value: "dana.gerber" },
			{ type: "github", value: "Jitsusama" },
		]);
		expect(store.getIdentity("dana-gerber")).toEqual(identity);
	});

	it("derives an id from the first name when none is given", () => {
		const identity = store.addIdentity({ names: ["Dana Gerber"] });
		expect(identity.id).toBe("dana-gerber");
	});

	it("throws when no id can be derived and none is provided", () => {
		expect(() => store.addIdentity({})).toThrow(/needs either/);
	});

	it("rejects a duplicate derived id", () => {
		store.addIdentity({ names: ["Dana Gerber"] });
		expect(() => store.addIdentity({ names: ["Dana Gerber"] })).toThrow(
			/already exists/,
		);
	});

	it("allows overwrite when an explicit id is provided", () => {
		store.addIdentity({ id: "dana", names: ["Old Name"] });
		const updated = store.addIdentity({
			id: "dana",
			names: ["Dana Gerber"],
		});
		expect(updated.names).toEqual(["Dana Gerber"]);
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
			id: "dana-gerber",
			names: ["Dana Gerber"],
			handles: ["slack:dana.gerber"],
		});
		const file = readFileSync(join(dir, "dana-gerber.md"), "utf8");
		expect(file).toContain("id: dana-gerber");
		expect(file).toContain("slack:dana.gerber");
		expect(file).toContain("# Dana Gerber");
	});
});

describe("addHandle / addName / removeHandle / removeName", () => {
	beforeEach(() => {
		store.addIdentity({
			id: "dana-gerber",
			names: ["Dana Gerber"],
			handles: ["slack:dana.gerber"],
		});
	});

	it("addHandle adds a new handle and persists", () => {
		const identity = store.addHandle("dana-gerber", "github:Jitsusama");
		expect(identity.handles).toContainEqual({
			type: "github",
			value: "Jitsusama",
		});
		const reloaded = createPeopleStore({ dir });
		expect(reloaded.getIdentity("dana-gerber")?.handles).toContainEqual({
			type: "github",
			value: "Jitsusama",
		});
	});

	it("addHandle is idempotent on a duplicate", () => {
		const identity = store.addHandle("dana-gerber", "slack:dana.gerber");
		const handles = identity.handles.filter((h) => h.type === "slack");
		expect(handles).toHaveLength(1);
	});

	it("addName adds a nickname", () => {
		const identity = store.addName("dana-gerber", "Dana");
		expect(identity.names).toEqual(["Dana Gerber", "Dana"]);
	});

	it("removeHandle drops the handle", () => {
		store.addHandle("dana-gerber", "github:Jitsusama");
		const identity = store.removeHandle("dana-gerber", "github:Jitsusama");
		expect(identity.handles).not.toContainEqual({
			type: "github",
			value: "Jitsusama",
		});
	});

	it("removeName drops the nickname but keeps canonical", () => {
		store.addName("dana-gerber", "Dana");
		const identity = store.removeName("dana-gerber", "Dana");
		expect(identity.names).toEqual(["Dana Gerber"]);
	});
});

describe("metadata", () => {
	beforeEach(() => {
		store.addIdentity({
			id: "dana-gerber",
			names: ["Dana Gerber"],
		});
	});

	it("setMetadata and getMetadata round-trip", () => {
		store.setMetadata("dana-gerber", "quest-workflow", {
			lastSeenAs: "originator",
			touched: "2026-06-03",
		});
		expect(store.getMetadata("dana-gerber", "quest-workflow")).toEqual({
			lastSeenAs: "originator",
			touched: "2026-06-03",
		});
	});

	it("metadata is namespaced per extension", () => {
		store.setMetadata("dana-gerber", "quest-workflow", { a: 1 });
		store.setMetadata("dana-gerber", "mastery", { manager: "Mark" });
		expect(store.getMetadata("dana-gerber", "quest-workflow")).toEqual({
			a: 1,
		});
		expect(store.getMetadata("dana-gerber", "mastery")).toEqual({
			manager: "Mark",
		});
	});

	it("metadata persists across store instances", () => {
		store.setMetadata("dana-gerber", "quest-workflow", { a: 1 });
		const reloaded = createPeopleStore({ dir });
		expect(reloaded.getMetadata("dana-gerber", "quest-workflow")).toEqual({
			a: 1,
		});
	});

	it("getMetadata returns undefined for an absent namespace", () => {
		expect(store.getMetadata("dana-gerber", "no-such")).toBeUndefined();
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
			id: "dana-gerber",
			names: ["Dana Gerber", "Dana"],
			handles: ["slack:dana.gerber", "github:Jitsusama"],
		});
		store.addIdentity({
			id: "xiao-li",
			names: ["Xiao Li"],
			handles: ["slack:xiao.li"],
		});
	});

	it("getIdentity returns by exact id", () => {
		expect(store.getIdentity("dana-gerber")?.names[0]).toBe("Dana Gerber");
	});

	it("findIdentity returns the highest-scoring identity", () => {
		expect(store.findIdentity("Dana")?.id).toBe("dana-gerber");
		expect(store.findIdentity("xiao")?.id).toBe("xiao-li");
	});

	it("findIdentity matches handle values", () => {
		expect(store.findIdentity("@dana.gerber")?.id).toBe("dana-gerber");
		expect(store.findIdentity("Jitsusama")?.id).toBe("dana-gerber");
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
		expect(matches.map((i) => i.id)).toEqual(["dana-gerber", "dana-other"]);
	});

	it("listIdentities returns every identity", () => {
		const all = store.listIdentities();
		expect(all.map((i) => i.id).sort()).toEqual(["dana-gerber", "xiao-li"]);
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
