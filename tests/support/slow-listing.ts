/**
 * A large index whose listing is slow, and whether pi's loop answered
 * while it was made.
 *
 * The guard lists a repository's index before pi runs git there, and a
 * large one is listed ahead, off pi's loop. Whether it was is told by
 * the loop itself and by no clock: a git put first on the PATH leaves
 * a mark for as long as each listing takes, and the loop either
 * answered while the mark stood or never did. Until 12 December 2026
 * the proof was the longest the loop went unanswered, under 200 ms: on
 * a loaded machine it read 442 to 559 ms with the listing made off the
 * loop, from what else a git costs there.
 */

import { execFileSync, spawnSync } from "node:child_process";
import {
	chmodSync,
	existsSync,
	mkdirSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { setImmediate as nextTurn } from "node:timers/promises";

/**
 * Gives `repo`'s index entries enough, about 6 MiB of them, to pass
 * the size an index is read ahead from. They name one empty blob.
 */
export function swollenIndex(repo: string): void {
	const blob = execFileSync("git", ["hash-object", "-w", "--stdin"], {
		cwd: repo,
		input: "",
		encoding: "utf8",
	}).trim();
	const folder = "x".repeat(160);
	const lines = Array.from(
		{ length: 24_000 },
		(_, at) => `100644 ${blob}\tswollen/${folder}/${at}`,
	);
	const done = spawnSync("git", ["update-index", "--add", "--index-info"], {
		cwd: repo,
		input: `${lines.join("\n")}\n`,
	});
	if (done.status !== 0) throw new Error(String(done.stderr));
}

/**
 * Puts a git first on the PATH that takes `ms` over each listing of an
 * index and is git otherwise. Answers how many listings it made,
 * whether one is being made now, and how to put the PATH back.
 */
export function slowListing(
	folder: string,
	ms: number,
): { listings: () => number; listing: () => boolean; restore: () => void } {
	const real = execFileSync("sh", ["-c", "command -v git"], {
		encoding: "utf8",
	}).trim();
	const bin = join(folder, "slow-git");
	const made = join(bin, "listings");
	const making = join(bin, "listing-now");
	mkdirSync(bin, { recursive: true });
	writeFileSync(
		join(bin, "git"),
		`#!/bin/sh\ncase " $* " in *" ls-files "*) echo listed >> '${made}'; : > '${making}'; sleep ${ms / 1000}; rm -f '${making}';; esac\nexec '${real}' "$@"\n`,
	);
	chmodSync(join(bin, "git"), 0o755);
	const path = process.env.PATH;
	process.env.PATH = `${bin}:${path ?? ""}`;
	return {
		listings: () =>
			existsSync(made)
				? readFileSync(made, "utf8").split("\n").filter(Boolean).length
				: 0,
		listing: () => existsSync(making),
		restore: () => {
			process.env.PATH = path;
		},
	};
}

/**
 * How many times pi's loop answered, while `work` ran, with `during`
 * true: none where what `during` tells of was made on the loop, which
 * stands still until it is over.
 */
export async function answeredDuring(
	work: () => Promise<unknown>,
	during: () => boolean,
): Promise<number> {
	let answers = 0;
	let working = true;
	const asking = (async () => {
		while (working) {
			if (during()) answers++;
			await nextTurn();
		}
	})();
	try {
		await work();
	} finally {
		working = false;
		await asking;
	}
	return answers;
}
