/**
 * What the fence binds back into its empty runtime folder, through a real
 * bubblewrap: read-only, so no fenced command can empty the SSH agent
 * proxy's folder and listen in the proxy's place for every other
 * session's signing; and what it leaves out, such as the compile caches
 * node runs from outside it. It skips only where no bubblewrap can make a
 * namespace, as inside another sandbox.
 */

import { spawnSync } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	statSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
	compileFolderOf,
	RUNTIME_COMPILE,
} from "../../../../lib/internal/fence/compile-cache-place.ts";
import { fenceArgs } from "../../../../lib/internal/fence/fence.ts";
import { QUEST_LOCKS } from "../../../../lib/internal/quest/lock-folder.ts";
import { workingBwrap } from "./support/working-bwrap.ts";

const bwrap = workingBwrap();

describe.skipIf(bwrap === undefined)(
	"the proxy's folder in the fence's runtime folder",
	() => {
		let base = "";
		let home = "";
		let runtimeDir = "";
		let folder = "";
		let socket = "";
		let login = "";
		let compileRoot = "";
		let mark = "";
		let locks = "";
		let server: Server | undefined;
		let bus: Server | undefined;

		/**
		 * Whether `script` succeeds as a fenced command, with a login's
		 * runtime folder of the test's own, never the developer's; under
		 * a pi told of no runtime folder where `told` is false.
		 */
		function fenced(script: string, told = true): boolean {
			const args = fenceArgs({
				home,
				runtimeDir: told ? runtimeDir : undefined,
				compileRoots: [compileRoot],
			});
			const ran = spawnSync(
				bwrap ?? "bwrap",
				["--unshare-user", ...args, "sh", "-c", script],
				{ encoding: "utf8" },
			);
			return ran.status === 0;
		}

		beforeAll(async () => {
			// Not resolved, since a Unix socket's path may be at most 107
			// bytes and a temporary folder can sit behind a long link.
			base = mkdtempSync(join(tmpdir(), "frb-"));
			// Beside each other, as /home and /run/user are: a runtime folder
			// inside the home folder comes back with the home's own binds.
			home = join(base, "home");
			mkdirSync(home);
			runtimeDir = join(base, "run");
			folder = join(runtimeDir, "pi-agent");
			mkdirSync(folder, { recursive: true, mode: 0o700 });
			socket = join(folder, "agent.sock");
			login = join(base, "login");
			mkdirSync(login, { mode: 0o700 });
			compileRoot = join(login, RUNTIME_COMPILE);
			mkdirSync(join(login, "asks"), { mode: 0o700 });
			mark = join(login, "someone-at-the-machine");
			writeFileSync(mark, "");
			utimesSync(mark, 1_000_000_000, 1_000_000_000);
			// As a desktop login's folder holds them: its session bus, and
			// the quest lock folder every writer on the machine locks in.
			locks = join(login, QUEST_LOCKS);
			mkdirSync(locks, { recursive: true, mode: 0o700 });
			const desk = createServer((client) => client.end());
			bus = desk;
			await new Promise<void>((settle) =>
				desk.listen(join(login, "bus"), settle),
			);
			const listening = createServer((client) => client.end());
			server = listening;
			await new Promise<void>((settle) => listening.listen(socket, settle));
		});

		afterAll(async () => {
			const listening = server;
			if (listening) await new Promise((settle) => listening.close(settle));
			const desk = bus;
			if (desk) await new Promise((settle) => desk.close(settle));
			rmSync(base, { recursive: true, force: true });
		});

		it("can't remove, move or add anything there, so the proxy's socket stays the proxy's", () => {
			const before = statSync(socket).ino;
			expect(
				fenced(`rm -f '${socket}'`),
				"the proxy's socket was removed",
			).toBe(false);
			expect(
				fenced(`mv '${socket}' '${socket}.old'`),
				"the proxy's socket was moved",
			).toBe(false);
			expect(
				fenced(`touch '${folder}/planted'`),
				"something was added beside it",
			).toBe(false);
			expect(
				statSync(socket).ino,
				"the socket outside isn't the one the proxy made",
			).toBe(before);
		});

		it("still sees the proxy's socket there", () => {
			expect(
				fenced(`test -S '${socket}'`),
				"the socket isn't there inside",
			).toBe(true);
		});

		it("sees no compiled code there, and what it writes there never reaches it", () => {
			// node runs what it reads back from pi-compile outside the fence.
			const host = compileFolderOf(
				"host",
				{ XDG_RUNTIME_DIR: runtimeDir, HOME: home },
				"linux",
				runtimeDir,
			);
			expect(host).toBe(join(runtimeDir, RUNTIME_COMPILE, "host"));
			expect(
				fenced(`test -e '${join(runtimeDir, RUNTIME_COMPILE)}'`),
				"the compile folder is there inside",
			).toBe(false);
			expect(
				fenced(
					`mkdir -p '${host}' && echo planted > '${host}/entry' && test -s '${host}/entry'`,
				),
				"the fenced command ran and wrote inside",
			).toBe(true);
			expect(
				existsSync(join(host, "entry")),
				"a fenced command wrote into the compile folder outside",
			).toBe(false);
		});

		it("can't touch, remove or add anything in the login's runtime folder it doesn't empty, so the desk's mark stays the desk's", () => {
			for (const script of [
				`touch '${mark}'`,
				`rm -f '${mark}'`,
				`echo here > '${join(login, "planted")}'`,
				`echo ask > '${join(login, "asks", "planted")}'`,
			]) {
				expect(fenced(script), `${script} ran inside`).toBe(false);
			}
			expect(statSync(mark).mtimeMs, "the mark is as the desk left it").toBe(
				1_000_000_000_000,
			);
			expect(
				["planted", join("asks", "planted")].filter((name) =>
					existsSync(join(login, name)),
				),
				"nothing was added there",
			).toEqual([]);
			expect(
				fenced(`test -f '${mark}' && test -d '${join(login, "asks")}'`),
				"what is there is still seen",
			).toBe(true);
		});

		it("still takes a quest lock in that login's folder, and writes nothing beside the lock folder", () => {
			for (const told of [true, false]) {
				const lock = join(locks, told ? "told.lock" : "untold.lock");
				const how = told ? "told of another folder" : "told of no folder";
				expect(
					fenced(
						`touch '${lock}' && echo wrote >> '${join(locks, "journal")}'`,
						told,
					),
					`a fenced writer took no quest lock, ${how}`,
				).toBe(true);
				expect(
					existsSync(lock),
					`the lock landed where writers outside look, ${how}`,
				).toBe(true);
				expect(
					fenced(`touch '${join(dirname(locks), "planted")}'`, told),
					`something was added beside the lock folder, ${how}`,
				).toBe(false);
				expect(
					fenced(`touch '${mark}'`, told),
					`the desk's mark was touched, ${how}`,
				).toBe(false);
			}
		});

		it("lays a tmpfs of its own over the login's compile folder, outside the fenced runtime folder", () => {
			const node = join(compileRoot, "node");
			expect(
				fenced(
					`mkdir -p '${node}' && echo planted > '${node}/entry' && test -s '${node}/entry'`,
				),
				"the fenced command ran and wrote inside",
			).toBe(true);
			expect(
				existsSync(join(node, "entry")),
				"a fenced command wrote into the login's compile folder outside",
			).toBe(false);
		});
	},
);
