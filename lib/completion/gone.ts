/**
 * The models a provider has said are gone, remembered so a side
 * completion stops asking them.
 *
 * A registry can go on listing a model its provider has retired, and
 * the side-model walk moves past one that answers 404. Without a
 * memory it asks again before every completion: from 30 October to 9
 * December 2026 the advisor asked two retired GLM models before each
 * review on one machine, 59,032 calls, every one a 404. So a model
 * that answers as gone is passed over for this session and, through a
 * small file, for every session on the machine, until the memory runs
 * out and it is asked once more, in case it was only gone a while.
 *
 * Only an answer saying the model isn't there is remembered. A refused
 * credential is not: which key a session holds can change with its
 * budget, so another session may be let in.
 */

import { readFileSync } from "node:fs";
import { writeWhole } from "../internal/write-whole.ts";
import type { ModelRef } from "./resolve.ts";

/** What a walk says of a model it passed over as remembered gone. */
export const REMEMBERED_GONE =
	"passed over: its provider said lately it is gone";

/** How long a gone model is passed over before it is asked again. */
const DEFAULT_MEMORY_MS = 24 * 60 * 60 * 1000;

/** What a side completion asks of the memory. */
export interface GoneModels {
	/** True while `model` is remembered as gone. */
	isGone(model: ModelRef): boolean;
	/** Remember `model` as gone, with what its provider said. */
	markGone(model: ModelRef, reason: string): void;
}

/** Options for {@link rememberGoneModels}. */
export interface GoneModelsOptions {
	/** How long a model stays remembered; a day unless said. */
	readonly memoryMs?: number;
	/** The clock, for tests. */
	readonly now?: () => number;
}

/** One remembered model, as the file keeps it. */
interface Remembered {
	readonly until: number;
	readonly reason: string;
}

/**
 * True when a provider's error says the model is not there at all:
 * not found, not deployed or never existed. A refused credential, a
 * rate limit or a server fault says nothing about the model.
 */
export function isModelGone(error: string): boolean {
	return /\b404\b|not found|not deployed|does not exist|model_not_found/i.test(
		error,
	);
}

/** The key a model is remembered under. */
function keyOf(model: ModelRef): string {
	return `${model.provider}/${model.id}`;
}

/** True when `value` is a remembered entry as the file writes one. */
function isRemembered(value: unknown): value is Remembered {
	if (typeof value !== "object" || value === null) return false;
	const { until, reason } = value as Record<string, unknown>;
	return typeof until === "number" && typeof reason === "string";
}

/** What the file at `path` remembers, or nothing when it can't be read. */
function readRemembered(path: string): Map<string, Remembered> {
	const remembered = new Map<string, Remembered>();
	let parsed: unknown;
	try {
		parsed = JSON.parse(readFileSync(path, "utf8"));
	} catch {
		// No file yet, or one cut short or hand-mangled: nothing is
		// remembered, and the next model found gone writes it afresh.
		return remembered;
	}
	if (typeof parsed !== "object" || parsed === null) return remembered;
	for (const [key, value] of Object.entries(parsed)) {
		if (isRemembered(value)) remembered.set(key, value);
	}
	return remembered;
}

/**
 * The memory of gone models kept in the file at `path`, shared by every
 * session that opens it. It reads the file at each question, so a model
 * one session finds gone is passed over by the others from then on, and
 * a write keeps what the others remembered, dropping only what has run
 * out. A file that can't be written leaves the model remembered for
 * this session alone.
 */
export function rememberGoneModels(
	path: string,
	options: GoneModelsOptions = {},
): GoneModels {
	const memoryMs = options.memoryMs ?? DEFAULT_MEMORY_MS;
	const now = options.now ?? Date.now;
	const inSession = new Map<string, Remembered>();

	return {
		isGone(model) {
			const key = keyOf(model);
			const at = now();
			const held = inSession.get(key) ?? readRemembered(path).get(key);
			return held !== undefined && held.until > at;
		},
		markGone(model, reason) {
			const at = now();
			const entry = { until: at + memoryMs, reason };
			inSession.set(keyOf(model), entry);
			const kept = readRemembered(path);
			for (const [key, held] of kept) {
				if (held.until <= at) kept.delete(key);
			}
			kept.set(keyOf(model), entry);
			try {
				writeWhole(
					path,
					`${JSON.stringify(Object.fromEntries(kept), null, 2)}\n`,
				);
			} catch {
				// The session still remembers it; only the sessions after
				// this one will ask it once more.
			}
		},
	};
}
