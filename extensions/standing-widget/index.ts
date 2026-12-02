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
 * nothing. A fleet's subagent is never given the tool: nobody watches
 * its screen, and its standing is its parent's to say.
 */

import type {
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { isSubagent } from "../../lib/mesh/hand.ts";
import { type Docked, dock } from "../../lib/ui/dock.ts";
import { asText, drawInto, renderToolCall } from "../../lib/ui/tool-call.ts";
import { firstText } from "../../lib/ui/tool-result.ts";
import {
	oneLine,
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

export default function standingWidget(
	pi: ExtensionAPI,
	env: NodeJS.ProcessEnv = process.env,
) {
	// Council 000072, D: a subagent's tool would cost every one of its
	// requests the tool's words for a strip nobody sees.
	if (isSubagent(env)) return;
	let standing: Standing = {};
	let docked: Docked | undefined;

	/**
	 * Show the standing as it now is, or take the strip down when it says
	 * nothing; whether a strip now shows, which a session with no terminal
	 * to draw on never has.
	 */
	const show = (ctx: ExtensionContext): boolean => {
		if (!saysAnything(standing)) {
			docked?.close();
			docked = undefined;
			return false;
		}
		if (docked && !docked.gone) {
			docked.refresh();
			return true;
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
		return !docked.gone;
	};

	/** The standing the session's branch keeps, shown. */
	const restore = (ctx: ExtensionContext) => {
		standing = standingOf(ctx.sessionManager.getBranch()) ?? {};
		show(ctx);
	};

	pi.on("session_start", async (_event, ctx) => {
		docked = undefined;
		restore(ctx);
	});
	// A move in the session's tree leaves the branch the standing was
	// kept on, so the strip shows the new branch's (council 000072, A).
	pi.on("session_tree", async (_event, ctx) => restore(ctx));

	pi.registerTool({
		name: "standing",
		label: "Standing",
		...STANDING_TOOL,
		async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
			standing = standingAfter(standing, saidIn(params), Date.now());
			pi.appendEntry<Standing>(STANDING_ENTRY, standing);
			const shown = show(ctx);
			return {
				content: [{ type: "text", text: answerFor(standing, shown) }],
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

/**
 * The tool's answer: the strip as it now reads, that it is down, or that
 * it is kept but `shown` nowhere, as in a session with no terminal.
 */
function answerFor(standing: Standing, shown: boolean): string {
	if (!saysAnything(standing)) {
		return "The standing says nothing now, so no strip shows.";
	}
	const said = [
		standing.landed && `Landed: ${standing.landed.text}`,
		standing.now && `Now: ${standing.now.text}`,
		standing.waitingOn && `Waiting on: ${standing.waitingOn.text}`,
	].filter((line): line is string => typeof line === "string");
	return shown
		? `The strip above the input now reads:\n${said.join("\n")}`
		: `The standing is kept, but this session has no terminal to show a strip on. It reads:\n${said.join("\n")}`;
}

/**
 * The call's row: the newest line it says, as the person reads it, held
 * to one row as the strip's lines are, since the transcript draws it to
 * the same terminal (council 000059, A).
 */
function subjectOf(args: unknown): string | undefined {
	if (typeof args !== "object" || args === null) return undefined;
	for (const part of ["now", "landed", "waitingOn"]) {
		const words: unknown = Reflect.get(args, part);
		if (typeof words !== "string") continue;
		const row = oneLine(words);
		if (row !== "") return row;
	}
	return undefined;
}
