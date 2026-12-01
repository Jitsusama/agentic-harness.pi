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
			// A line continued before a program's argument starts no
			// assignment.
			["echo \\\na[ 0 #x ]=1", "echo \\\na[ 0 "],
		];
		for (const [source, left] of cases) {
			expect(read(source), source).toBe(left);
		}
	});

	it("finds a comment past a word where bash reads a program's name", () => {
		const cases: [source: string, left: string][] = [
			// `time` after an assignment is a program, its words no
			// assignment's.
			["x=1 time a[ 0 #x ]=1", "x=1 time a[ 0 "],
			["time -- echo a[ 0 #x ]=1", "time -- echo a[ 0 "],
			["echo -- a[ 0 #x ]=1", "echo -- a[ 0 "],
			["echo coproc N a[ 0 #x ]=1", "echo coproc N a[ 0 "],
		];
		for (const [source, left] of cases) {
			expect(read(source), source).toBe(left);
		}
	});

	it("counts only brackets inside `$[` and a subscript", () => {
		expect(read("echo $[ 1 ( ] #x")).toBe("echo $[ 1 ( ] ");
		expect(read("a[ 0 (1 ]=1 #x")).toBe("a[ 0 (1 ]=1 ");
	});

	it("finds none inside a subscript where bash reads an assignment", () => {
		for (const source of [
			"a[ 0 #x ]=1",
			'x="a b" a[ 0 #x ]=1',
			"a[0]=1 b[ 0 #x ]=1",
			"x=1 \\\na[ 0 #x ]=1",
			"a=([ 0 #x ]=1)",
			"echo; a[ 0 #x ]=1",
		]) {
			expect(read(source), source).toBe(source);
		}
	});

	it("finds none inside a subscript after each reserved word a command may follow", () => {
		for (const source of [
			"time a[ 0 #x ]=1",
			"time -p a[ 0 #x ]=1",
			"time -- a[ 0 #x ]=1",
			"time -p -- a[ 0 #x ]=1",
			"coproc a[ 0 #x ]=1",
			"coproc N a[ 0 #x ]=1",
			"! a[ 0 #x ]=1",
			"{ a[ 0 #x ]=1; }",
			"if a[ 0 #x ]=1; then :; fi",
			"if :; then a[ 0 #x ]=1; fi",
			"if false; then :; elif a[ 0 #x ]=1; then :; fi",
			"if false; then :; else a[ 0 #x ]=1; fi",
			"while a[ 0 #x ]=1; false; do :; done",
			"until a[ 0 #x ]=1; true; do :; done",
			"for i in 1; do a[ 0 #x ]=1; done",
		]) {
			expect(read(source), source).toBe(source);
		}
	});

	it("finds none inside a subscript after each separator, which starts a command", () => {
		for (const source of [
			"echo && a[ 0 #x ]=1",
			"echo || a[ 0 #x ]=1",
			"echo | a[ 0 #x ]=1",
			"echo & a[ 0 #x ]=1",
			"echo\na[ 0 #x ]=1",
			"(a[ 0 #x ]=1)",
			"echo $(a[ 0 #x ]=1)",
		]) {
			expect(read(source), source).toBe(source);
		}
	});

	it("reads arithmetic past a quote's escape and a substitution's comment", () => {
		expect(read('(( "\\")" #x ))')).toBe('(( "\\")" #x ))');
		expect(read("(( $(: #(\n) + 0 #x ))")).toBe("(( $(: \n) + 0 #x ))");
	});

	it("reads arithmetic past a dollar-quoted string and a heredoc in a substitution", () => {
		for (const source of [
			"(( $'\\)' #x ))",
			"(( $'\\')' #x ))",
			"(( $(cat <<E\n)\nE\n) #x ))",
		]) {
			expect(read(source), source).toBe(source);
		}
	});

	it("reads parentheses closing on one `)` as a subshell in a subshell", () => {
		expect(read("((true #) )\n))")).toBe("((true \n))");
	});

	it("reads arithmetic where its lookahead runs past its bounds", () => {
		const within = " ".repeat(4000);
		const past = " ".repeat(4100);
		expect(read(`((true${within}#) )\n))`)).toBe(`((true${within}\n))`);
		expect(read(`((true${past}#) )\n))`)).toBe(`((true${past}#) )\n))`);
		const nested = (depth: number) =>
			`((true ${"(".repeat(depth)}${")".repeat(depth)} `;
		expect(read(`${nested(60)}#) )\n))`)).toBe(`${nested(60)}\n))`);
		expect(read(`${nested(70)}#) )\n))`)).toBe(`${nested(70)}#) )\n))`);
	});

	it("reads a case's pattern, whose `)` closes nothing open", () => {
		for (const source of [
			"case x in *) a[ 0 #x ]=1;; esac",
			"case x in (*) a[ 0 #x ]=1;; esac",
			"case x in y) :;; *) a[ 0 #x ]=1;; esac",
		]) {
			expect(read(source), source).toBe(source);
		}
		// A pattern is a word, never an assignment.
		expect(read("case x in a[ #x\n]) :;; esac")).toBe(
			"case x in a[ \n]) :;; esac",
		);
	});
});
