import { mkdirSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { makeFoldersFirst } from "../../../../lib/internal/sandbox/sandbox.ts";

let scratch: string | null = null;

afterEach(() => {
	if (scratch) rmSync(scratch, { recursive: true, force: true });
	scratch = null;
});

function home(): string {
	scratch = mkdtempSync(join(tmpdir(), "folders-made-first-"));
	return scratch;
}

/** Where the scripts a machine runs by a road's name lie, in a home folder. */
const ROADS = ".local/state/rooms";

describe("the folders made before a fence is laid", () => {
	it("makes the road scripts' folder where the home's .local stands, so no command inside makes it", () => {
		const at = home();
		mkdirSync(join(at, ".local"));

		makeFoldersFirst(at);

		const made = statSync(join(at, ROADS), { throwIfNoEntry: false });
		expect(made?.isDirectory(), "a folder").toBe(true);
		expect((made?.mode ?? 0) & 0o777, "the person's alone").toBe(0o700);
	});

	// Made where no shell has run yet, a machine with no desktop among
	// them: an empty folder is the cost of a command inside making none.
	it("makes the desktop shell's state folder too, the person's alone", () => {
		const at = home();
		mkdirSync(join(at, ".local"));

		makeFoldersFirst(at);

		const made = statSync(join(at, ".local/state/quickshell"), {
			throwIfNoEntry: false,
		});
		expect(made?.isDirectory(), "a folder").toBe(true);
		expect((made?.mode ?? 0) & 0o777, "the person's alone").toBe(0o700);
	});

	// Made where no portal has run yet: a link a command laid at the
	// folder's name would be followed by every write the portal makes.
	it("makes the person's portal's state folder too, the person's alone", () => {
		const at = home();
		mkdirSync(join(at, ".local"));

		makeFoldersFirst(at);

		const made = statSync(join(at, ".local/state/portal"), {
			throwIfNoEntry: false,
		});
		expect(made?.isDirectory(), "a folder").toBe(true);
		expect((made?.mode ?? 0) & 0o777, "the person's alone").toBe(0o700);
	});

	// The portal makes these at his first line, outside every fence: a
	// command begun before that would read what he types from then on.
	it.each(["history", "searches"])(
		"makes the folder of the portal's %s too, so a fence begun before his first line empties it",
		(typed) => {
			const at = home();
			mkdirSync(join(at, ".local"));

			makeFoldersFirst(at);

			const made = statSync(join(at, ".local/state/portal", typed), {
				throwIfNoEntry: false,
			});
			expect(made?.isDirectory(), "a folder").toBe(true);
			expect((made?.mode ?? 0) & 0o777, "the person's alone").toBe(0o700);
		},
	);

	// The shell runs the compiled code it finds in its cache, so the
	// folder is there before a command inside could make it and fill it.
	it("makes the desktop shell's cache folder where the home's .cache stands, the person's alone", () => {
		const at = home();
		mkdirSync(join(at, ".cache"));

		makeFoldersFirst(at);

		const made = statSync(join(at, ".cache/quickshell"), {
			throwIfNoEntry: false,
		});
		expect(made?.isDirectory(), "a folder").toBe(true);
		expect((made?.mode ?? 0) & 0o777, "the person's alone").toBe(0o700);
		expect(
			statSync(join(at, ".local"), { throwIfNoEntry: false }),
			"a .local made beside it",
		).toBe(undefined);
	});

	it("leaves one a keeper laid as it stands", () => {
		const at = home();
		mkdirSync(join(at, ROADS), { recursive: true, mode: 0o755 });

		makeFoldersFirst(at);

		expect(statSync(join(at, ROADS)).mode & 0o777).toBe(0o755);
	});

	it("makes none in a home with no .local, where nothing could be laid", () => {
		const at = home();

		makeFoldersFirst(at);

		expect(statSync(join(at, ".local"), { throwIfNoEntry: false })).toBe(
			undefined,
		);
	});
});
