/**
 * Standing Widget Extension
 *
 * Pins a session's standing above its input: what last landed, what it
 * does now and what it waits on, each with the time it was said. Joel
 * asked a session "where are we at?" for the twentieth time in a
 * fortnight on 1 December, at its window; a standing kept as the last
 * thing a turn printed was scrolled away by the next mesh note or short
 * turn, three times for that one cause. A row in the dock above the
 * input is where nothing scrolls it.
 *
 * The session sets it with the `standing` tool, each call saying only
 * the lines that changed. Each change is kept as an entry on the session,
 * so a park, a rejoin or a reload, each of which starts the session
 * again, shows the latest again. A session that never set it shows
 * nothing.
 */

import type {
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { type Docked, dock } from "../../lib/ui/dock.ts";
import { asText, drawInto, renderToolCall } from "../../lib/ui/tool-call.ts";
import { firstText } from "../../lib/ui/tool-result.ts";
import {
	STANDING_ENTRY,
	type Standing,
	type StandingSaid,
	saysAnything,
	standingAfter,
	standingOf,
} from "./standing.ts";
import { stripRows } from "./strip.ts";
import { STANDING_TOOL } from "./tool-words.ts";

/** The dock's key for the strip. */
const KEY = "standing";

export default function standingWidget(pi: ExtensionAPI) {
	let standing: Standing = {};
	let docked: Docked | undefined;

	/** Show the standing as it now is, or take the strip down when it says nothing. */
	const show = (ctx: ExtensionContext) => {
		if (!saysAnything(standing)) {
			docked?.close();
			docked = undefined;
			return;
		}
		if (docked && !docked.gone) {
			docked.refresh();
			return;
		}
		docked = dock(
			ctx,
			KEY,
			{ render: (width) => stripRows(standing, width, ctx.ui.theme) },
			{
				name: "standing",
				onGone: () => {
					docked = undefined;
				},
			},
		);
	};

	pi.on("session_start", async (_event, ctx) => {
		standing = standingOf(ctx.sessionManager.getBranch()) ?? {};
		docked = undefined;
		show(ctx);
	});

	pi.registerTool({
		name: "standing",
		label: "Standing",
		...STANDING_TOOL,
		async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
			standing = standingAfter(standing, saidIn(params), Date.now());
			pi.appendEntry<Standing>(STANDING_ENTRY, standing);
			show(ctx);
			return {
				content: [{ type: "text", text: answerFor(standing) }],
				details: { standing },
			};
		},
		renderCall(args, theme, context) {
			return renderToolCall(
				{ tool: "standing", subject: subjectOf(args) },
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

/** What a call says of each line, from its arguments. */
function saidIn(params: StandingSaid): StandingSaid {
	return {
		...(params.landed === undefined ? {} : { landed: params.landed }),
		...(params.now === undefined ? {} : { now: params.now }),
		...(params.waitingOn === undefined ? {} : { waitingOn: params.waitingOn }),
	};
}

/** The tool's answer: the strip as it now reads, or that it is down. */
function answerFor(standing: Standing): string {
	if (!saysAnything(standing)) {
		return "The standing says nothing now, so no strip shows.";
	}
	const said = [
		standing.landed && `Landed: ${standing.landed.text}`,
		standing.now && `Now: ${standing.now.text}`,
		standing.waitingOn && `Waiting on: ${standing.waitingOn.text}`,
	].filter((line): line is string => typeof line === "string");
	return `The strip above the input now reads:\n${said.join("\n")}`;
}

/** The call's row: the newest line it says, as the person reads it. */
function subjectOf(args: unknown): string | undefined {
	if (typeof args !== "object" || args === null) return undefined;
	for (const part of ["now", "landed", "waitingOn"]) {
		const words: unknown = Reflect.get(args, part);
		if (typeof words === "string" && words.trim() !== "") return words;
	}
	return undefined;
}
