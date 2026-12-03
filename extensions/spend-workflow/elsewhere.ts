/**
 * What other machines' sessions took: heard from their presences as a
 * pass ends, and which cut of it a report shows.
 *
 * A session on another machine writes its log there, so no pass here
 * reads its turns. It says its day's turns and cost in its presence,
 * which the node carries to every machine, so a pass takes those into
 * the ledger by session and day (the ledger's `elsewhere.ts` says how
 * each turn is counted once). A figure is as fresh as the last pass
 * that heard it: a session's last minutes before its day turns, or
 * before its presence is let go, can go unheard.
 */

import { join } from "node:path";
import type {
	CostDimension,
	DayElsewhere,
	ElsewhereDimension,
	HeardElsewhere,
	TurnStore,
} from "../../lib/core/observability/index.ts";
import { stateDir } from "../../lib/internal/paths.ts";
import { createPresences, type Presence } from "../../lib/mesh/presence.ts";
import { isUsage } from "../../lib/mesh/usage.ts";

/** A day as a session's usage says it. */
const DAY = /^\d{4}-\d\d-\d\d$/;

/**
 * The days sessions on other machines say they are counting, one a
 * presence that names its machine and has made a turn. A presence is
 * another machine's word, so a day or a count that isn't one is left
 * out rather than written.
 */
export function daysSaidElsewhere(
	presences: readonly Presence[],
): DayElsewhere[] {
	const days: DayElsewhere[] = [];
	for (const one of presences) {
		if (one.machine === undefined || !isUsage(one.usage)) continue;
		const turns = one.usage.turns.today;
		const cost = one.usage["pi.cost.usd"].today;
		if (!DAY.test(one.usage.day) || !isCount(turns) || !isAmount(cost)) {
			continue;
		}
		if (turns === 0 && cost === 0) continue;
		days.push({
			sessionId: one.session,
			day: one.usage.day,
			machine: one.machine,
			quest: one.quest ?? null,
			model:
				one.usage["gen_ai.response.model"] ??
				one.usage["gen_ai.request.model"] ??
				null,
			turns,
			cost,
		});
	}
	return days;
}

function isCount(value: number): boolean {
	return Number.isSafeInteger(value) && value >= 0;
}

function isAmount(value: number): boolean {
	return Number.isFinite(value) && value >= 0;
}

/** Take what the mesh's presences say of other machines into the ledger. */
export async function hearElsewhere(
	store: TurnStore,
	now = new Date(),
	presences = join(stateDir("mesh-workflow"), "presence"),
): Promise<HeardElsewhere> {
	const said = daysSaidElsewhere(await createPresences(presences).listed());
	return await store.hearElsewhere(said, now.toISOString());
}

/** The cuts a presence can give, each under the name a report asks by. */
const CUTS: Partial<Record<CostDimension, ElsewhereDimension>> = {
	quest: "quest",
	day: "day",
	model: "model",
	session: "session",
};

/**
 * How spend elsewhere is cut for a report grouped by this: the same
 * way where a presence says it, and by machine where it doesn't (a
 * repo, a document, a kind, a thinking level) or nothing was asked.
 */
export function elsewhereCut(by: CostDimension | undefined): {
	readonly dimension: ElsewhereDimension;
	readonly title: string;
} {
	const dimension = (by && CUTS[by]) ?? "machine";
	return { dimension, title: `Other machines by ${dimension}` };
}
