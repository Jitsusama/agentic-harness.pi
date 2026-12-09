/**
 * Standing an arrived tree on its branch, through real git: a branch
 * that holds commits here the carried one lacks is never moved from
 * under them, in whatever tree it is asked of.
 */

import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { HandedTree } from "../../../../lib/internal/carry/handover.ts";
import { gitIn } from "../../../../lib/internal/carry/origin-view.ts";
import { standOnBranch } from "../../../../lib/internal/carry/settle-tree.ts";
import { git } from "../../../support/git-fixture.ts";
import {
	bareOrigin,
	cloneAt,
	commit,
	exec,
	folder,
	removeAll,
} from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

/** A checkout of an origin, and a tree carried on `topic` at its head. */
async function checkoutAndCarried() {
	const origin = await bareOrigin(made);
	const checkout = await cloneAt(origin, join(folder(made, "home"), "app"));
	const carried: HandedTree = {
		path: "app",
		origin,
		branch: "topic",
		head: await git(checkout, "rev-parse", "HEAD"),
		needs: [],
	};
	return { checkout, carried };
}

describe("an arrived tree stood on its branch", () => {
	it("leaves a branch that holds commits the carried one lacks, and the tree where it was", async () => {
		const { checkout, carried } = await checkoutAndCarried();
		const stood = await git(checkout, "symbolic-ref", "--short", "HEAD");
		await git(checkout, "checkout", "-q", "-b", "topic");
		const own = await commit(checkout, "mine.txt", "the person's\n");
		await git(checkout, "checkout", "-q", stood);

		const why = await standOnBranch(gitIn(exec, checkout), carried, "/none");

		expect(why).toBe(
			"Its branch topic here has commits the carried one lacks.",
		);
		expect(await git(checkout, "rev-parse", "topic")).toBe(own);
		expect(await git(checkout, "symbolic-ref", "--short", "HEAD")).toBe(stood);
	});

	it("moves a branch the carried head is ahead of, and checks it out", async () => {
		const { checkout, carried } = await checkoutAndCarried();
		await git(checkout, "branch", "topic", "HEAD");
		const behind = await git(checkout, "rev-parse", "topic");
		const ahead = await commit(checkout, "next.txt", "carried on\n");

		const why = await standOnBranch(
			gitIn(exec, checkout),
			{ ...carried, head: ahead },
			"/none",
		);

		expect(why).toBeUndefined();
		expect(ahead, "the carried head is past the branch").not.toBe(behind);
		expect(await git(checkout, "symbolic-ref", "--short", "HEAD")).toBe(
			"topic",
		);
		expect(await git(checkout, "rev-parse", "topic")).toBe(ahead);
	});
});
