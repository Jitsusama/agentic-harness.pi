/**
 * What a log's line holds of the person's words and the model's, and
 * the lines of them that say something, held to the cases the portal's
 * own reader of the same logs is held to.
 */

import { describe, expect, it } from "vitest";
import {
	LINE_LONGEST,
	mayHoldWords,
	said,
	written,
} from "../../../../lib/internal/logs/wrote.ts";

describe("what a log's line holds of their words", () => {
	it("reads what was typed as pi writes it", () => {
		const typed =
			'{"type":"message","id":"a1b2c3d4","parentId":"prev1234",' +
			'"timestamp":"2024-12-03T14:00:01.000Z","message":{"role":"user",' +
			'"content":"Hello","timestamp":1733234401000}}';
		expect(written(typed)).toEqual({
			entry: "a1b2c3d4",
			who: "person",
			text: "Hello",
		});
	});

	it("reads what the model said, its text parts joined a line each", () => {
		const saidLine = JSON.stringify({
			type: "message",
			id: "b2c3d4e5",
			message: {
				role: "assistant",
				content: [
					{ type: "thinking", thinking: "The token is sk-THOUGHT" },
					{ type: "text", text: "I ran it." },
					{
						type: "toolCall",
						id: "c1",
						name: "bash",
						arguments: { command: "echo sk-CALLED" },
					},
					{ type: "text", text: "It printed nothing." },
				],
			},
		});
		expect(written(saidLine)).toEqual({
			entry: "b2c3d4e5",
			who: "model",
			text: "I ran it.\nIt printed nothing.",
		});
	});

	it("reads the text beside a picture and never the picture", () => {
		const pictured = JSON.stringify({
			type: "message",
			id: "e2",
			message: {
				role: "user",
				content: [
					{ type: "text", text: "And look at this" },
					{ type: "image", data: "c2stUElDVFVSRUQ=", mimeType: "image/png" },
				],
			},
		});
		expect(written(pictured)?.text).toBe("And look at this");
	});

	it.each([
		[
			"what a tool printed",
			{
				type: "message",
				id: "e4",
				message: {
					role: "toolResult",
					content: [{ type: "text", text: "sk-PRINTED" }],
					// Past the look at a line's bytes, as a tool's details
					// that hold a message are.
					details: { role: "user" },
				},
			},
		],
		[
			"what a tool was called with",
			{
				type: "message",
				id: "e4",
				message: {
					role: "toolCall",
					content: [{ type: "text", text: "sk-CALLED" }],
					details: { role: "assistant" },
				},
			},
		],
		[
			"what the harness said in his place",
			{
				type: "message",
				id: "e5",
				message: {
					role: "user",
					content: "[Automated message, no human input: carry on]",
				},
			},
		],
		[
			"what the harness said in his place after a space",
			{
				type: "message",
				id: "e5",
				message: {
					role: "user",
					content: "\n [Automated message, no human input: carry on.] go",
				},
			},
		],
		[
			"what the harness said in his place before it had a header",
			{
				type: "message",
				id: "e5",
				message: {
					role: "user",
					content:
						"The context was compacted to keep this session affordable. Carry on.",
				},
			},
		],
		[
			"what the machine steered a session with",
			{
				type: "message",
				id: "e5",
				message: {
					role: "user",
					content: "[Said by this machine's node] a change moved",
				},
			},
		],
		[
			"what a peer agent asked from outside the window",
			{
				type: "message",
				id: "e5",
				message: {
					role: "user",
					content: "[PEER1 is asking from outside this window] run sk-PEER",
				},
			},
		],
		[
			"a peer's frame",
			{
				type: "custom_message",
				id: "e6",
				customType: "mesh",
				content: "sk-MESH",
				details: { role: "user" },
			},
		],
		[
			"a compaction's summary",
			{
				type: "compaction",
				id: "e7",
				summary: "sk-SUMMED",
				details: { role: "user" },
			},
		],
		[
			"an entry with no id",
			{ type: "message", message: { role: "user", content: "sk-UNNAMED" } },
		],
		[
			"an entry whose id is no plain one",
			{
				type: "message",
				id: "../e8",
				message: { role: "user", content: "sk-PATHED" },
			},
		],
		[
			"content that is no text",
			{ type: "message", id: "e8", message: { role: "user", content: 7 } },
		],
		[
			"an entry pi calls no message",
			{
				type: "custom",
				id: "e9",
				message: { role: "user", content: "sk-OTHER" },
			},
		],
	])("reads nothing of %s", (_what, entry) => {
		const line = JSON.stringify(entry);
		// Each is past the look at a line's bytes, so what is held here
		// is the reading of the entry itself.
		expect(mayHoldWords(Buffer.from(line)), "its bytes pass").toBe(true);
		expect(written(line)).toBeUndefined();
	});

	it("reads as the person's what they asked from outside the window", () => {
		const line = JSON.stringify({
			type: "message",
			id: "e12",
			message: {
				role: "user",
				content: "[The person is asking from outside this window] run the gate",
			},
		});
		expect(written(line)?.who).toBe("person");
	});

	it("reads the line typed where pi put a skill's text in its place", () => {
		const line = JSON.stringify({
			type: "message",
			id: "e13",
			message: {
				role: "user",
				content:
					'<skill name="review-guide" location="/skills/review-guide/SKILL.md">\n# Review\n\nRead the gate.\n</skill>\n\nthe change above',
			},
		});
		expect(written(line)).toEqual({
			entry: "e13",
			who: "person",
			text: "/skill:review-guide the change above",
		});
	});

	it("reads nothing of a line that is no JSON", () => {
		expect(written('{"role":"user" and then nothing')).toBeUndefined();
	});

	it("tells what was typed from the model opening with the same words", () => {
		const line = JSON.stringify({
			type: "message",
			id: "e10",
			message: {
				role: "assistant",
				content: [
					{ type: "text", text: "[Automated message] is how a run opens." },
				],
			},
		});
		expect(written(line)?.who).toBe("model");
	});

	it("reads as the person's a line they began with the header's first words", () => {
		const line = JSON.stringify({
			type: "message",
			id: "e11",
			message: {
				role: "user",
				content: "[Automated message] is what the header opens with",
			},
		});
		expect(written(line)?.who).toBe("person");
	});

	it("knows by its bytes a line that may hold their words", () => {
		expect(
			mayHoldWords(Buffer.from('{"message":{"role":"user"}}')),
			"what was typed",
		).toBe(true);
		expect(
			mayHoldWords(Buffer.from('{"message":{"role":"assistant"}}')),
			"what the model said",
		).toBe(true);
		expect(
			mayHoldWords(Buffer.from('{"message":{"role":"toolResult"}}')),
			"what a tool printed",
		).toBe(false);
	});
});

describe("the lines of a text that say something", () => {
	it("gives each as one printable line, a rule, a fence or a blank none", () => {
		const long = "word ".repeat(120);
		const text = `## Done\n\n\`\`\`\n---\n  It\tworks \u001b[31mnow  \n${long}\n`;
		const lines = said(text);
		expect(lines.slice(0, 2)).toEqual(["## Done", "It works [31mnow"]);
		expect(lines.length).toBe(3);
		const cut = lines[2] ?? "";
		expect(cut.startsWith("word word"), "it opens as the line did").toBe(true);
		expect(cut.endsWith("\u2026"), "it ends in an ellipsis").toBe(true);
		expect(Array.from(cut).length).toBeLessThanOrEqual(LINE_LONGEST);
	});

	it("holds a line with no space to its room too", () => {
		const [line] = said("x".repeat(900));
		expect(Array.from(line ?? "").length).toBe(LINE_LONGEST);
		expect(line?.endsWith("\u2026"), "it ends in an ellipsis").toBe(true);
	});

	it("never ends a cut line on a small word", () => {
		const text = `${"word ".repeat(78)}of the thing that runs past it all`;
		const [line] = said(text);
		expect(line?.endsWith("word\u2026"), `it ends ${line?.slice(-12)}`).toBe(
			true,
		);
	});

	it("draws a separator of lines as a space and drops what draws nothing", () => {
		expect(said("one\u2028two\u2029three\u200b four\u202e")).toEqual([
			"one two three four",
		]);
	});

	it("keeps a line of digits or of another script's letters", () => {
		expect(said("42\n\u00e9t\u00e9\n***\n\u65e5\u672c")).toEqual([
			"42",
			"\u00e9t\u00e9",
			"\u65e5\u672c",
		]);
	});

	it("counts a carriage return before a line's end as its end", () => {
		expect(said("one\r\ntwo\r\n")).toEqual(["one", "two"]);
	});
});
