/**
 * Which Slack thread or channel a tool call reads, as the machine's
 * node names it, and which calls read none a watch could tell of.
 */
import { describe, expect, it } from "vitest";
import {
	readOf,
	slackReads,
} from "../../../extensions/slack-read-interceptor/reads.ts";

const THREAD = {
	unit: "slack/acme/channels/C0123ABCD/1744741123.450239",
	label: "the Slack thread 1744741123.450239 in C0123ABCD",
};
const CHANNEL = {
	unit: "slack/acme/channels/C0123ABCD",
	label: "the Slack channel C0123ABCD",
};

/** The units a call reads in the workspace `acme`. */
const read = (tool: string, input: unknown) => slackReads(tool, input, "acme");

describe("a read of a Slack thread", () => {
	it("names the thread by its channel and its parent's time", () => {
		expect(
			read("slack_read_thread", {
				channel_id: "C0123ABCD",
				message_ts: "1744741123.450239",
			}),
		).toEqual([THREAD]);
	});

	it.each(["ts", "thread_ts"])("takes the parent's time as `%s` too", (key) => {
		expect(
			read("slack_read_thread", {
				channel_id: "C0123ABCD",
				[key]: "1744741123.450239",
			}),
		).toEqual([THREAD]);
	});

	it("takes the channel as `channel` too", () => {
		expect(
			read("slack_read_thread", {
				channel: "C0123ABCD",
				message_ts: "1744741123.450239",
			}),
		).toEqual([THREAD]);
	});

	it.each(["tool_gateway_run_read_tool", "tool_gateway_run_tool"])(
		"is told when run by name through `%s`",
		(runner) => {
			expect(
				read(runner, {
					tool_name: "slack_read_thread",
					arguments: {
						channel_id: "C0123ABCD",
						message_ts: "1744741123.450239",
					},
				}),
			).toEqual([THREAD]);
		},
	);

	it.each([
		["no time", {}],
		// A number has lost the digits a thread is told by.
		["a time given as a number", { message_ts: 1744741123.450239 }],
		["a time in no shape Slack gives", { message_ts: "yesterday" }],
		["a time that would open a part with a dash", { message_ts: "-1.5" }],
	])("is none with %s", (_why, time) => {
		expect(
			read("slack_read_thread", { channel_id: "C0123ABCD", ...time }),
		).toEqual([]);
	});
});

describe("a read of a Slack channel", () => {
	it("names the channel", () => {
		expect(read("slack_read_channel", { channel_id: "C0123ABCD" })).toEqual([
			CHANNEL,
		]);
	});

	it("names a private channel", () => {
		expect(read("slack_read_channel", { channel: "G0123ABCD" })).toEqual([
			{
				unit: "slack/acme/channels/G0123ABCD",
				label: "the Slack channel G0123ABCD",
			},
		]);
	});

	it("is still one when it reads on from a time", () => {
		expect(
			read("slack_read_channel", {
				channel_id: "C0123ABCD",
				oldest: "1744741123.450239",
			}),
		).toEqual([CHANNEL]);
	});

	// A session going back through a channel's history reads it many
	// times and waits on nothing.
	it.each([
		["the next page", { cursor: "bmV4dA==" }],
		["what came before a time", { latest: "1744741123.450239" }],
	])("is none when it asks for %s", (_why, more) => {
		expect(
			read("slack_read_channel", { channel_id: "C0123ABCD", ...more }),
		).toEqual([]);
	});
});

describe("a call that reads nothing a watch tells of", () => {
	it.each([
		// The node reads no direct message for anybody.
		["a direct message's channel", { channel_id: "D0123ABCD" }],
		[
			"a person's id, read as their direct messages",
			{ channel_id: "U0123ABCD" },
		],
		["a channel by name alone", { channel_name: "general" }],
		["a name where an id belongs", { channel_id: "general" }],
		["an id that would leave its part", { channel_id: "C0123/../x" }],
		["no channel", {}],
	])("is %s", (_what, input) => {
		expect(read("slack_read_channel", input)).toEqual([]);
	});

	it("is any other tool, Slack's among them", () => {
		expect(read("slack_search_public", { query: "C0123ABCD" })).toEqual([]);
		expect(read("bash", { command: "echo C0123ABCD" })).toEqual([]);
		expect(
			read("tool_gateway_run_read_tool", {
				tool_name: "slack_search_public",
				arguments: { channel_id: "C0123ABCD" },
			}),
		).toEqual([]);
	});

	it("is an input that is no object", () => {
		expect(read("slack_read_channel", "C0123ABCD")).toEqual([]);
	});
});

describe("the workspace", () => {
	const input = { channel_id: "C0123ABCD" };

	it("is the second part of the unit", () => {
		expect(slackReads("slack_read_channel", input, "example-co")).toEqual([
			{
				unit: "slack/example-co/channels/C0123ABCD",
				label: "the Slack channel C0123ABCD",
			},
		]);
	});

	// No file on a machine tells it, and the node matches a unit byte
	// for byte: a guess would be a want nothing ever answers.
	it("left unset, makes every read none", () => {
		expect(slackReads("slack_read_channel", input, undefined)).toEqual([]);
	});

	it.each(["", "a/b", "-acme", "ac me"])(
		"makes every read none where it is no one part: `%s`",
		(workspace) => {
			expect(slackReads("slack_read_channel", input, workspace)).toEqual([]);
		},
	);
});

describe("a unit a move carried", () => {
	it("is named afresh, whatever workspace is set here", () => {
		expect(readOf(THREAD.unit)).toEqual(THREAD);
		expect(readOf(CHANNEL.unit)).toEqual(CHANNEL);
	});

	it.each([
		"changes/delta/shop/world/12",
		"slack/acme/channels/D0123ABCD",
		"slack/acme/channels/C0123ABCD/yesterday",
		"slack/acme/channels/C0123ABCD/1744741123.450239/more",
		"slack/acme/people/C0123ABCD",
	])("is none where it names no thread or channel: `%s`", (unit) => {
		expect(readOf(unit)).toBeUndefined();
	});
});
