import { describe, expect, it } from "vitest";
import { shellReadings } from "../../../../lib/core/internal/guardian/cloud-shell.ts";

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

	// Bash ran nothing: the delete is a line of the body.
	it.each([
		["a variable", "$x"],
		["a plain word", "EOF"],
	])("leaves a body's line no command under %s", (_what, name) => {
		const script = `cat <<${name}\n${DELETE}\n${name}\n`;

		expect(commands(script)).not.toContain(DELETE);
	});

	// Bash ran the delete once, as it wrote the body. Read as a
	// command alone, the line's apostrophe would hide it.
	it("still has its body read for what its writer runs", () => {
		const script = `cat <<$(x)\nit's $(${DELETE})\n$(x)\n`;

		expect(commands(script)).toContain(DELETE);
	});
});
