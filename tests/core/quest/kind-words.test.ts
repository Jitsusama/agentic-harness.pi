import { describe, expect, it } from "vitest";
import { kindFrom, kindWord } from "../../../lib/core/quest/kind-words.ts";

describe("the mycelium's words for a quest's kind", () => {
	it("takes hypha and ramus for the kinds a README records", () => {
		expect(kindFrom("hypha")).toBe("quest");
		expect(kindFrom("ramus")).toBe("subquest");
	});

	it("still takes the old words, so no caller breaks", () => {
		expect(kindFrom("quest")).toBe("quest");
		expect(kindFrom("subquest")).toBe("subquest");
		expect(kindFrom("sidequest")).toBe("sidequest");
	});

	it("takes a word however it is cased or spaced", () => {
		expect(kindFrom(" Ramus ")).toBe("subquest");
	});

	it("takes no word it doesn't know, nor none", () => {
		expect(kindFrom("hyphae")).toBeUndefined();
		expect(kindFrom("toString")).toBeUndefined();
		expect(kindFrom(undefined)).toBeUndefined();
	});

	it("answers in the new words, keeping sidequest", () => {
		expect(kindWord("quest")).toBe("hypha");
		expect(kindWord("subquest")).toBe("ramus");
		expect(kindWord("sidequest")).toBe("sidequest");
	});
});
