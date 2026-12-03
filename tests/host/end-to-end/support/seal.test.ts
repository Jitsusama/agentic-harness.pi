import { lstatSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { MAX_SOCKET_PATH_BYTES } from "../../../../host/service/address.ts";
import { TRANSPILED_ROOT } from "../../../setup/temp-root.ts";
import {
	hostSocket,
	longestChildSocket,
	type Seal,
	seal,
	sealParent,
} from "./seal.ts";

const REALM = "sealed-abcdef";

/** A folder whose longest child socket comes to exactly `bytes`. */
function folderGiving(bytes: number): string {
	const base = longestChildSocket("/", REALM).length;
	return `/${"x".repeat(bytes - base - 1)}`;
}

/** A folder whose host socket comes to exactly `bytes`. */
function folderGivingHost(bytes: number): string {
	const base = hostSocket("/", REALM).length;
	return `/${"x".repeat(bytes - base - 1)}`;
}

describe("where a seal goes", () => {
	it("names a child's socket under the slot folder its host keeps", () => {
		expect(longestChildSocket("/tmp", REALM)).toBe(
			"/tmp/e-XXXXXXl/r/pi-host/sealed-abcdef-background.d/00000000-0000-4000-8000-000000000000.sock",
		);
	});

	it("stays under the run's temp folder when its longest child socket fits", () => {
		const near = folderGiving(MAX_SOCKET_PATH_BYTES);
		expect(
			Buffer.byteLength(longestChildSocket(near, REALM)),
			"the socket at the limit",
		).toBe(MAX_SOCKET_PATH_BYTES);
		expect(sealParent(REALM, near, "/tmp/vs-abcdef")).toBe(near);
	});

	it("goes under the run's short folder when a child's socket would pass the limit", () => {
		const near = folderGiving(MAX_SOCKET_PATH_BYTES + 1);
		expect(sealParent(REALM, near, "/tmp/vs-abcdef")).toBe("/tmp/vs-abcdef");
	});

	it("names the host's own socket beside its children's slot folder", () => {
		expect(hostSocket("/tmp", REALM)).toBe(
			"/tmp/e-XXXXXXl/r/pi-host/sealed-abcdef-background.sock",
		);
	});

	// 27 November (#2334's F25): a sandbox with no writable /tmp has no
	// short folder, and refusing there failed every case in beforeEach.
	it("stays under the run's temp folder when no short folder fits its children but the host's own socket fits", () => {
		const near = folderGivingHost(MAX_SOCKET_PATH_BYTES);
		expect(
			Buffer.byteLength(longestChildSocket(near, REALM)),
			"a child's socket past the limit",
		).toBeGreaterThan(MAX_SOCKET_PATH_BYTES);
		expect(sealParent(REALM, near, undefined), "no short folder").toBe(near);
		expect(sealParent(REALM, near, near), "the short one too long").toBe(near);
	});

	it("finds no folder when not even the host's own socket fits", () => {
		const near = folderGivingHost(MAX_SOCKET_PATH_BYTES + 1);
		expect(sealParent(REALM, near, undefined), "no short folder").toBe(
			undefined,
		);
		expect(sealParent(REALM, near, near), "the short one too long").toBe(
			undefined,
		);
	});
});

describe("what a seal's hosts transpile", () => {
	const made: Seal[] = [];
	const shared = process.env[TRANSPILED_ROOT];
	afterEach(async () => {
		if (shared === undefined) delete process.env[TRANSPILED_ROOT];
		else process.env[TRANSPILED_ROOT] = shared;
		for (const one of made.splice(0)) await one.dispose();
	});

	/** Where jiti keeps what a host in `sealed` transpiles. */
	const cacheOf = (sealed: Seal) => join(sealed.env.TMPDIR ?? "", "jiti");

	/** Whether anything, a link to a folder gone included, stands at `path`. */
	const standsAt = (path: string) =>
		lstatSync(path, { throwIfNoEntry: false }) !== undefined;

	it("is the run's, shared by its seals", async () => {
		expect(shared, "the run's setup names it").toBeTypeOf("string");
		expect(
			realpathSync(shared ?? "").startsWith(`${realpathSync(tmpdir())}/`),
			"in the run's own TMPDIR",
		).toBe(true);
		const one = await seal();
		made.push(one);
		expect(
			lstatSync(cacheOf(one)).isSymbolicLink(),
			"a seal's cache is a link to the shared one",
		).toBe(true);
		expect(realpathSync(cacheOf(one))).toBe(realpathSync(shared ?? ""));
	});

	it("is a seal's own where it asks for its own", async () => {
		const one = await seal({ transpiled: "own" });
		made.push(one);
		expect(standsAt(cacheOf(one)), "jiti makes it, cold").toBe(false);
	});

	// #2570's B: run by hand, tmpdir() is the person's, whose cache it'd reach.
	it("is a seal's own outside a run, never the person's", async () => {
		delete process.env[TRANSPILED_ROOT];
		const one = await seal();
		made.push(one);
		expect(
			standsAt(cacheOf(one)),
			"nothing stands at its cache before jiti makes it",
		).toBe(false);
	});
});
