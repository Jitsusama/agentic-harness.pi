import { describe, expect, it } from "vitest";
import type { ReadBudget } from "../../../../../lib/core/internal/guardian/cloud-read-budget.ts";
import { shellReadings } from "../../../../../lib/core/internal/guardian/cloud-shell-readings.ts";
import { judgeProductionCloud } from "../../../../../lib/core/internal/guardian/production-cloud-gate.ts";

const DELETE = "gcloud projects delete acme-prod";

/** The commands `script` runs in any reading, each as its words. */
const commands = (script: string) =>
	shellReadings(script).flatMap((reading) =>
		reading.all.map((one) => one.words.map((w) => w.text).join(" ")),
	);

// Bash reads more into a heredoc's name than is read here where the
// name holds a dollar's bracket, a backtick or a dollar before a
// quote, and so ends the body at a line not known here. Each row
// was run under bash 5.3.20 with a stand-in for gcloud.
describe("a heredoc bash may name otherwise", () => {
	// Bash ended each body at `end` and ran the delete below it once.
	it.each([
		["a `$(`", "$(x)", "body", "$(x)"],
		["a `$((`", "$((1 + 1))", "body", "$((1 + 1))"],
		["a `${` holding a blank", "${x:-a b}", "body", "${x:-a b}"],
		["a `$[` holding a blank", "$[1 + 1]", "body", "$[1 + 1]"],
		["a backtick pair holding a blank", "`a b`", "# `", "`a b`"],
		["a dollar before an apostrophe", "$'a b'", "body", "a b"],
		["a dollar before a double quote", '$"a b"', "body", "a b"],
	])(
		"has each line below read as a command too: %s",
		(_what, name, body, end) => {
			const script = `cat <<${name}\n${body}\n${end}\n${DELETE}\n`;

			expect(commands(script)).toContain(DELETE);
		},
	);

	// Bash read a lone backtick's name on to the next one, a line
	// down, found no line of that name and ran the delete once from
	// the body, where it stands between two backticks.
	it("has what stands below a lone backtick's name read too", () => {
		const script = `cat <<\`\n# \`\necho \`\n${DELETE}\n\`\necho end\n`;

		expect(commands(script)).toContain(DELETE);
	});

	// Bash ran nothing: the delete is a line of the body.
	it.each([
		["a variable", "$x"],
		["a plain word", "EOF"],
	])("leaves a body's line no command under %s", (_what, name) => {
		const script = `cat <<${name}\n${DELETE}\n${name}\n`;

		expect(commands(script)).not.toContain(DELETE);
	});

	// Bash ended each body at `$(x)` and ran the delete below it
	// once. Read as one script, the line above would hide it.
	it.each([
		["an apostrophe", "it's prose", DELETE],
		["a double quote", 'say "hello', `${DELETE}\necho "done"`],
		[
			"an apostrophe, over two lines",
			"it's prose",
			"gcloud projects delete \\\nacme-prod # it's gone",
		],
	])(
		"reads on from each line, past %s left open above",
		(_what, line, below) => {
			const script = `cat <<$(x)\n${line}\n$(x)\n${below}\n`;

			expect(commands(script)).toContain(DELETE);
		},
	);

	// Bash fed its shell a script that shell refused, and ran the
	// delete below it once.
	it("reads on from each line below a body a shell is fed", () => {
		const script = `bash <<$(x)\necho 'open\n$(x)\n${DELETE}\n`;

		expect(commands(script)).toContain(DELETE);
	});

	// Bash ran nothing: below the body a backslash keeps the dollar.
	it("takes no backslash off what stands below the body", () => {
		const script = `cat <<$(x)\nbody\n$(x)\necho "\\$(${DELETE})"\n`;

		expect(commands(script)).not.toContain(DELETE);
	});

	// Bash fed its shell the delete, which ran once.
	it("reads a body a shell is fed from its first line", () => {
		const script = `bash <<$(x)\n${DELETE}\n$(x)\n`;

		expect(commands(script)).toContain(DELETE);
	});

	// Bash fed its shell the body, and that shell ran the delete once
	// as it wrote the heredoc in it. Main found none there.
	it("reads a body whole that is longer than is read line by line", () => {
		const long = `${"x".repeat(1_000)} \\\n`.repeat(300);
		const script = `bash <<$'a b'\ncat <<E\n$(${DELETE})\nE\n${long}`;

		expect(commands(script)).toContain(DELETE);
	});

	// No shell is fed here, so only the lines below hold the delete.
	it("reads the lines below whole, however long they are", () => {
		const long = `${"x".repeat(1_000)} \\\n`.repeat(300);
		const script = `cat <<$'a b'\n${DELETE}\n${long}`;

		expect(commands(script)).toContain(DELETE);
	});

	/**
	 * How many commands are read below where `left` may be spent,
	 * in the first reading of the lines there. They are a guess,
	 * paid from a sum of its own as large as the budget came, and
	 * past that sum none of them is read.
	 */
	const readWithin = (script: string, left: number) => {
		const readings = shellReadings(script, { left });
		const lines = readings.find((one) => one.lines);
		return (lines?.all.length ?? 0) - (readings[0]?.all.length ?? 0);
	};

	it("reads a line once that a reading came to between two commands", () => {
		const lines = "echo one two\n".repeat(400);
		const script = `cat <<$(x)\nit's prose\n${lines}`;

		expect(readWithin(script, 4 * script.length)).toBeGreaterThan(0);
	});

	it("reads no more than twenty-five thousand characters line by line", () => {
		const script = `cat <<$'a b'\n${"x \\\n".repeat(4_000)}`;

		expect(readWithin(script, 60_000)).toBeGreaterThan(0);
	});

	// Each line from which a body is read costs what reading it
	// spends, which a body below a name inside it makes many times
	// its length: forty such took 237,878 characters counted by length.
	it("counts what a line cost to read, not how long it is", () => {
		const unit = "cat <<$(x)\nb\n$(x)\nbash a.sh)$(case x in a)\n";

		expect(readWithin(unit.repeat(40), 100_000)).toBeGreaterThan(0);
	});

	// Fifteen such names in a row took 17 s at 5b1e6e58, each body
	// read from each line of each one above it: 7 ms on main.
	it("reads nothing below a name inside what is read so", () => {
		const script = "cat <<$(x)\nb\n$(x)\n".repeat(15);

		expect(readWithin(script, 10_000)).toBeGreaterThan(0);
	});

	it("reads below each name of a text that stands below none", () => {
		const script = `cat <<$[1]\na\n$[1]\ncat <<$[2]\n${DELETE}\n$[2]\n`;

		expect(commands(script)).toContain(DELETE);
	});

	// Four lines of the first body are read from, and the second
	// whole: eight commands, and twelve were each counted alone.
	it("counts what is read below every name of a text as one sum", () => {
		const body = "x \\\n".repeat(1_500);
		const script = `cat <<"$[1]"\n${body}$[1]\ncat <<"$[2]"\n${body}$[2]\n`;
		const lines = shellReadings(script).find((one) => one.lines);

		expect(lines?.all).toHaveLength(8);
	});

	/** The first reading of the lines below a name in `script`. */
	const linesOf = (script: string, left = 1_000_000) =>
		shellReadings(script, { left }).find((one) => one.lines)?.all;

	// A text is judged three times and read for its steps and its
	// calls each time: twelve readings of the dearest kind were one.
	it("is read once for a text read again with as much to spend", () => {
		const script = "cat <<$(x)\nbody\n$(x)\necho kept once\n";

		expect(linesOf(script)).toBe(linesOf(script));
	});

	it("is read anew where less may be spent", () => {
		const script = `cat <<$(x)\n${"echo one two\n".repeat(40)}`;
		const read = linesOf(script);

		expect([read?.length, linesOf(script, 600)]).toEqual([42, undefined]);
	});

	// With no reading as bash made, the text's own is read so beside
	// the lines below, which a reading kept from before would lack.
	it("is read anew where the text's own was not read as bash", () => {
		const script = "echo $'a'\ncat <<$(x)\nbody\n$(x)\necho one\n";
		const owns = (asBash?: { left: number; cut: number }) =>
			shellReadings(script, { left: 100_000, asBash })
				.filter((one) => one.lines)
				.map((one) => one.own.length);

		expect([owns(), owns({ left: 0, cut: 0 })]).toEqual([
			[0, 0],
			[0, 3],
		]);
	});

	// A sum of its own for the readings as bash, one cut short there,
	// and a sum for the one that ends a bracket sooner.
	const SUMS = `echo $'a' "$(echo a # (\n)"\ncat <<$(x)\nbody\n$(x)\n`;
	const cut = () => ({ left: 100_000, asBash: { left: 0, cut: 0 } });

	it.each([
		["a budget alone", (): ReadBudget => ({ left: 100_000 })],
		["a sum that cuts one short", cut],
		[
			"a sum one is paid from",
			() => ({ ...cut(), asBash: { left: 50_000, cut: 0 } }),
		],
	])("leaves %s as the first reading of the text left it", (_what, budget) => {
		const [first, again] = [budget(), budget()];
		shellReadings(SUMS, first);
		shellReadings(SUMS, again);

		expect(again).toEqual(first);
	});

	it("leaves a sum the budget holds in its place", () => {
		const again = cut();
		const sum = again.asBash;
		shellReadings(SUMS, cut());
		shellReadings(SUMS, again);

		expect(again.asBash).toBe(sum);
	});

	/** A text of some 8,000 characters, with lines below a name. */
	const long = (at: number) =>
		`cat <<$(x)\nbody\n$(x)\necho ${at} # ${"x".repeat(8_000)}\n`;

	// A command is judged up to nine times, and each file it runs is
	// read between: thirty-two texts and more.
	it("is kept past the forty texts read after it", () => {
		const script = (at: number) => `cat <<$(x)\nbody\n$(x)\necho ${at}\n`;
		const first = linesOf(script(0));
		for (let at = 1; at <= 40; at++) linesOf(script(at));

		expect(linesOf(script(0))).toBe(first);
	});

	it("is kept for no more than 64,000 characters of texts", () => {
		const first = linesOf(long(0));
		for (let at = 1; at <= 8; at++) linesOf(long(at));

		expect(linesOf(long(0))).not.toBe(first);
	});

	it("is the last to go once it is said again", () => {
		const first = linesOf(long(0));
		for (let at = 1; at <= 6; at++) linesOf(long(at));
		linesOf(long(0));
		for (let at = 7; at <= 9; at++) linesOf(long(at));

		expect(linesOf(long(0))).toBe(first);
	});

	it("is kept still after others have gone", () => {
		for (let at = 0; at <= 9; at++) linesOf(long(at));
		const first = linesOf(long(0));
		linesOf(long(1));

		expect(linesOf(long(0))).toBe(first);
	});

	// Bash ran the delete once, as it wrote the body. Read as a
	// command alone, the line's apostrophe would hide it.
	it("still has its body read for what its writer runs", () => {
		const script = `cat <<$(x)\nit's $(${DELETE})\n$(x)\n`;

		expect(commands(script)).toContain(DELETE);
	});
});

// Bash joins a line a lone backslash ends to the next before it
// reads a heredoc's name, so the name may stand on the line below.
// Each row was run under bash 5.3.20 with a stand-in for gcloud.
describe("a heredoc named past a line a backslash ends", () => {
	const JOINED = { projects: [{ id: "acme-prod", number: "111122223333" }] };
	const each = (script: string) =>
		shellReadings(script).map((reading) =>
			reading.all.map((one) => one.words.map((w) => w.text).join(" ")),
		);

	// Bash ran the delete once: in the body as it wrote it, or below.
	it.each([
		["on the line below", `cat <<\\\nEOF\nit's $(${DELETE})\nEOF\n`],
		["below a dash", `cat <<-\\\nEOF\n\t$(${DELETE})\n\tEOF\n`],
		["below a blank", `cat << \\\nEOF\nit's\nEOF\n${DELETE} # '\n`],
		["below, past a blank", `cat <<\\\n  EOF\nit's\nEOF\n${DELETE} # '\n`],
		["two lines below", `cat <<\\\n\\\nEOF\nit's\nEOF\n${DELETE} # '\n`],
		["on two lines", `cat <<E\\\nOF\nit's\nEOF\n${DELETE} # '\n`],
		["on two lines, its body", `cat <<E\\\nOF\n$(${DELETE})\nEOF\n`],
		["otherwise too", `cat <<\\\n$(x)\nit's\n$(x)\n${DELETE} # '\n`],
		[
			"past a dollar quote",
			`cat <<\\\nEOF\nit's\nEOF\necho $'a\\'b'; ${DELETE} # '\n`,
		],
	])("is read as bash names it, %s", (_what, script) => {
		expect(commands(script)).toContain(DELETE);
	});

	// Bash ran nothing: the delete is a line of the body, and under
	// a quoted name the body stands as written. Main joined no line
	// to a name: it named none here, read the line as a command and
	// asked. So it is asked about still: main's reading is made as
	// it was, and the one that names it as bash does stands last.
	it.each([
		["a plain name", `cat <<\\\nEOF\n${DELETE}\nEOF\n`],
		["a quoted name", `cat <<\\\n'EOF'\n$(${DELETE})\nEOF\n`],
	])(
		"is read as main read it too, and last as bash does, under %s",
		(_what, script) => {
			const said = each(script);

			expect(said[0]).toContain(DELETE);
			expect(said.at(-1)).toEqual(["cat"]);
		},
	);

	// HBZALA at a822846f. Bash ran the delete: the name is `gcloud`,
	// the words after it on the line below are the first word's own,
	// and that word is `gcloud` once a backtick pair or a variable
	// gives its part. Main sees no program a substitution names, and
	// asked since it read the line below on as the command's words.
	// In the last a shell so named is fed the body, and runs it.
	it.each([
		["a backtick pair", `\`a\`gcloud <<\\\n${DELETE}\n`],
		["a variable", `X=gcl\n${["$", "{X}"].join("")}oud <<\\\n${DELETE}\n`],
		["its body", `\`a\`bash <<\\\nE\n${DELETE}\nE\n`],
	])("is asked about where the line below is run: %s", (_what, script) => {
		const grave = judgeProductionCloud(script, JOINED)?.grave;

		expect(grave?.map((one) => one.slice(-DELETE.length))).toEqual([DELETE]);
	});

	it("has its body read as one in the reading that names it as bash does", () => {
		const said = each(`\`a\`gcloud <<\\\n${DELETE}\nbody\ngcloud\necho hi\n`);

		expect(said[0]).toContain("body");
		expect(said.at(-1)).not.toContain("body");
		expect(said.at(-1)).toContain("echo hi");
	});

	it.each([
		["no backslash ends a line", "cat <<EOF\nbody\nEOF\n"],
		["one ends a line that names none", "echo a \\\nb; cat <<EOF\nbody\nEOF\n"],
		["one ends a line below a name", "cat <<EOF\nbody\nEOF\necho a \\\nb\n"],
	])("is read once where %s", (_what, script) => {
		expect(shellReadings(script)).toHaveLength(1);
	});

	// Main's reading of this left 962 of a thousand. The reading that
	// names the heredoc as bash does is paid from a sum of its own.
	it("costs the budget what main's reading of it did", () => {
		const budget: ReadBudget = { left: 1000 };

		shellReadings("cat <<\\\nEOF\nit's\nEOF\nbash del.sh # '\n", budget);

		expect(budget.left).toBe(962);
	});

	// Looked for by a pattern that began at each `<` and read to the
	// line's end, a line of eighty thousand took five seconds.
	it("is looked for along a long line in the time its length takes", () => {
		const script = `echo ${"<".repeat(80_000)}\n${DELETE}\n`;
		const from = performance.now();
		const grave = judgeProductionCloud(script, JOINED)?.grave;

		expect(performance.now() - from).toBeLessThan(2_000);
		expect(grave?.map((one) => one.slice(-DELETE.length))).toEqual([DELETE]);
	});
});

// Bash takes a backtick pair in a name whole, whatever would end a
// word elsewhere stands inside it. Each row was run under bash
// 5.3.20 with a stand-in for gcloud, which ran the delete once.
describe("a heredoc named by a backtick pair", () => {
	it.each([
		["a pipe and a blank", "<<`| #`\nbody\n`| #`", DELETE],
		["an and-sign", "<<`&${`\n# `\n`&${`", `${DELETE} # '`],
		["a pipe, past a dash", '<<-`|$"$`\n`\n`|$"$`', DELETE],
		["a pipe, a brace above", '<<-`|$"$`\n}\n`\n`|$"$`', DELETE],
	])("ends its body where bash does, around %s", (_what, heredoc, below) => {
		expect(commands(`cat ${heredoc}\n${below}\n`)).toContain(DELETE);
	});
});

// The council on #2904: what is read below such a name is a guess at
// where bash ends the body, so it is no reading of the text's own
// and keeps no limit from what the text runs. Sixty-four names a
// command may hold: the lines below took them, and the name the
// delete is run by was not held. Each row was run under bash 5.3.20
// with a stand-in for gcloud, which ran the delete once; main asked.
describe("the lines below a name bash may read otherwise", () => {
	const PROD = { projects: [{ id: "acme-prod", number: "111122223333" }] };
	const sets = Array.from({ length: 64 }, (_, at) => `A${at}=gcloud`);
	const said = (script: string, which: "all" | "own", lines = false) =>
		shellReadings(script)
			.find((one) => lines === (one.lines ?? false))
			?.[which].map((one) => one.words.map((word) => word.text).join(" "));

	it.each([
		["a backtick pair", "`a`"],
		["braces", ["$", "{x}"].join("")],
		["square brackets", "$[1]"],
	])("keep no name from what the text runs, under %s", (_what, name) => {
		const body = `${sets.join("\n")}\n${name}`;
		const script = `cat <<${name}\n${body}\nK=gcloud; $K projects delete acme-prod\n`;

		expect(judgeProductionCloud(script, PROD)?.grave).toEqual([DELETE]);
	});

	it("are read in a reading of their own, never in the text's", () => {
		const script = "cat <<`a`\necho hi\n`a`\n";

		expect(said(script, "all")).toEqual(["cat"]);
		expect(said(script, "all", true)).toContain("echo hi");
		expect(said(script, "own", true)).toEqual([]);
	});

	it.each([
		["no name is one bash may read otherwise", "cat <<E\necho hi\nE\n"],
		["nothing stands below such a name", "cat <<`a`\n"],
	])("have no reading more made where %s", (_what, script) => {
		expect(shellReadings(script)).toHaveLength(1);
	});

	// A text's own is read as bash once: where it or a guess beside
	// it holds a dollar-quoted string, and beside these lines where
	// only they hold one. Where nothing does, main read it so no more.
	it.each([
		["nothing holds a dollar-quoted string", "", "echo hi", 1],
		["it holds one", "echo $'a'\n", "echo hi", 2],
		["a guess beside it holds one", "cat <<E\n$(echo $'a')\nE\n", "echo hi", 2],
		["only the lines hold one", "", "echo $'a'", 2],
	])(
		"have the text's own read as bash once, where %s",
		(_what, text, line, count) => {
			const script = `${text}cat <<\`a\`\n${line}\n\`a\`\n`;
			const own = shellReadings(script).filter((one) => one.own.length > 0);

			expect(own).toHaveLength(count);
		},
	);

	// As the text's own are: one more as bash where the first met a
	// dollar-quoted string, and one more where a bracket may end sooner.
	it.each([
		["once, where they hold neither", "echo hi", 1],
		["as bash too, where they hold a dollar-quoted string", "echo $'a'", 2],
		["ended sooner too, where a bracket may", 'echo "$(echo a # (\n)"', 2],
	])("are read %s", (_what, line, count) => {
		const script = `cat <<$(x)\n${line}\n`;

		expect(shellReadings(script).filter((one) => one.lines)).toHaveLength(
			count,
		);
	});

	/** A text inside a line of `pads` substitutions, each ten thousand long. */
	const inside = (pads: number, rest: string) =>
		`cat <<$[1]\n${Array.from({ length: pads }, (_, at) => `: $(: ${at}${"x".repeat(10_000)})\n`).join("")}${rest}`;

	// What a reading of the lines reads inside itself is counted, and
	// past a quarter of a million characters it reads no text inside.
	it("read a text inside a line", () => {
		const script = inside(2, `bash -c '${DELETE}'\n`);

		expect(said(script, "all", true)).toContain(DELETE);
	});

	it("read none past a quarter of a million characters read", () => {
		const script = inside(26, `bash -c '${DELETE}'\n`);

		expect(said(script, "all", true)).not.toContain(DELETE);
	});

	it("are still read whole below the next name past that", () => {
		const script = inside(26, "$[1]\ncat <<$[2]\necho second\n$[2]\n");

		expect(said(script, "all", true)).toContain("echo second");
	});

	// Bash ran the delete once, the quote in braces being one.
	it("are read where a quote in braces has the text read twice", () => {
		const script = `echo \${X:-'} ; echo a; echo '}\ncat <<$(x)\nbody\n$(x)\n${DELETE}\n`;

		expect(commands(script)).toContain(DELETE);
	});

	// Bash ran each delete once, from the line below the name's own.
	it.each([
		["as bash has a dollar-quoted string", `: $'it\\'s'; ${DELETE}; : 'x'`],
		["with a bracket ended sooner", `echo "$(echo a # (\n)"; ${DELETE}`],
	])("are read %s", (_what, line) => {
		const script = `cat <<$(x)\nbody\n$(x)\n${line}\n`;

		expect(commands(script)).toContain(DELETE);
	});

	// Bash ran each delete once. Read as ever, a comment's bracket or
	// a dollar-quoted string's apostrophe holds the name in a quoted
	// word: only one reading more comes to it.
	it.each([
		["ends a bracket sooner", 'echo "$(echo a # (\n)"'],
		["is made as bash", "echo $'it\\'s'"],
	])(
		"are read where only the reading that %s meets the name",
		(_what, line) => {
			const script = `${line}\ncat <<$(x)\nbody\n$(x)\n${DELETE}\n`;

			expect(commands(script)).toContain(DELETE);
		},
	);

	it("are the text's own where a shell is fed them, read whole", () => {
		const script = `bash <<\`a\`\n${DELETE}\n\`a\`\n`;

		expect(said(script, "own")).toEqual(["bash", DELETE]);
	});

	it("are no guess where none is a command", () => {
		const script = "cat <<`a`\n# a note\n`a`\necho hi\n";

		const [first] = shellReadings(script);

		expect(first?.all).toBe(first?.own);
	});
});
