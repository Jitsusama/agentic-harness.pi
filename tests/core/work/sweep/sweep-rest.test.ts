/**
 * The stamp a sweep outside every pi host leaves beside the sweep's lock,
 * and which hosts' own sweeps it stands down, and for how long; and the
 * word the sweeper outside leaves at each start, which stands them down
 * though it swept nothing.
 */

import { execFileSync } from "node:child_process";
import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	symlinkSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, expect, it } from "vitest";
import {
	markSweeperHere,
	markSweptOutside,
	sweeperHereSince,
	sweptOutsideSince,
	unmarkSweeperHere,
	unsweptToSay,
} from "../../../../lib/core/work/sweep-rest.ts";

const made: string[] = [];
afterEach(() => {
	for (const dir of made.splice(0))
		rmSync(dir, { recursive: true, force: true });
});

/** A lock's path in a work state folder nothing has made yet. */
function lockInNewFolder(): string {
	const root = mkdtempSync(join(tmpdir(), "sweep-rest-"));
	made.push(root);
	return join(root, "state", "work", "sweep.lock");
}

const NOW = Date.UTC(2026, 10, 19, 22, 0, 0);
// Spelt out rather than read from the module, so a hold changed there
// fails here.
const TWO_HOURS_MS = 2 * 60 * 60 * 1000;
const GIT = ["git-worktree"];
const GIT_AND_WORLD = ["git-worktree", "world-dev-tree"];

it("stamps a sweep outside the hosts on a machine that has never swept", () => {
	const lock = lockInNewFolder();

	markSweptOutside(lock, NOW, GIT);

	expect(
		sweptOutsideSince(lock, NOW + 1000, GIT),
		"why a host's sweep stands down a second later",
	).toBe("a sweep outside the hosts ran 1 s ago");
});

it("stands the hosts down only until the stamp is two hours old", () => {
	const lock = lockInNewFolder();
	markSweptOutside(lock, NOW, GIT);

	expect(
		sweptOutsideSince(lock, NOW + TWO_HOURS_MS - 1000, GIT),
		"a second before the hold runs out",
	).toBeDefined();
	expect(
		sweptOutsideSince(lock, NOW + TWO_HOURS_MS, GIT),
		"once the hold has run out",
	).toBeUndefined();
});

it("stands nobody down for a stamp from the future, as a clock set back leaves", () => {
	const lock = lockInNewFolder();
	markSweptOutside(lock, NOW, GIT);

	expect(
		sweptOutsideSince(lock, NOW - 1000, GIT),
		"a second before the stamp",
	).toBe(undefined);
});

it("stands nobody down where no sweep outside has run", () => {
	expect(sweptOutsideSince(lockInNewFolder(), NOW, GIT), "with no stamp").toBe(
		undefined,
	);
});

it("stands down only a host whose providers the sweep outside all judged", () => {
	const lock = lockInNewFolder();
	markSweptOutside(lock, NOW, GIT);

	expect(
		sweptOutsideSince(lock, NOW + 1000, GIT_AND_WORLD),
		"a host with World's provider, after a sweep that judged only git's",
	).toBeUndefined();

	markSweptOutside(lock, NOW, GIT_AND_WORLD);

	expect(
		sweptOutsideSince(lock, NOW + 1000, GIT_AND_WORLD),
		"the same host, once a sweep judged World's trees too",
	).toBeDefined();
	expect(
		sweptOutsideSince(lock, NOW + 1000, GIT),
		"a host with only git's provider",
	).toBeDefined();
});

/** Writes `text` as the stamp, dated as a sweep at NOW would date it. */
function stampAtNow(lock: string, text: string): void {
	writeFileSync(`${lock}.outside`, text);
	utimesSync(`${lock}.outside`, NOW / 1000, NOW / 1000);
}

it("stands nobody down for a stamp that names no providers it can read", () => {
	const lock = lockInNewFolder();
	markSweptOutside(lock, NOW, GIT);
	stampAtNow(lock, JSON.stringify({ judged: GIT }));

	expect(
		sweptOutsideSince(lock, NOW + 1000, GIT),
		"a well-formed stamp, dated the same way",
	).toBe("a sweep outside the hosts ran 1 s ago");

	stampAtNow(lock, "");

	expect(
		sweptOutsideSince(lock, NOW, GIT),
		"an empty stamp, as a sweep on older code wrote",
	).toBeUndefined();

	stampAtNow(lock, JSON.stringify({ judged: "git-worktree" }));

	expect(
		sweptOutsideSince(lock, NOW, GIT),
		"a stamp whose providers are no list",
	).toBeUndefined();
});

it("stands nobody down for a link where the stamp goes, even to a good stamp", () => {
	const lock = lockInNewFolder();
	markSweptOutside(lock, NOW, GIT);
	const good = `${lock}.good`;
	writeFileSync(good, JSON.stringify({ judged: GIT }));
	utimesSync(good, NOW / 1000, NOW / 1000);
	rmSync(`${lock}.outside`);
	symlinkSync(good, `${lock}.outside`);

	expect(
		sweptOutsideSince(lock, NOW + 1000, GIT),
		"a link, which a host's read would follow anywhere",
	).toBeUndefined();
});

it("stands nobody down for a stamp past four kilobytes", () => {
	const lock = lockInNewFolder();
	markSweptOutside(lock, NOW, GIT);
	stampAtNow(
		lock,
		JSON.stringify({ judged: GIT, padding: "x".repeat(4 * 1024) }),
	);

	expect(
		sweptOutsideSince(lock, NOW + 1000, GIT),
		"a stamp larger than a sweep writes",
	).toBeUndefined();
});

it("stands nobody down, and waits on nothing, for a pipe where the stamp goes", () => {
	const lock = lockInNewFolder();
	mkdirSync(dirname(lock), { recursive: true });
	execFileSync("mkfifo", [`${lock}.outside`]);

	expect(
		sweptOutsideSince(lock, NOW, GIT),
		"a pipe nobody writes, which a blocking read would wait on for good",
	).toBeUndefined();
});

it("says why when it can't write the stamp", () => {
	const lock = lockInNewFolder();
	// A folder where the stamp goes, which no file can be renamed over.
	mkdirSync(`${lock}.outside`, { recursive: true });

	expect(
		markSweptOutside(lock, NOW, GIT),
		"what it said of the stamp it couldn't write",
	).toBeDefined();
	expect(readdirSync(dirname(lock)), "what it left beside the lock").toEqual([
		"sweep.lock.outside",
	]);
});

it("replaces a link planted where the stamp goes rather than writing through it", () => {
	const lock = lockInNewFolder();
	mkdirSync(dirname(lock), { recursive: true });
	const elsewhere = join(dirname(lock), "someone-elses");
	writeFileSync(elsewhere, "theirs");
	symlinkSync(elsewhere, `${lock}.outside`);

	expect(markSweptOutside(lock, NOW, GIT), "why it couldn't stamp").toBe(
		undefined,
	);

	expect(readFileSync(elsewhere, "utf8"), "the file the link named").toBe(
		"theirs",
	);
	expect(
		sweptOutsideSince(lock, NOW + 1000, GIT),
		"the stamp written in the link's place",
	).toBeDefined();
});

// Spelt out rather than read from the module, as the hold above is.
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

// On 8 December a switch stood armed for most of an hour, the sweeper
// outside stood down for it and stamped nothing, and two hours after its
// last whole run a session swept on its own thread for 14 minutes.
it("stands a session's sweeps down once the sweeper outside has said it starts here, though it swept nothing", () => {
	const lock = lockInNewFolder();

	expect(markSweeperHere(lock, NOW, GIT), "why it couldn't say so").toBe(
		undefined,
	);

	expect(
		sweeperHereSince(lock, NOW + 1000, GIT),
		"why a session's sweep stands down a second later",
	).toBe("the sweeper outside the hosts started 1 s ago");
	expect(
		sweptOutsideSince(lock, NOW + 1000, GIT),
		"the stamp of a run that reached its end",
	).toBeUndefined();
});

it("stands them down until that word is a week old", () => {
	const lock = lockInNewFolder();
	markSweeperHere(lock, NOW, GIT);

	expect(
		sweeperHereSince(lock, NOW + WEEK_MS - 1000, GIT),
		"a second short of a week",
	).toBeDefined();
	expect(
		sweeperHereSince(lock, NOW + WEEK_MS, GIT),
		"a week on, as where its timer was taken away",
	).toBeUndefined();
});

it("stands nobody down for a sweeper's word from the future", () => {
	const lock = lockInNewFolder();
	markSweeperHere(lock, NOW, GIT);

	expect(
		sweeperHereSince(lock, NOW - 1000, GIT),
		"a word a second ahead of the clock",
	).toBeUndefined();
});

it("stands a session down for a sweeper's word said this very moment", () => {
	const lock = lockInNewFolder();
	markSweeperHere(lock, NOW, GIT);

	expect(sweeperHereSince(lock, NOW, GIT), "a word dated now").toBe(
		"the sweeper outside the hosts started 0 s ago",
	);
});

it("stands nobody down where no sweeper has said it starts", () => {
	expect(
		sweeperHereSince(lockInNewFolder(), NOW, GIT),
		"with no word",
	).toBeUndefined();
});

it("leaves a session sweeping that has a provider the sweeper doesn't load", () => {
	const lock = lockInNewFolder();
	markSweeperHere(lock, NOW, GIT);

	expect(
		sweeperHereSince(lock, NOW + 1000, GIT_AND_WORLD),
		"a session with World's provider, beside a sweeper with git's alone",
	).toBeUndefined();

	markSweeperHere(lock, NOW, GIT_AND_WORLD);

	expect(
		sweeperHereSince(lock, NOW + 1000, GIT_AND_WORLD),
		"once the sweeper loads both",
	).toBeDefined();
	expect(
		sweeperHereSince(lock, NOW + 1000, GIT),
		"a session with git's alone",
	).toBeDefined();
});

it("stands nobody down for a sweeper's word that names no providers it can read", () => {
	const lock = lockInNewFolder();
	markSweeperHere(lock, NOW, GIT);
	const word = `${lock}.sweeper`;
	const dated = (text: string): void => {
		writeFileSync(word, text);
		utimesSync(word, NOW / 1000, NOW / 1000);
	};

	dated(JSON.stringify({ loads: GIT }));
	expect(
		sweeperHereSince(lock, NOW + 1000, GIT),
		"a well-formed word, dated the same way",
	).toBeDefined();

	dated("");
	expect(sweeperHereSince(lock, NOW, GIT), "an empty word").toBeUndefined();

	dated(JSON.stringify({ loads: "git-worktree" }));
	expect(
		sweeperHereSince(lock, NOW, GIT),
		"a word whose providers are no list",
	).toBeUndefined();

	dated(JSON.stringify({ judged: GIT }));
	expect(
		sweeperHereSince(lock, NOW, GIT),
		"a whole run's stamp put where the word goes",
	).toBeUndefined();
});

it("stands nobody down for a link where the sweeper's word goes", () => {
	const lock = lockInNewFolder();
	markSweeperHere(lock, NOW, GIT);
	const good = `${lock}.good`;
	writeFileSync(good, JSON.stringify({ loads: GIT }));
	utimesSync(good, NOW / 1000, NOW / 1000);
	rmSync(`${lock}.sweeper`);
	symlinkSync(good, `${lock}.sweeper`);

	expect(
		sweeperHereSince(lock, NOW + 1000, GIT),
		"a link, which a host's read would follow anywhere",
	).toBeUndefined();
});

it("says why when the sweeper can't write its word", () => {
	const lock = lockInNewFolder();
	// A folder where the word goes, which no file can be renamed over.
	mkdirSync(`${lock}.sweeper`, { recursive: true });

	expect(
		markSweeperHere(lock, NOW, GIT),
		"what it said of the word it couldn't write",
	).toBeDefined();
	expect(readdirSync(dirname(lock)), "what it left beside the lock").toEqual([
		"sweep.lock.sweeper",
	]);
});

it("keeps the providers a standing word names where a run passed a module over", () => {
	const lock = lockInNewFolder();
	markSweeperHere(lock, NOW, GIT_AND_WORLD);

	markSweeperHere(lock, NOW + 1000, GIT, { keeping: true });

	expect(
		sweeperHereSince(lock, NOW + 2000, GIT_AND_WORLD),
		"a session with the provider whose module was passed over",
	).toBe("the sweeper outside the hosts started 1 s ago");
});

it("names only what loaded once a run loads cleanly without a provider", () => {
	const lock = lockInNewFolder();
	markSweeperHere(lock, NOW, GIT_AND_WORLD);

	markSweeperHere(lock, NOW + 1000, GIT);

	expect(
		sweeperHereSince(lock, NOW + 2000, GIT_AND_WORLD),
		"a session with the provider the sweeper no longer loads",
	).toBeUndefined();
});

it("keeps nothing from a word past its week", () => {
	const lock = lockInNewFolder();
	markSweeperHere(lock, NOW - WEEK_MS, GIT_AND_WORLD);

	markSweeperHere(lock, NOW, GIT, { keeping: true });

	expect(
		sweeperHereSince(lock, NOW + 1000, GIT_AND_WORLD),
		"a session with a provider only a lapsed word named",
	).toBeUndefined();
});

it("keeps nothing from a word dated in the future, as a clock set back leaves", () => {
	const lock = lockInNewFolder();
	markSweeperHere(lock, NOW + 5000, GIT_AND_WORLD);

	markSweeperHere(lock, NOW, GIT, { keeping: true });

	expect(
		sweeperHereSince(lock, NOW + 1000, GIT_AND_WORLD),
		"a session with a provider only a word from the future named",
	).toBeUndefined();
});

it("takes the sweeper's word back, and is quiet where none stands", () => {
	const lock = lockInNewFolder();
	markSweeperHere(lock, NOW, GIT);

	unmarkSweeperHere(lock);
	unmarkSweeperHere(lock);

	expect(
		sweeperHereSince(lock, NOW + 1000, GIT),
		"a session's sweep once the word is taken back",
	).toBeUndefined();
});

it("stands nobody down for a sweeper's word past four kilobytes", () => {
	const lock = lockInNewFolder();
	mkdirSync(dirname(lock), { recursive: true });
	const word = `${lock}.sweeper`;
	writeFileSync(
		word,
		JSON.stringify({ loads: GIT, padding: "x".repeat(4 * 1024) }),
	);
	utimesSync(word, NOW / 1000, NOW / 1000);

	expect(
		sweeperHereSince(lock, NOW + 1000, GIT),
		"a word larger than a sweeper writes",
	).toBeUndefined();
});

it("stands nobody down, and waits on nothing, for a pipe where the sweeper's word goes", () => {
	const lock = lockInNewFolder();
	mkdirSync(dirname(lock), { recursive: true });
	execFileSync("mkfifo", [`${lock}.sweeper`]);

	expect(
		sweeperHereSince(lock, NOW, GIT),
		"a pipe nobody writes, which a blocking read would wait on for good",
	).toBeUndefined();
});

const DAY_MS = 24 * 60 * 60 * 1000;

it("says once a day that no sweep outside has reached its end", () => {
	const lock = lockInNewFolder();
	markSweeperHere(lock, NOW, GIT);

	expect(unsweptToSay(lock, NOW + 1000), "the first that stands down").toEqual({
		sweptOutsideLast: null,
	});
	expect(unsweptToSay(lock, NOW + 2000), "a second later").toBeUndefined();
	expect(unsweptToSay(lock, NOW + DAY_MS - 1000), "inside the day").toBe(
		undefined,
	);
	expect(unsweptToSay(lock, NOW + DAY_MS + 1000), "a day on").toEqual({
		sweptOutsideLast: null,
	});
});

it("says nothing of it while a sweep outside reached its end within the day", () => {
	const lock = lockInNewFolder();
	markSweptOutside(lock, NOW, GIT);

	expect(
		unsweptToSay(lock, NOW + DAY_MS - 1000),
		"a second inside the day",
	).toBeUndefined();
});

it("says when the last sweep outside reached its end, once that is a day back", () => {
	const lock = lockInNewFolder();
	markSweptOutside(lock, NOW, GIT);

	expect(unsweptToSay(lock, NOW + DAY_MS), "a day after it").toEqual({
		sweptOutsideLast: new Date(NOW).toISOString(),
	});
});

it("leaves a whole run's stamp as it was when the sweeper says it starts", () => {
	const lock = lockInNewFolder();
	markSweptOutside(lock, NOW, GIT_AND_WORLD);

	markSweeperHere(lock, NOW + 60 * 1000, GIT);

	expect(
		sweptOutsideSince(lock, NOW + 1000, GIT_AND_WORLD),
		"the stamp, by its own date and its own providers",
	).toBe("a sweep outside the hosts ran 1 s ago");
});
