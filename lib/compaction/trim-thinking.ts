/**
 * Leaving ended turns' thinking out of a request to Anthropic's messages
 * API.
 *
 * Every past assistant message carries its thinking blocks, each with a
 * signature: an encrypted copy of the full reasoning that barely
 * compresses. On 2 December K205V7 measured them at 42 to 54 percent of
 * a request's string bytes on the desktop, about three quarters of what a
 * call sends once coded, while Joel's uplink was full. Anthropic allows
 * leaving out the thinking of turns that have ended, outside a tool-use
 * turn, so long as no dropped block sits between two kept ones; within
 * the turn in progress every block must go back unchanged. A turn ends
 * at a run of user messages holding words or images and no tool result,
 * which the API reads as one message, so every assistant message before
 * the last such run has ended, and its thinking goes. Words that arrive
 * beside a tool's result, as a peer's delivery can, leave the turn under
 * way, whose thinking the API requires as the model wrote it.
 * Dropping it the same way on every request keeps the cached prefix
 * stable but for the turn that has just ended, written again once.
 */

/** What a trim took out of a request. */
export interface Trimmed {
	/** The request without the ended turns' thinking. */
	readonly payload: Record<string, unknown>;
	/** How many thinking blocks it left out. */
	readonly blocks: number;
}

/** The block types that carry thinking. */
const THINKING = new Set(["thinking", "redacted_thinking"]);

/**
 * Stands in for an ended assistant message that held only thinking, which
 * the API refuses empty.
 */
const NOTHING_SAID = { type: "text", text: "(no text)" };

/**
 * `payload` with every ended turn's thinking left out, or nothing when it
 * isn't a messages request or holds no ended thinking.
 */
export function trimEndedThinking(payload: unknown): Trimmed | undefined {
	if (!isObject(payload) || !Array.isArray(payload.messages)) return undefined;
	const messages: unknown[] = payload.messages;
	const turnStart = lastTurnStart(messages, messages.length);
	if (turnStart <= 0) return undefined;
	let blocks = 0;
	const kept = messages.map((message, at) => {
		if (at >= turnStart || !isAssistant(message)) return message;
		const content = message.content;
		if (!Array.isArray(content)) return message;
		const said = content.filter((block) => !isThinking(block));
		const dropped = content.length - said.length;
		if (dropped === 0) return message;
		blocks += dropped;
		return { ...message, content: said.length > 0 ? said : [NOTHING_SAID] };
	});
	if (blocks === 0) return undefined;
	markTurnBefore(kept, turnStart, payload);
	return { payload: { ...payload, messages: kept }, blocks };
}

/**
 * Put a cache breakpoint at the end of the run that opened the turn
 * before the one under way, where the first request of that turn wrote
 * the cache, already trimmed as it is now. Anthropic looks for a cached
 * prefix only at a breakpoint and 20 blocks before it, and a long turn
 * of tool calls holds far more, so without it the turn just ended is
 * never found and the whole conversation is written again. It copies
 * the breakpoint pi put on the last message, whose lifetime the API
 * holds every earlier one to; skipped when there is none, or when the
 * request already holds the four breakpoints the API allows.
 */
function markTurnBefore(
	messages: unknown[],
	turnStart: number,
	payload: Record<string, unknown>,
): void {
	if (breakpointsIn(payload) >= MAX_BREAKPOINTS) return;
	const marker = lastMarker(messages);
	if (marker === undefined) return;
	const before = lastTurnStart(messages, turnStart);
	if (before < 0) return;
	let end = before;
	while (end + 1 < turnStart && !isAssistant(messages[end + 1])) end += 1;
	for (let at = end; at >= before; at -= 1) {
		const message = messages[at];
		if (!isObject(message) || !Array.isArray(message.content)) continue;
		const content: unknown[] = message.content;
		const last = content.at(-1);
		if (!(isObject(last) && MARKABLE.has(String(last.type)))) continue;
		messages[at] = {
			...message,
			content: [...content.slice(0, -1), { ...last, cache_control: marker }],
		};
		return;
	}
}

/** The breakpoint on the messages' last block that carries one. */
function lastMarker(messages: readonly unknown[]): unknown {
	for (let at = messages.length - 1; at >= 0; at -= 1) {
		const message = messages[at];
		if (!isObject(message) || !Array.isArray(message.content)) continue;
		const content: unknown[] = message.content;
		for (let block = content.length - 1; block >= 0; block -= 1) {
			const found = content[block];
			if (isObject(found) && found.cache_control !== undefined) {
				return found.cache_control;
			}
		}
	}
	return undefined;
}

/** The most cache breakpoints one request may carry. */
const MAX_BREAKPOINTS = 4;

/** The kinds of block a breakpoint may sit on here. */
const MARKABLE = new Set(["text", "image", "tool_result"]);

/** How many cache breakpoints `value` already carries, anywhere in it. */
function breakpointsIn(value: unknown): number {
	if (Array.isArray(value)) {
		return value.reduce<number>((sum, item) => sum + breakpointsIn(item), 0);
	}
	if (!isObject(value)) return 0;
	return Object.entries(value).reduce<number>(
		(sum, [key, item]) =>
			sum + (key === "cache_control" ? 1 : breakpointsIn(item)),
		0,
	);
}

/**
 * Where the last run that starts a turn begins, before `end`, or -1: a
 * run of messages between two of the model's, holding words or images
 * and no tool's result anywhere in it. The run takes in the system
 * messages pi-ai puts among them, which the API reads as part of it.
 */
function lastTurnStart(messages: readonly unknown[], end: number): number {
	while (end > 0) {
		let start = end - 1;
		while (start >= 0 && isAssistant(messages[start])) start -= 1;
		if (start < 0) return -1;
		const last = start;
		while (start > 0 && !isAssistant(messages[start - 1])) start -= 1;
		const types = messages
			.slice(start, last + 1)
			.flatMap((message) => blockTypes(message));
		if (
			!types.includes("tool_result") &&
			types.some((type) => type === "text" || type === "image")
		) {
			return start;
		}
		end = start;
	}
	return -1;
}

/** The kinds of block a message holds, words given as a string among them. */
function blockTypes(message: unknown): unknown[] {
	if (!isObject(message)) return [];
	const content = message.content;
	if (typeof content === "string") return ["text"];
	if (!Array.isArray(content)) return [];
	return content.map((block) => (isObject(block) ? block.type : undefined));
}

/** Whether `message` is the model's. */
function isAssistant(
	message: unknown,
): message is Record<string, unknown> & { content: unknown } {
	return isObject(message) && message.role === "assistant";
}

/** Whether `block` is a thinking block of either kind. */
function isThinking(block: unknown): boolean {
	return isObject(block) && typeof block.type === "string"
		? THINKING.has(block.type)
		: false;
}

/** Whether `value` is a plain object. */
function isObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
