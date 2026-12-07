/**
 * The mark that keeps a quest's documents home, read from a README's
 * front matter as mycelium's node reads it (its `marks`): each row
 * here answers as the node's own reading does, or keeps more.
 */
import { describe, expect, it } from "vitest";
import {
	keepsDocumentsHome,
	readmeKeepsHome,
} from "../../../lib/internal/quest/documents/kept-home.ts";

describe("whether a front matter keeps its quest's documents home", () => {
	it.each([
		["the plain mark", "documents: home"],
		["another case", "Documents: HOME"],
		["a quoted key and word", '"documents": "home"'],
		["a word nobody defined", "documents: elsewhere"],
		["a key set in", "  documents: home"],
		["its word on the line below, set in", "documents:\n  home"],
		["a list below, set in no further", "documents:\n- home"],
		["a key set in with its sibling below", "  documents:\n  other: 1"],
		["blank lines before its word below", "documents:\n\n  home"],
		["a line end no reader splits on", "documents: home\u2028"],
		["a carriage return ending its line", "id: Q\rdocuments: home\rrank: 1"],
		["the key among others on one line", "{id: Q, documents: home}"],
		[
			"a quoted nothing, which is kept though the node reads none",
			'documents: "null"',
		],
	])("keeps them for %s", (_what, front) => {
		expect(keepsDocumentsHome(front), front).toBe(true);
	});

	it.each([
		["no mark", "id: Q\nrank: 1"],
		["nothing", "documents: null"],
		["nothing, in another case", "documents: Null"],
		["nothing, the short way", "documents: ~"],
		["a key with no word", "documents:"],
		[
			"nothing, its line ended by a carriage return",
			"documents: null\rrank: 1",
		],
		["a key with no word and a sibling below", "documents:\nrank: 1"],
		["a note at the margin before its word", "documents:\n# why\n  home"],
		["a key that only ends alike", "my_documents: home"],
		["a key that only begins alike", "documentsx: home"],
	])("keeps none for %s", (_what, front) => {
		expect(keepsDocumentsHome(front), front).toBe(false);
	});
});

describe("whether a README keeps its quest's documents home", () => {
	it("reads the mark in its front matter", () => {
		expect(
			readmeKeepsHome("---\nid: Q\ndocuments: home\n---\n# T\n"),
			"kept home",
		).toBe(true);
	});

	it("reads none in its body", () => {
		expect(
			readmeKeepsHome("---\nid: Q\n---\n# T\n\ndocuments: home\n"),
			"kept home",
		).toBe(false);
	});

	it.each([
		["a front matter that never closes", "---\nid: Q\n# T\n"],
		["a NUL byte", "---\nid: Q\n---\n# T\u0000\n"],
		["nothing at all", ""],
	])("keeps them for %s, as its node does", (_what, text) => {
		expect(readmeKeepsHome(text), "kept home").toBe(true);
	});

	it.each([
		[
			"a byte-order mark before its opening",
			"\uFEFF---\ndocuments: home\n---\n# T\n",
		],
		["blank lines before its opening", "\n \n---\ndocuments: home\n---\n# T\n"],
		[
			"an opening set in, which the package's parser reads",
			" ---\ndocuments: home\n---\n# T\n",
		],
	])("reads the mark past %s", (_what, text) => {
		expect(readmeKeepsHome(text), "kept home").toBe(true);
	});

	it("keeps none for a text with no front matter", () => {
		expect(readmeKeepsHome("# T\n\nwords\n"), "kept home").toBe(false);
	});
});
