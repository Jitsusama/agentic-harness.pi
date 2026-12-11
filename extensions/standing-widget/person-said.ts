/**
 * The `person_said` tool: how many lines the person said to sessions
 * on this machine between two times, to which and when, read from the
 * record of their own lines and answered with no word of any line.
 *
 * "Has he typed since five, and where" is asked by sessions that keep
 * a note for the person or judge whether work was seen. It was
 * answered by whoever opened the record, which holds every word they
 * said; a count is all the question needs. The tool is loaded on
 * demand, since few sessions ask, and reads this machine's record
 * alone, which is where the record's writer puts a line.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "@sinclair/typebox";
import { stateDir } from "../../lib/internal/paths.ts";
import {
	countOwnLines,
	type OwnLinesCounted,
} from "../../lib/internal/session/own-lines-count.ts";
import { ownLinesCountedText } from "../../lib/internal/session/own-lines-count-text.ts";
import { asText, drawInto, renderToolCall } from "../../lib/ui/tool-call.ts";
import { firstText } from "../../lib/ui/tool-result.ts";

/** A time as the tool takes one: a date, a time of day and an offset. */
const ISO_TIME =
	/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

/** `said` in milliseconds since the epoch, or nothing where it is no time. */
function timeOf(said: unknown): number | undefined {
	if (typeof said !== "string" || !ISO_TIME.test(said)) return undefined;
	const at = Date.parse(said);
	return Number.isNaN(at) ? undefined : at;
}

/** What is said of an argument that is no time. */
const noTime = (name: string) =>
	`\`${name}\` is no time: say it as an ISO time with its offset, such as 2026-12-11T05:21:09Z.`;

/** An answer of words alone, or of words beside the count they say. */
const answered = (text: string, counted?: OwnLinesCounted) => ({
	content: [{ type: "text" as const, text }],
	details: counted,
});

/** Give `pi` the tool. */
export function registerPersonSaid(pi: ExtensionAPI): void {
	pi.registerTool({
		name: "person_said",
		// Asked by the few sessions that account for the person's lines.
		exposure: "deferred",
		label: "Person Said",
		description:
			"Count the lines the person said to pi sessions on this machine between two times: how many, to which sessions (each by its address and quest) and when first and last, and where the record of their lines begins and ends. Read from this machine's record of their own lines; never a word of any line, and nothing of a line said at another machine. Use it to answer whether they have typed since a time, and where, rather than reading the record or asking a session that can.",
		promptSnippet:
			"Ask person_said whether the person has said a line since a time, and to which sessions: a count from this machine's record, never a line's words.",
		parameters: Type.Object({
			from: Type.String({
				description:
					"The start of the span, as an ISO time with its offset, e.g. 2026-12-11T05:21:09Z. A line said at this instant is counted.",
			}),
			to: Type.Optional(
				Type.String({
					description:
						"The end of the span, as an ISO time with its offset; a line said at this instant is counted. Left out, it is now.",
				}),
			),
		}),
		async execute(_toolCallId, params) {
			const from = timeOf(params.from);
			if (from === undefined) return answered(noTime("from"));
			const to = params.to === undefined ? Date.now() : timeOf(params.to);
			if (to === undefined) return answered(noTime("to"));
			if (to < from) {
				return answered("`to` is before `from`, so there is no span to count.");
			}
			const counted = countOwnLines(stateDir("own-lines"), from, to);
			return answered(ownLinesCountedText(counted, from, to), counted);
		},
		renderCall(args, theme, context) {
			return renderToolCall(
				{ tool: "person_said", subject: `since ${args.from}` },
				theme,
				asText(context?.lastComponent),
			);
		},
		renderResult(result, _options, theme, context) {
			return drawInto(
				context?.lastComponent,
				theme.fg("muted", firstText(result).split("\n")[0] ?? ""),
			);
		},
	});
}
