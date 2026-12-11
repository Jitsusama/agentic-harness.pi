/**
 * The little of a log's entry that a page of a session's history
 * shows: a list of what is kept, so nothing an entry gains later is
 * carried by chance.
 */

import { describe, expect, it } from "vitest";
import { leanEntry } from "../../../../lib/internal/logs/record-lean.ts";

const AT = { timestamp: "2026-12-11T20:04:00.000Z" };

describe("an entry said lean", () => {
	it("keeps what a person typed whole, as a string or as parts, and no image", () => {
		expect(
			leanEntry({
				type: "message",
				id: "e1",
				parentId: null,
				...AT,
				message: { role: "user", content: "x".repeat(3000), timestamp: 1 },
			}),
		).toEqual({
			type: "message",
			id: "e1",
			parentId: null,
			message: { role: "user", content: "x".repeat(3000) },
		});
		expect(
			leanEntry({
				type: "message",
				id: "e2",
				parentId: "e1",
				message: {
					role: "user",
					content: [
						{ type: "text", text: "Look at this" },
						{ type: "image", data: "AAAA", mimeType: "image/png" },
					],
				},
			}),
		).toEqual({
			type: "message",
			id: "e2",
			parentId: "e1",
			message: {
				role: "user",
				content: [{ type: "text", text: "Look at this" }],
			},
		});
	});

	it("keeps what a model wrote whole, a call's name and the start of each of its words, and no thinking", () => {
		expect(
			leanEntry({
				type: "message",
				id: "e3",
				parentId: "e2",
				...AT,
				message: {
					role: "assistant",
					model: "a-model",
					usage: { input: 9 },
					stopReason: "toolUse",
					responseId: "r",
					content: [
						{ type: "thinking", thinking: "hm", thinkingSignature: "s" },
						{ type: "text", text: "y".repeat(2000), textSignature: "t" },
						{
							type: "toolCall",
							id: "call-1",
							name: "bash",
							arguments: {
								command: "z".repeat(1500),
								timeout: 30,
								env: { A: "b" },
							},
						},
					],
				},
			}),
		).toEqual({
			type: "message",
			id: "e3",
			parentId: "e2",
			message: {
				role: "assistant",
				content: [
					{ type: "text", text: "y".repeat(2000) },
					{
						type: "toolCall",
						id: "call-1",
						name: "bash",
						arguments: { command: "z".repeat(1024) },
					},
				],
				stopReason: "toolUse",
			},
		});
	});

	it("keeps of a tool's answer its name and whether it failed, and its start only where it did", () => {
		const answer = (isError: boolean) => ({
			type: "message",
			id: "e4",
			parentId: "e3",
			message: {
				role: "toolResult",
				toolCallId: "call-1",
				toolName: "bash",
				isError,
				details: { exitCode: 1 },
				content: [
					{ type: "text", text: "a".repeat(1000) },
					{ type: "image", data: "AAAA", mimeType: "image/png" },
					{ type: "text", text: "b".repeat(1000) },
				],
			},
		});

		expect(leanEntry(answer(false))).toEqual({
			type: "message",
			id: "e4",
			parentId: "e3",
			message: {
				role: "toolResult",
				toolCallId: "call-1",
				toolName: "bash",
				isError: false,
			},
		});
		expect(leanEntry(answer(true))).toEqual({
			type: "message",
			id: "e4",
			parentId: "e3",
			message: {
				role: "toolResult",
				toolCallId: "call-1",
				toolName: "bash",
				isError: true,
				content: [{ type: "text", text: "a".repeat(1000) + "b".repeat(24) }],
			},
		});
	});

	it("cuts on a whole character, never through one", () => {
		const said = leanEntry({
			type: "custom_message",
			id: "e5",
			parentId: "e4",
			customType: "a-note",
			display: true,
			details: { more: 1 },
			content: `${"x".repeat(1023)}é and more`,
		});

		expect(said).toEqual({
			type: "custom_message",
			id: "e5",
			parentId: "e4",
			display: true,
			content: "x".repeat(1023),
		});
	});

	it("keeps of a note its start and whether it is shown, from parts too", () => {
		expect(
			leanEntry({
				type: "custom_message",
				id: "e6",
				parentId: "e5",
				customType: "a-note",
				display: false,
				content: [
					{ type: "text", text: "One. " },
					{ type: "image", data: "AAAA", mimeType: "image/png" },
					{ type: "text", text: "Two." },
				],
			}),
		).toEqual({
			type: "custom_message",
			id: "e6",
			parentId: "e5",
			display: false,
			content: "One. Two.",
		});
	});

	it("keeps of a compaction how much it summarised, and never the summary", () => {
		expect(
			leanEntry({
				type: "compaction",
				id: "e7",
				parentId: "e6",
				summary: "s".repeat(9000),
				firstKeptEntryId: "e3",
				tokensBefore: 181_000,
				details: {},
			}),
		).toEqual({
			type: "compaction",
			id: "e7",
			parentId: "e6",
			tokensBefore: 181_000,
		});
	});

	it("keeps of a rollover's record the log it rolled from, and of any other record its kind alone", () => {
		expect(
			leanEntry({
				type: "custom",
				id: "e8",
				parentId: "e7",
				customType: "session-rollover",
				data: { parentSession: "/logs/before.jsonl", at: 7, why: "long" },
			}),
		).toEqual({
			type: "custom",
			id: "e8",
			parentId: "e7",
			customType: "session-rollover",
			data: { parentSession: "/logs/before.jsonl" },
		});
		expect(
			leanEntry({
				type: "custom",
				id: "e9",
				parentId: "e8",
				customType: "a-ledger",
				data: { secret: "kept out" },
			}),
		).toEqual({ type: "custom", id: "e9", parentId: "e8" });
	});

	it("keeps of a kind it does not know its id, its parent and its kind alone", () => {
		expect(
			leanEntry({
				type: "a-new-kind",
				id: "e10",
				parentId: "e9",
				payload: { large: "x".repeat(500) },
			}),
		).toEqual({ type: "a-new-kind", id: "e10", parentId: "e9" });
		expect(
			leanEntry({
				type: "message",
				id: "e11",
				message: { role: "a-new-role", command: "ls", output: "o" },
			}),
		).toEqual({
			type: "message",
			id: "e11",
			message: { role: "a-new-role" },
		});
	});

	it("keeps what pairs a call with its answer, and why a turn ended", () => {
		expect(
			leanEntry({
				type: "message",
				id: "e9",
				parentId: "e8",
				message: {
					role: "assistant",
					content: [
						{ type: "toolCall", id: "call-1", name: "bash", arguments: {} },
					],
					stopReason: "error",
					errorMessage: "y".repeat(3000),
					usage: { input: 1 },
				},
			}),
		).toEqual({
			type: "message",
			id: "e9",
			parentId: "e8",
			message: {
				role: "assistant",
				content: [
					{ type: "toolCall", id: "call-1", name: "bash", arguments: {} },
				],
				stopReason: "error",
				errorMessage: "y".repeat(1024),
			},
		});
		expect(
			leanEntry({
				type: "message",
				id: "e10",
				parentId: "e9",
				message: {
					role: "toolResult",
					toolCallId: "call-1",
					toolName: "bash",
					isError: false,
					content: [{ type: "text", text: "done" }],
				},
			}),
		).toEqual({
			type: "message",
			id: "e10",
			parentId: "e9",
			message: {
				role: "toolResult",
				toolCallId: "call-1",
				toolName: "bash",
				isError: false,
			},
		});
	});

	it("keeps of a command a person ran its start and how it ended, and never what it printed", () => {
		expect(
			leanEntry({
				type: "message",
				id: "e11",
				parentId: "e10",
				message: {
					role: "bashExecution",
					command: `ls ${"z".repeat(3000)}`,
					output: "a long listing",
					exitCode: 1,
				},
			}),
		).toEqual({
			type: "message",
			id: "e11",
			parentId: "e10",
			message: {
				role: "bashExecution",
				command: `ls ${"z".repeat(1021)}`,
				exitCode: 1,
			},
		});
	});

	it("cuts ahead of a character of four bytes, never through one", () => {
		const said = leanEntry({
			type: "custom_message",
			id: "e12",
			parentId: "e11",
			content: `${"x".repeat(1021)}\u{1F600} and more`,
		});

		expect(said.content).toBe("x".repeat(1021));
	});
});
