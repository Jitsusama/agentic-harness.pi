/**
 * Panel: public entry points for the component library.
 *
 * Two interaction patterns:
 *   - prompt(): interactive decisions (single or tabbed)
 *   - view(): read-only display
 *
 * Delegates to prompt/prompt-single.ts and prompt/prompt-tabbed.ts
 * for the interactive implementations. Shared layout helpers live in
 * panel/panel-layout.ts.
 */

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Key, matchesKey, truncateToWidth } from "@earendil-works/pi-tui";
import {
	type GivenAnswer,
	sessionWants,
	WANT_AFTER_MS,
	type WantAsk,
	waitedOn,
} from "../internal/session/wants.ts";
import { holdsFocus, keysWatched, lastSeenAt } from "./dock.ts";
import { chord, frameRule, frameTitle } from "./frame.ts";
import { mountPanel, type PanelFactory } from "./mount.ts";
import { optionValue } from "./option-list.ts";
import { elsewhereVerdict, showSinglePrompt } from "./prompt/prompt-single.ts";
import { showTabbedPrompt } from "./prompt/prompt-tabbed.ts";
import { showWorkspacePrompt } from "./prompt/prompt-workspace.ts";
import {
	contentBudget,
	HSCROLL_CONTENT_WIDTH,
	handleScrollInput,
	maxContentWidth,
	renderScrollRegion,
	SCROLLBAR_GUTTER,
	type ScrollState,
} from "./scroll-region.ts";
import type {
	PromptResult,
	SinglePromptConfig,
	TabbedPromptConfig,
	TabbedResult,
	ViewConfig,
	WorkspacePromptConfig,
	WorkspaceResult,
} from "./types.ts";

/** The line a prompt with no title is waited on with. */
const UNTITLED_WANT = "Waiting for your answer";

/** How long after a sign of the person they count as at the window. */
const AT_IT_MS = 60_000;

/**
 * How long after a sign somebody may still be reading a window that
 * holds focus: the ten minutes after which a gate nobody answered is
 * taken back (lib/guardian/unanswered.ts).
 */
const READING_MS = 600_000;

/**
 * How long a panel put up now stands before it counts as a want. The
 * wait is for a glance: a panel its person answers as it opens says
 * nothing to a launcher, as it never has. So the wait stands wherever
 * somebody may be at the window: where nothing watches the window,
 * so who is at it can't be told; where a key, a click, a scroll or
 * focus arrived within the last minute; and where the window holds
 * focus and such a sign came within ten, since reading sends none.
 * Elsewhere no glance is coming, and the panel counts at once. A
 * window that reports no focus is judged by the minute alone. Words
 * said to the session are no sign, since a launcher sends them too,
 * and an absence changes nothing: a panel put up in one is judged as
 * any other. It asks only what this session's window heard, never
 * how many windows view it.
 */
function wantAfter(): number {
	if (!keysWatched()) return WANT_AFTER_MS;
	const seen = lastSeenAt();
	if (seen === undefined) return 0;
	const ago = Date.now() - seen;
	if (ago < AT_IT_MS) return WANT_AFTER_MS;
	return holdsFocus() === true && ago < READING_MS ? WANT_AFTER_MS : 0;
}

/**
 * Show a single interactive prompt. Returns the user's decision
 * or null on cancel (Escape). Left unanswered it says the session
 * wants its person (see `lib/internal/session/wants.ts`): after a
 * glance's wait where somebody may be at its window, at once where
 * its window says nobody is.
 */
export async function promptSingle(
	ctx: ExtensionContext,
	config: SinglePromptConfig,
): Promise<PromptResult | null> {
	if (!ctx.hasUI) return null;
	const kind = config.want?.kind ?? "approval";
	const said = config.want?.said ?? config.title ?? UNTITLED_WANT;
	const ask = config.want?.ask;
	const asked = config.want?.asked;
	if (!ask) {
		return waitedOn(
			kind,
			said,
			showSinglePrompt(ctx, config),
			sessionWants(),
			wantAfter(),
			undefined,
			asked,
		);
	}
	return askedElsewhereToo(ctx, config, kind, said, ask);
}

/**
 * A single prompt whose want carries its choices, so an answer given
 * from outside the window, as the launcher gives one, is taken as if
 * picked here: the prompt comes down and its record says where.
 */
async function askedElsewhereToo(
	ctx: ExtensionContext,
	config: SinglePromptConfig,
	kind: "question" | "approval",
	said: string,
	ask: WantAsk,
): Promise<PromptResult | null> {
	const away = new AbortController();
	let given: PromptResult | undefined;
	const shown = showSinglePrompt(ctx, config, {
		signal: away.signal,
		verdict: () => (given ? elsewhereVerdict(config, given) : undefined),
	});
	const result = await waitedOn(
		kind,
		said,
		shown,
		sessionWants(),
		wantAfter(),
		{
			...ask,
			take: (answer) => {
				if (given) return;
				given = resultOf(config, answer);
				if (given) away.abort();
			},
		},
		config.want?.asked,
	);
	return given ?? result;
}

/** What picking `answer` in this prompt would have answered, if it can. */
function resultOf(
	config: SinglePromptConfig,
	answer: GivenAnswer,
): PromptResult | undefined {
	if ("value" in answer) return { type: "option", value: answer.value };
	const editor = config.options?.find((one) => one.opensEditor);
	if (!editor) return undefined;
	return {
		type: "option",
		value: optionValue(editor),
		editorText: answer.other,
	};
}

/**
 * Show a tabbed interactive prompt. Returns all decisions
 * or null on cancel (Escape). Waited on as `promptSingle` is.
 */
export async function promptTabbed(
	ctx: ExtensionContext,
	config: TabbedPromptConfig,
): Promise<TabbedResult | null> {
	if (!ctx.hasUI) return null;
	return waitedOn(
		config.want?.kind ?? "approval",
		config.want?.said ?? config.title ?? UNTITLED_WANT,
		showTabbedPrompt(ctx, config),
		sessionWants(),
		wantAfter(),
		undefined,
		config.want?.asked,
	);
}

/**
 * Show a workspace prompt: stateful tabbed interaction where
 * tabs are workspaces with per-view actions and input handlers.
 * Returns the workspace result or null on cancel (Escape).
 */
export async function workspace(
	ctx: ExtensionContext,
	config: WorkspacePromptConfig,
): Promise<WorkspaceResult> {
	if (!ctx.hasUI) return null;
	return showWorkspacePrompt(ctx, config);
}

/**
 * Show read-only content. Returns when dismissed (Escape).
 */
export async function view(
	ctx: ExtensionContext,
	config: ViewConfig,
): Promise<void> {
	if (!ctx.hasUI) return;
	// Dismissed before its turn, it never mounts; dismissed while up, it
	// comes down by its own handle, not by hiding whatever is on top.
	await mountPanel(ctx, viewPanel(config), {
		cancelled: undefined,
		dismiss: config.signal,
	});
}

/**
 * Show read-only content while some work runs, and stop the work when a
 * person closes it. The panel comes down once the work settles, and the
 * work's answer is returned; closed first, the work's signal fires with
 * an AbortError, and so does the caller's own signal in the config.
 * Without a screen nothing is shown, and only the caller's signal stops
 * the work.
 */
export async function viewWhile<T>(
	ctx: ExtensionContext,
	config: ViewConfig,
	work: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
	const closed = new AbortController();
	const finished = new AbortController();
	const signal = config.signal
		? AbortSignal.any([closed.signal, config.signal])
		: closed.signal;
	const shown = ctx.hasUI
		? view(ctx, {
				...config,
				signal: config.signal
					? AbortSignal.any([finished.signal, config.signal])
					: finished.signal,
			}).then(
				() => {
					if (!finished.signal.aborted) closed.abort(panelClosed());
				},
				// A panel that could not be shown was not closed by anybody, so
				// the work carries on under its own clocks.
				() => undefined,
			)
		: Promise.resolve();
	try {
		return await work(signal);
	} finally {
		finished.abort();
		await shown;
	}
}

/** Why work shown in a panel stopped when a person closed the panel. */
function panelClosed(): DOMException {
	return new DOMException("The panel was closed.", "AbortError");
}

function viewPanel(config: ViewConfig): PanelFactory<void> {
	return (tui, theme, _kb, done) => {
		const scroll: ScrollState = { vOffset: 0, hOffset: 0 };
		let cachedContent: string[] | null = null;
		let cachedHScroll = false;
		let cachedWidth = -1;
		const hScrollEnabled = config.allowHScroll === true;

		function getContent(width: number): string[] {
			if (cachedContent && width === cachedWidth) return cachedContent;
			cachedWidth = width;
			const contentWidth = hScrollEnabled
				? HSCROLL_CONTENT_WIDTH
				: width - SCROLLBAR_GUTTER;
			cachedContent = config.content(theme, contentWidth);
			cachedHScroll =
				hScrollEnabled &&
				maxContentWidth(cachedContent) > width - SCROLLBAR_GUTTER;
			return cachedContent;
		}

		function handleInput(data: string) {
			if (matchesKey(data, Key.escape)) {
				done(undefined);
				return;
			}
			const chromeLines = 2 + (config.title ? 2 : 0) + 3;
			const budget = contentBudget(chromeLines);
			const maxH = Math.max(
				0,
				maxContentWidth(cachedContent ?? []) - (cachedWidth - SCROLLBAR_GUTTER),
			);
			const scrollResult = handleScrollInput(
				data,
				scroll,
				budget,
				cachedContent?.length ?? 0,
				cachedHScroll,
				maxH,
			);
			if (scrollResult) {
				scroll.vOffset = scrollResult.vOffset;
				scroll.hOffset = scrollResult.hOffset;
				tui.requestRender();
			}
		}

		function render(width: number): string[] {
			const lines: string[] = [];
			const add = (s: string) => lines.push(truncateToWidth(s, width));

			add(frameRule(theme, width));

			if (config.title) {
				add(` ${frameTitle(theme, config.title)}`);
				add("");
			}

			const chromeLines = 2 + (config.title ? 2 : 0) + 3;
			const budget = contentBudget(chromeLines);
			const contentLines = getContent(width);
			const {
				lines: scrolled,
				needsVScroll,
				needsHScroll,
			} = renderScrollRegion(
				contentLines,
				scroll,
				budget,
				width,
				theme,
				cachedHScroll,
			);
			for (const line of scrolled) add(line);

			// We pad to budget only when scrolling to keep height stable.
			if (needsVScroll) {
				while (lines.length < budget + (config.title ? 3 : 1)) {
					lines.push("");
				}
			}

			lines.push("");
			const hints: string[] = [chord(theme, "Esc", "close")];
			if (needsVScroll) hints.push(chord(theme, "⇧+↑↓", "scroll"));
			if (needsHScroll) hints.push(chord(theme, "⇧+←→", "pan"));
			add(` ${hints.join(theme.fg("dim", " · "))}`);

			add(frameRule(theme, width));
			return lines;
		}

		return {
			render,
			handleInput,
			invalidate() {
				cachedContent = null;
			},
		};
	};
}
