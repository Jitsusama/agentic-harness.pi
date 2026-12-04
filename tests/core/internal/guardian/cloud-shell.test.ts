import { describe, expect, it } from "vitest";
import {
	ReadBudgetSpent,
	shellCommands,
} from "../../../../lib/core/internal/guardian/cloud-shell.ts";

/** What reading `script` leaves of a budget of `left`. */
function spent(script: string, left = 1_000_000): number {
	const budget = { left };
	shellCommands(script, 0, budget);
	return left - budget.left;
}

/** The commands `script` runs, each as its words. */
const commands = (script: string) =>
	shellCommands(script).map((one) => one.words.map((w) => w.text).join(" "));

describe("what a trap runs", () => {
	it.each([
		["trap 'gcloud projects delete x' EXIT", "gcloud projects delete x"],
		["trap -- 'gcloud projects delete x' EXIT INT", "gcloud projects delete x"],
		["trap cleanup EXIT", "cleanup"],
	])("is read as a command: `%s`", (script, ran) => {
		expect(commands(script)).toContain(ran);
	});

	it.each(["trap - EXIT", "trap -p", "trap '' INT", "trap"])(
		"is nothing where the trap sets none: `%s`",
		(script) => {
			expect(commands(script)).toHaveLength(1);
		},
	);
});

describe("a reader's budget", () => {
	it("is spent by a script's length, and again by each script within it", () => {
		const plain = spent("gcloud compute instances list");
		const nested = spent("sh -c 'gcloud compute instances list'");

		expect(plain).toBeGreaterThanOrEqual(
			"gcloud compute instances list".length,
		);
		expect(nested).toBeGreaterThan(plain * 2);
	});

	it("is spent far faster by scripts chosen to nest than by their length", () => {
		const script = `${"eval ".repeat(12)}x`;

		expect(spent(script)).toBeGreaterThan(script.length * 50);
	});

	it("stops the reader once it is spent", () => {
		expect(() =>
			shellCommands(`${"eval ".repeat(200)}x`, 0, { left: 100_000 }),
		).toThrow(ReadBudgetSpent);
		expect(() =>
			shellCommands(`${"sh ".repeat(2000)}-c x`, 0, { left: 100_000 }),
		).toThrow(ReadBudgetSpent);
	});

	it("reads the same commands as a reader with none, where it is enough", () => {
		const script = "sudo sh -c 'eval gcloud projects list' | cat";

		expect(shellCommands(script, 0, { left: 10_000 })).toEqual(
			shellCommands(script),
		);
	});
});

describe("a heredoc a shell is fed", () => {
	it("is read as the shell that feeds it leaves it, a backslash taken off", () => {
		const body = "echo \\$(gcloud projects delete x) \\\\ \\`helm ls\\` a\\\nb";

		const read = commands(`bash <<EOF\n${body}\nEOF`);

		expect(read).toContain("gcloud projects delete x");
		expect(read).toContain("helm ls");
		expect(read.at(-1)).toMatch(/ ab$/);
	});

	it("is read as written where its name is quoted", () => {
		const body = "echo \\$(gcloud projects delete x)";

		expect(commands(`bash <<'EOF'\n${body}\nEOF`)).not.toContain(
			"gcloud projects delete x",
		);
	});
});

describe("a heredoc a shell is fed, where a backslash keeps a backslash", () => {
	// The round on the unescaping: the shell that feeds it runs this
	// substitution itself, and reading the body unescaped alone lost it.
	it.each([
		["a substitution", "echo \\\\$(gcloud projects delete x)"],
		["backticks", "echo \\\\`gcloud projects delete x`"],
	])("is read as written too, for %s the feeding shell runs", (_what, body) => {
		expect(commands(`bash <<EOF\n${body}\nEOF`)).toContain(
			"gcloud projects delete x",
		);
	});
});

describe("a parameter in braces", () => {
	it.each([
		["a brace in quotes", "BODY=${BODY:-'{}'}\n"],
		["a brace in double quotes", 'BODY=${BODY:-"}"}\n'],
		["another inside it and a # after", "n=${a:-${b} #x}; "],
		["a brace a backslash keeps", "n=${a%\\} #}; "],
		// The round after: a quote that closes nothing is no quote.
		["a quote a dollar opens", "safe=${1//$'\\''/}\n"],
		["a brace in a quote a dollar opens", "safe=${1//$'}\\''/}\n"],
		["an apostrophe nothing closes", "cd ${DIR:?DIR isn't set}\n"],
		["a double quote nothing closes", 'cd ${DIR:?12" wide}\n'],
	])("ends at its own brace, past %s", (_what, sets) => {
		expect(commands(`${sets}gcloud projects delete x`)).toContain(
			"gcloud projects delete x",
		);
	});

	it("has what stands between two apostrophes read as commands too", () => {
		const body =
			"cd ${A:?isn't set}\ngcloud projects delete x\ncd ${B:?can't be}\n";

		expect(commands(`bash <<EOF\n${body}EOF`)).toContain(
			"gcloud projects delete x",
		);
	});

	// The round after: a quote there is a character in double quotes
	// and in a heredoc's body, so the script is read both ways.
	it.each([
		[
			"a heredoc a shell is fed",
			"bash <<EOF\nkubectl -n ${NS:?NS isn't set} delete deployment web\nkubectl -n ${NS:?NS isn't set} get pods\nEOF",
			"kubectl -n ${NS:?NS isn't set} delete deployment web",
		],
		[
			"a string a far shell is given",
			`ssh bastion "cd \${APP:?APP isn't set} && kubectl get pods -o jsonpath='{.items[0].name}' && gcloud projects delete x"`,
			"gcloud projects delete x",
		],
	])(
		"has the call past an apostrophe in one read, in %s",
		(_what, script, call) => {
			expect(commands(script)).toContain(call);
		},
	);

	it("reads a script both ways where a quote alone holds one open, each whole and in its own order", () => {
		const script =
			"run zero\nrun zero\necho ${A:?isn't set}; run zero; echo 'two'\n";

		expect(commands(script)).toEqual([
			"run zero",
			"run zero",
			"echo ${A:?isn't set}; run zero; echo 'two'\n",
			"run zero",
			"run zero",
			"echo ${A:?isn't set}",
			"run zero",
			"echo two",
		]);
	});

	it.each([
		": ${X:=$(gcloud projects delete x)}",
		": ${X:-`gcloud projects delete x`}",
	])("has the commands its default runs read: %s", (script) => {
		expect(commands(script)).toContain("gcloud projects delete x");
	});

	it("keeps a substitution a backslash holds unread, and runs to the end unclosed", () => {
		expect(commands(": ${X:-\\$(gcloud a)} ${Y; gcloud b")).toEqual([
			": ${X:-\\$(gcloud a)} ${Y; gcloud b",
		]);
	});
});

describe("a heredoc's name", () => {
	it("ends the body past its tabs where a dash says so", () => {
		const script = "cat <<-EOF\n\trm x\n\tEOF\ngcloud projects delete x";

		expect(commands(script)).toEqual(["cat", "gcloud projects delete x"]);
		expect(commands(script.replace("<<-", "<<"))).toEqual(["cat"]);
	});

	it.each([
		["bare", "EOF", "EOF"],
		["in single quotes", "'EOF'", "EOF"],
		["in double quotes", '"EOF"', "EOF"],
		["after a backslash", "\\EOF", "EOF"],
		["around a backslash", "E\\OF", "EOF"],
		["quoted in part", 'E"O"F', "EOF"],
		["quoted in part, the other way", "E'O'F", "EOF"],
		["with a space its quotes hold", "'E F'", "E F"],
	])("ends the body where it stands alone, written %s", (_how, named, ends) => {
		const script = `cat <<${named}\nrm x\n${ends}\ngcloud projects delete x`;

		expect(commands(script)).toEqual(["cat", "gcloud projects delete x"]);
	});
});
