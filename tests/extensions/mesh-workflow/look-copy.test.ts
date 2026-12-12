/**
 * The whole file of a look, kept in its session's quest's record: said
 * where it already lies in a quest, copied where it lies outside one,
 * and left uncopied, with why, wherever a copy would carry what it
 * should not or be written where it should not.
 */
import { createHash } from "node:crypto";
import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	realpathSync,
	rmSync,
	statSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	carried,
	groupReads,
	type Keeping,
	type Kept,
	keptCopy,
	LOOKS_KEPT,
} from "../../../extensions/mesh-workflow/look-copy.ts";
import { LOOK_COPY_ATTACHMENT } from "../../../lib/core/internal/quest/record.ts";

const QUEST = "QEST-20261211-AB12CD";
const PLAN = "# The plan\n\nEvery line of it, to its end.\n";

let base = "";
let root = "";
let quest = "";
let work = "";

beforeEach(() => {
	base = realpathSync(mkdtempSync(join(tmpdir(), "look-copy-")));
	root = join(base, "quests");
	quest = join(root, QUEST);
	work = join(base, "work");
	mkdirSync(join(quest, "attachments"), { recursive: true });
	mkdirSync(work);
});

afterEach(() => {
	rmSync(base, { recursive: true, force: true });
});

/** A file in the session's work folder holding `content`. */
function made(name: string, content: string | Uint8Array = PLAN): string {
	const at = join(work, name);
	writeFileSync(at, content);
	return at;
}

/** How a session on the quest keeps a copy, with `over` set over it. */
function keeping(over: Partial<Keeping> = {}): Keeping {
	return {
		root,
		quest: QUEST,
		mayCopy: () => true,
		mayWrite: () => true,
		...over,
	};
}

/** The hash a copy of `content` says. */
function hashOf(content: string | Uint8Array): string {
	return createHash("sha256").update(content).digest("hex");
}

/** The name a copy of `content` first named `name` is kept under. */
function keptName(name: string, content: string = PLAN): string {
	return `${hashOf(content).slice(0, 12)}-${name}`;
}

/** Why `kept` is no copy, or nothing where it is one. */
function why(kept: Kept): string | undefined {
	return "none" in kept ? kept.none : undefined;
}

/** What lies in the quest's folder of kept looks, nothing where none is. */
function keptFiles(): string[] {
	const folder = join(quest, LOOKS_KEPT);
	if (!existsSync(folder)) return [];
	return readdirSync(folder).filter((name) => !name.startsWith("."));
}

describe("a look's file that lies within a quest's folder", () => {
	it("is said where it lies, with its hash, and copied nowhere", () => {
		const at = join(quest, "attachments", "plan.md");
		writeFileSync(at, PLAN);

		expect(keptCopy(at, keeping({ quest: undefined }))).toEqual({
			copy: { quest: QUEST, path: "attachments/plan.md", sha256: hashOf(PLAN) },
		});
		expect(keptFiles(), "copies made").toEqual([]);
	});

	it("is said where it lies though it is not text", () => {
		const image = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 13]);
		const at = join(quest, "attachments", "chart.png");
		writeFileSync(at, image);

		expect(keptCopy(at, keeping())).toEqual({
			copy: {
				quest: QUEST,
				path: "attachments/chart.png",
				sha256: hashOf(image),
			},
		});
	});

	it("is copied rather than said where it lies among machinery", () => {
		mkdirSync(join(quest, ".writing"));
		const at = join(quest, ".writing", "plan.md");
		writeFileSync(at, PLAN);

		expect(keptCopy(at, keeping())).toEqual({
			copy: {
				quest: QUEST,
				path: `${LOOKS_KEPT}/${keptName("plan.md")}`,
				sha256: hashOf(PLAN),
			},
		});
	});
});

describe("a look's file within a quest that only its owner may read", () => {
	/** A picture laid in the quest as a screenshot is: its owner's alone. */
	function ownersAlone(): string {
		const at = join(quest, "attachments", "page.md");
		writeFileSync(at, PLAN, { mode: 0o600 });
		chmodSync(at, 0o600);
		return at;
	}

	it("is copied whole where its quest's folder lets in a group that can't read it, and is left as it was", () => {
		// A node carries a record as the folder's group, so the file as
		// it lies would stay behind: the copy is what is carried.
		chmodSync(quest, 0o750);
		const at = ownersAlone();

		const kept = keptCopy(at, keeping());

		const path = `${LOOKS_KEPT}/${keptName("page.md")}`;
		expect(kept).toEqual({
			copy: { quest: QUEST, path, sha256: hashOf(PLAN) },
		});
		expect(statSync(at).mode & 0o777, "the file itself").toBe(0o600);
		expect(
			statSync(join(quest, path)).mode & 0o040,
			"the copy's group read",
		).toBe(0o040);
	});

	it("is said where it lies where its quest's folder lets no group in", () => {
		chmodSync(quest, 0o700);
		const at = ownersAlone();

		expect(keptCopy(at, keeping())).toEqual({
			copy: { quest: QUEST, path: "attachments/page.md", sha256: hashOf(PLAN) },
		});
		expect(statSync(at).mode & 0o777, "the file itself").toBe(0o600);
	});

	it("is said where it lies where the folder's group can read it", () => {
		chmodSync(quest, 0o750);
		const at = ownersAlone();
		chmodSync(at, 0o640);

		expect(keptCopy(at, keeping())).toEqual({
			copy: { quest: QUEST, path: "attachments/page.md", sha256: hashOf(PLAN) },
		});
	});

	it("is said with why where a fence hides it, and is left as it was", () => {
		chmodSync(quest, 0o750);
		const at = ownersAlone();

		const kept = keptCopy(at, keeping({ mayCopy: () => false }));

		expect(kept).toMatchObject({ shut: true });
		expect(statSync(at).mode & 0o777, "the file itself").toBe(0o600);
	});
});

describe("whether a quest's folder's group can read a file in it", () => {
	const folder = { gid: 7, mode: 0o2750 };

	it("can where the folder lets no group in, since none carries it so", () => {
		expect(
			groupReads({ gid: 7, mode: 0o600 }, { gid: 7, mode: 0o700 }),
			"an owner's file in an owner's folder",
		).toBe(true);
	});

	it("can by the group's read where the file is the folder's group's", () => {
		expect(
			groupReads({ gid: 7, mode: 0o640 }, folder),
			"with the group's read",
		).toBe(true);
		expect(
			groupReads({ gid: 7, mode: 0o604 }, folder),
			"with everyone's read alone",
		).toBe(false);
	});

	it("can by everyone's read where the file is another group's, as one moved in is", () => {
		expect(
			groupReads({ gid: 8, mode: 0o644 }, folder),
			"with everyone's read",
		).toBe(true);
		expect(
			groupReads({ gid: 8, mode: 0o640 }, folder),
			"with its own group's read alone",
		).toBe(false);
	});

	it("counts a folder its group can list and not enter as letting none in", () => {
		expect(
			groupReads({ gid: 7, mode: 0o600 }, { gid: 7, mode: 0o740 }),
			"a folder of mode 740",
		).toBe(true);
	});
});

describe("whether a file is carried with its quest as it lies", () => {
	it("is where it can't be looked at, so it is said where it lies as before", () => {
		expect(
			carried(join(quest, "gone.md"), join(root, "QEST-20261212-GONE00")),
			"a file and a folder that are not there",
		).toBe(true);
	});

	it("is not where the folder's group can't read it", () => {
		chmodSync(quest, 0o750);
		const at = join(quest, "attachments", "page.md");
		writeFileSync(at, PLAN, { mode: 0o600 });
		chmodSync(at, 0o600);

		expect(carried(at, quest), "an owner's file").toBe(false);
	});
});

describe("a look's file that lies outside every quest", () => {
	it("is copied whole into the session's quest, and said there", () => {
		const kept = keptCopy(made("plan.md"), keeping());

		const path = `${LOOKS_KEPT}/${keptName("plan.md")}`;
		expect(kept).toEqual({
			copy: { quest: QUEST, path, sha256: hashOf(PLAN) },
		});
		expect(readFileSync(join(quest, path), "utf8"), "the copy").toBe(PLAN);
	});

	it("is written once, however often it is pointed at", () => {
		const at = made("plan.md");
		const first = keptCopy(at, keeping());
		const place = join(quest, LOOKS_KEPT, keptName("plan.md"));
		const before = statSync(place).ino;

		expect(keptCopy(at, keeping()), "said again alike").toEqual(first);
		expect(statSync(place).ino, "the file that stood").toBe(before);
		expect(keptFiles(), "copies made").toEqual([keptName("plan.md")]);
	});

	it("is kept under one plain name, whatever its own", () => {
		const kept = keptCopy(made(".the plan;$(x).md"), keeping());

		expect(keptFiles()).toEqual([keptName(".the_plan___x_.md")]);
		expect(why(kept), "why it was not kept").toBe(undefined);
		expect(
			LOOK_COPY_ATTACHMENT.test("copy" in kept ? kept.copy.path : ""),
			"named as the record's audit knows a look's copy",
		).toBe(true);
	});

	it("is copied byte for byte where it is a picture", () => {
		const shot = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0, 0xff, 0xfe, 13]);

		const kept = keptCopy(made("first shot.PNG", shot), keeping());

		const path = `${LOOKS_KEPT}/${hashOf(shot).slice(0, 12)}-first_shot.PNG`;
		expect(kept).toEqual({
			copy: { quest: QUEST, path, sha256: hashOf(shot) },
		});
		expect(
			readFileSync(join(quest, path)).equals(Buffer.from(shot)),
			"the copy holds the picture's bytes",
		).toBe(true);
	});

	it("is copied byte for byte where its text opens with a mark", () => {
		const marked = Buffer.concat([
			Buffer.from([0xef, 0xbb, 0xbf]),
			Buffer.from(PLAN),
		]);

		const kept = keptCopy(made("marked.md", marked), keeping());

		const path = `${LOOKS_KEPT}/${hashOf(marked).slice(0, 12)}-marked.md`;
		expect(kept).toEqual({
			copy: { quest: QUEST, path, sha256: hashOf(marked) },
		});
		expect(
			readFileSync(join(quest, path)).equals(marked),
			"the copy holds the very bytes hashed",
		).toBe(true);
	});

	it("is copied as the file a link at its name leads to", () => {
		const at = made("plan.md");
		const link = join(work, "latest.md");
		symlinkSync(at, link);

		expect(why(keptCopy(link, keeping())), "why not").toBe(undefined);
		expect(keptFiles()).toEqual([keptName("latest.md")]);
	});
});

describe("a look's file that is not copied, and why", () => {
	it("has no quest, or a quest with no folder here, to keep it", () => {
		const at = made("plan.md");

		expect(why(keptCopy(at, keeping({ quest: undefined })))).toMatch(
			/on no quest/,
		);
		expect(
			why(keptCopy(at, keeping({ quest: "QEST-20261211-ZZZZZZ" }))),
		).toMatch(/no folder on this machine/);
		expect(existsSync(join(root, "QEST-20261211-ZZZZZZ")), "made").toBe(false);
	});

	it("is neither text nor a picture, is past its size, or reads as a secret", () => {
		const bytes = Uint8Array.from([0xff, 0xfe, 0x00, 0x01, 0x02, 0xff]);
		const token = `ghp_${"Ab3".repeat(12)}`;

		expect(
			why(keptCopy(made("blob.bin", bytes), keeping())),
			"not text",
		).toEqual(expect.any(String));
		expect(
			why(
				keptCopy(made("latin.txt", Uint8Array.from([0x63, 0xe9])), keeping()),
			),
			"words in no UTF-8",
		).toMatch(/neither text nor a picture/);
		expect(
			why(
				keptCopy(
					made("shot.png", new Uint8Array(5 * 1024 * 1024 + 1)),
					keeping(),
				),
			),
			"a picture past the size",
		).toMatch(/MiB/);
		expect(
			why(keptCopy(made("long.md", "a".repeat(1024 * 1024 + 1)), keeping())),
			"past the size",
		).toMatch(/MiB/);
		expect(
			why(keptCopy(made("env.md", `token: ${token}\n`), keeping())),
			"a secret",
		).toMatch(/secret/);
		expect(keptFiles(), "copies made").toEqual([]);
	});

	it("is hidden by a fence, at its name or where a link leads", () => {
		const at = made("plan.md");
		const link = join(work, "latest.md");
		symlinkSync(at, link);

		expect(
			why(keptCopy(at, keeping({ mayCopy: () => false }))),
			"hidden itself",
		).toMatch(/fence hides/);
		expect(
			why(keptCopy(link, keeping({ mayCopy: (path) => path !== at }))),
			"hidden where the link leads",
		).toMatch(/fence hides/);
		expect(keptFiles(), "copies made").toEqual([]);
	});

	it("would be written where its session may not write", () => {
		const asked: string[] = [];
		const mayWrite = (path: string) => {
			asked.push(path);
			return false;
		};

		expect(why(keptCopy(made("plan.md"), keeping({ mayWrite })))).toMatch(
			/may not write/,
		);
		expect(asked, "the place judged").toEqual([
			join(quest, LOOKS_KEPT, keptName("plan.md")),
		]);
		expect(keptFiles(), "copies made").toEqual([]);
	});

	it("would be written through a link at the folder of looks", () => {
		const elsewhere = join(base, "elsewhere");
		mkdirSync(elsewhere);
		symlinkSync(elsewhere, join(quest, LOOKS_KEPT));

		expect(why(keptCopy(made("plan.md"), keeping()))).toMatch(/link/);
		expect(readdirSync(elsewhere), "written through the link").toEqual([]);
	});

	it("would be written through a link at the attachments folder", () => {
		const elsewhere = join(base, "elsewhere");
		mkdirSync(elsewhere);
		rmSync(join(quest, "attachments"), { recursive: true });
		symlinkSync(elsewhere, join(quest, "attachments"));

		expect(why(keptCopy(made("plan.md"), keeping()))).toMatch(/link/);
		expect(readdirSync(elsewhere), "written through the link").toEqual([]);
	});

	it("would be written through a link at its own name", () => {
		const other = join(base, "other.md");
		writeFileSync(other, PLAN);
		mkdirSync(join(quest, LOOKS_KEPT));
		symlinkSync(other, join(quest, LOOKS_KEPT, keptName("plan.md")));

		expect(why(keptCopy(made("plan.md"), keeping()))).toMatch(/link/);
	});

	it("would replace a file of other bytes that holds its name", () => {
		mkdirSync(join(quest, LOOKS_KEPT));
		const place = join(quest, LOOKS_KEPT, keptName("plan.md"));
		writeFileSync(place, "another look's words\n");

		expect(why(keptCopy(made("plan.md"), keeping()))).toMatch(/another file/);
		expect(readFileSync(place, "utf8"), "what stood").toBe(
			"another look's words\n",
		);
	});

	// A file whose size reads as nothing can still read as words (one
	// the kernel writes as it is read): a copy of no bytes is not it.
	it("reads as holding nothing, so its copy would be an empty file", () => {
		const at = made("empty.md", "");

		expect(why(keptCopy(at, keeping()))).toMatch(/nothing of it was read/);
		expect(keptFiles(), "copies written").toEqual([]);
	});

	it("is no plain file that can be read", () => {
		expect(why(keptCopy(join(work, "never-made"), keeping()))).toMatch(
			/no plain file/,
		);
		expect(why(keptCopy(work, keeping())), "a folder").toMatch(/no plain file/);
	});
});

describe("a look's file, judged and opened as one path", () => {
	it("is the path its session's tools fold, not where a link then `..` leads", () => {
		const elsewhere = join(base, "else");
		mkdirSync(join(elsewhere, "sub"), { recursive: true });
		writeFileSync(join(elsewhere, "plan.md"), PLAN);
		symlinkSync(join(elsewhere, "sub"), join(work, "l"));
		// Built as text: the kernel would climb from where the link leads.
		const target = `${work}/l/../plan.md`;

		const kept = keptCopy(
			target,
			keeping({ mayCopy: (path) => path !== join(elsewhere, "plan.md") }),
		);

		expect(why(kept), "why it is not copied").toMatch(/no plain file/);
		expect(keptFiles(), "copies made").toEqual([]);
	});

	it("is copied, not said where it lies, where it is a stray in a quest", () => {
		mkdirSync(join(quest, "notes"));
		const at = join(quest, "notes", "long.md");
		writeFileSync(at, PLAN);

		expect(keptCopy(at, keeping())).toEqual({
			copy: {
				quest: QUEST,
				path: `${LOOKS_KEPT}/${keptName("long.md")}`,
				sha256: hashOf(PLAN),
			},
		});
	});

	it("is written nowhere where its quest's id is not one a look can say", () => {
		const folder = join(root, "not-a-quest");
		mkdirSync(join(folder, "attachments"), { recursive: true });

		const kept = keptCopy(made("plan.md"), keeping({ quest: "not-a-quest" }));

		expect(why(kept), "why it is not copied").toMatch(/id is not one/);
		expect(
			existsSync(join(folder, LOOKS_KEPT)),
			"a folder of looks was made",
		).toBe(false);
	});
});
