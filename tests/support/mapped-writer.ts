/**
 * A program that writes a file through a shared mapping, the one write
 * that changes no time by itself, for the cases on how the guard knows
 * an index has changed (`tests/lib/internal/sandbox/`).
 */

import { spawn, spawnSync } from "node:child_process";
import { accessSync, constants, statfsSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Changes a file's last byte twice through one shared mapping: once at
 * its start, saying `dirtied`, and again when a line comes in, a
 * twentieth of a second on so the clock has ticked, saying `written`.
 * The second write lands on a page the first left dirty.
 */
const PROGRAM = `
#include <fcntl.h>
#include <stdio.h>
#include <sys/mman.h>
#include <sys/stat.h>
#include <time.h>
#include <unistd.h>
int main(int argc, char **argv) {
	struct stat s;
	struct timespec tick = { 0, 50000000L };
	int fd = open(argv[1], O_RDWR);
	if (fd < 0 || fstat(fd, &s) != 0) return 1;
	volatile char *map = mmap(NULL, s.st_size, PROT_READ | PROT_WRITE, MAP_SHARED, fd, 0);
	if (map == MAP_FAILED) return 2;
	map[s.st_size - 1] ^= 1;
	puts("dirtied");
	fflush(stdout);
	if (getchar() == EOF) return 3;
	nanosleep(&tick, NULL);
	map[s.st_size - 1] ^= 1;
	puts("written");
	fflush(stdout);
	return 0;
}
`;

/** Whether this machine has a C compiler to build the writer with. */
export const compiles = spawnSync("cc", ["--version"]).status === 0;

/** The type `statfs` gives a tmpfs. */
const TMPFS = 0x01021994;

/** Where this machine keeps a tmpfs the run may write, if it has one. */
export const tmpfs = ((): string | undefined => {
	try {
		accessSync("/dev/shm", constants.W_OK);
		return statfsSync("/dev/shm").type === TMPFS ? "/dev/shm" : undefined;
	} catch {
		return undefined;
	}
})();

/**
 * Starts the writer on `file`, built in `folder`, once it has dirtied
 * the file's last page. `write` has it write there again and answers
 * once it has; `stop` ends it, written or not.
 */
export async function mappedWriter(
	folder: string,
	file: string,
): Promise<{ write: () => Promise<void>; stop: () => void }> {
	const program = join(folder, "mapped-writer");
	writeFileSync(`${program}.c`, PROGRAM);
	const built = spawnSync("cc", ["-o", program, `${program}.c`]);
	if (built.status !== 0) throw new Error(`cc failed: ${built.stderr}`);
	const writer = spawn(program, [file], { stdio: ["pipe", "pipe", "inherit"] });
	const says = (word: string) =>
		new Promise<void>((resolve, reject) => {
			writer.stdout.on("data", (chunk: Buffer) => {
				if (String(chunk).includes(word)) resolve();
			});
			writer.on("close", (code) =>
				reject(new Error(`the writer ended with ${code} before ${word}`)),
			);
		});
	const stop = () => {
		writer.kill("SIGKILL");
	};
	try {
		await says("dirtied");
	} catch (error) {
		stop();
		throw error;
	}
	return {
		write: async () => {
			const written = says("written");
			writer.stdin.end("\n");
			await written;
		},
		stop,
	};
}
