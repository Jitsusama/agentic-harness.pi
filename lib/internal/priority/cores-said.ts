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
 * Saying it changes nothing about when a job gets its turn: nothing
 * that gives turns reads it, and it is read only where it is no part of
 * the name the queue knows the work by.
 */

import { homedir } from "node:os";
import { heavyStepsAt } from "./queue.ts";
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
 * A step that says {@link CORES_VARIABLE} through `env`. That spelling
 * stays in the work's name (queue.ts's `whatOf`), by which the queue
 * knows work it has seen, so a number read from it would have changed
 * the job's turn.
 */
const THROUGH_ENV = new RegExp(`\\benv\\s[^;|&]*\\b${CORES_VARIABLE}=`);

/**
 * The cores `command` says its heavy work will use:
 * {@link CORES_VARIABLE} as each step the queue reads as heavy work
 * sees it (queue.ts's `heavyStepsAt`), set for that step or exported
 * before it in the same command (step-variable.ts's `valuesAtSteps`).
 * A command runs under one job, one step at a time, so of several heavy
 * steps it is the most any one said, and nothing where one of them
 * said none: the first step's number would otherwise stand for a later
 * step that uses every core. Nothing either where no one step is
 * heavy, as heavy work in a shell's quoted word, for a value that is no
 * plain whole number from 1, or where it is said through `env`
 * ({@link THROUGH_ENV}).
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
	const heavy = heavyStepsAt(steps, command, where);
	if (heavy.length === 0) return undefined;
	const values = valuesAtSteps(steps, CORES_VARIABLE, undefined, "harness");
	let most = 0;
	for (const at of heavy) {
		const said = values[at];
		const step = steps[at]?.step ?? "";
		if (
			said === undefined ||
			!WHOLE_FROM_ONE.test(said) ||
			THROUGH_ENV.test(step)
		) {
			return undefined;
		}
		most = Math.max(most, Number(said));
	}
	return most;
}
