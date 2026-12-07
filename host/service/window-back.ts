/**
 * A window coming back is no person asking.
 *
 * A window's attach on a parked conversation wakes it, since a window
 * opened on one is its person asking for it (backend.ts). But a window
 * also dials again by itself: when its host restarts, or its link
 * drops and comes back. On 7 December a host restarted onto new code
 * while three parked conversations ran on in children it left, each
 * with a window viewing it. The restart dropped those windows, each
 * dialled again the moment the next host listened, and each attach
 * woke its conversation: three runtimes built again in place inside
 * one fifteen seconds, a core each, for windows that had left before
 * they were answered.
 *
 * So an attach inside the minute after a window's link to this
 * conversation's terminal ended, with no word that its person closed
 * it, which finds it parked in this process, is answered here: the
 * window views it parked, as it did before it dropped, and a key or a
 * message wakes it as ever. Nothing is asked of the backend, so
 * nothing wakes. The minute is the proof, since the client names no
 * window and says no close: past it an attach is a person's, and
 * wakes. Only the process that parked it knows its windows
 * (lib/core/viewer/terminal.ts), so a conversation resting with no
 * process, as after a reboot or once a child alone for thirty seconds
 * has ended, is still woken by its window's attach, through the gate
 * every child's start passes.
 */
import { sessionAddress } from "../../lib/mesh/address.ts";
import type { ControlBackend } from "./dispatch.ts";
import type { ViewerBridge } from "./server.ts";

/**
 * `backend`, hearing no attach of a window `viewer` says is coming
 * back, which is answered as the backend answers one and said through
 * `say`; `backend` itself where nothing can say a window came back.
 */
export function windowsComeBack(
	backend: ControlBackend,
	viewer: Pick<ViewerBridge, "returning"> | undefined,
	say?: (line: string) => void,
): ControlBackend {
	if (!viewer?.returning) return backend;
	return {
		identity: backend.identity,
		execute: async (request) => {
			if (request.op !== "attach" || viewer.returning?.(request) !== true)
				return backend.execute(request);
			say?.(
				`${sessionAddress(request.sessionId)} (${request.sessionId}): its window dialled again inside a minute of its link ending, so it joins it as it stands and nothing wakes; a key wakes one parked`,
			);
			return { sessionId: request.sessionId };
		},
	};
}
