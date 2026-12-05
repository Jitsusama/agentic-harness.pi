import {
	mkdirSync,
	mkdtempSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	SENT_VARIABLE,
	sentIn,
	sentTo,
} from "../../../../lib/internal/priority/sent-to.ts";

describe("the machine a job's sender said its run was handed to", () => {
	it("is the one name its file holds", () => {
		expect(SENT_VARIABLE).toBe("PI_QUEUE_SENT");
		expect(sentTo("osprey\n")).toBe("osprey");
		expect(sentTo("  v2s-kestrel-17.wren_2 \n")).toBe("v2s-kestrel-17.wren_2");
		expect(sentTo("a".repeat(253)), "a host's name at its longest").toBe(
			"a".repeat(253),
		);
	});

	it("is none where the file holds nothing, or anything but one name", () => {
		for (const said of [
			"",
			"\n",
			"osprey and tern\n",
			"osprey\ntern\n",
			"osprey\nosprey\n",
			"-osprey\n",
			".osprey\n",
			"_osprey\n",
			"osprey/../tern\n",
			"osprey:22\n",
			"worker@osprey\n",
			'osprey"\n',
			"osprey\\\n",
			"osprey\u0000\n",
			"osprey\ttern\n",
			"ospr\u00e9y\n",
			"$(hostname)\n",
			'{"sent":"osprey"}\n',
			`${"a".repeat(254)}\n`,
		]) {
			expect(sentTo(said), JSON.stringify(said)).toBeNull();
		}
	});
});

describe("the file a job's sender says a machine in", () => {
	let dir: string;
	beforeEach(() => {
		dir = mkdtempSync(join(tmpdir(), "sent-in-"));
	});
	afterEach(() => {
		rmSync(dir, { recursive: true, force: true });
	});

	it("is read where it is a plain file holding one name", () => {
		writeFileSync(join(dir, "j1.sent"), "osprey\n");
		expect(sentIn(join(dir, "j1.sent"))).toBe("osprey");
		expect(sentIn(join(dir, "none.sent")), "no file, nothing said").toBeNull();
	});

	it("is read as nothing said where the work left anything else there", () => {
		writeFileSync(join(dir, "elsewhere"), "osprey\n");
		symlinkSync(join(dir, "elsewhere"), join(dir, "linked.sent"));
		mkdirSync(join(dir, "folder.sent"));
		writeFileSync(join(dir, "long.sent"), `osprey\n${" ".repeat(4096)}`);
		for (const left of ["linked", "folder", "long"]) {
			expect(sentIn(join(dir, `${left}.sent`)), left).toBeNull();
		}
	});
});
