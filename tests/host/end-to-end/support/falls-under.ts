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
	/** The most readings made, the first among them. */
	readonly most: number;
	/** What is waited on between one reading and the next. */
	readonly rest: () => Promise<void>;
}

/**
 * Every reading `read` gave, in order, ending at the first one under
 * `under`, or after `again.most` of them where none was.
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
