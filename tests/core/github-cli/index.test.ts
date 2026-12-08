import { describe, expect, it } from "vitest";
import {
	checkGithubCli,
	detectDeleteBranchOnMerge,
	detectInlineBody,
} from "../../../lib/core/github-cli/index.ts";

// A create carrying a label or an assignee was refused, with the
// labels to be added in a second command. On 7 December the person
// said a guard may not turn down work they asked for without saying
// what that gives them, and "file an issue labelled bug and assign it
// to me" is such work: the refusal gave nothing a create with the
// flags does not. The skill still says to add them after by default.
describe("a create carrying labels, an assignee, a project or a milestone", () => {
	const body = "--body-file - <<'EOF'\nbody\nEOF";

	it.each([
		`gh issue create --title 'x' --label bug --assignee @me ${body}`,
		`gh pr create --draft --title 'X' --label ci --milestone v2 ${body}`,
		`gh issue create --title 'x' --project Roadmap ${body}`,
	])("goes up as written: %s", (command) => {
		expect(checkGithubCli(command)).toBeNull();
	});

	it("goes up with its body in a file, which has none of a heredoc's quoting risk", () => {
		expect(
			checkGithubCli("gh pr create --draft --title 'X' --body-file docs/pr.md"),
		).toBeNull();
	});

	it("is still held to the body's form", () => {
		expect(
			checkGithubCli("gh issue create --title 'x' --label bug --body 'y'"),
		).toMatch(/^Blocked: gh pr\/issue command uses an inline body/);
	});
});

describe("detectInlineBody", () => {
	it("blocks an inline --body", () => {
		expect(detectInlineBody('gh pr create --body "x"')).not.toBeNull();
	});

	it("blocks the short -b form", () => {
		expect(detectInlineBody('gh pr create -b "x"')).not.toBeNull();
	});

	it("allows the body-file heredoc form", () => {
		expect(
			detectInlineBody("gh pr create --body-file - <<'EOF'\nx\nEOF"),
		).toBeNull();
	});

	it("ignores a command that is not gh pr/issue", () => {
		expect(detectInlineBody('git commit -m "x"')).toBeNull();
	});
});

describe("detectDeleteBranchOnMerge", () => {
	it("blocks the long flag, because the auto-close it causes is permanent", () => {
		expect(
			detectDeleteBranchOnMerge("gh pr merge 12 --merge --delete-branch"),
		).toMatch(/cannot be reopened/);
	});

	it("blocks the short -d form", () => {
		expect(
			detectDeleteBranchOnMerge("gh pr merge 12 --merge -d"),
		).not.toBeNull();
	});

	it("names the safe sequence rather than only the hazard", () => {
		const reason = detectDeleteBranchOnMerge("gh pr merge 12 -d") ?? "";

		expect(reason).toContain("git push origin --delete");
		expect(reason).toContain("gh pr list --base");
	});

	it("allows a merge that leaves the branch alone", () => {
		expect(detectDeleteBranchOnMerge("gh pr merge 12 --merge")).toBeNull();
	});

	it("does not fire on a flag that merely starts with -d", () => {
		expect(detectDeleteBranchOnMerge("gh pr merge 12 --dry-run")).toBeNull();
	});

	it("ignores deleting a branch outside a merge, which is the fix we ask for", () => {
		expect(
			detectDeleteBranchOnMerge("git push origin --delete feature"),
		).toBeNull();
	});
});
