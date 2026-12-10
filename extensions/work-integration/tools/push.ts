/**
 * Publishing a held tree's branch, once whoever hosts it has said whether
 * it may go, and saying a push with nothing new as that rather than as a
 * publish.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import type { Exec } from "../../../lib/core/exec/index.ts";
import type { HeldTree } from "../../../lib/core/work/broker.ts";
import type { WorkHistory } from "../../../lib/core/work/history.ts";
import { cautionsFrom, refusalFrom } from "../../../lib/core/work/objection.ts";
import { createGitPublisher } from "../../../lib/core/work/publish.ts";
import { configuredPushCheck } from "../../../lib/core/work/push-checks.ts";
import {
	configuredPushRoad,
	createPushRoad,
} from "../../../lib/core/work/push-road.ts";
import { gitRules } from "../../../lib/internal/sandbox/sandbox.ts";
import { sayDid } from "../../../lib/internal/session/events.ts";
import { repositoryKey } from "../../../lib/mesh/scope.ts";
import { objectionsTo } from "../broker.ts";
import { GLYPH } from "../render.ts";
import { type Answer, refuse, say } from "./shared.ts";

/** Why a fenced session's push runs no push check. */
const FENCED_NO_CHECK =
	"this session's commands are fenced, and a push check would run the tree's code outside that fence";

/** Push a tree's branch, replacing what the remote has when asked. */
export async function publish(
	pi: ExtensionAPI,
	exec: Exec,
	history: WorkHistory,
	found: HeldTree,
	replace: boolean | undefined,
): Promise<Answer> {
	// Ask before publishing, because the reason not to is often a
	// fact this layer cannot see. On a backend with a merge queue,
	// pushing to an enqueued branch ejects it and everything batched
	// with it, and that is knowledge the hosting layer holds.
	const head = await history.head(found.path);
	let cautions: readonly string[] = [];
	if (head.branch !== undefined) {
		const objected = await objectionsTo(pi, {
			repoKey: found.identity.key,
			branch: head.branch,
			treePath: found.path,
			replacing: replace === true,
		});
		const blocked = refusalFrom(objected);
		if (blocked !== undefined) {
			return refuse(`${GLYPH.refused} ${blocked}`);
		}
		// Kept for after the push. A caution decorates what
		// happened rather than becoming what happened.
		cautions = cautionsFrom(objected);
	}
	// The checkout's push check, read from the config at each push, so
	// an entry taken out stops it at once. A fenced session runs none: the
	// check runs what the tree holds, which its commands can write, and
	// this runs outside its fence. Read as the git guard reads this
	// session's own fence; an unfenced session still checks a tree its
	// fenced subagent wrote, as its own bash would run that tree's tests.
	// The checkout's push road is read from the config at each push too,
	// and a fenced session's push goes by it as any other's: the road is
	// the config's command, not the tree's, and it is handed only the
	// tree's path and its branch, each as a word of its own.
	const publisher = createGitPublisher({
		exec,
		checks: configuredPushCheck,
		road: createPushRoad({ exec, roads: configuredPushRoad }),
		...(gitRules().fenced ? { unrunnable: FENCED_NO_CHECK } : {}),
	});
	const outcome = await publisher.push(
		found.path,
		replace ? { replace: true } : undefined,
	);
	if (outcome.kind === "refused") {
		return refuse(`${GLYPH.refused} ${outcome.reason}`);
	}
	if (outcome.kind === "already-there") {
		// Said rather than dressed as a push, because "published"
		// about a no-op is how somebody concludes their commit went
		// up when it did not.
		return say(
			`${GLYPH.clean} ${outcome.remote}/${outcome.branch} already has this. Nothing to publish${outcome.untracked !== undefined ? `, and not tracking it: ${outcome.untracked}` : ""}.`,
			{ ok: true, branch: outcome.branch, published: false },
		);
	}
	sayDid(pi.events, {
		kind: "push",
		where: repositoryKey(found.path) ?? "",
		title: outcome.branch,
	});
	const notes = [
		outcome.tracked ? "tracking it from now on" : undefined,
		outcome.untracked !== undefined
			? `but not tracking it: ${outcome.untracked}`
			: undefined,
		outcome.replaced ? "replacing what was there" : undefined,
		outcome.checkedOverChanges === "unread"
			? "its check ran over a working tree git status couldn't read, so it may not hold for what was pushed"
			: outcome.checkedOverChanges !== undefined
				? `its check read ${outcome.checkedOverChanges} tracked ${outcome.checkedOverChanges === 1 ? "file" : "files"} changed since the commit, so it may not hold for what was pushed`
				: undefined,
		outcome.unchecked !== undefined
			? `its push check not run: ${outcome.unchecked}`
			: undefined,
	].filter((note) => note !== undefined);
	return say(
		[
			`${GLYPH.tree} ${outcome.branch} published to ${outcome.remote}${outcome.byRoad !== undefined ? ` by its push road (${outcome.byRoad})` : ""}${outcome.checked !== undefined ? ` after its push check passed (${outcome.checked})` : ""}${notes.length > 0 ? `, ${notes.join(", ")}` : ""}.`,
			...(outcome.roadFailed !== undefined
				? [
						`   ${GLYPH.dirty} Git pushed it itself, since ${outcome.roadFailed}`,
					]
				: []),
			...cautions.map((caution) => `   ${GLYPH.dirty} ${caution}`),
		].join("\n"),
		{
			ok: true,
			branch: outcome.branch,
			published: true,
			...(outcome.checked !== undefined ? { checked: outcome.checked } : {}),
			...(outcome.unchecked !== undefined
				? { unchecked: outcome.unchecked }
				: {}),
			...(outcome.byRoad !== undefined ? { byRoad: outcome.byRoad } : {}),
			...(outcome.roadFailed !== undefined
				? { roadFailed: outcome.roadFailed }
				: {}),
			...(cautions.length > 0 ? { cautions } : {}),
		},
	);
}
