import { describe, expect, it } from "vitest";
import { judgeProductionCloud } from "../../../../../lib/core/internal/guardian/production-cloud-gate.ts";

const LISTED = { projects: [{ id: "acme-prod", number: "111122223333" }] };

/** `script` inside `deep` command substitutions, one in the next. */
const within = (script: string, deep: number) =>
	`${"echo $(".repeat(deep)}${script}${")".repeat(deep)}`;

/** `script` inside `deep` subshells, one in the next. */
const bracketed = (script: string, deep: number) =>
	`${"( ".repeat(deep)}${script}${" )".repeat(deep)}`;

// A change that read a long row of evals once (#2993) was taken back:
// its council found shapes it let by that the guard had asked about,
// and each was run, under bash 5.3.20 with a stand-in program for
// gcloud first on PATH and at the paths named, where each ran the
// delete once. Whatever reads a row of evals more cheaply is held to
// these first.
describe("a delete handed on from deep in a script", () => {
	it.each([
		[
			"behind nine words only named eval, by its path",
			`${"A=/eval B=' #' ".repeat(9)}eval './sdk/gcloud projects delete acme-prod'`,
		],
		[
			"behind nine evals, a word that runs the next, and one more",
			`${"eval ".repeat(9)}command eval ./gcloud projects delete acme-prod`,
		],
		[
			"behind such a word between two evals eight scripts deep",
			within("eval command eval ./gcloud projects delete acme-prod", 8),
		],
		[
			"in braces bash runs, handed to an eval seven brackets deep",
			bracketed(`eval 'echo "\${ gcloud projects delete acme-prod; }"'`, 7),
		],
		[
			"in braces bash runs, eight scripts deep",
			within("echo ${ gcloud projects delete acme-prod; }", 8),
		],
		[
			"in braces bash runs that feed a name, eight scripts deep",
			within("echo ${| gcloud projects delete acme-prod; }", 8),
		],
		[
			"in braces bash runs inside a quote, eight scripts deep",
			within('echo "${ gcloud projects delete acme-prod; }"', 8),
		],
		[
			"in braces bash runs inside a default, eight scripts deep",
			within("echo ${X:-${ gcloud projects delete acme-prod; }}", 8),
		],
		[
			"in braces bash runs inside a function's body, eight scripts deep",
			within('f() { echo "${ gcloud projects delete acme-prod; }"; }; f', 8),
		],
		[
			"its program spelled by a code, handed to a shell eight scripts deep",
			within(`bash -c "\\$'\\x67cloud' projects delete acme-prod"`, 8),
		],
		[
			"its program spelled by a code, handed on twice seven scripts deep",
			within(
				`bash -c 'bash -c "\\$'\\''\\\\147cloud'\\'' projects delete acme-prod"'`,
				7,
			),
		],
		[
			"in a heredoc a shell fills, inside another's",
			`echo $(bash -c 'cat <<EOF\n$(bash -c "cat <<E2\n\\$(gcloud projects delete acme-prod)\nE2\n")\nEOF\n')`,
		],
	])("is asked about %s", (_what, script) => {
		expect(judgeProductionCloud(script, LISTED)?.grave).not.toHaveLength(0);
		expect(judgeProductionCloud(script, LISTED)).not.toBeNull();
	});
});
