import { describe, expect, it } from "vitest";
import { shellReadings } from "../../../../lib/core/internal/guardian/cloud-shell-readings.ts";
import { judgeProductionCloud } from "../../../../lib/core/internal/guardian/production-cloud-gate.ts";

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

	/**
	 * How many commands are read below where `left` may be spent.
	 * They are a guess, paid from a sum of its own as large as the
	 * budget came, and past that sum none of them is read.
	 */
	const readWithin = (script: string, left: number) => {
		const [first] = shellReadings(script, { left });
		return (first?.all.length ?? 0) - (first?.own.length ?? 0);
	};

	it("reads a line once that a reading came to between two commands", () => {
		const lines = "echo one two\n".repeat(400);
		const script = `cat <<$(x)\nit's prose\n${lines}`;

		expect(readWithin(script, 4 * script.length)).toBeGreaterThan(0);
	});

	it("reads no more than a quarter of a million characters line by line", () => {
		const script = `cat <<$'a b'\n${"x \\\n".repeat(4_000)}`;

		expect(readWithin(script, 300_000)).toBeGreaterThan(0);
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
	// Bash ran the delete once: in the body as it wrote it, or below.
	it.each([
		["on the line below", `cat <<\\\nEOF\nit's $(${DELETE})\nEOF\n`],
		["below a dash", `cat <<-\\\nEOF\n\t$(${DELETE})\n\tEOF\n`],
		["below a blank", `cat << \\\nEOF\nit's\nEOF\n${DELETE} # '\n`],
		["below, past a blank", `cat <<\\\n  EOF\nit's\nEOF\n${DELETE} # '\n`],
		["two lines below", `cat <<\\\n\\\nEOF\nit's\nEOF\n${DELETE} # '\n`],
		["on two lines", `cat <<E\\\nOF\nit's\nEOF\n${DELETE} # '\n`],
		["on two lines, its body", `cat <<E\\\nOF\n$(${DELETE})\nEOF\n`],
	])("is read as bash names it, %s", (_what, script) => {
		expect(commands(script)).toContain(DELETE);
	});

	// Bash ran nothing: the delete is a line of the body, and under
	// a quoted name the body stands as written.
	it.each([
		["a plain name", `cat <<\\\nEOF\n${DELETE}\nEOF\n`],
		["a quoted name", `cat <<\\\n'EOF'\n$(${DELETE})\nEOF\n`],
	])("leaves its body no command under %s", (_what, script) => {
		expect(commands(script)).not.toContain(DELETE);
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
	const said = (script: string, which: "all" | "own") =>
		shellReadings(script)[0]?.[which].map((one) =>
			one.words.map((word) => word.text).join(" "),
		);

	it.each([
		["a backtick pair", "`a`"],
		["braces", ["$", "{x}"].join("")],
		["square brackets", "$[1]"],
	])("keep no name from what the text runs, under %s", (_what, name) => {
		const body = `${sets.join("\n")}\n${name}`;
		const script = `cat <<${name}\n${body}\nK=gcloud; $K projects delete acme-prod\n`;

		expect(judgeProductionCloud(script, PROD)?.grave).toEqual([DELETE]);
	});

	it("are read beside the text's own, never as it", () => {
		const script = "cat <<`a`\necho hi\n`a`\n";

		expect(said(script, "all")).toContain("echo hi");
		expect(said(script, "own")).toEqual(["cat"]);
	});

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
