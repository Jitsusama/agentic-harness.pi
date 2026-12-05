/**
 * Which change a tool call reads the state of, told by its own words.
 */
import { describe, expect, it } from "vitest";
import { changeReads } from "../../../extensions/change-read-interceptor/reads.ts";

const WORLD = {
	unit: "changes/delta/shop/world/2637744",
	label: "shop/world#2637744",
};

const bash = (command: string) => changeReads("bash", { command });

describe("changeReads", () => {
	// The forms K205V7 counted commonest on 4 December.
	it("tells World's change from each way devx and dt read one", () => {
		for (const command of [
			"devx ci status --pr 2637744",
			"devx ci status --pr=2637744",
			"devx ci status --json --pr 2637744 | jq .state",
			"devx ci drill why 2637744",
			"devx ci drill why --pr=2637744",
			"dt pr view 2637744",
			"dt pr view 2637744 --json",
			"dt pr view 2637744 --repo shop/world",
			"dt pr checks 2637744",
			"devx binks review status 2637744",
			"devx binks check view shop/world#2637744",
			"devx binks --json review list --pr shop/world#2637744",
			"cd ~/world && devx ci status --pr 2637744 2>&1 | tail -5",
		]) {
			expect(bash(command), command).toEqual([WORLD]);
		}
	});

	it("tells GitHub's pull request where the command names its repository", () => {
		const app = {
			unit: "changes/github.com/Shop/app.web/7",
			label: "Shop/app.web#7",
		};
		for (const command of [
			"gh pr view 7 -R Shop/app.web",
			"gh pr view 7 --repo Shop/app.web --json state",
			"gh pr checks 7 --repo=Shop/app.web",
			"gh pr checks https://github.com/Shop/app.web/pull/7",
			"gh pr view https://github.com/Shop/app.web/pull/7 --json mergeable",
		]) {
			expect(bash(command), command).toEqual([app]);
		}
	});

	it("tells World's change from Merge Garden's read, called or run by name", () => {
		const input = { owner: "Shopify", repo: "world", pr_number: 2637744 };

		expect(changeReads("merge_garden_get_pull_request", input)).toEqual([
			WORLD,
		]);
		expect(
			changeReads("tool_gateway_run_read_tool", {
				tool_name: "merge_garden_get_pull_request",
				arguments: input,
			}),
		).toEqual([WORLD]);
	});

	it("passes over a command that starts something rather than reads", () => {
		for (const command of [
			"devx ci run --pr=2637744 -n",
			"devx binks --json review run 2637744 --expect-head abc",
			"dt pr merge 2637744 --sha abc",
			"gh pr merge 7 -R Shop/app",
			"gh pr create --fill",
		]) {
			expect(bash(command), command).toEqual([]);
		}
	});

	it("passes over a read whose change its words don't name", () => {
		for (const command of [
			// The folder says the repository, which is not read here.
			"gh pr view 7",
			"gh pr checks",
			// xargs fills the number in.
			"cat prs | xargs -I{} dt pr view {} --repo shop/world",
			"dt pr view $PR",
			// Another repository than the node's tables open.
			"dt pr view 12 --repo shop/other",
			// Words in a string are no command.
			'echo "devx ci status --pr 2637744"',
			"git commit -m 'dt pr view 2637744'",
		]) {
			expect(bash(command), command).toEqual([]);
		}
		expect(
			changeReads("merge_garden_get_pull_request", {
				owner: "Shopify",
				repo: "other",
				pr_number: 5,
			}),
		).toEqual([]);
		expect(
			changeReads("merge_garden_get_pull_request", {
				owner: "Shopify",
				repo: "world",
				pr_number: "5; rm",
			}),
		).toEqual([]);
		const garden = (over: Record<string, unknown>) =>
			changeReads("merge_garden_get_pull_request", {
				owner: "Shopify",
				repo: "world",
				pr_number: 5,
				...over,
			});
		expect(garden({})).toHaveLength(1);
		expect(garden({ owner: "Another" })).toEqual([]);
		expect(garden({ pr_number: 5.5 })).toEqual([]);
		expect(garden({ pr_number: 0 })).toEqual([]);
		expect(garden({ pr_number: -5 })).toEqual([]);
		const world = { owner: "Shopify", repo: "world", pr_number: 5 };
		expect(
			changeReads("tool_gateway_run_read_tool", {
				tool_name: "merge_garden_get_batch",
				arguments: world,
			}),
		).toEqual([]);
		expect(
			changeReads("codemode", {
				tool_name: "merge_garden_get_pull_request",
				arguments: world,
			}),
		).toEqual([]);
		expect(changeReads("read", { path: "devx ci status --pr 5" })).toEqual([]);
		expect(changeReads("bash", undefined)).toEqual([]);
	});

	it("tells each change once, and none of a sweep over more than three", () => {
		expect(
			bash("devx ci status --pr 11; dt pr view 11; dt pr checks 12"),
		).toEqual([
			{ unit: "changes/delta/shop/world/11", label: "shop/world#11" },
			{ unit: "changes/delta/shop/world/12", label: "shop/world#12" },
		]);
		expect(bash("dt pr view 1; dt pr view 2; dt pr view 3")).toHaveLength(3);
		expect(
			bash("dt pr view 1; dt pr view 2; dt pr view 3; dt pr view 4"),
		).toEqual([]);
	});
});
