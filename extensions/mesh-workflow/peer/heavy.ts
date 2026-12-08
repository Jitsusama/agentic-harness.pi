/**
 * Leasing what a session's tools change and run: files it edits, checkouts
 * git rewrites, and heavy work, claimed as each call starts.
 */

import {
	isToolCallEventType,
	type ToolCallEventResult,
} from "@earendil-works/pi-coding-agent";
import { sessionCwd } from "../../../lib/core/session/index.ts";
import { whereItRuns } from "../../../lib/internal/priority/send.ts";
import { onJobFinished, onJobTakenUp } from "../../../lib/jobs/host.ts";
import {
	LEASE_EVENT,
	type LeaseEvent,
	leaseEventFrom,
} from "../../../lib/mesh/lease.ts";
import { NOTED } from "../delivery.ts";
import {
	createCallNotes,
	createHeavyCalls,
	takeHeavyCalls,
	takeWaitingCalls,
} from "../leases.ts";
import { delivered, type MeshState } from "./mesh.ts";

/** Claim what this peer's tool calls change and run, over pi's events. */
export function watchHeavyWork(m: MeshState) {
	/** Claim or give up heavy work, saying so when it overlaps another's. */
	const heavy = (event: LeaseEvent) => {
		// A job carried through a reload can end before this runtime has its
		// leases; its release waits for them rather than being lost.
		if (!m.own && "release" in event) {
			m.unowned.push(event);
			return;
		}
		claim(event);
	};
	const claim = (event: LeaseEvent) =>
		void m.leasing
			.heavy(event)
			.then((said) => {
				if (!said) return;
				m.pi.sendMessage(
					{
						customType: NOTED,
						content: said,
						display: true,
						details: delivered([], []),
					},
					{ triggerTurn: false },
				);
			})
			// The lease only tells other peers; a board that can't be written
			// must not fail the heavy call it announces.
			.catch(() => {});

	// The calls a reload carried over from the runtime before this one.
	for (const [call, job] of takeWaitingCalls()) m.waitingCalls.set(call, job);
	const heavyCalls = createHeavyCalls(
		heavy,
		undefined,
		takeHeavyCalls(),
		m.waitingCalls,
	);
	const callNotes = createCallNotes();

	// A change claims its file, and a peer reaching for a file another is
	// changing goes ahead beside them, told who on its result. A git
	// command that rewrites a checkout claims it the same way, and a heavy
	// command claims its kind of work. Never throws: pi blocks a tool
	// whose handler fails.
	m.pi.on(
		"tool_call",
		async (event, called): Promise<ToolCallEventResult | undefined> => {
			try {
				if (isToolCallEventType("bash", event)) {
					const cwd = sessionCwd(called);
					// The command as it will run: a VM check bound for the
					// builder is no VM work here to lease (send.ts).
					const written = event.input.command;
					const command =
						typeof written === "string"
							? ((await whereItRuns(
									event.toolCallId,
									written,
									cwd,
									called?.signal,
								)) ?? written)
							: written;
					if (typeof command === "string") {
						const stopped = callNotes.met(
							event.toolCallId,
							await m.leasing.rewrite(command, cwd),
						);
						if (stopped) return stopped;
					}
					if (m.own && m.peer) heavyCalls.called(event.toolCallId, command);
					return undefined;
				}
				const path =
					isToolCallEventType("edit", event) ||
					isToolCallEventType("write", event)
						? event.input.path
						: undefined;
				if (typeof path !== "string" || path === "") return undefined;
				callNotes.met(
					event.toolCallId,
					await m.leasing.reach(path, sessionCwd(called)),
				);
				return undefined;
			} catch {
				return undefined;
			}
		},
	);

	m.pi.on("tool_result", async (event) => {
		heavyCalls.answered(event.toolCallId, event.content);
		const content = callNotes.noted(event.toolCallId, event.content);
		return content ? { content } : undefined;
	});
	// A call another handler refused ends with no tool_result.
	m.pi.on("tool_execution_end", async (event) => {
		heavyCalls.closed(event.toolCallId);
		callNotes.closed(event.toolCallId);
	});
	if (m.pi.events) {
		onJobFinished(m.pi.events, ({ toolCallId }) => {
			if (toolCallId === undefined) return;
			// One taken up and ended before the leases came claims nothing.
			const waiting = m.takenUnowned.findIndex(([id]) => id === toolCallId);
			if (waiting >= 0) m.takenUnowned.splice(waiting, 1);
			heavyCalls.finished(toolCallId);
		});
		// A bash call carried here through a host's restart or a move claims
		// its heavy work again, so its end above lets it go: the session it
		// left let go of everything as it ended. Its label is its command's
		// first line, which names its kind of work as the command did, and
		// one running none still claims its background job.
		onJobTakenUp(m.pi.events, ({ toolCallId, jobId, kind, label }) => {
			if (toolCallId === undefined || kind !== "shell") return;
			if (m.own && m.peer) heavyCalls.takenUp(toolCallId, jobId, label);
			else m.takenUnowned.push([toolCallId, jobId, label]);
		});
	}

	// Heavy work is claimed by whatever places it, over pi's bus.
	m.pi.events?.on(LEASE_EVENT, (data: unknown) => {
		const event = leaseEventFrom(data);
		if (event) heavy(event);
	});

	return { heavy, claim, heavyCalls, callNotes };
}

/** What watchHeavyWork gives the modules after it. */
export type HeavyWork = ReturnType<typeof watchHeavyWork>;
