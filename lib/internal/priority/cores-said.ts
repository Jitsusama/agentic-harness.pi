/**
 * The cores a heavy step says it will use, as its command tells the
 * queue. The queue admits by memory and pressure and counts no cores, so
 * a machine's record said how many heavy runs it had in hand and never
 * how much of the machine they took: two whole test suites left a
 * 96-core room at a load of about 20 on 5 December, and nothing reading
 * the record could tell that from a room with none to spare. A reader
 * packing machines sums what the runs in hand said (queue-record.ts),
 * each as the machine reads it (job.ts's `coresOf`).
 *
 * Saying it changes nothing about when a job gets its turn.
 */

import { homedir } from "node:os";
import { heavyStepAt } from "./queue.ts";
import { markedStepsOf, valuesAtSteps } from "./step-variable.ts";
import type { Where } from "./world-walk.ts";

/**
 * The variable a command sets to say how many cores its heavy step will
 * use, as it sets `PI_DUE_TO_START`: a plain whole number from 1.
 */
const CORES_VARIABLE = "PI_HEAVY_CORES";

/**
 * A plain whole number from 1 of at most four digits, as no machine
 * here has more cores than: no sign, no leading zero, no fraction, so a
 * value meant as something else reads as not said rather than as a
 * count.
 */
const WHOLE_FROM_ONE = /^[1-9]\d{0,3}$/;

/**
 * The cores `command` says its heavy work will use:
 * {@link CORES_VARIABLE} as the first step the queue reads as heavy
 * work sees it (queue.ts's `heavyStepAt`), set for that step or exported
 * before it in the same command (step-variable.ts's `valuesAtSteps`).
 * Nothing where that step sees none, where no one step is heavy, or for
 * a value that is no plain whole number from 1.
 *
 * Never what the shell was given: that is every command's alike, pi's
 * own included, so it would say the same of a build and of the search
 * run after it.
 */
export function coresSaidOf(
	command: string,
	where: Where = { home: homedir() },
): number | undefined {
	const steps = markedStepsOf(command);
	const at = heavyStepAt(steps, command, where);
	if (at === undefined) return undefined;
	const said = valuesAtSteps(steps, CORES_VARIABLE, undefined, "harness")[at];
	return said !== undefined && WHOLE_FROM_ONE.test(said)
		? Number(said)
		: undefined;
}
