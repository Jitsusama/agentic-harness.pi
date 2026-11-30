/**
 * What a machine grants the strict profile is bound into the fence's own
 * root, after its `/dev` and emptied runtime folder, which would hide it.
 */

import { describe, expect, it } from "vitest";
import { fenceArgs, grantArgs } from "../../../../lib/internal/fence/fence.ts";
import type { Disk } from "../../../../lib/internal/fence/fence-disk.ts";
import { grantsTheFenceHides } from "../../../../lib/internal/fence/fence-grants.ts";

/** The devices on this made-up disk; every other path is a folder. */
const DEVICES = new Set([
	"/dev/kvm",
	"/dev/dri/card0",
	"/dev/dri/renderD128",
	"/dev/dri2",
	"/dev/pts/0",
	"/dev/ptmx",
	"/dev/shm/x",
]);

/** A link on this made-up disk, which leads anywhere. */
const LINK = "/dev/disk-link";

const disk: Disk = {
	kind: (path) => {
		if (path.split("/").includes(".git")) return undefined;
		if (path === LINK) return "link";
		return DEVICES.has(path) ? "file" : "folder";
	},
	entries: () => [],
};

const grants = {
	read: ["/run/worker-signing", "/run/user/1001/delta"],
	write: ["/world", "/dev/kvm"],
};

const place = { home: "/home/worker", runtimeDir: "/run/user/1001" };

/** Where `args` holds the run of words `run`, or -1. */
function at(args: readonly string[], run: readonly string[]): number {
	return args.findIndex((_, start) =>
		run.every((word, offset) => args[start + offset] === word),
	);
}

describe("a machine's grants inside the fence", () => {
	it("binds a granted /dev/kvm as a device, after the fence's /dev", () => {
		const args = fenceArgs({ ...place, grants }, disk);
		const kvm = at(args, ["--dev-bind", "/dev/kvm", "/dev/kvm"]);
		expect(kvm, "kvm is bound as a device").toBeGreaterThan(-1);
		expect(kvm, "after the fence's own /dev").toBeGreaterThan(
			at(args, ["--dev", "/dev"]),
		);
	});

	it("binds reads read-only and writes writable, after the runtime folder is emptied", () => {
		const args = fenceArgs({ ...place, grants }, disk);
		const emptied = at(args, ["--tmpfs", "/run/user/1001"]);
		const delta = at(args, [
			"--ro-bind",
			"/run/user/1001/delta",
			"/run/user/1001/delta",
		]);
		expect(delta, "the token's folder is bound read-only").toBeGreaterThan(
			emptied,
		);
		expect(
			at(args, ["--ro-bind", "/run/worker-signing", "/run/worker-signing"]),
			"the signing folder is bound read-only",
		).toBeGreaterThan(-1);
		expect(
			at(args, ["--bind", "/world", "/world"]),
			"the World disk is bound writable",
		).toBeGreaterThan(-1);
	});

	it("binds every grant before the home and what it hides there", () => {
		const args = fenceArgs({ ...place, grants }, disk);
		const home = at(args, ["--ro-bind", place.home, place.home]);
		expect(home, "the home is laid").toBeGreaterThan(-1);
		const binds = [
			["--ro-bind", "/run/worker-signing", "/run/worker-signing"],
			["--ro-bind", "/run/user/1001/delta", "/run/user/1001/delta"],
			["--bind", "/world", "/world"],
			["--dev-bind", "/dev/kvm", "/dev/kvm"],
		];
		for (const bind of binds) {
			const where = at(args, bind);
			expect(where, `${bind[1]} is bound`).toBeGreaterThan(-1);
			expect(where, `${bind[1]} before the home`).toBeLessThan(home);
		}
		// Every grant is bound before the home, so before anything the fence
		// then hides in it; this shows there is such a thing to come after.
		const laterInHome = args.findIndex(
			(arg, index) => index > home && arg.startsWith(`${place.home}/`),
		);
		expect(laterInHome, "something is hidden in the home").toBeGreaterThan(
			home,
		);
	});

	it("binds every read before every write, so no read hides a write within it", () => {
		const args = grantArgs({ read: ["/srv/a"], write: ["/srv/a/b"] }, disk);
		expect(args, "the read, then the write within it").toEqual([
			"--ro-bind",
			"/srv/a",
			"/srv/a",
			"--bind",
			"/srv/a/b",
			"/srv/a/b",
		]);
	});

	it("leaves out a granted path this machine lacks", () => {
		const noKvm: Disk = {
			...disk,
			kind: (path) => (path === "/dev/kvm" ? undefined : disk.kind(path)),
		};
		const args = fenceArgs({ ...place, grants }, noKvm);
		expect(args, "no kvm to bind").not.toContain("/dev/kvm");
		expect(
			at(args, ["--bind", "/world", "/world"]),
			"the rest still bound",
		).toBeGreaterThan(-1);
	});

	it("takes back what lies below /dev, never /dev itself", () => {
		const hidden = grantsTheFenceHides(
			{ read: ["/dev"], write: ["/dev", "/dev/kvm", "/devices"] },
			place.runtimeDir,
		);
		expect(hidden, "below /dev alone").toEqual({
			read: [],
			write: ["/dev/kvm"],
		});
	});

	it("lays a granted device, never a folder or link under /dev nor what the fence lays there of its own", () => {
		const refused = [
			"/dev/bus/usb",
			"/dev/dri",
			"/dev/dri/card0",
			"/dev/dri/renderD128",
			"/dev/pts",
			"/dev/pts/0",
			"/dev/ptmx",
			"/dev/shm/x",
			LINK,
		];
		const args = grantArgs(
			{ read: refused, write: [...refused, "/dev/kvm", "/dev/dri2"] },
			disk,
		);
		expect(args, "the two devices alone").toEqual([
			"--dev-bind",
			"/dev/kvm",
			"/dev/kvm",
			"--dev-bind",
			"/dev/dri2",
			"/dev/dri2",
		]);
	});

	it("binds the grants where there is no runtime folder to empty", () => {
		const args = fenceArgs(
			{ home: place.home, runtimeDir: undefined, grants },
			disk,
		);
		expect(
			at(args, ["--dev-bind", "/dev/kvm", "/dev/kvm"]),
			"kvm is bound",
		).toBeGreaterThan(at(args, ["--dev", "/dev"]));
		expect(
			at(args, ["--bind", "/world", "/world"]),
			"the World disk is bound",
		).toBeGreaterThan(-1);
		expect(
			at(args, ["--ro-bind", "/run/worker-signing", "/run/worker-signing"]),
			"the signing folder is bound",
		).toBeGreaterThan(-1);
	});

	it("binds nothing more where the machine grants nothing", () => {
		const args = fenceArgs(place, disk);
		for (const path of [...grants.read, ...grants.write]) {
			expect(args, `${path} is not bound`).not.toContain(path);
		}
	});
});
