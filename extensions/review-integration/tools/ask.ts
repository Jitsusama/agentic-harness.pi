/**
 * `review_ask`: putting a change to other models.
 *
 * The rounds are separate kinds rather than one `run` with a mode,
 * because a council and a judge differ in what they are told, what
 * they are allowed to conclude, and how their findings are
 * attributed. Reading them back is `review_see findings`, and
 * deciding what to do about them is `review_draft decide`: this tool
 * only produces.
 *
 * Participants read a snapshot pinned to the commit under review,
 * cut through the working layer, so a change that is not checked out
 * here is still reviewed against its own code. When no working layer
 * is loaded, or the provider cannot say which commit is under review,
 * the round still runs against the caller's own tree and says so:
 * losing a council to a missing optional dependency would be worse
 * than a caveat, and reviewing the wrong code silently would be worse
 * than both.
 *
 * This file takes a call to the round it asks for. The councils are in
 * `ask-council.ts`, the rounds that weigh one in `ask-weigh.ts`, the
 * round over a stack in `ask-stack.ts`, what every round shares in
 * `ask-round.ts`, and how a reviewer is run in `ask-reviewer.ts`.
 */

import type {
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import {
	type ChangeRef,
	createRunStore,
	describeRun,
} from "../../../lib/core/review/index.ts";
import { sessionCwd, sessionKeyOf } from "../../../lib/core/session/index.ts";
import { questLoadedIn } from "../../../lib/internal/quest/sessions/loaded.ts";
import {
	endsWithItsPrompts,
	runOrHandOff,
} from "../../../lib/jobs/hand-off.ts";
import { count } from "../../../lib/ui/count.ts";
import { councilStartsPath, liveBus, runDir } from "../engine.ts";
import { answerWatching } from "../progress.ts";
import { answerGivingBack } from "../round-reads.ts";
import { askCouncil, retryOne, startRound } from "./ask-council.ts";
import { lineSaid } from "./ask-line.ts";
import {
	askedChange,
	leaveAskPlace,
	markFailed,
	owedOf,
	owedProblem,
	placeForWait,
	refusalOf,
	roundOf,
	takeAskPlace,
} from "./ask-place.ts";
import { type RoundSeat, reportRoster } from "./ask-roster.ts";
import { type AskParams, releaseIdentity } from "./ask-round.ts";
import { collectOne, stopRound } from "./ask-settle.ts";
import { askStack } from "./ask-stack.ts";
import { askAudit, askCritique, askJudge } from "./ask-weigh.ts";
import { person } from "./heard.ts";
import {
	type Answer,
	boundFor,
	messageOf,
	refuse,
	reviewedChange,
	say,
} from "./shared.ts";

/** Where this call is being asked from. */
async function seatFor(
	ctx: ExtensionContext,
	params: AskParams,
	change?: ChangeRef,
	signal?: AbortSignal,
): Promise<RoundSeat> {
	const quest = await questLoadedIn(ctx.sessionManager.getSessionId());
	return {
		cwd: sessionCwd(ctx),
		said: person.said,
		...(signal === undefined ? {} : { signal }),
		place: {
			...(params.set === undefined ? {} : { set: params.set }),
			...(quest === undefined ? {} : { quest }),
			...(change === undefined ? {} : { project: change.repo.key }),
		},
		...(ctx.model === undefined
			? {}
			: { sessionModel: `${ctx.model.provider}/${ctx.model.id}` }),
	};
}

/**
 * Do what a `review_ask` call asks, once the tool is first called: a
 * round still going after a minute moves to a job.
 */
export async function runAsk(
	pi: ExtensionAPI,
	toolCallId: string,
	params: AskParams,
	callSignal: AbortSignal | undefined,
	ctx: ExtensionContext,
): Promise<Answer> {
	const action = params.action ?? "runs";
	// A round runs through reloads that leave this call's own bus
	// refusing everything said on it.
	const bus = liveBus(pi.events);
	// A round runs for minutes, deaf to the person and the mesh while
	// it holds the turn, so one still going after a minute moves to a
	// job, as a long command does.
	return await runOrHandOff<unknown>({
		kind: "review",
		label: `${action} on ${params.change ?? "the attached change"}`,
		noun: "background round",
		filePrefix: "pi-review-ask",
		stopping: (jobId) =>
			`To stop it, call the jobs tool's stop with ${jobId} (load it with tool_search), which stops every reviewer and keeps what they wrote. The person can stop it with /jobs.`,
		quiet: "Its board shows how far each reviewer has got.",
		toolCallId,
		session: sessionKeyOf(ctx),
		nested: endsWithItsPrompts(ctx.mode),
		signal: callSignal,
		onUpdate: undefined,
		bus,
		run: (signal) => answerAsk(signal),
	});

	// One watch per call rather than one per round helper, so the
	// board and the signal are the same objects everything sees, and
	// every board this call opens comes down as its answer is handed
	// back, including the answer to a round that threw.
	function answerAsk(signal: AbortSignal): Promise<Answer> {
		// A council or a background round takes its place in the record
		// of starts at its ask, and one that fails before it opens is
		// kept there marked failed (ask-place.ts).
		const placing = action === "council" || action === "start";
		const owed = owedOf(params);
		let round = roundOf(askedChange(params), owed);
		// Whether the round went to take its place: one that found the record
		// too busy to take one may yet open, so nothing marks it failed,
		// since nothing could tell its start from another's.
		let askedForPlace = false;
		// A round stopped on purpose is no failed start: its place leaves
		// the record and nobody is told, wherever the stop lands.
		const ended = async (said: string): Promise<void> => {
			if (signal.aborted) return leaveAskPlace(round);
			if (askedForPlace && round.held === undefined) return;
			return markFailed(round, said, bus);
		};
		// A started round reads on after this call, so its tree stays held.
		return answerGivingBack(action === "start", () => answering());

		function answering(): Promise<Answer> {
			return answerWatching(ctx, signal, answered);
		}

		async function answered(
			watch: Parameters<Parameters<typeof answerWatching>[2]>[0],
		): Promise<Answer> {
			try {
				const unkept = placing ? owedProblem(params) : undefined;
				if (unkept !== undefined) return refuse(unkept);
				// Before the change is bound, because this one is about the
				// roster and not about any change. Binding first made the
				// listing refuse from exactly the position it exists to be
				// reachable from: deciding who to ask, before attaching
				// anything to ask them about.
				if (action === "roster") {
					return await reportRoster(await seatFor(ctx, params));
				}

				const bound = await boundFor(pi, params, sessionCwd(ctx));
				const change = reviewedChange(bound);
				if (change === undefined) {
					return refuse(
						"A list of refs is put to the roster all together with action stack. Every other round takes a hosted change, or a local range as base and head.",
					);
				}

				if (placing) {
					askedForPlace = true;
					round = await takeAskPlace(roundOf(change.label, owed));
					const seat = {
						...(await seatFor(ctx, params, change, signal)),
						line: placeForWait(round, bus),
					};
					const answer =
						action === "council"
							? await askCouncil(bound, change, params, seat, watch("council"))
							: await startRound(bus, bound, change, params, seat);
					const refused = refusalOf(answer);
					if (refused !== undefined) await ended(refused);
					return answer;
				}

				const seat = await seatFor(ctx, params, change, signal);
				switch (action) {
					case "runs":
						return await reportRuns(change);
					case "collect":
						return await collectOne(change, params);
					case "stop":
						return await stopRound(change, params);
					case "judge":
						return await askJudge(bound, change, params, seat, watch("judge"));
					case "critique":
						return await askCritique(
							bound,
							change,
							params,
							seat,
							watch("critique"),
						);
					case "audit":
						return await askAudit(bound, change, params, seat, watch("audit"));
					case "stack":
						return await askStack(pi, bound, params, seat, watch("stack"));
					case "retry":
						// Watched once it knows whose role it asks again.
						return await retryOne(bound, change, params, seat, watch);
					case "release":
						return releaseIdentity(params);
				}
			} catch (error) {
				const said = messageOf(error);
				if (placing) await ended(said);
				return refuse(said);
			}
		}
	}
}

/**
 * What has been asked about this change so far, and each start of a
 * round on it that failed before it opened.
 */
async function reportRuns(change: ChangeRef): Promise<Answer> {
	const runs = await createRunStore(runDir()).list(change);
	const waiting = await lineSaid(councilStartsPath(), change.label);
	if (runs.length === 0 && waiting.length === 0) {
		return say(
			`Nothing has been asked about ${change.label} yet. Run a council to start.`,
			{ runs: [] },
		);
	}
	const lines = runs.map((run) => describeRun(run));
	return say(
		[
			`${count(runs.length, "round")} on ${change.label}:`,
			...lines,
			...waiting,
		].join("\n"),
		{ runs },
	);
}
