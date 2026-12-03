/**
 * A large index whose listing is slow, and how long pi's loop was held.
 *
 * The guard lists a repository's index before pi runs git there, and a
 * large one is listed ahead, off pi's loop. Whether it was is told by
 * the loop itself rather than by a race: a git put first on the PATH
 * takes a known time over each listing, and the loop either answered
 * through it or stood still that long.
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
 * index and is git otherwise. Answers how many listings it made, and
 * how to put the PATH back.
 */
export function slowListing(
	folder: string,
	ms: number,
): { listings: () => number; restore: () => void } {
	const real = execFileSync("sh", ["-c", "command -v git"], {
		encoding: "utf8",
	}).trim();
	const bin = join(folder, "slow-git");
	const made = join(bin, "listings");
	mkdirSync(bin, { recursive: true });
	writeFileSync(
		join(bin, "git"),
		`#!/bin/sh\ncase " $* " in *" ls-files "*) echo listed >> '${made}'; sleep ${ms / 1000};; esac\nexec '${real}' "$@"\n`,
	);
	chmodSync(join(bin, "git"), 0o755);
	const path = process.env.PATH;
	process.env.PATH = `${bin}:${path ?? ""}`;
	return {
		listings: () =>
			existsSync(made)
				? readFileSync(made, "utf8").split("\n").filter(Boolean).length
				: 0,
		restore: () => {
			process.env.PATH = path;
		},
	};
}

/** The longest pi's loop went unanswered while `work` ran, in milliseconds. */
export async function loopHeld(work: () => Promise<unknown>): Promise<number> {
	let last = performance.now();
	let longest = 0;
	const answered = () => {
		const now = performance.now();
		longest = Math.max(longest, now - last);
		last = now;
	};
	const asking = setInterval(answered, 5);
	try {
		await work();
	} finally {
		clearInterval(asking);
		answered();
	}
	return longest;
}
