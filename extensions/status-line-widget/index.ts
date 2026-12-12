/**
 * Status Line Widget Extension
 *
 * pi's one line along the bottom, in the language of the machine's prompt
 * (`layout.ts` says what it holds and how it gives way). This file gathers
 * the facts and paints the pieces.
 *
 * Context and money read as one field, because they are one fact: cost
 * per turn is 97 percent explained by the context resident when the turn
 * runs. `spend-workflow` owns the figures and publishes them; this line
 * lays them out and decides what to drop. The brain does not paint and
 * the widget does not price.
 *
 * Git's state comes from the machine's engine when `where.json` names one,
 * asked when something may have changed it: the session starting, a tool
 * finishing, a shell command, the agent settling, pi seeing the branch
 * move. Otherwise the branch is pi's own, with no marks.
 */

import type {
	ExtensionAPI,
	ExtensionContext,
	ThemeColor,
} from "@earendil-works/pi-coding-agent";
import { truncateToWidth } from "@earendil-works/pi-tui";
import { contextUsageOf } from "../../lib/internal/session/context-usage.ts";
import {
	type SaidFooter,
	sayFooter,
} from "../../lib/internal/session/footer.ts";
import { onTurnEnd } from "../../lib/internal/session/turn-end.ts";
import {
	type ContextGauge,
	contextGauge,
	marginalText,
	sessionText,
} from "../../lib/internal/spend/cost-meter/index.ts";
import {
	getPanelHeightGlyph,
	getPanelHeightMode,
} from "../../lib/ui/panel/panel-height.ts";
import { Engine, type GitState } from "./git.ts";
import { type Facts, layout, type Piece, type Role, width } from "./layout.ts";
import { type Paced, paced, parts, remembering } from "./parts.ts";
import { told } from "./place.ts";
import { type UsageReader, usageReader } from "./usage.ts";
import { engineNamed, readWhere } from "./where.ts";

/**
 * The theme's colour for each role. pi names no strong colour of its own,
 * so the strong word takes a tool's title, which a theme draws as the
 * brightest text.
 */
const COLOUR: Record<Exclude<Role, "thinking" | "painted">, ThemeColor> = {
	text: "text",
	muted: "dim",
	strong: "toolTitle",
	alert: "error",
	warning: "warning",
};

/** Each thinking level's colour, which only its mark wears. */
const THINKING: Record<string, ThemeColor> = {
	minimal: "thinkingMinimal",
	low: "thinkingLow",
	medium: "thinkingMedium",
	high: "thinkingHigh",
	xhigh: "thinkingXhigh",
	max: "thinkingMax",
};

/** The meter's band names, as the theme's colours. */
const BAND: Record<ContextGauge["token"], Role> = {
	dim: "muted",
	warning: "warning",
	error: "alert",
};

function gaugePieces(gauge: ContextGauge): Piece[] {
	return [
		{ role: BAND[gauge.token], text: gauge.glyph },
		{ role: "muted", text: ` ${gauge.text}` },
	];
}

/** The latest figures spend-workflow published. */
interface CostReading {
	session: number;
	marginal: number | null;
}

function toReading(data: unknown): CostReading | null {
	if (typeof data !== "object" || data === null) return null;
	const record = data as Record<string, unknown>;
	const session = record.session;
	const marginal = record.marginal;
	if (typeof session !== "number") return null;
	return {
		session,
		marginal: typeof marginal === "number" ? marginal : null,
	};
}

export default function statusLine(pi: ExtensionAPI) {
	// Held rather than computed: this widget must not learn to price.
	let reading: CostReading = { session: 0, marginal: null };
	// The live surface, so a new reading can ask for a repaint. Without
	// this the figures update and nothing shows them until some other
	// event happens to redraw the line.
	let surface: { requestRender: () => void } | null = null;

	const where = readWhere();
	const answers = new Map<string, GitState | false>();
	// The engine is named again at each question, since a switch can name a
	// new one while this pi keeps running.
	const engine = where.engine
		? new Engine(engineNamed(where.engine), (dir, state) => {
				answers.set(dir, state);
				surface?.requestRender();
			})
		: null;
	const ask = (ctx: ExtensionContext) => engine?.ask(ctx.cwd);

	// Telling a folder looks at the disk, so it's kept until pi moves.
	let toldFor: string | null = null;
	let place = told("/", [], "");

	pi.events.on("cost:reading", (data: unknown) => {
		const next = toReading(data);
		if (!next) return;
		reading = next;
		surface?.requestRender();
	});

	// The context's usage, held between the events that change it, since
	// reading it in every frame cost a long session half a core.
	let usage: UsageReader<
		ReturnType<ExtensionContext["getContextUsage"]>
	> | null = null;
	const changed = async () => usage?.stale();
	pi.on("message_end", changed);
	onTurnEnd(pi, changed);
	pi.on("agent_end", changed);
	pi.on("tool_result", changed);
	pi.on("session_compact", changed);
	pi.on("session_tree", changed);
	pi.on("model_select", changed);

	pi.on("tool_result", async (_event, ctx) => ask(ctx));
	pi.on("user_bash", async (_event, ctx) => ask(ctx));
	pi.on("agent_end", async (_event, ctx) => ask(ctx));
	// Once pi shuts the session down, every context it handed out throws,
	// while the screen may draw this footer until the next session sets
	// its own: so it draws its last line from then on, reading nothing.
	let shut = false;
	// A frame asked for once a change the usage put off falls due.
	let due: ReturnType<typeof setTimeout> | null = null;
	const drawWhenDue = (afterMs: number) => {
		if (due !== null) clearTimeout(due);
		due = setTimeout(() => {
			due = null;
			if (!shut) surface?.requestRender();
		}, afterMs);
		due.unref?.();
	};
	// The line's parts, said on the bus as they change (parts.ts).
	let footer: Paced<SaidFooter> | null = null;
	pi.on("session_shutdown", async () => {
		shut = true;
		surface = null;
		footer?.stop();
		footer = null;
		if (due !== null) clearTimeout(due);
		due = null;
		engine?.stop();
	});

	pi.on("session_start", async (_event, ctx) => {
		shut = false;
		ask(ctx);
		usage = usageReader(() => contextUsageOf(ctx), Date.now, drawWhenDue);
		const reader = usage;
		const session = ctx.sessionManager.getSessionId();
		footer?.stop();
		const scrub = remembering();
		footer = paced(
			(said: SaidFooter) => sayFooter(pi.events, session, said),
			Date.now,
			(afterMs, run) => {
				const timer = setTimeout(run, afterMs);
				timer.unref?.();
				return () => clearTimeout(timer);
			},
		);
		ctx.ui.setFooter((tui, theme, footerData) => {
			surface = tui;
			const unsub = footerData.onBranchChange(() => {
				if (shut) return;
				ask(ctx);
				tui.requestRender();
			});

			// The line as last fitted, since a frame of pi's working animation
			// most often draws the same one, and fitting it measures every
			// grapheme.
			let fitted = { line: "", columns: -1, out: [""] };
			// Named so a linter can't take it for a focused test's `fit`.
			const fitToWidth = (line: string, columns: number): string[] => {
				if (fitted.line !== line || fitted.columns !== columns) {
					fitted = { line, columns, out: [truncateToWidth(line, columns)] };
				}
				return fitted.out;
			};

			const paint = (pieces: readonly Piece[], level: string) =>
				pieces
					.map((piece) => {
						if (piece.role === "painted") return piece.text;
						if (piece.role === "thinking") {
							return theme.fg(THINKING[level] ?? "dim", piece.text);
						}
						return theme.fg(COLOUR[piece.role], piece.text);
					})
					.join("");

			return {
				dispose: unsub,
				invalidate() {},
				render(columns: number): string[] {
					if (shut) return fitToWidth(fitted.line, columns);
					const cwd = ctx.cwd;
					if (toldFor !== cwd) {
						toldFor = cwd;
						place = told(cwd, where.roots, process.env.HOME ?? "");
					}
					const now = reader.get();
					const tokens = now?.tokens ?? 0;
					const window = now?.contextWindow ?? 0;
					const thinking = pi.getThinkingLevel();
					const answer = answers.get(cwd);
					const mode = getPanelHeightMode();

					const facts: Facts = {
						place,
						git: answer || null,
						branch: answer === false ? null : footerData.getGitBranch(),
						model: ctx.model?.id || "no-model",
						thinking,
						statuses: [...footerData.getExtensionStatuses().values()].filter(
							(text) => text.length > 0,
						),
						panel:
							mode === "normal" ? null : theme.fg("dim", getPanelHeightGlyph()),
						context: gaugePieces(contextGauge(tokens, window)),
						contextShare: gaugePieces(contextGauge(tokens, window, true)),
						rate: marginalText(reading.marginal),
						total: sessionText(reading.session),
						marks: where.marks,
					};

					// Said for a window that frames this session to draw; pi
					// draws the line too, and says so.
					footer?.offer({ drawn: true, ...parts(facts, scrub) });
					const { left, right } = layout(facts, columns);
					const leftText = paint(left, thinking);
					if (right.length === 0) return fitToWidth(leftText, columns);
					const room = columns - width(left) - width(right);
					const line =
						leftText + " ".repeat(Math.max(2, room)) + paint(right, thinking);
					return fitToWidth(line, columns);
				},
			};
		});
	});
}
