import { describe, expect, it } from "vitest";
import { uncommented } from "../../../../lib/internal/pineapple/flatten.ts";

/** The line as the shell's own reading leaves it, its comments gone. */
const read = (source: string) => uncommented(source, "past-substitutions");

describe("uncommented, read as the shell reads opener lines", () => {
	it("finds a comment after a glob's `[`, as bash 5.3 does", () => {
		const expansion = ["$", "{"].join("");
		const cases: [source: string, left: string][] = [
			["echo a[ #'", "echo a[ "],
			["echo {a[ #'", "echo {a[ "],
			["echo $(true) a[ #'", "echo $(true) a[ "],
			[`echo ${expansion}x}a[ #'`, `echo ${expansion}x}a[ `],
			["echo x\\;a[ #'", "echo x\\;a[ "],
			// `time` after an assignment is a program, its words no
			// assignment's.
			["x=1 time a[ 0 #x ]=1", "x=1 time a[ 0 "],
			// Inside `$[` and a subscript only brackets count.
			["echo $[ 1 ( ] #x", "echo $[ 1 ( ] "],
			["a[ 0 (1 ]=1 #x", "a[ 0 (1 ]=1 "],
		];
		for (const [source, left] of cases) {
			expect(read(source), source).toBe(left);
		}
	});

	it("finds none inside a subscript where bash reads an assignment", () => {
		for (const source of [
			"a[ 0 #x ]=1",
			'x="a b" a[ 0 #x ]=1',
			"a[0]=1 b[ 0 #x ]=1",
			"time a[ 0 #x ]=1",
			"time -p a[ 0 #x ]=1",
			"coproc a[ 0 #x ]=1",
			"! a[ 0 #x ]=1",
			"{ a[ 0 #x ]=1; }",
			"echo; a[ 0 #x ]=1",
		]) {
			expect(read(source), source).toBe(source);
		}
	});

	it("reads arithmetic past a quote's escape and a substitution's comment", () => {
		expect(read('(( "\\")" #x ))')).toBe('(( "\\")" #x ))');
		expect(read("(( $(: #(\n) + 0 #x ))")).toBe("(( $(: \n) + 0 #x ))");
	});
});
