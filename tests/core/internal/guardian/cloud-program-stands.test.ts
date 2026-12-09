import { describe, expect, it } from "vitest";
import { judgeProductionCloud } from "../../../../lib/core/internal/guardian/production-cloud-gate.ts";

// A made-up project: which projects are production is the person's
// to say, in their own settings, never in this package.
const PROJECTS = [{ id: "acme-prod", number: "111122223333" }];
const DELETE = "projects delete acme-prod";

const judge = (command: string) =>
	judgeProductionCloud(command, { projects: PROJECTS });

// The row of 5 December: `if true; then "gcloud" projects delete
// acme-prod; fi` said nothing. A quoted name was read as a program
// only as a command's first word, and the shell runs it wherever a
// command's own program stands: past a keyword, past a wrapper.
describe("a cloud program named in quotes where a command's program stands", () => {
	it.each([
		[`if true; then "gcloud" ${DELETE}; fi`, "past then"],
		[`if false; then :; else "gcloud" ${DELETE}; fi`, "past else"],
		[`while true; do 'gcloud' ${DELETE}; done`, "past do"],
		[`{ "gcloud" ${DELETE}; }`, "past a brace"],
		[`! "gcloud" ${DELETE}`, "past a bang"],
		[`if ! "gcloud" ${DELETE}; then :; fi`, "past two keywords"],
		[`if true; then g"cloud" ${DELETE}; fi`, "quoted in part"],
		[`if true; then A=1 "gcloud" ${DELETE}; fi`, "past a value set for it"],
		[`time "gcloud" ${DELETE}`, "past time"],
		[`sudo "gcloud" ${DELETE}`, "past sudo"],
		[`sudo -u deploy env TZ=UTC "gcloud" ${DELETE}`, "past two wrappers"],
		[`timeout 30 "gcloud" ${DELETE}`, "past a wrapper's number"],
		[`if true; then ./tools/gcloud ${DELETE}; fi`, "by a path, unquoted"],
	])("is read as the call it is: `%s`, %s", (command) => {
		expect(judge(command)?.grave).toHaveLength(1);
	});

	it.each([
		[`echo "gcloud" ${DELETE}`, "a word echo is handed"],
		[`if true; then echo "gcloud" ${DELETE}; fi`, "the same past then"],
		[`sudo -u "gcloud" ls ${DELETE}`, "the value of a wrapper's flag"],
		[`sudo printf '%s' "gcloud" ${DELETE}`, "a word past the program"],
	])("is no call where it is a word handed on: `%s`, %s", (command) => {
		expect(judge(command)).toBeNull();
	});

	// Known and left unread: a quoted name is a call only where the
	// script reader finds the command's own program. Each row is a
	// delete the shell runs and this guard does not show; one that
	// starts being shown is a row to move up, not a failure to hush.
	it.each([
		[`xargs "gcloud" ${DELETE}`, "past a program that is no wrapper"],
		[`strace "gcloud" ${DELETE}`, "past another such program"],
		[`find . -exec "gcloud" ${DELETE} \\;`, "past find's -exec"],
		[`coproc "gcloud" ${DELETE}`, "past coproc"],
		[`time { "gcloud" ${DELETE}; }`, "past a keyword after a wrapper"],
		[`sudo --chdir /tmp "gcloud" ${DELETE}`, "past a flag not listed"],
		[`$UNSET "gcloud" ${DELETE}`, "past a word that may be nothing"],
	])("is not yet read, a known gap: `%s`, %s", (command) => {
		expect(judge(command)).toBeNull();
	});

	it("still reads one call, whole, where the name is bare", () => {
		const found = judge(`if true; then gcloud ${DELETE}; fi`);
		expect(found?.grave).toEqual([`then gcloud ${DELETE}`]);
	});
});
