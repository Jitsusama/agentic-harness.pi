/**
 * Carried Away Workflow: a start on a session that was carried from
 * this machine, with nothing come back, opens no log here, so the log
 * never runs beside its copy on the machine the session went to.
 *
 * At each session start, the session is looked up in what its carries
 * left here (lib/internal/carry/went.ts): a few file times, and nothing
 * more for a session that never left. One that left is looked for in
 * the machine's node. Where it runs on another machine, a pi its
 * holder runs itself hands its window to the carried join there
 * (scripts/carried-join.ts) and ends as a park, so the person lands in
 * the session where it lives; any other pi says where it is and how to
 * join it, takes no prompt, and ends with HELD_ELSEWHERE_EXIT. Where
 * no machine says it holds the session, the pi says so and ends the
 * same way, naming the variable that opens the log here all the same.
 * A session whose arrival never started it opens here, saying so, and
 * so does one that has run here since its carry.
 *
 * A host's conversation is closed by its host instead, with a carried
 * note left for the windows viewing it
 * (lib/internal/session/carried-note.ts), and takes no prompt while
 * that close is on its way.
 */

import type {
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { hosted } from "../../lib/core/session/host.ts";
import { endConversation } from "../../lib/core/session/owner.ts";
import {
	type Away,
	carriedAway,
	type Where,
	whereItWent,
} from "../../lib/internal/carry/went.ts";
import { thisMachine } from "../../lib/internal/machine/machine.ts";
import { questWorkspacesRoot } from "../../lib/internal/quest/workspace/workspace-root.ts";
import {
	carriedNotePath,
	noteCarried,
	unnoteCarried,
} from "../../lib/internal/session/carried-note.ts";
import { goQuiet, tellHolder } from "../../lib/internal/session/hand-over.ts";
import { carriedJoinWords } from "../../lib/internal/session/host-holds.ts";
import { holderFiles, promptIn } from "../../lib/internal/session/park.ts";
import { askQuit } from "../../lib/internal/session/quit-asker.ts";
import { refuseStart } from "../../lib/internal/session/refuse-start.ts";
import {
	type NodeSession,
	nodeSessionsAt,
	nodeSocket,
} from "../../lib/mesh/node.ts";

/**
 * The variable that opens a carried session's log here all the same,
 * set to that session's id: for one that runs nowhere, as when its
 * carry never reached the machine it was for. It names one session, so
 * a value left in a shell opens no other.
 */
export const OPEN_HERE_ENV = "PI_CARRIED_OPEN_HERE";

/** Who asks, as a quit or a host's close names it. */
const WHO = "carried-away";

/** Where a start looks, and its own process; the machine's unless a test sets them. */
export interface CarriedLooking {
	/** The folder every quest's scratch lies in. */
	readonly workspaces?: string;
	/** This machine, as its carries name their handover. */
	readonly here?: string;
	/** Every session the node holds, or nothing where it didn't answer. */
	readonly rows?: () => Promise<readonly NodeSession[] | undefined>;
	readonly now?: () => number;
	readonly env?: NodeJS.ProcessEnv;
	readonly pid?: number;
	/** The arguments pi was started with. */
	readonly args?: readonly string[];
	/** Go quiet on the terminal and end as a park; a test says otherwise. */
	readonly quiet?: () => void;
}

/** The extension, looking where `looking` says. */
export function carriedAwayWorkflow(looking: CarriedLooking = {}) {
	return (pi: ExtensionAPI) => {
		// Each session this pi turned away; nothing is taken for one after.
		const refused = new Set<string>();
		pi.on("session_start", async (event, ctx) => {
			// A reload is of a session this pi already opened.
			if (event.reason === "reload") return;
			const log = ctx.sessionManager.getSessionFile();
			if (log === undefined) return;
			const session = ctx.sessionManager.getSessionId();
			const env = looking.env ?? process.env;
			if (env[OPEN_HERE_ENV] === session) return;
			const asked = {
				workspaces: looking.workspaces ?? questWorkspacesRoot(),
				session,
				here: looking.here ?? thisMachine(env),
				log,
			};
			const away = carriedAway(asked);
			if (away === undefined) return;
			const rows = await (
				looking.rows ?? (() => nodeSessionsAt(nodeSocket(env)))
			)();
			const where = whereItWent(away, {
				...asked,
				now: (looking.now ?? Date.now)(),
				rows,
			});
			if (where.kind === "unstarted") {
				const opens = `Session ${session} was carried to ${where.to}, which said its arrival didn't come whole (${JSON.stringify(where.why)}), so it never started there and opens here, on its only log.`;
				// With no screen, standard error: a host's journal, or a script's.
				if (ctx.hasUI) ctx.ui.notify(opens, "warning");
				else process.stderr.write(`${opens}\n`);
				return;
			}
			refused.add(session);
			const line = refusalOf(session, away, where);
			if (hosted()) {
				closeInHost(ctx, session, where, line, env);
				return;
			}
			if (where.kind === "unknown" || ctx.mode !== "tui") {
				refuseStart(ctx, line, WHO);
				return;
			}
			const handing = handedOver(ctx, session, where.to, {
				...looking,
				startup: event.reason === "startup",
			});
			if (handing.handed) return;
			// The why comes first, so the command that joins the session still
			// ends the line, as a person copies it.
			refuseStart(
				ctx,
				handing.why === undefined
					? line
					: `Its window couldn't be handed to the join on ${where.to}: ${handing.why}. ${line}`,
				WHO,
			);
		});
		// A prompt given on the command line, or typed before the end lands.
		pi.on("input", (_event, ctx) =>
			refused.has(ctx.sessionManager.getSessionId())
				? { action: "handled" as const }
				: undefined,
		);
	};
}

/**
 * What a start turned away says: where the session is, what not
 * opening its log here keeps, and the way on, last, as a person copies
 * it.
 */
function refusalOf(
	session: string,
	away: Away,
	where: Exclude<Where, { kind: "unstarted" }>,
): string {
	if (where.kind === "there") {
		return `Session ${session} was carried to ${where.to} and runs there now, so its log here wasn't opened: run here beside its copy, each would take lines the other never sees, and the next carry would write one over the other. Join it there with: ${carriedJoinWords(session, where.to).join(" ")}`;
	}
	return `Session ${session} was carried from this machine at ${new Date(away.at).toISOString()} and nothing here says it came back or where it runs, so its log here wasn't opened: run here beside its copy, each would take lines the other never sees, and the next carry would write one over the other. \`mycelium sessions\` says where each session runs. To open it here all the same, as when it runs nowhere: ${OPEN_HERE_ENV}=${session} pi --session ${session}`;
}

/**
 * Has the host close its conversation on a session that isn't here,
 * saying `line` in the host's journal, which is where a conversation
 * with no terminal of its own says anything. One that runs elsewhere
 * leaves the windows viewing it a carried note first, so each joins it
 * there once the close ends its view; a note that can't be written
 * only costs them that.
 */
function closeInHost(
	ctx: ExtensionContext,
	session: string,
	where: Exclude<Where, { kind: "unstarted" }>,
	line: string,
	env: NodeJS.ProcessEnv,
): void {
	process.stderr.write(`pi-host: ${line}\n`);
	if (where.kind === "there") {
		const note = carriedNotePath(session, env);
		try {
			noteCarried(note, where.to);
		} catch {
			// Its windows end as they would have; the close still goes.
			unnoteCarried(note);
		}
	}
	endConversation(
		ctx,
		where.kind === "there"
			? `${WHO}, since it runs on ${where.to}`
			: `${WHO}, since it was carried and hasn't come back`,
		// The host's journal says a close that failed; it stays turned away.
		() => undefined,
	);
}

/**
 * Hand this pi's window to the carried join for `session` on `to`, and
 * end as a park, so its holder starts the join at once in the same
 * window. Only a pi its holder runs itself, with no prompt given at its
 * start, which the join couldn't take on; not where the holder's files
 * can't be written, saying why. It goes quiet first, as a move does, so
 * pi's last frame stays until the join draws over it.
 */
function handedOver(
	ctx: ExtensionContext,
	session: string,
	to: string,
	own: CarriedLooking & { readonly startup: boolean },
): Handing {
	const files = holderFiles(own.env ?? process.env, own.pid ?? process.pid);
	if (files === undefined) return { handed: false };
	if (own.startup && promptIn(own.args ?? process.argv.slice(2)))
		return { handed: false };
	const told = tellHolder(files, carriedJoinWords(session, to), {
		session,
		carriedTo: to,
		at: new Date().toISOString(),
	});
	if (!told.told) return { handed: false, why: told.why };
	(own.quiet ?? goQuiet)();
	askQuit(`${WHO}, handing its window to the join on ${to}`);
	ctx.shutdown();
	return { handed: true };
}

/** Whether the join took this pi's window, and why not where its holder couldn't be told. */
type Handing =
	| { readonly handed: true }
	| { readonly handed: false; readonly why?: string };

export default carriedAwayWorkflow();
