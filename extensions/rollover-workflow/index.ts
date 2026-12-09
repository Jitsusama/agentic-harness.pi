/**
 * Rollover workflow extension: a session whose log has grown large
 * carries on in a fresh log after a compaction, holding only what the
 * model still sees, with the old log named as its parent (see
 * lib/internal/session/rollover.ts for what is kept and why).
 *
 * It happens at the first still moment after a compaction of a log of
 * `ROLLOVER_BYTES` or more, with no reload waiting: the compaction's
 * own end, which the compaction workflow offers before it resumes the
 * run (`STILL_MOMENT`), or else a run that settled without the person
 * stopping it; a roll a reload went ahead of waits for the first still
 * moment after it. `/rollover` does it at once, whatever the log's size. Once the fresh log is written, a session
 * nothing holds ends and its holder starts it again on that log at once
 * (`RESTART_ASK`, answered by the park watch), since only a new process
 * gives back the memory a pi gathers as it runs. One with background
 * jobs out, or that its holder can't start again, switches logs in this
 * process: the job host parks its jobs for the fresh session, which
 * carries the conversation on (see extensions/job-workflow/lifecycle.ts),
 * and the fresh log says why after its record (`ROLLED_IN_PROCESS`).
 * Only a session somebody sits at rolls over; a
 * subagent or a print run is short. It rolls over by itself only when
 * `PI_ROLLOVER=on` or the switch file asks it to, while a rolled session
 * can come up on no model (`rollsOver`).
 *
 * The switch goes through pi's own `switchSession`, so every extension
 * starts on the fresh log as it would on a resumed one, rebuilding its
 * state from the branch. The model and thinking level the session ran
 * on are carried across and set back once the fresh session starts,
 * since pi's own restore can come up on no model (see
 * lib/internal/session/carried-model.ts). A session still on no model
 * when a turn starts is set back to the model its log chose last, since
 * on 2026-11-01 two rolled-over sessions came up on none though the
 * carry was there. One whose model can't be set back says so in its
 * window and, with why, in its log (`model-not-set-back`), rather than
 * failing its next call out of sight; at startup pi says so itself.
 *
 * A log rolled over before the system messages were folded lost the
 * built-in tools on its next restart; when one starts, they are given
 * back (see `builtInsLostToRollover`).
 */

import { statSync } from "node:fs";
import { dirname } from "node:path";
import type {
	ExtensionAPI,
	ExtensionCommandContext,
	ExtensionContext,
	SessionStartEvent,
} from "@earendil-works/pi-coding-agent";
import { hosted, sessionEnv } from "../../lib/core/session/index.ts";
import { stoppingFromOutside } from "../../lib/internal/away/state.ts";
import { carryHoldsYet } from "../../lib/internal/carry/under-way.ts";
import { whileCurrent } from "../../lib/internal/errors/stale.ts";
import { formatSize } from "../../lib/internal/quest/workspace/footprint.ts";
import { reloadSlot } from "../../lib/internal/reload/slot.ts";
import {
	authOf,
	type CarriedAuth,
	type ChosenModel,
	carryModel,
	hasNoModel,
	modelOfBranch,
	NO_PROVIDER,
	rememberAuth,
	rememberedAuth,
	takeCarriedModel,
} from "../../lib/internal/session/carried-model.ts";
import {
	leaveSession,
	sessionLeft,
	stayInSession,
} from "../../lib/internal/session/left.ts";
import { sayOnNoModel } from "../../lib/internal/session/no-model.ts";
import {
	RESTART_ASK,
	type RestartAsk,
} from "../../lib/internal/session/park.ts";
import {
	builtInsLostToRollover,
	type Carry,
	type Entry,
	leaveInParentLog,
	noteInRolled,
	ROLLOVER_BYTES,
	ROLLOVER_CARRY,
	rollOver,
	rolloverAsked,
	writeRolled,
} from "../../lib/internal/session/rollover.ts";
import {
	isStillMoment,
	STILL_MOMENT,
	STILL_RETURNED,
} from "../../lib/internal/session/still.ts";
import { cutWhole, oneLine } from "../../lib/mesh/one-line.ts";
import { restoreToolsOfBrokenChain, TOOLS_GIVEN_BACK } from "./broken-chain.ts";

/** The command that rolls the session over. */
export const COMMAND = "rollover";

/** What a roll writes into the still moment it takes. */
const TAKEN_BY_ROLL = "a rollover";

/**
 * Why a hosted conversation never rolls over. Rolling switches the
 * conversation onto a fresh log, so a fresh session id, through the
 * process's one reload slot: in a host that is the host's to do, since
 * it owns which log each conversation runs and shares the slot among
 * all of them.
 */
export const HOSTED_ROLLOVER =
	"Not rolled over: in a host, which log a conversation runs is the host's to change, and rolling over would switch it through state every conversation here shares.";

/** Whether this process is a subagent rather than a session. */
function isSubagent(env: NodeJS.ProcessEnv): boolean {
	return env.SUBAGENT_SUPERVISOR === "1" || Boolean(env.SUBAGENT_RUN_ID);
}

/** Whether the switch, or the log's size, asks a compacted session to roll. */
function wantsRoll(ctx: ExtensionContext): boolean {
	const asked = rollsOver(ctx);
	if (asked === "off") return false;
	return (
		asked === "now" ||
		sizeOf(ctx.sessionManager.getSessionFile()) >= ROLLOVER_BYTES
	);
}

/** Whether the log holds a compaction, whose history a roll would drop. */
function compacted(ctx: ExtensionContext): boolean {
	return ctx.sessionManager
		.getBranch()
		.some((entry) => entry.type === "compaction");
}

/** The size of a log, or 0 when there is none to measure. */
function sizeOf(path: string | undefined): number {
	if (!path) return 0;
	try {
		return statSync(path).size;
	} catch {
		return 0;
	}
}

/** Whether a settled run was stopped by the person. */
function settledAborted(event: unknown): boolean {
	return (
		typeof event === "object" &&
		event !== null &&
		"aborted" in event &&
		event.aborted === true
	);
}

/**
 * Whether a compaction rolls this session over by itself, and at what
 * size: only when `PI_ROLLOVER=on` or the switch asks it to
 * (`rolloverAsked`). On 5 and 6 November sessions rolled over onto a
 * provider with no auth and sat on no model until restarted, 85PKB2 for
 * 100 minutes, so a rollover waits to be asked until a rolled session is
 * known to keep its model.
 */
export function rollsOver(
	ctx: Pick<ExtensionContext, "hasUI" | "sessionManager">,
	env: NodeJS.ProcessEnv = process.env,
): "off" | "large" | "now" {
	if (hosted() || !ctx.hasUI || isSubagent(env)) return "off";
	return rolloverAsked(ctx.sessionManager.getSessionId(), env);
}

/**
 * Roll the session over now. Returns what to tell the person, or why
 * it did not.
 */
export async function rollOverNow(
	pi: ExtensionAPI,
	ctx: ExtensionCommandContext,
): Promise<string> {
	if (hosted()) return HOSTED_ROLLOVER;
	await ctx.waitForIdle();
	const sessions = ctx.sessionManager;
	const parent = sessions.getSessionFile();
	if (!parent)
		return "This session keeps no log, so there is none to roll over.";
	// Checked and marked with nothing awaited between, so a reload and a
	// rollover never overlap (lib/internal/reload/slot.ts, `rolling`).
	const slot = reloadSlot();
	if (slot.request !== undefined || slot.performing || slot.reloading) {
		return "Not rolled over: a reload is waiting or under way, and switching logs during it would leave this session running on the old one too. The next compaction rolls over.";
	}
	// A switch replaces the context a carry reads and closes through, as a
	// reload does (lib/internal/carry/under-way.ts).
	const to = carryHoldsYet(sessions.getSessionId());
	if (to !== undefined) {
		return `Not rolled over: this session's work is being carried to ${to}, and switching logs would end the carry part-way. The next compaction rolls over.`;
	}
	slot.rolling = true;
	try {
		return await switchToRolled(pi, ctx, parent);
	} finally {
		slot.rolling = false;
	}
}

/** Write the fresh log and switch to it, once nothing else is switching. */
async function switchToRolled(
	pi: ExtensionAPI,
	ctx: ExtensionCommandContext,
	parent: string,
): Promise<string> {
	const sessions = ctx.sessionManager;
	const carry: Carry = { carried: {} };
	pi.events.emit(ROLLOVER_CARRY, carry);
	const rolled = rollOver(sessions.getBranch() as unknown as Entry[], {
		parentSession: parent,
		cwd: sessions.getCwd(),
		version: sessions.getHeader()?.version,
		carried: carry.carried,
	});
	if (!rolled) {
		return "Nothing to roll over: this session has no compaction to start a fresh log from.";
	}
	const before = sizeOf(parent);
	const path = writeRolled(dirname(parent), rolled);
	const after = sizeOf(path);
	const size = (bytes: number) => formatSize({ bytes, complete: true });
	const said = `Rolled this session over into a fresh log (${size(before)} to ${size(after)}); the earlier log is its parent, and session_recall still reads it.`;
	const provider = ctx.model?.provider ?? NO_PROVIDER;
	// An older pi has no registered config to read, and carries no auth.
	const auth = authOf(
		ctx.modelRegistry?.getRegisteredProviderConfig?.(provider),
		sessionEnv(ctx).snapshot(),
	);
	carryModel({
		path,
		provider,
		modelId: ctx.model?.id ?? "",
		thinkingLevel: pi.getThinkingLevel(),
		...(auth ? { auth } : {}),
	});
	// Marked before the switch, since the session left can be started
	// again before the switch returns (see lib/internal/session/left.ts).
	const left = sessions.getSessionId();
	leaveSession(left);
	// A new process gives back what this one gathered; the switch below,
	// in this process, is what a session its holder can't restart gets.
	const restart: RestartAsk = { session: left, sessionFile: path };
	pi.events.emit(RESTART_ASK, restart);
	if (restart.restarting) return `${said} ${STARTING_AGAIN}`;
	const why = whyNot(restart.why);
	const stayed = `${said} This process carries on: ${why}.`;
	let cancelled = true;
	try {
		// Written where a reader of the logs finds it afterwards: the
		// screen's words go with the window, and the answer on the bus
		// with this call. A note that can't be written stops no roll.
		try {
			noteInRolled(path, rolled, ROLLED_IN_PROCESS, { why });
		} catch {
			// The screen still says it.
		}
		({ cancelled } = await ctx.switchSession(path, {
			withSession: async (fresh) => {
				fresh.ui.notify(stayed, "info");
			},
		}));
	} finally {
		if (cancelled) stayInSession(left);
	}
	return cancelled ? "Not rolled over: the switch was called off." : stayed;
}

/**
 * The custom entry a fresh log gets, after its record, when the roll
 * switched to it in its own process: why nothing started the session
 * again in a new one. A record, so a later roll leaves it behind.
 */
export const ROLLED_IN_PROCESS = "rolled-in-process";

/** Why, where nothing on the bus answered a roll's ask to start again. */
const NOTHING_ANSWERED = "nothing answered that could start it again";

/** The longest a reason is written at. */
const WHY_CHARS = 200;

/**
 * The reason an answer gave, on one line of bounded length: it can
 * name a job by the first line of a command, and goes to the screen.
 */
function whyNot(answered: unknown): string {
	if (typeof answered !== "string") return NOTHING_ANSWERED;
	// The cut adds three dots past its bound.
	return cutWhole(oneLine(answered), WHY_CHARS - 3) || NOTHING_ANSWERED;
}

/** Said once a rolled session's holder will start it again on its fresh log. */
export const STARTING_AGAIN =
	"It starts again on it in a new process, which gives back the memory the old one gathered.";

/**
 * Give back the built-in tools a log rolled over by an earlier version
 * of this extension lost on a resume, and say so. Returns their names.
 */
export function restoreLostBuiltIns(
	pi: Pick<ExtensionAPI, "getActiveTools" | "getAllTools" | "setActiveTools">,
	ctx: Pick<ExtensionContext, "sessionManager" | "hasUI" | "ui">,
): string[] {
	// Most logs lost nothing, and their branch is all that is read.
	const candidates = builtInsLostToRollover(ctx.sessionManager.getBranch());
	if (candidates.length === 0) return [];
	const active = pi.getActiveTools();
	const registered = new Set(pi.getAllTools().map((tool) => tool.name));
	const lost = candidates.filter(
		(name) => registered.has(name) && !active.includes(name),
	);
	if (lost.length === 0) return [];
	pi.setActiveTools([...active, ...lost]);
	if (ctx.hasUI) {
		ctx.ui.notify(
			`Gave back ${lost.join(", ")}, which this session's rolled-over log had lost.`,
			"info",
		);
	}
	return lost;
}

/** The custom entry a session's log gets when its model can't be set back. */
export const MODEL_NOT_SET_BACK = "model-not-set-back";

/**
 * The custom entry a rolled session's log gets when its provider's auth
 * had to be put back: what it lacked, and whether the model then came
 * back, so the cause is on record when it is found.
 */
export const AUTH_PUT_BACK = "rollover-auth-put-back";

/** What setting a model back needs of pi. */
type SetBackApi = Pick<
	ExtensionAPI,
	| "setModel"
	| "getThinkingLevel"
	| "setThinkingLevel"
	| "appendEntry"
	| "events"
	| "registerProvider"
>;

/** Why `setBack` gives up on a provider with no auth, at its start. */
const NO_AUTH = "its provider has no auth configured";

/**
 * Put back the auth the session left had for `carried`'s provider: each
 * variable its registration names that is now unset, and the
 * registration's key, address and headers when the provider is now
 * registered without a key. Either is registered again, since pi marks
 * a provider as having auth only when it is registered. Answers what it
 * put back.
 */
function putAuthBack(
	pi: SetBackApi,
	ctx: SetBackContext,
	provider: string,
	auth: CarriedAuth | undefined,
): string[] {
	if (!auth) return [];
	const put: string[] = [];
	// The conversation's own environment: process.env on plain pi, and in
	// a host the one the host gives this conversation, so a key put back
	// for one never reaches another.
	const env = sessionEnv(ctx);
	for (const [name, value] of Object.entries(auth.variables)) {
		if (env.get(name)) continue;
		env.set(name, value);
		put.push(name);
	}
	const now = ctx.modelRegistry.getRegisteredProviderConfig?.(provider);
	if (auth.config?.apiKey === undefined) return put;
	if (now?.apiKey === undefined) put.push(now ? "its key" : "its registration");
	// With nothing missing, pi's record of which providers have auth is
	// what went stale, and registering again marks it afresh.
	else if (put.length === 0) put.push("registered again");
	pi.registerProvider(provider, auth.config);
	return put;
}

/** Whether pi can find auth for a provider, as a request would look. */
async function hasAuth(
	ctx: SetBackContext,
	provider: string,
): Promise<boolean> {
	// An older pi can't say, and is taken at its word.
	if (!ctx.modelRegistry.getProviderAuth) return true;
	try {
		return (await ctx.modelRegistry.getProviderAuth(provider)) !== undefined;
	} catch {
		return false;
	}
}

/**
 * Before a turn on a model that is set, put back its provider's auth
 * when pi can no longer find it, and remember it while it works.
 * Answers why the turn will still fail, once it has said so, or nothing.
 */
async function mendAuth(
	pi: SetBackApi,
	ctx: SetBackContext,
): Promise<string | undefined> {
	const model = ctx.model;
	if (!model) return undefined;
	if (await hasAuth(ctx, model.provider)) {
		const auth = authOf(
			ctx.modelRegistry.getRegisteredProviderConfig?.(model.provider),
			sessionEnv(ctx).snapshot(),
		);
		if (auth) rememberAuth(model.provider, auth);
		return undefined;
	}
	const put = putAuthBack(
		pi,
		ctx,
		model.provider,
		rememberedAuth(model.provider),
	);
	const named = `${model.provider}/${model.id}`;
	let why: string | undefined;
	if (put.length === 0) why = `${NO_AUTH}, and none was known to put back`;
	else if (!(await hasAuth(ctx, model.provider))) {
		why = `${NO_AUTH}, even with ${put.join(", ")} put back`;
	}
	pi.appendEntry(AUTH_PUT_BACK, {
		when: "before a turn",
		model: named,
		put,
		after: why ?? "set back",
	});
	if (why) {
		sayNoModel(
			pi,
			ctx,
			"before a turn",
			{
				provider: model.provider,
				modelId: model.id,
			},
			why,
		);
	}
	return why;
}

/** What setting a model back needs of the session. */
type SetBackContext = Pick<
	ExtensionContext,
	"sessionManager" | "model" | "modelRegistry" | "hasUI" | "ui"
>;

/**
 * Put the session on `wanted` and its thinking level. Answers nothing
 * once it is on it, or why it could not be: pi has no such model, or
 * its provider has no auth configured once pi has settled whether it
 * has. pi sets a model only where its record of which providers have
 * auth says so, and a fresh process fills that record only as each
 * provider's auth resolves: in a host, once its gateway key has. On 30
 * November 04TNWT's fresh process said it had no model, and was
 * answering 16 seconds later. So a refusal waits on that provider's
 * resolving, yes or no, and asks once more, whatever the resolving
 * reported, since its errors count catalogues as well as auth.
 */
async function setBack(
	pi: SetBackApi,
	ctx: SetBackContext,
	wanted: ChosenModel,
): Promise<string | undefined> {
	const on =
		ctx.model?.provider === wanted.provider && ctx.model.id === wanted.modelId;
	if (!on) {
		const model = ctx.modelRegistry.find(wanted.provider, wanted.modelId);
		if (!model) return "pi has no such model";
		if (!(await pi.setModel(model))) {
			const unsettled = await settleAuth(ctx, wanted.provider);
			if (!(await pi.setModel(model))) {
				const status = ctx.modelRegistry.getProviderAuthStatus(wanted.provider);
				const because = unsettled ? `; settling it failed: ${unsettled}` : "";
				return `${NO_AUTH} (${JSON.stringify(status)})${because}`;
			}
		}
	}
	if (wanted.thinkingLevel && pi.getThinkingLevel() !== wanted.thinkingLevel) {
		pi.setThinkingLevel(wanted.thinkingLevel);
	}
	return undefined;
}

/**
 * Wait for pi to settle whether `provider` has auth, its record
 * brought up to date. Answers nothing once settled, or what went
 * wrong, for a tell to say beside the refusal.
 */
async function settleAuth(
	ctx: SetBackContext,
	provider: string,
): Promise<string | undefined> {
	try {
		const settled = await ctx.modelRegistry.refresh({
			providers: [provider],
			allowNetwork: false,
		});
		const error = settled.errors.get(provider);
		return error ? `it reported ${kindOf(error)}` : undefined;
	} catch (error) {
		return `it threw ${kindOf(error)}`;
	}
}

/** An error's kind as JavaScript names one: letters alone, ending in Error. */
const ERROR_KIND = /^(?:[A-Z][A-Za-z]{0,40})?Error$/;

/**
 * What kind of error settling failed with, as a tell may say it to the
 * log, the window and the orchestrator: its class's name, never its
 * words. A key's resolving fails with whatever its tool last printed,
 * and six review rounds found a way past each scrub of that text, so
 * none of it is said. A name that isn't a plain error kind is said as
 * an error, so nothing a provider chose can ride in on it.
 */
function kindOf(error: unknown): string {
	const name = nameOf(error);
	return ERROR_KIND.test(name) ? name : "an error";
}

/**
 * An error's name, read once, or nothing. A name is a string only by
 * convention: a provider's own error may make it anything, or a getter
 * that throws, and either would escape the settle's catch.
 */
function nameOf(error: unknown): string {
	if (!(error instanceof Error)) return "";
	try {
		const name: unknown = error.name;
		return typeof name === "string" ? name : "";
	} catch {
		// A name that throws says nothing of the kind, and is said as none.
		return "";
	}
}

/**
 * Say in the session's log, loudly in its window, and on pi's bus for
 * the mesh to tell its orchestrator, that it is on no model: which it
 * ran on and why that could not be set back, so the cause outlives the
 * window and someone hears it with nobody at the window.
 */
function sayNoModel(
	pi: SetBackApi,
	ctx: SetBackContext,
	when: string,
	wanted: ChosenModel | undefined,
	why: string | undefined,
): void {
	const named = wanted ? `${wanted.provider}/${wanted.modelId}` : undefined;
	if (named && why) {
		pi.appendEntry(MODEL_NOT_SET_BACK, { when, model: named, why });
	}
	sayOnNoModel(pi.events, {
		when,
		...(named ? { model: named } : {}),
		...(why ? { why } : {}),
	});
	if (!ctx.hasUI) return;
	const had = named
		? ` It ran on ${named}, which can't be set back: ${why ?? "unknown"}.`
		: "";
	ctx.ui.notify(
		`This session has no model, so it can't answer.${had} Choose one with /model.`,
		"error",
	);
}

/**
 * Set back the model and thinking level a rollover carried into this
 * session, else the ones its log chose last, and say so loudly when a
 * session that replaced another is left on no model. pi's own start
 * says when it has none, so a startup is left to it. Returns the model
 * it ended on, as provider/id, or nothing.
 */
export async function restoreCarriedModel(
	pi: SetBackApi,
	ctx: SetBackContext,
	reason: SessionStartEvent["reason"],
): Promise<string | undefined> {
	const carried = takeCarriedModel(ctx.sessionManager.getSessionFile());
	const wanted: ChosenModel | undefined =
		carried ??
		(hasNoModel(ctx.model)
			? modelOfBranch(ctx.sessionManager.getBranch())
			: undefined);
	if (carried?.auth) rememberAuth(carried.provider, carried.auth);
	let why = wanted ? await setBack(pi, ctx, wanted) : undefined;
	if (carried && wanted && why?.startsWith(NO_AUTH)) {
		const put = putAuthBack(pi, ctx, carried.provider, carried.auth);
		if (put.length > 0) {
			why = await setBack(pi, ctx, wanted);
			pi.appendEntry(AUTH_PUT_BACK, {
				model: `${wanted.provider}/${wanted.modelId}`,
				put,
				after: why ?? "set back",
			});
		}
	}
	if (hasNoModel(ctx.model)) {
		if (reason !== "startup") sayNoModel(pi, ctx, "start", wanted, why);
		return undefined;
	}
	return ctx.model ? `${ctx.model.provider}/${ctx.model.id}` : undefined;
}

/**
 * Before a turn starts on no model, set back the one the log chose
 * last, so the turn runs on it rather than failing with "Unknown
 * provider: unknown". A session can come up on no model after its
 * start set it back, or with nothing set back at its start, and this is
 * the last moment it can be mended unseen. On a model that is set, put
 * back its provider's auth when pi can no longer find it. Returns why
 * it could not, once it has said so, or nothing.
 */
export async function restoreModelBeforeTurn(
	pi: SetBackApi,
	ctx: SetBackContext,
): Promise<string | undefined> {
	if (!hasNoModel(ctx.model)) return mendAuth(pi, ctx);
	const wanted = modelOfBranch(ctx.sessionManager.getBranch());
	if (!wanted) return undefined;
	const why = await setBack(pi, ctx, wanted);
	if (why) sayNoModel(pi, ctx, "before a turn", wanted, why);
	return why;
}

export default function rolloverWorkflow(pi: ExtensionAPI) {
	// Said for the person reading the log, never read back.
	leaveInParentLog(MODEL_NOT_SET_BACK);
	leaveInParentLog(ROLLED_IN_PROCESS);
	leaveInParentLog(TOOLS_GIVEN_BACK);
	// A compaction has made the log's history dead weight; the next still
	// moment hands the rollover to the command, which can switch logs.
	let due = false;
	// The session the roll is due for, and the one whose still moment
	// the roll took and has yet to use (lib/internal/session/still.ts).
	let dueFor: string | undefined;
	let took: string | undefined;

	const dispatch = () => {
		due = false;
		pi.sendUserMessage(`/${COMMAND}`, { expandPromptTemplates: true });
	};

	/** Whether nothing would be lost by switching logs now. */
	const still = () => reloadSlot().request === undefined;

	pi.on("session_start", async (event, ctx) => {
		// A reload waiting when a compaction made a roll due took the still
		// moment the roll waited for, and restarted this extension; the log
		// still says what was due.
		due = event.reason === "reload" && compacted(ctx) && wantsRoll(ctx);
		dueFor = ctx.sessionManager.getSessionId();
		restoreLostBuiltIns(pi, ctx);
		restoreToolsOfBrokenChain(pi, ctx);
		await restoreCarriedModel(pi, ctx, event.reason);
	});

	// A typed prompt is checked for a model before its turn prepares, so
	// it is mended on its input; a turn a message starts, on its start.
	pi.on("input", async (_event, ctx) => {
		await restoreModelBeforeTurn(pi, ctx);
	});
	pi.on("before_agent_start", async (_event, ctx) => {
		await restoreModelBeforeTurn(pi, ctx);
	});

	// A session rolled away from that is started again runs no turn: pi
	// saves nothing it says, and on 3 November one repeated the same turn
	// for hours, a model call each time (lib/internal/session/left.ts).
	pi.on("turn_start", async (_event, ctx) => {
		if (!sessionLeft(ctx.sessionManager.getSessionId())) return;
		// Stopped by the harness, not the person: away mode stays on.
		stoppingFromOutside(ctx);
		ctx.abort();
	});

	pi.on("session_compact", async (_event, ctx) => {
		if (!wantsRoll(ctx)) return;
		due = true;
		dueFor = ctx.sessionManager.getSessionId();
		// A compaction asked for between runs has no settle to wait for.
		let idle = false;
		try {
			idle = ctx.isIdle();
		} catch {
			return;
		}
		if (idle && still()) dispatch();
	});

	pi.on("agent_settled", async (event) => {
		if (!due || settledAborted(event) || !still()) return;
		dispatch();
	});

	// pi stops a run before it compacts, so the settle a compaction gives
	// is an aborted one, and the run is resumed as the compaction lands:
	// a session nobody is at never gives another. The compaction's own
	// end is the still moment such a session has.
	const unlistenStill = pi.events.on(STILL_MOMENT, (data) => {
		if (!isStillMoment(data) || data.taken !== undefined) return;
		if (!due || data.session !== dueFor || !still()) return;
		// Held before the send: pi may run the command inside it, and the
		// command gives back only a moment it finds held.
		took = data.session;
		try {
			dispatch();
		} catch {
			// Not sent, so the moment is left and the roll is still due.
			took = undefined;
			due = true;
			return;
		}
		data.taken = TAKEN_BY_ROLL;
	});
	// pi's bus outlives a reload, and the runtime that comes next
	// listens for itself.
	pi.on("session_shutdown", async () => {
		unlistenStill();
	});

	pi.registerCommand(COMMAND, {
		description:
			"Carry on in a fresh log holding only what the model still sees, with this one as its parent.",
		handler: async (_args, ctx) => {
			const held = took;
			took = undefined;
			let said: string | undefined;
			try {
				said = await rollOverNow(pi, ctx);
			} finally {
				// A roll that replaced nothing gives back the moment it took,
				// so the run that moment kept waiting is resumed here.
				if (held !== undefined && !said?.startsWith("Rolled")) {
					whileCurrent(() =>
						pi.events.emit(STILL_RETURNED, { session: held }),
					)();
				}
			}
			// A successful switch said it in the fresh session already.
			if (!said.startsWith("Rolled")) ctx.ui.notify(said, "info");
		},
	});
}
