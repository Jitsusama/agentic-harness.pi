/**
 * A push typed as a command where the machine names a push road.
 *
 * A checkout with a push road (`lib/core/work/push-road.ts`) is one
 * whose own `git push` is refused by its remote, or costs what the
 * road was named to spare: at one such checkout a plain push read 38
 * to 49 GB of its object store cold before it sent a thing, and a
 * session that typed the push, or a dry one to see what would go,
 * paid that each time while `work push` went by the road. So a typed
 * push there is refused once before git starts, naming the work tool
 * and the checkout the push was read in.
 *
 * Once, since `work push` carries a held tree's branch under its own
 * name and nothing else: a delete, a tag, another name or remote, and
 * a push from a checkout no tree holds have only git, and the reading
 * of where a command's push runs errs toward this checkout. The same
 * call made again runs. The road's command is not named to run by
 * hand: so run it gets neither the push check before it nor the
 * remote, commit and lease a road is run with.
 *
 * Nothing is refused for a fenced session, whose `work push` takes no
 * road either and whose git pushes as it always did; nor where the
 * config names no road for the checkout, or can't be read; nor of a
 * command whose push runs in another checkout. The checkout is read
 * from the files (`git-folder-above.ts`), since asking git is what
 * the refusal spares.
 */

import { homedir } from "node:os";
import {
	type ExtensionAPI,
	isToolCallEventType,
} from "@earendil-works/pi-coding-agent";
import { byGitFolder } from "../../lib/core/work/fetch-rule-config.ts";
import { gitFolderAbove } from "../../lib/core/work/git-folder-above.ts";
import {
	configuredPushRoads,
	type PushRoad,
} from "../../lib/core/work/push-road.ts";
import { refusalUnder } from "../../lib/guardian/apply.ts";
import { declareGuards, GUARDS } from "../../lib/internal/guardian/guards.ts";
import { pushesWithin } from "../../lib/internal/priority/queue.ts";
import { gitRules } from "../../lib/internal/sandbox/sandbox.ts";

/** What the guard reads the machine's roads by, for a test to stand in. */
export interface TypedPushDeps {
	/** Every road the config names, by common git folder. */
	readonly roads: () => Promise<Readonly<Record<string, PushRoad>>>;
}

/**
 * What a typed push is told, naming the git folder its road is for,
 * with the sentence the road's own entry holds, where it holds one:
 * the harness knows nothing of the machine, such as where what the
 * work tool can't carry is to go from. What was wrong with that
 * sentence as written is said after it, since this checkout is the
 * one place it is heard.
 */
function refusal(gitFolder: string, road: PushRoad): string {
	const { says, saysWrong } = road;
	return [
		`Not run: this push was read in the checkout of ${gitFolder}, whose pushes go by a push road (\`work.pushRoads\` in pi's config), because git's own push there is refused by the remote or costs what the road spares. At one such checkout a plain push read 38 to 49 GB of its object store cold before it sent anything.`,
		"Push a held tree's branch with the work tool (`work push`), which runs the checkout's push check and takes the road. It carries that branch under its own name; it does not carry a delete, a tag, another name or remote, or a checkout no tree holds.",
		...(says === undefined
			? []
			: [`Of this checkout its road's entry says: ${says}`]),
		...(saysWrong === undefined ? [] : [saysWrong]),
		"To read what the remote holds without a push, dry or not: `git ls-remote <remote> <ref>`.",
	].join("\n");
}

/**
 * Refuse a `git push` typed as a bash command in a checkout the
 * machine names a push road for, before git starts.
 */
export function refuseTypedRoadPushes(
	pi: Pick<ExtensionAPI, "on">,
	deps: TypedPushDeps = { roads: () => configuredPushRoads() },
): void {
	declareGuards(GUARDS.roadPush);
	pi.on("tool_call", async (event, ctx) => {
		if (!isToolCallEventType("bash", event)) return undefined;
		const command = event.input.command;
		// The config is read only for a command that could hold a push.
		if (!(/\bgit\b/.test(command) && /\bpush\b/.test(command))) {
			return undefined;
		}
		if (gitRules().fenced) return undefined;
		const roads = await deps.roads();
		const where = { cwd: ctx.cwd, home: homedir() };
		// Each road is asked of by itself, so the folder named in the
		// refusal is the one for the checkout the push was read in.
		const named = Object.entries(roads).find(([, one]) =>
			pushesWithin(command, where, (path) => {
				const folder = gitFolderAbove(path);
				return folder !== undefined && byGitFolder(roads, folder) === one;
			}),
		);
		if (named === undefined) return undefined;
		// The command is the call, so one refusal lets through that push
		// made again and no other.
		return refusalUnder(
			GUARDS.roadPush.name,
			{ block: true, reason: refusal(named[0], named[1]) },
			"A typed push where a push road is named",
			command,
		);
	});
}
