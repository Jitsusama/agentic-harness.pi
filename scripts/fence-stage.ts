/**
 * Name sessions for the agent fence's first stage by hand, or take them
 * off it, from outside the fence (inside, pi's state is read-only). A
 * listed session's pi is fenced from its next start unless it sets
 * PI_SANDBOX=off; one taken off runs as before from its next start.
 * Subagents and fresh spawns join the stage only once `join` is run, and
 * `leave` takes them back off, leaving the sessions listed by hand.
 * Every agent's pi, each background host's conversation among them,
 * joins once `everyone` is run, and `alone` takes them back off; while
 * everyone is in, spawns are in too, whatever `leave` says.
 *
 * Node runs it as it stands, stripping the types:
 *
 *   node scripts/fence-stage.ts list <session-id> <why>
 *   node scripts/fence-stage.ts unlist <session-id>
 *   node scripts/fence-stage.ts join <why>
 *   node scripts/fence-stage.ts leave
 *   node scripts/fence-stage.ts everyone <why>
 *   node scripts/fence-stage.ts alone
 *   node scripts/fence-stage.ts show
 */

import {
	everyoneJoins,
	joinEveryone,
	joinSpawns,
	leaveEveryone,
	leaveSpawns,
	listForStage,
	spawnsJoin,
	stagedSessions,
	unlistForStage,
} from "../lib/internal/fence/fence-stage.ts";

const USAGE =
	"usage: fence-stage.ts list <session-id> <why> | unlist <session-id> | join <why> | leave | everyone <why> | alone | show";

/** What `leave` did, said so it never hides that everyone keeps spawns in. */
function leaving(): string {
	const left = leaveSpawns();
	if (everyoneJoins()) {
		return `${left ? "spawns' own file removed" : "spawns had no file of their own"}; fresh spawns leave the stage, but subagents stay in while everyone is (run alone to take everyone out)`;
	}
	return left
		? "subagents and fresh spawns left the stage; listed sessions stay"
		: "subagents and fresh spawns hadn't joined";
}

/** How subagents and fresh spawns stand in the stage, for `show`. */
function spawnsLine(): string {
	if (spawnsJoin()) return "subagents and fresh spawns: in the stage";
	if (everyoneJoins()) {
		return "subagents: in the stage, with everyone; fresh spawns: not yet in the stage";
	}
	return "subagents and fresh spawns: not yet in the stage";
}

function main(args: readonly string[]): number {
	const [verb, session, ...why] = args;
	if (verb === "show" && session === undefined) {
		console.log(
			everyoneJoins()
				? "every agent's pi: in the stage, from each one's next start"
				: "every agent's pi: not yet in the stage",
		);
		console.log(spawnsLine());
		for (const one of stagedSessions()) console.log(one);
		return 0;
	}
	if (verb === "join" && session) {
		joinSpawns([session, ...why].join(" "));
		console.log("subagents and fresh spawns join the stage from their start");
		return 0;
	}
	if (verb === "leave" && session === undefined) {
		console.log(leaving());
		return 0;
	}
	if (verb === "everyone" && session) {
		joinEveryone([session, ...why].join(" "));
		console.log(
			"every agent's pi joins the stage from its next start; conversations already running keep the fence they started with",
		);
		return 0;
	}
	if (verb === "alone" && session === undefined) {
		console.log(
			leaveEveryone()
				? "every agent's pi left the stage from its next start; conversations already running keep their fence until their host restarts; spawns and listed sessions stay as they were"
				: "everyone hadn't joined",
		);
		return 0;
	}
	if (verb === "list" && session && why.length > 0) {
		listForStage(session, why.join(" "));
		console.log(`listed ${session}: fenced from its next start`);
		return 0;
	}
	if (verb === "unlist" && session && why.length === 0) {
		const was = unlistForStage(session);
		console.log(
			was
				? `unlisted ${session}: runs as before from its next start`
				: `${session} wasn't listed`,
		);
		return 0;
	}
	console.error(USAGE);
	return 2;
}

process.exitCode = main(process.argv.slice(2));
