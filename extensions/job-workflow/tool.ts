/**
 * The `jobs` tool: the agent's way to list its session's background jobs,
 * read what a running one has shown so far and stop one, as `/jobs` is
 * the person's.
 *
 * A job says its output only as it ends, so a seat with a long gate or
 * build in the background could not tell a run going well from one
 * stuck on its first step without having the command write a log and
 * reading that. On 5 December the seats' orchestrator counted that
 * among what sat behind its count of waits. A command handed to the
 * background keeps what it last showed (`lib/jobs/hand-off.ts`), and
 * `read` says it, scrubbed as the hand-off's own quote of it is.
 *
 * Without it an agent that wanted a job gone killed its shell by hand.
 * On 23 October one killed a job's shell and its direct children; the
 * nix build beneath them was a grandchild and ran on, writing at its old
 * offset into a log a later job had reused, and holding a VM the machine
 * queue had counted free once the shell was gone. Stopping through the
 * host aborts the producer's signal, and pi's bash answers that by
 * killing the shell's whole process group, grandchildren included.
 *
 * A stop the tool answered is not said again as a message: the call's
 * own answer is how the agent hears it.
 *
 * A reload hands the session's registry on as it is (see carry.ts), so a
 * session that started before this tool holds an older registry for the
 * rest of its life. That one has no `stopForAgent`; it is stopped through
 * the person's `stop`, which every registry has, and which still aborts
 * the work, killing the process group the same way.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "@sinclair/typebox";
import { spoken } from "../../lib/jobs/hand-off.ts";
import { asText, renderToolCall } from "../../lib/ui/tool-call.ts";
import type { AgentStop, JobEntry, Jobs } from "./jobs.ts";

/** A registry as any version built it: older ones lack `stopForAgent`. */
export type CarriedJobs = Omit<Jobs, "stopForAgent"> &
	Partial<Pick<Jobs, "stopForAgent">>;

/** How a stop went: an older registry's stop is the person's, said as one. */
type Stop = AgentStop | "stopped-as-person";

/** Stop `id` through whichever stop the registry has. */
function stopIn(jobs: CarriedJobs | undefined, id: string): Stop {
	if (!jobs) return "unknown";
	if (typeof jobs.stopForAgent === "function") return jobs.stopForAgent(id);
	const entry = jobs.list().find((job) => job.id === id);
	if (!entry) return "unknown";
	if (entry.state === "finished") return "finished";
	jobs.stop(id);
	return "stopped-as-person";
}

/** A tool answer: text, and whether it is a refusal. */
function answer(text: string, refused = false) {
	return {
		content: [{ type: "text" as const, text }],
		details: undefined,
		...(refused ? { isError: true } : {}),
	};
}

/** One job as the agent reads it in a list. */
function line(entry: JobEntry): string {
	const state =
		entry.state === "running" ? "running" : "finished, result on its way";
	return `${entry.id} ${entry.spec.kind} (${state}): ${entry.spec.label}`;
}

/** The lines of a running job's output `read` says when not told how many. */
export const READ_LINES = 40;

/** The most lines `read` says, however many are asked for. */
export const MOST_READ_LINES = 400;

/** The most characters `read` says of them, kept from the end. */
export const MOST_READ_CHARS = 8_000;

/** The last `lines` lines of `output`, cut from the front to the bound. */
function lastOf(output: string, lines: number): string {
	const kept = output.replace(/\n+$/, "").split("\n").slice(-lines).join("\n");
	if (kept.length <= MOST_READ_CHARS) return kept;
	return `[cut to the last ${MOST_READ_CHARS} characters]\n${kept.slice(-MOST_READ_CHARS)}`;
}

/** What `read` says of one job: what it has shown so far, or why not. */
function readOf(entry: JobEntry, lines: number): string {
	if (entry.state === "finished") {
		return `${entry.id} has finished, and its result is on its way as a message of its own.`;
	}
	// A registry carried from older code holds specs with no `shown`.
	const shown =
		typeof entry.spec.shown === "function" ? entry.spec.shown() : undefined;
	if (shown === undefined) {
		return `${line(entry)}\nWhat it shows isn't kept for reading here: only a background command's is, and not one from before a reload or a move. ${ARRIVES}`;
	}
	if (shown.withheld !== undefined) {
		return `${line(entry)}\n${shown.withheld}\n${ARRIVES}`;
	}
	if (shown.output.trim() === "") {
		const quiet = shown.quiet ?? "It has shown no whole line yet.";
		return `${line(entry)}\n${quiet} It has been quiet for ${spoken(shown.silentForMs)}.\n${ARRIVES}`;
	}
	return [
		line(entry),
		`Last output, ${spoken(shown.silentForMs)} ago:`,
		lastOf(shown.output, lines),
		ARRIVES,
	].join("\n");
}

/**
 * Said at the end of every read of a running job, since a read is the
 * first way to wait that costs no sleep (round 000006 on #2855, F3).
 */
const ARRIVES =
	"Its result arrives as a message of its own when it ends, so carry on with other work; never read it again just to wait.";

/** Register `jobs`, reading the session's jobs at each call. */
export function registerJobsTool(
	pi: ExtensionAPI,
	jobsNow: () => CarriedJobs | undefined,
): void {
	pi.registerTool({
		name: "jobs",
		// Wanted only when a job has to go: loaded on demand.
		exposure: "deferred",
		label: "Background work",
		description:
			"List this session's background work, read what a running " +
			"background command has shown so far, or stop one piece of it. A " +
			"background command (a command handed off to the background), a " +
			"background fleet and a watched review round are each named by the " +
			"id the hand-off gave (j1, j2 ...). Stop a background command here " +
			"rather than killing its shell: this kills the shell's whole process " +
			"group, so what it started (a nix build, a VM) goes too, and its " +
			"place in the machine queue is freed. Only this session's background " +
			"work is listed.",
		// What the index of tools that load on demand says of it, so a job
		// that has to go is stopped here and not by killing its shell.
		promptSnippet:
			"List this session's background commands, fleets and review rounds, read what a running command has shown so far, or stop one by id; stop a background command here, never by killing its shell.",
		parameters: Type.Object({
			action: Type.Union(
				[Type.Literal("list"), Type.Literal("read"), Type.Literal("stop")],
				{
					description:
						"list: everything held in the background. read: the last lines the running command named by id has shown so far, changing nothing; not a way to wait, since its result arrives by itself. stop: stop the one named by id.",
				},
			),
			id: Type.Optional(
				Type.String({
					description: "For read and stop: its id, as the hand-off named it.",
				}),
			),
			lines: Type.Optional(
				Type.Integer({
					minimum: 1,
					description: `For read: how many of its last lines to say (default ${READ_LINES}, at most ${MOST_READ_LINES}).`,
				}),
			),
		}),
		renderCall(args, theme, context) {
			const action = typeof args.action === "string" ? args.action : "list";
			const id = typeof args.id === "string" ? args.id : undefined;
			return renderToolCall(
				{ tool: "jobs", action, ...(id !== undefined ? { subject: id } : {}) },
				theme,
				asText(context?.lastComponent),
			);
		},
		async execute(_toolCallId, params) {
			const jobs = jobsNow();
			if (params.action === "list") {
				const entries = jobs?.list() ?? [];
				if (entries.length === 0)
					return answer("No background work in this session.");
				return answer(entries.map(line).join("\n"));
			}
			const did = params.action === "read" ? "read" : "stopped";
			if (params.id === undefined || params.id.trim() === "") {
				return answer(
					`Nothing was ${did}: ${params.action} needs an id. Call jobs list to see them.`,
					true,
				);
			}
			const id = params.id.trim();
			const entry = jobs?.list().find((job) => job.id === id);
			if (params.action === "read") {
				if (!entry) {
					return answer(
						`Nothing was read: this session holds nothing in the background as ${id}. Call jobs list to see what it does hold; what has ended has said its result in a message of its own, unless it was stopped here.`,
						true,
					);
				}
				const lines = Math.min(
					MOST_READ_LINES,
					Math.max(1, Math.floor(params.lines ?? READ_LINES)),
				);
				return answer(readOf(entry, lines));
			}
			const outcome = stopIn(jobs, id);
			if (outcome === "unknown") {
				return answer(
					`Nothing was stopped: this session holds nothing in the background as ${id}. Call jobs list to see what it does hold; what another session started is that session's to stop.`,
					true,
				);
			}
			if (outcome === "finished") {
				return answer(
					`Nothing was stopped: ${id} has already finished, and its result is on its way as a message of its own.`,
					true,
				);
			}
			const what = entry ? ` (${entry.spec.kind}: ${entry.spec.label})` : "";
			const stopped = `Stopped ${id}${what}. Its work was told to stop; a background command's whole process group is killed, grandchildren included.`;
			if (outcome === "stopped-as-person") {
				return answer(
					`${stopped} This session's background work came over a reload from older code, so a message saying the person stopped it follows; that message is this stop, not another.`,
				);
			}
			return answer(`${stopped} Nothing more will be said about it.`);
		},
	});
}
