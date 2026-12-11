/** Whether a carry waits on its session's reload onto its install's code. */

import {
	lutimesSync,
	mkdirSync,
	rmSync,
	symlinkSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	BEHIND_FOR_MS,
	behindItsInstall,
	unreadBehind,
} from "../../../../lib/internal/carry/current-code.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const NOW = Date.parse("2026-11-27T10:00:00Z");
const OLD = "03c16f4cfe6b0b8ed5afba531da67409c1d6729c";
const NEXT = "1812efc7c112daf363e4b8a5619d0d2208a3ea29";
const LATEST = "9255f6d13012e75c85e1b7e9dab118755c1d7f94";

/**
 * An install as core.nix's pi-packages leaves it, each of its times as
 * how long before `NOW`.
 */
interface Installed {
	/** Each version's folder within the install, and when it was made. */
	readonly versions: Record<string, number>;
	/** The version folder the install's `current` link names. */
	readonly current: string;
	/** When the link was last moved, `NOW` where unsaid. */
	readonly moved?: number;
	/** When the install left each version folder it marked in `retired/`. */
	readonly retired?: Record<string, number>;
}

/** Sets `path`'s times, or a link's own with `set`, to `ago` before `NOW`. */
function dated(path: string, ago: number, set = utimesSync): void {
	const at = (NOW - ago) / 1000;
	set(path, at, at);
}

/** Makes the install `installed` describes; answers its folder. */
function install(installed: Installed): string {
	const root = folder(made, "install");
	for (const [version, ago] of Object.entries(installed.versions)) {
		const at = join(root, version);
		mkdirSync(at, { recursive: true });
		dated(at, ago);
	}
	mkdirSync(join(root, "retired"));
	for (const [commit, ago] of Object.entries(installed.retired ?? {})) {
		const marker = join(root, "retired", commit);
		writeFileSync(marker, "");
		dated(marker, ago);
	}
	const link = join(root, "current");
	symlinkSync(installed.current, link);
	dated(link, installed.moved ?? 0, lutimesSync);
	return root;
}

const minutes = (count: number) => count * 60_000;

/** The refusal for a session on `running`, left `ago` minutes since. */
const refusal = (running: string, ago: number, current: string) =>
	`it runs harness ${running.slice(0, 12)}, which its install left ${ago} minutes ago for ${current.slice(0, 12)}, so it may lack a carry fix; ask the carry again once it reloads, which /reload does now and a session following its install does once idle`;

describe("a carry from code its install has left", () => {
	it("waits on its reload once the install left it past the bar, naming both versions", () => {
		const root = install({
			versions: {
				[`versions/${OLD}`]: minutes(3000),
				[`versions/${LATEST}`]: minutes(3000) - 1,
			},
			current: `versions/${LATEST}`,
			retired: { [OLD]: BEHIND_FOR_MS + minutes(1) },
		});

		const why = behindItsInstall(join(root, "versions", OLD), NOW);

		expect(why).toBe(refusal(OLD, 16, LATEST));
	});

	// Review of #2355, F4 and its kin: a version is made long before it is
	// made current, and a copy can keep its times, so only the install's
	// own record of the move says when it left the one a session runs.
	it("dates the leaving by the install's record of it, though a version was made within the bar", () => {
		const root = install({
			versions: {
				[`versions/${OLD}`]: minutes(3000),
				[`versions/${NEXT}`]: minutes(2),
				[`versions/${LATEST}`]: minutes(1),
			},
			current: `versions/${LATEST}`,
			moved: minutes(1),
			retired: { [OLD]: BEHIND_FOR_MS + minutes(5) },
		});

		const why = behindItsInstall(join(root, "versions", OLD), NOW);

		expect(why).toBe(refusal(OLD, 20, LATEST));
	});

	// Review of #2403, F3 and F4: retired/ marks every version the install
	// left, so only the marker named for the version a session runs says
	// when it left that one.
	it("goes on past another version's old marker while the one it runs has none", () => {
		const root = install({
			versions: {
				[`versions/${OLD}`]: minutes(3000),
				[`versions/${NEXT}`]: minutes(2000),
				[`versions/${LATEST}`]: minutes(1000),
			},
			current: `versions/${LATEST}`,
			moved: minutes(2),
			retired: { [NEXT]: BEHIND_FOR_MS + minutes(60) },
		});

		expect(behindItsInstall(join(root, "versions", OLD), NOW)).toBeUndefined();
	});

	it.each([
		[
			"goes on when only another version's marker is past the bar",
			{
				[OLD]: BEHIND_FOR_MS - minutes(1),
				[NEXT]: BEHIND_FOR_MS + minutes(60),
			},
			undefined,
		],
		[
			"waits by its own marker when only another version's is within the bar",
			{
				[OLD]: BEHIND_FOR_MS + minutes(5),
				[NEXT]: minutes(1),
			},
			refusal(OLD, 20, LATEST),
		],
	])("%s", (_case, retired, expected) => {
		const root = install({
			versions: {
				[`versions/${OLD}`]: minutes(3000),
				[`versions/${NEXT}`]: minutes(2000),
				[`versions/${LATEST}`]: minutes(1000),
			},
			current: `versions/${LATEST}`,
			moved: minutes(1),
			retired,
		});

		expect(behindItsInstall(join(root, "versions", OLD), NOW)).toBe(expected);
	});

	it("goes on while the install left it within the bar, since its reload is due", () => {
		const root = install({
			versions: {
				[`versions/${OLD}`]: minutes(3000),
				[`versions/${LATEST}`]: minutes(3000) - 1,
			},
			current: `versions/${LATEST}`,
			retired: { [OLD]: BEHIND_FOR_MS - minutes(1) },
		});

		expect(behindItsInstall(join(root, "versions", OLD), NOW)).toBeUndefined();
	});

	// Review of #2403, F16 and F28: the installer marks each folder it
	// leaves, so a move from one rebuild of a commit to another marks the
	// commit's first folder though none of its code was left.
	it.each([
		[
			"goes on from a commit whose rebuild the install left within the bar",
			OLD,
			{ [OLD]: minutes(3000), [`${OLD}+1795770000`]: minutes(2) },
			undefined,
		],
		[
			"goes on from a rebuild whose commit's first folder the install left within the bar",
			`${OLD}+1795770000`,
			{ [`${OLD}+1795770000`]: minutes(3000), [OLD]: minutes(2) },
			undefined,
		],
		[
			"waits from a rebuild once the install left each folder of its commit past the bar",
			`${OLD}+1795770000`,
			{
				[`${OLD}+1795770000`]: BEHIND_FOR_MS + minutes(5),
				[OLD]: minutes(3000),
			},
			refusal(`${OLD}+1795770000`, 20, LATEST),
		],
	])("%s", (_case, running, retired, expected) => {
		const root = install({
			versions: {
				[`versions/${OLD}`]: minutes(4000),
				[`versions/${OLD}+1795770000`]: minutes(3500),
				[`versions/${LATEST}`]: minutes(10),
			},
			current: `versions/${LATEST}`,
			moved: minutes(2),
			retired,
		});

		expect(behindItsInstall(join(root, "versions", running), NOW)).toBe(
			expected,
		);
	});

	it("goes on past a version built after it but never made current", () => {
		const root = install({
			versions: {
				[`versions/${OLD}`]: minutes(3000),
				[`versions/${NEXT}`]: BEHIND_FOR_MS + minutes(30),
				[`versions/${LATEST}`]: minutes(3),
			},
			current: `versions/${LATEST}`,
			moved: minutes(2),
		});

		expect(behindItsInstall(join(root, "versions", OLD), NOW)).toBeUndefined();
	});

	// F26: a session started before the install moved its versions out of
	// releases/ runs from there until it reloads.
	it("waits on the reload of a session in releases/ once its install's link moved past the bar", () => {
		const root = install({
			versions: {
				[`releases/${OLD}`]: minutes(3000),
				[`versions/${LATEST}`]: minutes(2000),
			},
			current: `versions/${LATEST}`,
			moved: BEHIND_FOR_MS + minutes(10),
		});

		const why = behindItsInstall(join(root, "releases", OLD), NOW);

		expect(why).toBe(refusal(OLD, 25, LATEST));
	});

	it.each([
		["goes on at the bar itself", BEHIND_FOR_MS, undefined],
		[
			"waits a millisecond past it",
			BEHIND_FOR_MS + 1,
			refusal(OLD, 15, LATEST),
		],
	])("%s", (_case, ago, expected) => {
		const root = install({
			versions: {
				[`versions/${OLD}`]: minutes(3000),
				[`versions/${LATEST}`]: minutes(1),
			},
			current: `versions/${LATEST}`,
			retired: { [OLD]: ago },
		});

		expect(behindItsInstall(join(root, "versions", OLD), NOW)).toBe(expected);
	});

	// F12: a doubt about the install never refuses a carry.
	it.each([
		["a current link onto nothing", `versions/${NEXT}`, OLD],
		["a version it runs that is gone", `versions/${LATEST}`, NEXT],
	])("goes on from %s", (_case, current, running) => {
		const root = install({
			versions: {
				[`versions/${OLD}`]: minutes(3000),
				[`versions/${LATEST}`]: minutes(3000) - 1,
			},
			current,
			moved: BEHIND_FOR_MS + minutes(60),
			retired: { [OLD]: BEHIND_FOR_MS + minutes(60) },
		});

		expect(
			behindItsInstall(join(root, "versions", running), NOW),
		).toBeUndefined();
	});

	it("goes on from the install's own version, however old", () => {
		const root = install({
			versions: { [`versions/${OLD}`]: minutes(3000) },
			current: `versions/${OLD}`,
			moved: minutes(3000),
		});

		expect(behindItsInstall(join(root, "versions", OLD), NOW)).toBeUndefined();
	});

	// Review of #2403, F10 and F7: one commit can sit in two folders, in
	// releases/ and versions/, or built again under its own name, so a
	// session on the commit `current` names lacks no fix, whatever an old
	// marker of that commit or the link's own time says.
	it.each([
		["in releases/", `releases/${LATEST}`, `versions/${LATEST}`],
		["built again", `versions/${LATEST}`, `versions/${LATEST}+1795770000`],
		[
			"from a rebuild of it",
			`versions/${LATEST}+1795770000`,
			`versions/${LATEST}`,
		],
	])("goes on from the commit current names, %s", (_case, running, current) => {
		const root = install({
			versions: { [running]: minutes(3000), [current]: minutes(2000) },
			current,
			moved: BEHIND_FOR_MS + minutes(60),
			retired: { [LATEST]: BEHIND_FOR_MS + minutes(60) },
		});

		expect(behindItsInstall(join(root, running), NOW)).toBeUndefined();
	});

	it("goes on from code outside an install of whole versions", () => {
		const tree = folder(made, "tree");

		expect(behindItsInstall(tree, NOW)).toBeUndefined();
	});
});

describe("how far behind its install a session is, where that can't be read", () => {
	it("is said of a version it runs that is gone, which its install can't date", () => {
		const root = install({
			versions: { [`versions/${LATEST}`]: minutes(10) },
			current: `versions/${LATEST}`,
			moved: minutes(2),
		});

		expect(unreadBehind(join(root, "versions", NEXT), NOW)).toBe(
			`the harness it runs, ${NEXT.slice(0, 12)}, is no longer among its install's versions, so how far behind it is can't be read`,
		);
	});

	it("is said where its install kept no record of leaving it and its link moved within the bar", () => {
		const root = install({
			versions: {
				[`versions/${OLD}`]: minutes(3000),
				[`versions/${NEXT}`]: minutes(2000),
				[`versions/${LATEST}`]: minutes(3),
			},
			current: `versions/${LATEST}`,
			moved: minutes(2),
			retired: { [NEXT]: BEHIND_FOR_MS + minutes(60) },
		});
		const running = join(root, "versions", OLD);

		expect(unreadBehind(running, NOW)).toBe(
			`its install keeps no record of when it left harness ${OLD.slice(0, 12)} for ${LATEST.slice(0, 12)}, so how far behind it is can't be read`,
		);
		expect(behindItsInstall(running, NOW), "and a doubt refuses nothing").toBe(
			undefined,
		);
	});

	it("is unsaid of a version gone whose name says the commit its install has now, built again", () => {
		const root = install({
			versions: { [`versions/${LATEST}+1795770000`]: minutes(10) },
			current: `versions/${LATEST}+1795770000`,
			moved: minutes(2),
		});

		expect(
			unreadBehind(join(root, "versions", LATEST), NOW),
			"one commit runs the same code in each folder",
		).toBeUndefined();
	});

	it("is unsaid of a version gone where its install's link names nothing either", () => {
		const root = install({
			versions: { [`versions/${OLD}`]: minutes(3000) },
			current: `versions/${NEXT}`,
			moved: minutes(1),
		});

		expect(
			unreadBehind(join(root, "versions", LATEST), NOW),
			"nothing is there to come up to",
		).toBeUndefined();
	});

	it("is said where its install has no folder of records at all, and refuses nothing", () => {
		const root = install({
			versions: {
				[`versions/${OLD}`]: minutes(3000),
				[`versions/${LATEST}`]: minutes(3),
			},
			current: `versions/${LATEST}`,
			moved: minutes(2),
		});
		rmSync(join(root, "retired"), { recursive: true });
		const running = join(root, "versions", OLD);

		expect(unreadBehind(running, NOW)).toBe(
			`its install keeps no record of when it left harness ${OLD.slice(0, 12)} for ${LATEST.slice(0, 12)}, so how far behind it is can't be read`,
		);
		expect(behindItsInstall(running, NOW)).toBeUndefined();
	});

	it("hands over to too far behind a millisecond past the bar, where only its link's time says when it left", () => {
		const versions = {
			[`versions/${OLD}`]: minutes(3000),
			[`versions/${LATEST}`]: minutes(2000),
		};
		const at = install({
			versions,
			current: `versions/${LATEST}`,
			moved: BEHIND_FOR_MS,
		});
		const past = install({
			versions,
			current: `versions/${LATEST}`,
			moved: BEHIND_FOR_MS + 1,
		});

		expect(
			unreadBehind(join(at, "versions", OLD), NOW),
			"unread at the bar itself",
		).toBeDefined();
		expect(behindItsInstall(join(at, "versions", OLD), NOW)).toBeUndefined();
		expect(
			unreadBehind(join(past, "versions", OLD), NOW),
			"read as too far behind past it",
		).toBeUndefined();
		expect(behindItsInstall(join(past, "versions", OLD), NOW)).toBe(
			refusal(OLD, 15, LATEST),
		);
	});

	it.each([
		["its install left it within the bar, by its own record", minutes(1)],
		["its install left it past the bar, which is said as that", minutes(60)],
	])("is unsaid where %s", (_case, ago) => {
		const root = install({
			versions: {
				[`versions/${OLD}`]: minutes(3000),
				[`versions/${LATEST}`]: minutes(3000) - 1,
			},
			current: `versions/${LATEST}`,
			retired: { [OLD]: ago },
		});

		expect(unreadBehind(join(root, "versions", OLD), NOW)).toBeUndefined();
	});

	it("is unsaid where no record was kept and its link moved past the bar, which says it left no later", () => {
		const root = install({
			versions: {
				[`releases/${OLD}`]: minutes(3000),
				[`versions/${LATEST}`]: minutes(2000),
			},
			current: `versions/${LATEST}`,
			moved: BEHIND_FOR_MS + minutes(10),
		});

		expect(unreadBehind(join(root, "releases", OLD), NOW)).toBeUndefined();
	});

	it("is unsaid of the install's own commit, of a link onto nothing and of code outside an install", () => {
		const own = install({
			versions: { [`versions/${OLD}`]: minutes(3000) },
			current: `versions/${OLD}`,
			moved: minutes(1),
		});
		const broken = install({
			versions: { [`versions/${OLD}`]: minutes(3000) },
			current: `versions/${NEXT}`,
			moved: minutes(1),
		});

		expect(unreadBehind(join(own, "versions", OLD), NOW)).toBeUndefined();
		expect(
			unreadBehind(join(broken, "versions", OLD), NOW),
			"nothing is there to come up to",
		).toBeUndefined();
		expect(unreadBehind(folder(made, "tree"), NOW)).toBeUndefined();
	});
});
