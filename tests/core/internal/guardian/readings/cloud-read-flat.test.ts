import { describe, expect, it } from "vitest";
import { readFlat } from "../../../../../lib/core/internal/guardian/cloud-shell-beside.ts";
import { shellReadings } from "../../../../../lib/core/internal/guardian/cloud-shell-readings.ts";
import { judgeProductionCloud } from "../../../../../lib/core/internal/guardian/production-cloud-gate.ts";

const DELETE = "gcloud projects delete acme-prod";
const LISTED = { projects: [{ id: "acme-prod", number: "111122223333" }] };

/** `script` inside `deep` command substitutions, one in the next. */
const within = (script: string, deep: number) => {
	let text = script;
	for (let at = 0; at < deep; at++) text = `echo $(${text})`;
	return text;
};

/** The commands `script` runs in any reading, each as its words. */
const commands = (script: string) =>
	shellReadings(script).flatMap((reading) =>
		reading.all.map((one) => one.words.map((w) => w.text).join(" ")),
	);

/** What a text read flat may run, each command as its words. */
const flat = (script: string) =>
	readFlat(script).map((one) => one.words.map((w) => w.text).join(" "));

// Scripts within scripts are read eight deep. The ninth was left
// unread, so a delete nine substitutions down was no command at
// all. It is read flat instead. Each row that names a delete was
// run nine deep under bash 5.3.20 with a stand-in program for
// gcloud first on PATH, which ran.
describe("a script nine scripts deep", () => {
	it.each([
		["as it stands", DELETE],
		["handed to eval", `eval "${DELETE}"`],
		["handed to an eval in an eval", `eval 'eval "${DELETE}"'`],
		["its program split by a backslash", "g\\cloud projects delete acme-prod"],
		["its project in double quotes", `gcloud projects delete "acme-prod"`],
		["its project in single quotes", "gcloud projects delete 'acme-prod'"],
		["handed to a shell in double quotes", `bash -c "${DELETE}"`],
		["handed to a shell in single quotes", `bash -c '${DELETE}'`],
		["in a default's substitution", `echo \${x:-$(${DELETE})}`],
		["in braces", `{ ${DELETE}; }`],
		["after an and", `true && ${DELETE}`],
		["after an or", `false || ${DELETE}`],
		["before a pipe", `${DELETE} | cat`],
		["before a redirection", `${DELETE} > /dev/null`],
		["after a semicolon", `true; ${DELETE}`],
		["over a line a backslash joins", "gcloud projects \\\n delete acme-prod"],
		["in backticks", `echo \`${DELETE}\``],
		["its program a default", "${x:-gcloud} projects delete acme-prod"],
	])("is read for a delete %s", (_what, script) => {
		expect(judgeProductionCloud(within(script, 9), LISTED)).not.toBeNull();
	});

	// A name that holds nothing leaves the program that stands
	// beside it as the command's first word.
	it.each([
		["a name in braces", "${x}gcloud projects delete acme-prod"],
		["a name before a quote", '$x"gcloud" projects delete acme-prod'],
		[
			"a name before a quote, handed to eval",
			'eval "$x"gcloud projects delete acme-prod',
		],
		["an empty default", "${x:-}gcloud projects delete acme-prod"],
		[
			"a substitution that says nothing",
			"$(true)gcloud projects delete acme-prod",
		],
		["backticks that say nothing", "`true`gcloud projects delete acme-prod"],
		["every argument, of none", "$@gcloud projects delete acme-prod"],
		["all arguments as one, of none", "$*gcloud projects delete acme-prod"],
		["a quote bash reads escapes in", "$'g'cloud projects delete acme-prod"],
	])("is read for a delete behind %s", (_what, script) => {
		expect(judgeProductionCloud(within(script, 9), LISTED)).not.toBeNull();
	});

	it.each([
		["a command that names no cloud", "echo hello"],
		["a read of the cloud", "gcloud projects list"],
		[
			"a name that only ends as the program does",
			"$xgcloud projects delete acme-prod",
		],
	])("is let by for %s", (_what, script) => {
		expect(judgeProductionCloud(within(script, 9), LISTED)).toBeNull();
	});

	// What a flat reading finds is more than bash runs: a program
	// named among a command's words is found there.
	it("is read for a delete that is only said", () => {
		expect(
			judgeProductionCloud(within(`echo ${DELETE}`, 9), LISTED),
		).not.toBeNull();
	});

	// An eval kept as a word had its command read again as a script,
	// and that one again: ten of them cost twelve seconds and found
	// the one delete 1,925,812 times.
	it("finds a delete behind five evals once", () => {
		const script = within(`${"eval ".repeat(5)}${DELETE}`, 9);

		expect(judgeProductionCloud(script, LISTED)?.grave).toHaveLength(1);
	});
});

describe("where a script is first read flat", () => {
	it("is read as bash reads it eight deep", () => {
		const read = commands(within('echo "a;b"', 8));

		expect(read).toContain("echo a;b");
		expect(read).not.toContain("b");
	});

	it("is read flat nine deep", () => {
		expect(commands(within('echo "a;b"', 9))).toContain("b");
	});
});

describe("a text read flat", () => {
	it("is read with both quotes as nothing and with each as an end", () => {
		expect(flat(`sh -c "a 'b' c" d`)).toEqual([
			"sh -c a b c d",
			"sh -c",
			"a b c",
			"d",
			"sh -c a",
			"b",
			"c d",
		]);
	});

	it("is read with the names bash fills kept and with them gone", () => {
		expect(flat("${x}gcloud $y list")).toEqual([
			"${x}gcloud $y list",
			"gcloud list",
		]);
	});

	it("says a command once however many readings find it", () => {
		expect(flat("echo hello; echo hello")).toEqual(["echo hello"]);
	});

	it("ends a command at each bracket, backtick, pipe and redirection", () => {
		expect(flat("a (b) {c} `d` | e & f ; g < h > i")).toEqual([
			"a",
			"b",
			"c",
			"d",
			"e",
			"f",
			"g",
			"h",
			"i",
		]);
	});

	it("ends a command at a default and keeps a plain name in its word", () => {
		expect(flat("a ${x:-b c} ${y}d")).toEqual(["a", "b c ${y}d", "b c d"]);
	});

	it("reads a dollar before a quote as nothing", () => {
		expect(flat("$'g'cloud $\"x\"")).toContain("gcloud x");
	});

	it("reads an eval as no word", () => {
		expect(flat("eval eval a b; eval; c eval d")).toEqual(["a b", "c d"]);
	});
});
