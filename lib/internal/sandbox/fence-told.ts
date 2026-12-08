/**
 * What a hosted session's tools tell its host of the fence they hold it
 * to, so the host's record says what really runs under it. The shell
 * draws its sandbox once as it loads, so a variable or stage listing set
 * later waits for its next start; pi's file tools judge each call by the
 * environment as it is then. The host keeps the loosest any said, and
 * names it only once the present runner's shell and file guard both have,
 * so on Linux the record never
 * reads tighter than the tools run (ISXEG8's condition 2, 19 November).
 * A Mac that lays the fence's profile around each command names the
 * fence asked for, which is what runs. The exception is a Mac whose
 * commands run as they are inside the sandbox pi runs in: the record
 * names the fence asked for, which may read tighter than they run. That is safe only for carrying, since a
 * carry starts the session there under the fence the record names, so
 * nothing may let a stranger's work in on the record's word alone.
 */

import {
	type FenceTeller,
	type Host,
	hosted,
} from "../../core/session/host.ts";
import type { FenceKind } from "../../mesh/presence.ts";
import type { Sandbox } from "./sandbox.ts";

/** The fence `sandbox` puts commands under, as a host's record names it. */
export function fenceOf(sandbox: Sandbox): FenceKind {
	// A refused sandbox runs no command at all, as tight as any fence.
	if (sandbox.kind === "refused" || sandbox.kind === "strict") return "strict";
	if (sandbox.kind === "fence") return "fence";
	// A Mac with no sandbox around pi lays the fence asked for around
	// each command itself, so the record names what really runs.
	if (sandbox.kind === "seatbelt") return sandbox.asked;
	// A Mac's commands run as they are inside the sandbox pi runs in: the
	// record names the fence asked for, so a carry starts the session no
	// looser than it asked, though here it may run looser.
	return sandbox.asked ?? "none";
}

/** Why a tool refuses what it would run when its host couldn't say its fence. */
export const FENCE_UNSAID =
	"This session's pi host could neither write the fence it runs under into its record nor clear the record, which may still name a tighter fence than runs. What this gives: nothing runs looser than the fence another machine would start this session under on the record's word. It ends once a write lands. Until the person puts right what keeps the record from being written, which the host's journal names in a line that opens with pi-host: couldn't write, every command and file tool, reads included, is refused: stop and tell them so, rather than trying again.";

/**
 * Tell the host holding this session that its shell, or another tool,
 * holds it to `fence`. False only when the host could neither write
 * it nor clear its record of fences, so the tool refuses what it would
 * run; true outside a host, in a host
 * that keeps no record, or one that holds no such session, whose record
 * then names no fence for it, so the node refuses its carry.
 */
export function tellHostFence(
	fence: FenceKind,
	by: FenceTeller,
	env: NodeJS.ProcessEnv = process.env,
	host: Host | undefined = hosted(),
): boolean {
	const session = env.PI_SESSION_ID;
	if (!host?.fenced || !session) return true;
	try {
		return host.fenced(session, fence, by);
	} catch {
		return true;
	}
}

/**
 * Tell the host holding `session` that a guard of its runner has shut
 * down, as pi does to a runner it reloads, so its record names no fence
 * until the next runner's shell and file guard say one. The session is
 * the one the guard heard as its runner started, since a context may
 * not be read once its runner is gone. Nothing outside a host.
 */
export function tellHostLeft(
	session: string | undefined,
	host: Host | undefined = hosted(),
): void {
	if (!host?.left || !session) return;
	try {
		host.left(session);
	} catch {
		// The session is gone from the host, and its record with it.
	}
}
