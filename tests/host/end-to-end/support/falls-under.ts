/**
 * A reading made again while it stands at or over a mark, for what a
 * host lets go only once a teardown nobody outside can wait on has
 * ended. reload-frees reads a host's heap after each reload: the old
 * runtime's teardown runs on after the new one says it landed, and a
 * heap read before it ends still holds the old copy. On 9 December the
 * case failed on a loaded machine with the third reading one copy over
 * the other two, then passed untouched, and a fixed pause before one
 * reading can't tell that from a copy kept for good. Read again, a copy
 * still being let go falls under the mark and a kept one never does.
 * The case that uses it runs only in test:host, so the rule is held
 * here, where a unit test replays readings against it.
 */

/** How a reading at or over its mark is waited on. */
export interface ReadAgain {
	/** The most readings made, the first among them; one is always made. */
	readonly most: number;
	/** What is waited on between one reading and the next. */
	readonly rest: () => Promise<void>;
}

/**
 * Every reading `read` gave, in order, ending at the first one under
 * `under`, or after `again.most` of them where none was: one at least,
 * whatever the most, and each after the first only once the rest before
 * it has ended.
 */
export async function readUntilUnder(
	read: () => Promise<number>,
	under: number,
	again: ReadAgain,
): Promise<number[]> {
	const readings = [await read()];
	while (readings.length < again.most && (readings.at(-1) ?? 0) >= under) {
		await again.rest();
		readings.push(await read());
	}
	return readings;
}

/**
 * What `read` gave after each of `steps` in turn, a list a step: one
 * reading after each but the last, and after the last every reading
 * {@link readUntilUnder} makes against the first step's reading plus
 * `growth`. Only the last is held to the first, so only it is read
 * again; a step between them is read once, for the record.
 *
 * The first is read once too, since nothing says what it should fall
 * under. Read while a copy is still being let go it stands one copy
 * high, and the mark with it: a copy kept at one later step is then
 * hidden, and a copy kept at each of two still stands a copy over the
 * mark, which is what a leak a step looks like. On a host on 9 December
 * six readings after the first reload stayed within 0.1 MB, where the
 * second's and the third's fell two and three MB inside nine seconds
 * and then stood.
 */
export async function readAfterEach(
	steps: readonly (() => Promise<void>)[],
	read: () => Promise<number>,
	growth: number,
	again: ReadAgain,
): Promise<number[][]> {
	const readings: number[][] = [];
	for (const [at, step] of steps.entries()) {
		await step();
		const first = readings[0]?.[0];
		readings.push(
			at === steps.length - 1 && first !== undefined
				? await readUntilUnder(read, first + growth, again)
				: [await read()],
		);
	}
	return readings;
}

/**
 * How far the last of `readings` stands over the first, as
 * {@link readAfterEach} gave them: not a number where either is
 * missing, which is under no bound.
 */
export function grewBy(readings: readonly (readonly number[])[]): number {
	const first = readings[0]?.[0];
	const last = readings.at(-1)?.at(-1);
	return first === undefined || last === undefined ? Number.NaN : last - first;
}
