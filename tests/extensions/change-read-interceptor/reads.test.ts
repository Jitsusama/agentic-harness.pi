/**
 * Which change a tool call reads the state of, told by its own words.
 */
import { describe, expect, it } from "vitest";
import {
	changeReads,
	readOf,
} from "../../../extensions/change-read-interceptor/reads.ts";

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
			"dt pr view 2637744 --json state,title",
			"devx binks check view shop/world#2637744",
			"devx binks --json check view shop/world#2637744",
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
			"gh pr view 7 -R Shop/app.web --json title,statusCheckRollup -q .title",
			// Fields in quotes can't be read here, so the read counts.
			'gh pr view 7 -R Shop/app.web --json "title"',
			// `checks` reads the checks whatever else it is asked.
			"gh pr checks 7 -R Shop/app.web --web",
		]) {
			expect(bash(command), command).toEqual([app]);
		}
	});

	it("tells World's change from Merge Garden's read, called or run by name", () => {
		const input = { owner: "Shopify", repo: "world", pr_number: 2637744 };

		expect(changeReads("merge_garden_get_pull_request", input)).toEqual([
			WORLD,
		]);
		for (const runner of [
			"tool_gateway_run_read_tool",
			"tool_gateway_run_tool",
		]) {
			expect(
				changeReads(runner, {
					tool_name: "merge_garden_get_pull_request",
					arguments: input,
				}),
				runner,
			).toEqual([WORLD]);
		}
	});

	// A session reading these waits on something no watch here tells of.
	it("passes over a read of something other than the change's state", () => {
		for (const command of [
			"gh pr view 7 -R Shop/app.web --comments",
			"gh pr view 7 -R Shop/app.web -c",
			"gh pr view 7 --web -R Shop/app.web",
			"gh pr view 7 -w -R Shop/app.web",
			"gh pr view 7 -R Shop/app.web --json title,body",
			"gh pr view 7 -R Shop/app.web --json=reviews -q .reviews",
			"gh pr view https://github.com/Shop/app.web/pull/7 --comments",
			"dt pr view 2637744 --json title",
			"dt pr view 2637744 --comments",
			"devx binks review status 2637744",
			"devx binks --json review list --pr shop/world#2637744",
		]) {
			expect(bash(command), command).toEqual([]);
		}
	});

	it("counts a view asked for any field that says the change's state", () => {
		for (const field of [
			"state",
			"statusCheckRollup",
			"mergeStateStatus",
			"mergeable",
			"mergedAt",
			"merged",
			"closed",
			"closedAt",
		]) {
			expect(
				bash(`gh pr view 7 -R Shop/app.web --json title,${field}`),
				field,
			).toHaveLength(1);
		}
	});

	it("passes over a number no node would take", () => {
		for (const command of [
			"dt pr view 012",
			"devx ci status --pr 0",
			"gh pr checks 007 -R Shop/app.web",
		]) {
			expect(bash(command), command).toEqual([]);
		}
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

	it("names a change from its unit as a read of it would, and no other unit", () => {
		expect(readOf(WORLD.unit)).toEqual(WORLD);
		expect(readOf("changes/github.com/Shop/app.web/7")).toEqual({
			unit: "changes/github.com/Shop/app.web/7",
			label: "Shop/app.web#7",
		});
		for (const unit of [
			"changes/delta/shop/other/12",
			"changes/delta/shop/world/012",
			"changes/delta/shop/world/12 on=failed",
			"changes/github.com/Shop/app.web/7/files",
			"changes/github.com/../app.web/7",
			"runs/optimus/build/12",
			"",
		]) {
			expect(readOf(unit), unit).toBeUndefined();
		}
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
