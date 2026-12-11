/**
 * Side completions: run a one-shot completion against a model
 * from the registry, off the agent's own loop.
 *
 * The advisor and correction capture both need a cheap second
 * model to distill or judge without disturbing the doer. The
 * mechanism (resolve a model and its auth, run one completion or a
 * bounded tool-using loop) takes the model call as an injected
 * `complete` function, which keeps it testable without a model.
 * This barrel supplies pi's own: it resolves `completeSimple` from
 * pi-ai's compat subpath, so callers make the two-argument call.
 *
 * A completion that names no model asks the one the package's config
 * names as its side model (settings.ts), ahead of a guess by name.
 * It also keeps the machine's memory of gone models, a file in the
 * package's data folder, which every side completion that brings none
 * of its own reads and adds to, so a model a provider has retired is
 * asked once a day on the machine rather than before every completion.
 *
 * The compat subpath holds `completeSimple` in pi 0.80.x. The
 * specifier is held in a variable so the typechecker treats the
 * dynamic import as untyped rather than trying to resolve a
 * subpath the older typecheck dependency lacks.
 */

import { join } from "node:path";
import { dataDir } from "../internal/paths.ts";
import { type GoneModels, rememberGoneModels } from "./gone.ts";
import {
	type InvestigationRequest,
	type InvestigationResult,
	runInvestigation as runInvestigationWith,
} from "./investigate.ts";
import { settledSideModel, withSideModel } from "./settings.ts";
import {
	runSideCompletion as runSideCompletionWith,
	type SideCompletionRequest,
	type SideCompletionResult,
} from "./side.ts";
import { sayingOnce } from "./told.ts";
import type { CompatModule, CompletionRegistry } from "./types.ts";

export type {
	InvestigationRequest,
	InvestigationResult,
	LoopTool,
} from "./investigate.ts";
export type {
	SideCompletionRequest,
	SideCompletionResult,
} from "./side.ts";
export type { CompletionRegistry } from "./types.ts";

const COMPAT_SPECIFIER = "@earendil-works/pi-ai/compat";

async function completeSimple(
	...args: Parameters<CompatModule["completeSimple"]>
): ReturnType<CompatModule["completeSimple"]> {
	const { completeSimple: run } = (await import(
		COMPAT_SPECIFIER
	)) as CompatModule;
	return run(...args);
}

let machineGone: GoneModels | undefined;

/** What this process has already said, so each notice is said once. */
const said = new Set<string>();

/** The machine's memory of gone models, opened at first use. */
function goneOnMachine(): GoneModels {
	machineGone ??= rememberGoneModels(
		join(dataDir("completion"), "gone-models.json"),
	);
	return machineGone;
}

/** Run one completion off the agent's loop, through pi's own model call. */
export async function runSideCompletion(
	registry: CompletionRegistry,
	request: SideCompletionRequest,
): Promise<SideCompletionResult> {
	return runSideCompletionWith(
		registry,
		await onMachine(request),
		completeSimple,
	);
}

/** Run a bounded tool-using loop off the agent's loop, through pi's own model call. */
export async function runInvestigation(
	registry: CompletionRegistry,
	request: InvestigationRequest,
): Promise<InvestigationResult> {
	return runInvestigationWith(
		registry,
		await onMachine(request),
		completeSimple,
	);
}

/**
 * `request` with the machine's side model and memory of gone models,
 * its notices said once each in this process, and a setting that
 * can't be read said among them.
 */
async function onMachine<
	T extends SideCompletionRequest | InvestigationRequest,
>(request: T): Promise<T> {
	const settled = await settledSideModel();
	const onNotice =
		request.onNotice === undefined
			? undefined
			: sayingOnce(said, request.onNotice);
	if (settled.warning !== undefined) {
		onNotice?.(
			`Side model setting not read: ${settled.warning}. The side model is guessed by name instead.`,
		);
	}
	return {
		...withSideModel(request, settled),
		gone: request.gone ?? goneOnMachine(),
		onNotice,
	};
}
