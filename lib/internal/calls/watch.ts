/**
 * Whether the person is on a call, kept current beside something that
 * runs long and must stop for one.
 *
 * A sweep of the machine's trees read whether it had room once, before
 * it began, and then walked for half an hour or more: on 8 December
 * it read the disk through its person's fourth call and into the
 * fifth. What runs that long asks again as it goes. The asking is by
 * its own timer, so whatever it runs beside reads the last answer at
 * once, between two of its own steps, and never waits on a probe.
 *
 * A probe that can't say leaves the last answer standing: a probe is
 * slowest when the machine is busiest, and one timing out mid-call
 * must not start the reading again.
 */

/** Asks whether a call is on: true, false, or nothing where it can't say. */
export type CallAsk = () => Promise<boolean | undefined>;

/** A call watched while something long runs. */
export interface CallWatch {
	/** Ask now, and answer once the probe has. */
	look(): Promise<boolean>;
	/** The last answer, at once. */
	on(): boolean;
	/** Ask again every so often until {@link CallWatch.stop}. */
	start(): void;
	/** Ask no more. */
	stop(): void;
}

/** How often a watched call is asked about again. */
export const CALL_LOOK_EVERY_MS = 5_000;

/** Watch a call through `ask`, asking again every `everyMs` once started. */
export function watchCall(
	ask: CallAsk,
	everyMs: number = CALL_LOOK_EVERY_MS,
): CallWatch {
	let on = false;
	let looking: Promise<boolean> | undefined;
	let timer: ReturnType<typeof setInterval> | undefined;
	const look = (): Promise<boolean> => {
		looking ??= ask()
			.catch(() => undefined)
			.then((onCall) => {
				// One that can't say leaves the last answer standing.
				if (onCall !== undefined) on = onCall;
				looking = undefined;
				return on;
			});
		return looking;
	};
	return {
		look,
		on: () => on,
		start: () => {
			if (timer !== undefined) return;
			timer = setInterval(() => void look(), everyMs);
			// It keeps nothing alive that is otherwise done.
			timer.unref?.();
		},
		stop: () => {
			if (timer !== undefined) clearInterval(timer);
			timer = undefined;
		},
	};
}
