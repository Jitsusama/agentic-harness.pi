/**
 * A push read in a checkout the caller names, by the folder each step
 * of a command runs in: the reading a walk of World gets, for any
 * checkout.
 */

import { describe, expect, it } from "vitest";
import {
	pushesWithin,
	pushesWorld,
} from "../../../../lib/internal/priority/queue.ts";

describe("a push in a checkout the caller names", () => {
	const home = "/home/someone";
	const named = (path: string) =>
		path === "/srv/repo" || path.startsWith("/srv/repo/");

	it("is read by the folder each step runs in, as a walk of World is", () => {
		for (const [command, cwd] of [
			["git push origin x", "/srv/repo/src"],
			["git -C /srv/repo push", "/tmp"],
			["cd /srv/repo && git push origin HEAD:refs/heads/x", "/tmp"],
			["git fetch origin && git push --dry-run origin x", "/srv/repo"],
		] as const) {
			expect(pushesWithin(command, { cwd, home }, named), command).toBe(true);
		}
	});

	it("is not read in another checkout, or of a step that isn't a push", () => {
		for (const [command, cwd] of [
			["git push origin x", "/srv/other"],
			["cd /tmp && git push", "/srv/repo"],
			["git status && git log -1", "/srv/repo"],
			["echo git push", "/srv/repo"],
		] as const) {
			expect(pushesWithin(command, { cwd, home }, named), command).toBe(false);
		}
	});

	it("leaves World's own reading as it was where no checkout is named", () => {
		expect(
			pushesWorld("git push", { cwd: "/srv/repo", home }),
			"a named checkout is no World",
		).toBe(false);
	});
});
