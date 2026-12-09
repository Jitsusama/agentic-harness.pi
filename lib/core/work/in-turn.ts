/**
 * Calls under one key, each run once the ones before it have settled.
 *
 * Two calls that would each make the same thing, as two cuts of one
 * tree do, are run one after the other, so the second finds what the
 * first made. The queue is the caller's own map, so its turns last as
 * long as whoever keeps that map.
 */

/**
 * Run `fn` once every earlier call under `key` has settled. A call
 * stopped while it waits leaves at once and never runs; one that has
 * started is the provider's to stop, through the same signal.
 */
export function inTurn<T>(
	queues: Map<string, Promise<unknown>>,
	key: string,
	signal: AbortSignal | undefined,
	fn: () => Promise<T>,
): Promise<T> {
	const before = queues.get(key) ?? Promise.resolve();
	let waiting = true;
	const turn = before.then(
		() => run(),
		() => run(),
	);
	function run(): Promise<T> {
		waiting = false;
		if (signal?.aborted) return Promise.reject(stopped());
		return fn();
	}
	const settled = turn.then(
		() => undefined,
		() => undefined,
	);
	queues.set(key, settled);
	void settled.then(() => {
		if (queues.get(key) === settled) queues.delete(key);
	});
	if (!signal) return turn;
	return new Promise<T>((resolve, reject) => {
		const leave = (): void => {
			if (!waiting) return;
			// The queue still owns the turn, which will skip itself.
			turn.catch(() => undefined);
			reject(stopped());
		};
		if (signal.aborted) return leave();
		signal.addEventListener("abort", leave, { once: true });
		turn.then(
			(value) => {
				signal.removeEventListener("abort", leave);
				resolve(value);
			},
			(error: unknown) => {
				signal.removeEventListener("abort", leave);
				reject(error);
			},
		);
	});
}

/** What a cut stopped while it waited its turn rejects with. */
function stopped(): Error {
	const error = new Error(
		"Stopped while waiting for another cut of this tree.",
	);
	error.name = "AbortError";
	return error;
}
