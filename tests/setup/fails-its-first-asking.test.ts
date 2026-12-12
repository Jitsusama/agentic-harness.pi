// A case for asked-twice.test.ts to run under vitest itself. Where
// FAILS_FIRST_MARK names a file that isn't there yet, it makes the file
// and fails, so it passes only when asked again. An ordinary run names
// no such file, and there it passes at once.
import { existsSync, writeFileSync } from "node:fs";
import { expect, it } from "vitest";

it("passes once its mark is made", () => {
	const mark = process.env.FAILS_FIRST_MARK;
	if (mark !== undefined && !existsSync(mark)) {
		writeFileSync(mark, "");
		throw new Error("the first asking fails");
	}
	expect(mark === undefined || existsSync(mark), "the mark is made").toBe(true);
});
