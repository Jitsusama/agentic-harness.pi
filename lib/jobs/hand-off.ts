/**
 * Handing a long tool call to the background.
 *
 * A tool call holds the session until it returns, and pi steers the
 * person's and the mesh's messages in only between calls. The session
 * logs show what that costs: on 11 November 270 codemode scripts and 67
 * review rounds held their turns past a minute, the longest for hours,
 * while bash, which already moved on after a minute, held none. A short
 * timeout is no answer, since it kills real work. So a call still
 * running after a while is not killed but moved: its lifetime passes
 * from the call to a job, the call returns saying so, and the job says
 * how the work ended once it has.
 *
 * The work is the tool's own, run under a signal this module owns. Until
 * the hand-off that signal follows the call's, so Escape stops the work
 * as it always has; after it, it follows the job's, so `/jobs`, the
 * jobs tool and the session ending do. Where a job host takes the call,
 * it is also the call signal of every command the work starts
 * (`withCallSignal`), since a provider built once reads that rather
 * than an argument. Durable aborts a review call's signal as that call
 * ends (host/engine/hosted-conversation.ts), which for a handed-off
 * call is at the minute; under it, a World cut a round began before
 * then died with SIGTERM about a minute in, four times on 24 November.
 * A command aborted now names its signal's reason, so a stop from
 * anywhere else reads apart. With no host, or nested, the call never
 * moves, and the work runs under the call's signal as it stands.
 *
 * A line the person types during the run moves the call a moment later
 * rather than at the minute (steer.ts), since pi reads the line only
 * once every call of the turn has ended.
 *
 * A moved call's end reaches the session as a message, never as the
 * call's answer, so neither the secret-scrub extension nor a host's tool
 * round sees it. It is scrubbed here as they would have scrubbed the
 * answer, read by the call's input, before anything says or keeps it.
 */

import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
	AgentToolResult,
	AgentToolUpdateCallback,
	EventBus,
} from "@earendil-works/pi-coding-agent";
import { withCallSignal } from "../core/exec/index.ts";
import { sessionEnv } from "../core/session/index.ts";
import { scrubSavedOutput } from "../internal/secrets/saved-output.ts";
import {
	scrubToolPartial,
	scrubToolResult,
} from "../internal/secrets/secrets.ts";
import { count, verb } from "../ui/count.ts";
import { firstText } from "../ui/tool-result.ts";
import { findJobHost, type JobCarry } from "./host.ts";
import { onSteered, steerWaiting } from "./steer.ts";

/** How long a call may hold the session before it is handed off. */
export const HAND_OFF_MS = 60 * 1000;

/**
 * How long a call runs on once the person has typed a line: long enough
 * that a quick call still answers for itself, short enough that the line
 * is read at once.
 */
const STEERED_MS = 2 * 1000;

/**
 * Whether a run in pi's `mode` ends once its prompts are done, as print
 * (`pi -p`) and JSON runs exit then. Work handed off there would be
 * stopped as the run ended, its result never heard, so it is not handed
 * off at all.
 */
export function endsWithItsPrompts(mode: string | undefined): boolean {
	return mode === "print" || mode === "json";
}

/**
 * Whether the call numbered `toolCallId`, in a run of pi's `mode`, runs
 * where nothing would hear it once handed off: under a script's call,
 * which pi numbers beneath it, or in a run that ends with its prompts.
 */
export function runsNested(
	toolCallId: string,
	mode: string | undefined,
): boolean {
	return toolCallId.includes("/") || endsWithItsPrompts(mode);
}

/**
 * Whether a call sent with `background: true` would be handed to a job
 * rather than run in place: it runs where a handed-off result is heard
 * and a job host answers on `bus`.
 */
export function couldHandOff(
	toolCallId: string,
	mode: string | undefined,
	bus: Pick<EventBus, "emit">,
): boolean {
	return !runsNested(toolCallId, mode) && findJobHost(bus) !== undefined;
}

/** Lines of output the hand-off shows, so the model can see where it was. */
const HAND_OFF_LINES = 20;

/** Lines of output the finished job says before pointing at the rest. */
export const FINISHED_LINES = 40;

const MS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;

/** One tool call that may be handed off. */
export interface HandOff<T> {
	/** The job's kind, e.g. `shell`. */
	readonly kind: string;
	/** One line naming the work, on its job and in its result. */
	readonly label: string;
	/** What the model reads it as once moved, e.g. `background command`. */
	readonly noun: string;
	/** How to stop it, said after the job's id is named. */
	readonly stopping: (jobId: string) => string;
	/** What to say when it has shown nothing yet, if not the plain words. */
	readonly quiet?: string;
	/**
	 * True when the work reports what it shows as it runs, as a command
	 * does: handed off, its job keeps the latest for the jobs tool's read.
	 * A fleet, a review round and an ask report nothing until they end,
	 * and a read of one would say it had shown nothing for as long as it
	 * ran (round 000006 on #2855, F1).
	 */
	readonly shows?: boolean;
	/** The prefix its kept output's file is named with, e.g. `pi-bash`. */
	readonly filePrefix: string;
	/** The call being run, named on its job if it is handed off. */
	readonly toolCallId?: string;
	/**
	 * The call's input, as it started, by which its end is scrubbed once
	 * moved: a command printing the environment is read as one.
	 */
	readonly input?: unknown;
	/** True to hand off at once; false or unset, after a while. */
	readonly background?: boolean;
	/** True when it must answer for itself: never handed off, even when asked. */
	readonly nested: boolean;
	readonly signal: AbortSignal | undefined;
	readonly onUpdate: AgentToolUpdateCallback<T> | undefined;
	readonly bus: EventBus;
	/** Run the work under the given signal, reporting progress as it comes. */
	readonly run: (
		signal: AbortSignal,
		onUpdate: AgentToolUpdateCallback<T>,
	) => Promise<AgentToolResult<T>>;
	readonly afterMs?: number;
	/** How long it runs on once the person types, if not `STEERED_MS`. */
	readonly steeredMs?: number;
	readonly now?: () => number;
	/** Keep a finished call's output somewhere the model can read it. */
	readonly keep?: (name: string, text: string) => string;
	/**
	 * The conversation calling, whose output files are named for it. A
	 * session's key is unique across processes, so the name needs no pid.
	 */
	readonly session: string;
	/**
	 * How a move carries the work run under `signal` to another process,
	 * when its work lives outside this one; otherwise it holds a move.
	 */
	readonly carryOf?: (signal: AbortSignal) => JobCarry | undefined;
}

/**
 * Write output to the conversation's temp directory. Read when the call
 * starts, since on a host only the call knows its conversation.
 */
export function keepInTemp(session: string, prefix: string) {
	const dir = sessionEnv(session).get("TMPDIR") || tmpdir();
	return (name: string, text: string): string => {
		const resultPath = join(dir, `${prefix}-${name}.log`);
		writeFileSync(resultPath, text);
		return resultPath;
	};
}

/** A span of time, in the words a person would use. */
export function spoken(ms: number): string {
	const seconds = Math.max(0, Math.round(ms / MS_PER_SECOND));
	if (seconds < SECONDS_PER_MINUTE) {
		return `${seconds} ${seconds === 1 ? "second" : "seconds"}`;
	}
	const minutes = Math.floor(seconds / SECONDS_PER_MINUTE);
	const rest = seconds % SECONDS_PER_MINUTE;
	const said = `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
	return rest === 0 ? said : `${said} ${rest}s`;
}

/** The last lines of some output. */
function lastLines(text: string, count: number): string {
	const lines = text.replace(/\n+$/, "").split("\n");
	return lines.slice(-count).join("\n");
}

/** The exit code a finished result reports, when it says one. */
function exitCodeOf(result: AgentToolResult<unknown>): number | undefined {
	const structured = result.structuredContent;
	if (
		typeof structured !== "object" ||
		structured === null ||
		!("exit_code" in structured)
	) {
		return undefined;
	}
	const code = structured.exit_code;
	return typeof code === "number" ? code : undefined;
}

/**
 * Run a tool call, handing it to a job if it is still running when the
 * time comes. Answers with the call's own result when it ends first.
 */
export async function runOrHandOff<T>(
	call: HandOff<T>,
): Promise<AgentToolResult<T | undefined>> {
	const host = call.nested ? undefined : findJobHost(call.bus);
	const passThrough: AgentToolUpdateCallback<T> = (partial) =>
		call.onUpdate?.(partial);
	if (!host) {
		return await call.run(
			call.signal ?? new AbortController().signal,
			passThrough,
		);
	}

	const now = call.now ?? Date.now;
	const startedAt = now();
	const owned = new AbortController();
	const followCall = () => owned.abort(call.signal?.reason);
	if (call.signal?.aborted) owned.abort(call.signal.reason);
	else call.signal?.addEventListener("abort", followCall, { once: true });

	let handedOff = false;
	let latest = "";
	let lastOutputAt = startedAt;
	const running = withCallSignal(owned.signal, () =>
		call.run(owned.signal, (partial) => {
			const text = firstText(partial);
			if (text !== latest) {
				latest = text;
				lastOutputAt = now();
			}
			// The call has returned once handed off; its row is not ours to draw.
			if (!handedOff) call.onUpdate?.(partial);
		}),
	);

	const delay = call.background === true ? 0 : (call.afterMs ?? HAND_OFF_MS);
	let timer: ReturnType<typeof setTimeout> | undefined;
	let steered = false;
	let move: () => void = () => {};
	const due = new Promise<"due">((resolve) => {
		move = () => resolve("due");
		timer = setTimeout(move, delay);
	});
	const moveSoon = () => {
		if (steered) return;
		steered = true;
		const left = delay - (now() - startedAt);
		clearTimeout(timer);
		timer = setTimeout(move, Math.min(left, call.steeredMs ?? STEERED_MS));
	};
	if (steerWaiting(call.bus)) moveSoon();
	const unhear = onSteered(call.bus, moveSoon);
	const first = await Promise.race([
		running.then(
			(result) => ({ result }),
			(error: unknown) => ({ error }),
		),
		due,
	]);
	clearTimeout(timer);
	unhear();
	if (first !== "due") {
		call.signal?.removeEventListener("abort", followCall);
		if ("error" in first) throw first.error;
		return first.result;
	}
	// Stopped in the instant the time came: it is ending, not moving.
	if (owned.signal.aborted) {
		call.signal?.removeEventListener("abort", followCall);
		return await running;
	}

	handedOff = true;
	call.signal?.removeEventListener("abort", followCall);
	const carry = call.carryOf?.(owned.signal);
	const job = host.start({
		kind: call.kind,
		label: call.label,
		...(call.toolCallId !== undefined ? { toolCallId: call.toolCallId } : {}),
		...(carry ? { carry } : {}),
		// Read as it is asked for, so what the jobs tool says is what the
		// work has shown by then, scrubbed as the hand-off's own quote is.
		...(call.shows === true
			? {
					shown: () => ({
						...shownSoFar(wholeLines(latest), call.input),
						silentForMs: now() - lastOutputAt,
						...(call.quiet !== undefined ? { quiet: call.quiet } : {}),
					}),
				}
			: {}),
	});
	if (job.signal.aborted) owned.abort(job.signal.reason);
	else {
		job.signal.addEventListener("abort", () => owned.abort(job.signal.reason), {
			once: true,
		});
	}

	const keep = call.keep ?? keepInTemp(call.session, call.filePrefix);
	// Job ids start again in every conversation, several of which a host
	// runs in one process, and the file outlives them all.
	const fileName = `${call.session}-${startedAt}-${job.id}`;
	running.then(
		(settled) => {
			const took = spoken(now() - startedAt);
			// How it ended holds no output, so it is said even when the
			// output can't be, lest a command that worked read as one to rerun.
			const code = exitCodeOf(settled);
			const status =
				code === undefined
					? `${settled.isError ? "failed" : "finished"} after ${took}`
					: `exited ${code} after ${took}`;
			let result: AgentToolResult<T>;
			try {
				result = scrubbed(settled, call.input);
			} catch (failure) {
				// A result the scrub cannot read is never said as it stands.
				job.finish({
					summary: withheldSummary(call.label, status, failure),
					...(settled.isError ? { failed: true } : {}),
				});
				return;
			}
			job.finish({
				summary: finishedSummary(
					call.label,
					status,
					saidBy(result),
					fileName,
					keep,
				),
				...(result.isError ? { failed: true } : {}),
			});
		},
		(error: unknown) => {
			// A command that throws says its output in its error's words.
			const status = `stopped after ${spoken(now() - startedAt)}`;
			let said: string;
			try {
				const words = error instanceof Error ? error.message : String(error);
				said = saidBy(
					scrubbed(
						{
							content: [{ type: "text", text: words }],
							details: undefined,
							isError: true,
						},
						call.input,
					),
				);
			} catch (failure) {
				// An error the scrub cannot read is never said as it stands.
				job.finish({
					summary: withheldSummary(call.label, status, failure),
					failed: true,
				});
				return;
			}
			job.finish({
				summary: finishedSummary(call.label, status, said, fileName, keep),
				failed: true,
			});
		},
	);

	return {
		content: [
			{
				type: "text",
				text: handOffText(call, {
					jobId: job.id,
					afterMs: steered ? now() - startedAt : delay,
					steered,
					...shownSoFar(latest, call.input),
					silentForMs: now() - lastOutputAt,
				}),
			},
		],
		details: undefined,
	};
}

/**
 * A moved call's result with its saved output and its fields scrubbed,
 * read by the call's input; the same object when it held nothing to hide.
 */
function scrubbed<T>(
	result: AgentToolResult<T>,
	input: unknown,
): AgentToolResult<T> {
	scrubSavedOutput(result, input);
	const found = scrubToolResult(result, input);
	return found === undefined ? result : { ...result, ...found };
}

/**
 * What a moved call showed before it moved, scrubbed as a stream's update
 * is, since it is one: a dump's first lines are put out of sight before
 * five arrive, and a line still being written however short. Nothing
 * replaces the answer that quotes it, so it is never said as it stands,
 * and a mark it makes that the settled scrub wouldn't stays; the job's
 * end says the output as settled. When the scrub can't read it, nothing
 * of it is quoted, and the answer says why in its own words.
 */
/**
 * What of `output` a read may say: its whole lines, short of a private
 * key whose end has yet to arrive. A stream's partial is replaced by the
 * settled answer, which is scrubbed whole; a read's answer is kept as it
 * was said, so a credential still arriving, which no shape yet matches,
 * is never in it (round 000006 on #2855, F12).
 */
function wholeLines(output: string): string {
	const end = Math.max(output.lastIndexOf("\n"), output.lastIndexOf("\r")) + 1;
	return output.slice(0, end).replace(OPEN_PRIVATE_KEY, "");
}

/** A private key's opening line with no closing line after it, to the end. */
const OPEN_PRIVATE_KEY =
	/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----(?![\s\S]*-----END [A-Z0-9 ]*PRIVATE KEY-----)[\s\S]*$/;

function shownSoFar(
	output: string,
	input: unknown,
): { output: string; withheld?: string } {
	try {
		const found = scrubToolPartial(
			{ content: [{ type: "text", text: output }] },
			input,
		);
		const part = found?.content?.[0];
		return { output: part === undefined ? output : part.text };
	} catch (failure) {
		const kind = failure instanceof Error ? failure.name : typeof failure;
		return {
			output: "",
			withheld: `What it has shown so far is withheld, since it could not be scrubbed (${kind}).`,
		};
	}
}

/**
 * A moved call's end said without its output, which could not be
 * scrubbed, naming the failure's kind so a scrub that fails every time
 * shows why; never its message, which may quote the output.
 */
export function withheldSummary(
	label: string,
	status: string,
	failure: unknown,
): string {
	const kind = failure instanceof Error ? failure.name : typeof failure;
	return `\`${label}\` ${status}. Its output was withheld, since it could not be scrubbed (${kind}).`;
}

/** What the call answers once the work has moved to a job. */
function handOffText<T>(
	call: HandOff<T>,
	handed: {
		jobId: string;
		afterMs: number;
		steered: boolean;
		output: string;
		withheld?: string;
		silentForMs: number;
	},
): string {
	const background = call.background === true;
	const moved = `it now runs as ${call.noun} ${handed.jobId}`;
	const opening = background
		? `Running as ${call.noun} ${handed.jobId}.`
		: handed.steered
			? `Moved after ${spoken(handed.afterMs)} so the person's new message can be read: ${moved}.`
			: `Still running after ${spoken(handed.afterMs)}, so ${moved}.`;
	const lines = [
		`${opening} Its result will arrive as a message of its own when it ends.`,
		"Carry on with work that does not depend on it. Until then, do not run it again, and do not run anything that needs its result or changes what it is working on.",
		call.stopping(handed.jobId),
	];
	if (call.shows === true) {
		lines.push(
			`To see what it has shown since, call the jobs tool's read with ${handed.jobId}; never read it to wait, since its result arrives by itself.`,
		);
	}
	if (handed.withheld !== undefined) {
		lines.push(handed.withheld);
	} else if (handed.output.trim() !== "") {
		lines.push(
			`Last output, ${spoken(handed.silentForMs)} ago:`,
			lastLines(handed.output, HAND_OFF_LINES),
		);
	} else if (!background) {
		lines.push(call.quiet ?? "It has shown nothing yet.");
	}
	return lines.join("\n");
}

/**
 * Everything a result says, in words. A command's answer is one block;
 * a script's is pi's header and then each thing it said, so reading only
 * the first would drop the script's own output. A job's result is text,
 * so an image is named rather than carried.
 */
function saidBy(result: AgentToolResult<unknown>): string {
	const text = result.content
		.map((block) => (block.type === "text" ? block.text : ""))
		.join("");
	const images = result.content.filter(
		(block) => block.type === "image",
	).length;
	if (images === 0) return text;
	const left = `${count(images, "image")} it showed ${verb(images, "is", "are")} left out, since a background result carries only text.`;
	return `${text.replace(/\n+$/, "")}\n${left}`;
}

/**
 * What the job says once the work has ended: its status, its last lines,
 * and where the rest is kept when there's more. A job carried to another
 * process by a move says its end there in the same words.
 */
export function finishedSummary(
	label: string,
	status: string,
	output: string,
	fileName: string,
	keep: (name: string, text: string) => string,
): string {
	const lines = [`\`${label}\` ${status}.`];
	const trimmed = output.replace(/\n+$/, "");
	if (trimmed === "") return lines[0] ?? "";
	const all = trimmed.split("\n");
	lines.push(lastLines(trimmed, FINISHED_LINES));
	// pi names its own file when it cut the output; otherwise keep it here.
	if (all.length > FINISHED_LINES && !/Full output: /.test(trimmed)) {
		lines.push(`Full output: ${keep(fileName, trimmed)}`);
	}
	return lines.join("\n");
}
