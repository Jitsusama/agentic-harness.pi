import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { get, list } from "../../../lib/internal/people/registry.ts";
import {
	clearHandleTypes,
	type HandleType,
	registerBuiltinHandleTypes,
	registerHandleType,
	unregisterHandleType,
} from "../../../lib/people/index.ts";

beforeEach(() => clearHandleTypes());
afterEach(() => clearHandleTypes());

describe("registration", () => {
	const fake: HandleType = { type: "fake", parse: () => undefined };

	it("registers and retrieves a handle type", () => {
		registerHandleType(fake);
		expect(get("fake")).toBe(fake);
	});

	it("unregisters a handle type", () => {
		registerHandleType(fake);
		unregisterHandleType("fake");
		expect(get("fake")).toBeUndefined();
	});

	it("registerBuiltinHandleTypes seeds slack, github, email", () => {
		registerBuiltinHandleTypes();
		expect(list().map((t) => t.type)).toEqual(["slack", "github", "email"]);
	});
});

describe("slack handle type", () => {
	beforeEach(() => registerBuiltinHandleTypes());

	it("parses bare handles to lowercase", () => {
		expect(get("slack")?.parse("Dana.Okafor")).toBe("dana.okafor");
	});

	it("strips a leading @", () => {
		expect(get("slack")?.parse("@dana.okafor")).toBe("dana.okafor");
	});

	it("preserves stable user IDs as-is", () => {
		expect(get("slack")?.parse("U0HARBOUR01")).toBe("U0HARBOUR01");
	});

	it("rejects empty input", () => {
		expect(get("slack")?.parse("@")).toBeUndefined();
		expect(get("slack")?.parse("")).toBeUndefined();
	});

	it("matchAll finds @handles and U-ids in prose", () => {
		const text = "Ines (@ines.roux) asked Dana (U0HARBOUR01) about @timo.ek.";
		expect(get("slack")?.matchAll?.(text)).toEqual([
			"U0HARBOUR01",
			"ines.roux",
			"timo.ek",
		]);
	});
});

describe("github handle type", () => {
	beforeEach(() => registerBuiltinHandleTypes());

	it("parses bare handles preserving case", () => {
		expect(get("github")?.parse("DanaOk")).toBe("DanaOk");
	});

	it("strips a leading @", () => {
		expect(get("github")?.parse("@DanaOk")).toBe("DanaOk");
	});

	it("rejects handles longer than the GitHub limit", () => {
		const longHandle = "a".repeat(40);
		expect(get("github")?.parse(longHandle)).toBeUndefined();
	});

	it("matchAll captures handles from github URLs", () => {
		const text =
			"see https://github.com/DanaOk and https://github.com/quay/world";
		// The URL with two path segments points at a repo,
		// not a user; matchAll only captures bare user URLs.
		// (Disambiguation by trailing path: a slash with
		// another segment means repo.)
		const matches = get("github")?.matchAll?.(text) ?? [];
		expect(matches).toContain("DanaOk");
	});

	it("builds a github profile URL", () => {
		expect(get("github")?.url?.("DanaOk")).toBe("https://github.com/DanaOk");
	});
});

describe("email handle type", () => {
	beforeEach(() => registerBuiltinHandleTypes());

	it("parses and lowercases an email", () => {
		expect(get("email")?.parse("Dana@Harbour.test")).toBe("dana@harbour.test");
	});

	it("rejects strings without a domain", () => {
		expect(get("email")?.parse("dana")).toBeUndefined();
		expect(get("email")?.parse("dana@")).toBeUndefined();
		expect(get("email")?.parse("@harbour.test")).toBeUndefined();
	});

	it("matchAll finds emails in prose", () => {
		const text = "Reach Dana at Dana.Okafor@harbour.test or ines@harbour.test.";
		expect(get("email")?.matchAll?.(text)).toEqual([
			"dana.okafor@harbour.test",
			"ines@harbour.test",
		]);
	});

	it("builds a mailto URL", () => {
		expect(get("email")?.url?.("dana@harbour.test")).toBe(
			"mailto:dana@harbour.test",
		);
	});
});
