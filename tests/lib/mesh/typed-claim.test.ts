/**
 * A session's claim of a line its person typed: made only in the
 * bounds a node keeps one in, read back only whole, and said by
 * whatever its session left to say it.
 */

import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
	offerTypedClaim,
	typedClaimFor,
	typedClaimIn,
	typedClaimOf,
} from "../../../lib/mesh/typed-claim.ts";

const LINE = "review acme/world#281";
const HASH = createHash("sha256").update(LINE).digest("hex");
const AT = 1_797_000_000_000;

describe("a claim of a typed line", () => {
	it("says the line's hash, when it was typed and the changes it names", () => {
		expect(typedClaimOf(LINE, AT, ["acme/world#281"])).toEqual({
			line: HASH,
			at: AT,
			changes: ["acme/world#281"],
		});
	});

	it.each([
		["no change", []],
		["a ninth change", Array.from({ length: 9 }, (_, n) => `acme/a#${n}`)],
		["a change of no letters", ["acme/world#281", ""]],
		["a change past 512 bytes", [`${"a".repeat(510)}#12`]],
	])("is not made for %s, which a node would drop whole", (_what, changes) => {
		expect(typedClaimOf(LINE, AT, changes)).toBeUndefined();
	});

	it.each([
		["no time", 0],
		["a time that is no number", Number.NaN],
	])("is not made with %s", (_what, at) => {
		expect(typedClaimOf(LINE, at, ["acme/world#281"])).toBeUndefined();
	});

	it("takes eight changes, and one of 512 bytes", () => {
		const eight = Array.from({ length: 8 }, (_, n) => `acme/a#${n}`);
		const long = `${"a".repeat(509)}#12`;

		expect(typedClaimOf(LINE, AT, eight)?.changes).toEqual(eight);
		expect(typedClaimOf(LINE, AT, [long])?.changes).toEqual([long]);
	});
});

describe("a claim a node says back", () => {
	const whole = { line: HASH, at: AT, changes: ["acme/world#281"] };

	it("is read where it is whole", () => {
		expect(typedClaimIn({ ...whole, more: 1 })).toEqual(whole);
	});

	it.each([
		["nothing", undefined],
		["no line", { ...whole, line: undefined }],
		["a line in capitals", { ...whole, line: HASH.toUpperCase() }],
		["a time in words", { ...whole, at: "now" }],
		["a time before any", { ...whole, at: -1 }],
		["changes that are no list", { ...whole, changes: "acme/world#281" }],
		["no change", { ...whole, changes: [] }],
		["a change that is no text", { ...whole, changes: [281] }],
		[
			"a ninth change",
			{ ...whole, changes: Array.from({ length: 9 }, () => "a/b#1") },
		],
	])("is nothing where it holds %s", (_what, said) => {
		expect(typedClaimIn(said)).toBeUndefined();
	});
});

describe("the claim a session's start hands on", () => {
	it("is nothing where nothing was left to say one", () => {
		expect(typedClaimFor("typed-claim-none")).toBeUndefined();
	});

	it("is what its session says as the start is made, not as it was left", () => {
		const session = "typed-claim-says";
		let says = typedClaimOf(LINE, AT, ["acme/world#281"]);
		offerTypedClaim(() => says, session);

		expect(typedClaimFor(session)?.line).toBe(HASH);
		says = undefined;
		expect(typedClaimFor(session)).toBeUndefined();
	});

	// What says it reads a session that may have gone since it was left.
	it("is nothing where what says it throws", () => {
		const session = "typed-claim-throws";
		offerTypedClaim(() => {
			throw new Error("This extension ctx is stale.");
		}, session);

		expect(typedClaimFor(session)).toBeUndefined();
	});
});
