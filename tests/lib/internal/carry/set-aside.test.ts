/**
 * What a person is asked to do by hand about a carry's done file that
 * couldn't be set aside (lib/internal/carry/set-aside.ts): to rename
 * it only where the disk wouldn't name it a second time and it still
 * reads as that carry's, with the name it would take free or a plain
 * file's, and to look, no more, anywhere else; and which carries a
 * setting aside says it moved. The setting aside itself is held in
 * went-failed.test.ts and went-word-moved.test.ts.
 */

import {
	chmodSync,
	existsSync,
	linkSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	byHand,
	dropFailedCarries,
	dropWrongCarries,
	leftUnsaid,
	letInHere,
} from "../../../../lib/internal/carry/set-aside.ts";
import {
	asideIn,
	asked,
	done,
	failed,
	LEFT,
	openedIn,
	SESSION,
	saidHome,
} from "./support/failed-carry.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

/** What a naming that the disk refuses throws. */
const refused = () =>
	Object.assign(new Error("EPERM: operation not permitted, link"), {
		code: "EPERM",
	});

describe("what a person is asked to do about a done file left standing", () => {
	// Removed, or moved out of its handover, it is no longer what a
	// later word of that carry is weighed against.
	it("is to rename it to the name it was meant for and never remove it, where a later word is weighed against it there", () => {
		expect(
			byHand({
				file: "/h/s.done.json",
				why: "EPERM",
				to: "/h/s.carry-dropped.json",
				weighed: true,
			}),
		).toBe(
			"rename it by hand to /h/s.carry-dropped.json, and don't remove it, since a later word of that carry is weighed against it there",
		);
	});

	// Nothing reads the name a carry whose word was wrong is given, so
	// no word is weighed against it there, and it is not said to be.
	it("is to rename it to the name it was meant for, saying nothing reads that, where nothing does", () => {
		expect(
			byHand({
				file: "/h/s.done.json",
				why: "EPERM",
				to: "/h/s.carry-opened.json",
			}),
		).toBe("rename it by hand to /h/s.carry-opened.json, a name nothing reads");
	});

	// It may be another carry's, or lie beyond a link.
	it("is only to look at it, where no name is given to move it to", () => {
		expect(byHand({ file: "/h/s.done.json", why: "EPERM" })).toBe(
			"look at what stands there by hand",
		);
	});
});

describe("a done file the disk wouldn't name a second time", () => {
	it("is left standing with the name to rename it to, as one a later word is weighed against", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		failed(workspaces, LEFT);

		const stood = dropFailedCarries(asked(workspaces), () => {
			throw refused();
		});

		expect(stood).toEqual([
			{
				file,
				why: "EPERM: operation not permitted, link",
				to: asideIn(workspaces),
				weighed: true,
			},
		]);
		expect(readdirSync(dirname(file)), "nothing was named").toEqual([
			`${SESSION}.carry-failed.json`,
			`${SESSION}.done.json`,
		]);
	});

	// A handover the start can't write names no file twice. Root writes
	// any folder, whatever its mode.
	it.skipIf(process.getuid?.() === 0)(
		"is left standing with the name nothing reads, where its word was wrong",
		() => {
			const workspaces = folder(made, "workspaces");
			const file = done(workspaces, LEFT);
			failed(workspaces, LEFT);
			saidHome(workspaces, LEFT + 90_000, { arriving: true });
			chmodSync(dirname(file), 0o500);

			try {
				expect(dropWrongCarries(asked(workspaces)).stood).toEqual([
					{
						file,
						why: expect.stringContaining("EACCES"),
						to: openedIn(workspaces),
					},
				]);
			} finally {
				// So the folder can be taken out whatever failed above.
				chmodSync(dirname(file), 0o700);
			}
		},
	);

	// The same on any account, root's too, which writes every folder:
	// said to be weighed against there, he would keep a file nothing
	// reads for a word that never comes.
	it("is left standing with the name nothing reads and not as one weighed against, where its word was wrong and the naming is refused", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		failed(workspaces, LEFT);
		saidHome(workspaces, LEFT + 90_000, { arriving: true });

		const { stood, moved } = dropWrongCarries(asked(workspaces), () => {
			throw refused();
		});

		expect(stood).toEqual([
			{
				file,
				why: "EPERM: operation not permitted, link",
				to: openedIn(workspaces),
			},
		]);
		expect(moved, "nothing was moved").toEqual([]);
	});

	// His rename onto a folder, or a link to one, puts the file inside
	// it: out of both its names, in a folder a fenced command chose.
	it.each([
		["a folder", (to: string) => mkdirSync(to)],
		["a link", (to: string) => symlinkSync(dirname(to), to)],
	])(
		"is left with no name to rename it to, where %s stands under the name it would take",
		(_what, put) => {
			const workspaces = folder(made, "workspaces");
			const file = done(workspaces, LEFT);
			failed(workspaces, LEFT);
			put(asideIn(workspaces));

			const stood = dropFailedCarries(asked(workspaces), () => {
				throw refused();
			});

			expect(stood).toEqual([
				{ file, why: "EPERM: operation not permitted, link" },
			]);
		},
	);

	// As the move itself does: a carry set aside before under that name
	// makes way for this one.
	it("is left with the name to rename it to, where a plain file stands under it", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		failed(workspaces, LEFT);
		writeFileSync(asideIn(workspaces), "{}");

		const stood = dropFailedCarries(asked(workspaces), () => {
			throw refused();
		});

		expect(stood).toEqual([
			{
				file,
				why: "EPERM: operation not permitted, link",
				to: asideIn(workspaces),
				weighed: true,
			},
		]);
	});

	// What stands there by then isn't known to be the carry's: a rename
	// by hand would set aside whatever took its name.
	it("is left with no name to rename it to, where another file has its name by the time the naming failed", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		failed(workspaces, LEFT);

		const stood = dropFailedCarries(asked(workspaces), () => {
			done(workspaces, LEFT + 60_000);
			throw refused();
		});

		expect(stood).toEqual([
			{ file, why: "EPERM: operation not permitted, link" },
		]);
	});

	// A handover that is a link is one a fenced command may have made
	// to reach another quest's: a rename by hand through it would move
	// a file in a folder the line never named.
	it("is left with no name to rename it to, where its handover is a link by the time the naming failed", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		failed(workspaces, LEFT);
		const handover = dirname(file);

		const stood = dropFailedCarries(asked(workspaces), () => {
			renameSync(handover, `${handover}.real`);
			symlinkSync(`${handover}.real`, handover);
			throw refused();
		});

		expect(stood).toEqual([
			{ file, why: "EPERM: operation not permitted, link" },
		]);
		expect(byHand(stood[0] ?? { file, why: "" })).toBe(
			"look at what stands there by hand",
		);
	});
});

// The start made a name of its own for the file, in a folder a fenced
// command writes. Once the done file's own name is taken away, a link
// put over that name ends the move with the file under its second
// name alone: it stood nowhere it was looked for, and nothing was said.
describe("a done file whose own name went before its move ended", () => {
	/** Puts a link over the name a start gave the done file `file`. */
	function swapped(file: string): void {
		const handover = dirname(file);
		const own = readdirSync(handover).find((name) =>
			/\.carry-dropped\.json\.[0-9a-f-]{36}$/u.test(name),
		);
		if (own === undefined) throw new Error("the start has no name of its own");
		rmSync(join(handover, own));
		symlinkSync(file, join(handover, own));
	}

	it("is said to lie under its second name alone, its word gone, where its word went as its own name did", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		const word = failed(workspaces, LEFT);

		const settled = letInHere(asked(workspaces), linkSync, (taken) => {
			// The moment its own name goes: its node takes the word back,
			// and a link is put over the start's name for the file.
			rmSync(taken);
			rmSync(word);
			swapped(file);
		});

		const stood = "stood" in settled ? settled.stood : undefined;
		expect(stood).toEqual([
			{
				file: asideIn(workspaces),
				why: "the name this call gave the file to move it by no longer names it, so nothing more was named from it",
				unsaid: true,
			},
		]);
		// No carry pushes it under that name, and it is set aside: what
		// the line owes him is that the word went.
		expect(leftUnsaid(stood?.[0] ?? { file, why: "" })).toBe(
			`its node took back the word that its carry failed as the done file was set aside, and the file's own name couldn't be given back, so it lies at ${asideIn(workspaces)} alone, where nothing reads it as a carry: the session may run elsewhere, which \`mycelium sessions\` says. What moving it said: the name this call gave the file to move it by no longer names it, so nothing more was named from it`,
		);
		expect(existsSync(file), "under its own name").toBe(false);
		expect(
			JSON.parse(readFileSync(asideIn(workspaces), "utf8")).session,
			"under its second name",
		).toBe(SESSION);
		expect(
			readdirSync(dirname(file)),
			"no name of the start's own is left",
		).toEqual([`${SESSION}.carry-dropped.json`]);
	});

	// It lies where it was to go, its word beside it: told that it
	// couldn't be set aside, he read the opposite of what is on disk.
	it("is none left standing, and counts as moved, where only the start's own name was swapped and its word stands", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		failed(workspaces, LEFT);

		const settled = letInHere(asked(workspaces), linkSync, (taken) => {
			rmSync(taken);
			swapped(file);
		});

		expect(settled).toEqual({ stood: [] });
		expect(existsSync(file), "under its own name").toBe(false);
		expect(
			JSON.parse(readFileSync(asideIn(workspaces), "utf8")).session,
			"under its second name",
		).toBe(SESSION);
	});

	// The same for a carry whose word was wrong, which is then settled.
	it("counts a carry whose word was wrong as moved, where only the start's own name was swapped", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		failed(workspaces, LEFT);
		saidHome(workspaces, LEFT + 90_000, { arriving: true });
		const own = () =>
			readdirSync(dirname(file)).find((name) =>
				/\.carry-opened\.json\.[0-9a-f-]{36}$/u.test(name),
			) ?? "";

		const { stood, moved } = dropWrongCarries(
			asked(workspaces),
			linkSync,
			(taken) => {
				rmSync(taken);
				const name = join(dirname(file), own());
				rmSync(name);
				symlinkSync(file, name);
			},
		);

		expect(stood).toEqual([]);
		expect(moved.map((carry) => carry.file)).toEqual([file]);
		expect(existsSync(openedIn(workspaces)), "under its second name").toBe(
			true,
		);
	});

	// Said to lie under its second name, he looked for a file that
	// isn't there.
	it("is none left standing where both its names went as the start's own was swapped", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		const word = failed(workspaces, LEFT);

		const settled = letInHere(asked(workspaces), linkSync, (taken) => {
			rmSync(taken);
			rmSync(word);
			rmSync(asideIn(workspaces));
			swapped(file);
		});

		expect(settled).toEqual({ stood: [] });
		expect(readdirSync(dirname(file)), "nothing of it is left").toEqual([]);
	});

	// Gone under every name, as where another start set it aside and a
	// third removed it, it stands nowhere to say.
	it("is none left standing where it is gone, whatever the move said", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		failed(workspaces, LEFT);

		const stood = dropFailedCarries(asked(workspaces), () => {
			rmSync(file);
			throw refused();
		});

		expect(stood).toEqual([]);
	});
});

// "Set aside for good" is said on what this answers: a carry that no
// longer read as wrong by the time it was looked at is moved by
// nothing, and its done file is the quest's next carry's to push.
describe("the carries a start the person's variable opened says it set aside", () => {
	it("are those whose word was wrong, each moved to the name nothing reads", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		failed(workspaces, LEFT);
		saidHome(workspaces, LEFT + 90_000, { arriving: true });

		const { stood, moved } = dropWrongCarries(asked(workspaces));

		expect(stood).toEqual([]);
		expect(moved.map((carry) => carry.file)).toEqual([file]);
		expect(existsSync(file), "under its own name").toBe(false);
	});

	it("are none where no carry's word was wrong", () => {
		const workspaces = folder(made, "workspaces");
		const file = done(workspaces, LEFT);
		failed(workspaces, LEFT);

		expect(dropWrongCarries(asked(workspaces))).toEqual({
			stood: [],
			moved: [],
		});
		expect(existsSync(file), "its done file stands").toBe(true);
	});
});
