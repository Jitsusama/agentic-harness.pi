import { describe, expect, it } from "vitest";
import {
	DUE_WITHIN_MS,
	dueBy,
	dueToStartOf,
} from "../../../../lib/internal/priority/due-to-start.ts";
import {
	JOINS_FOR_MS,
	PASS_AFTER_MS,
	QUICK_OUTRUN_MS,
	VM_SETTLE_MS,
} from "../../../../lib/internal/priority/queue.ts";
import { job, NOW } from "./queue-line.ts";

/** A build asked at {@link NOW}. */
const asked = job("j", { since: new Date(NOW).toISOString() });

/** Epoch seconds an hour past {@link NOW}, as `date +%s` would say them. */
const IN_AN_HOUR_S = NOW / 1000 + 3600;

describe("when a queued job is due to start", () => {
	const home = "/home/j";
	const where = { cwd: `${home}/src/core.nix`, home };

	it("reads epoch seconds or minutes from now, set for the heavy step", () => {
		expect(
			dueToStartOf(`PI_DUE_TO_START=${IN_AN_HOUR_S} cargo build`, asked, where),
		).toBe(IN_AN_HOUR_S * 1000);
		expect(dueToStartOf("PI_DUE_TO_START=+15 cargo build", asked, where)).toBe(
			NOW + 15 * 60_000,
		);
		expect(
			dueToStartOf("env PI_DUE_TO_START=+2 cargo test", asked, where),
		).toBe(NOW + 2 * 60_000);
	});

	it("reads it exported earlier in the command, or from the shell", () => {
		expect(
			dueToStartOf(
				"export PI_DUE_TO_START=+30; cd x && cargo build",
				asked,
				where,
			),
		).toBe(NOW + 30 * 60_000);
		expect(dueToStartOf("cargo build", asked, where, "+5")).toBe(
			NOW + 5 * 60_000,
		);
		expect(
			dueToStartOf("PI_DUE_TO_START=+1 cargo build", asked, where, "+5"),
		).toBe(NOW + 60_000);
		// A plain assignment reaches the command only once exported.
		expect(
			dueToStartOf("PI_DUE_TO_START=+1; cargo build", asked, where, "+5"),
		).toBe(NOW + 60_000);
		expect(dueToStartOf("PI_DUE_TO_START=+1; cargo build", asked, where)).toBe(
			NOW + PASS_AFTER_MS,
		);
		expect(
			dueToStartOf("unset PI_DUE_TO_START; cargo build", asked, where, "+5"),
		).toBe(NOW + PASS_AFTER_MS);
		// Exported in a list sent to the background, it reaches that list.
		expect(
			dueToStartOf("export PI_DUE_TO_START=+30 & cargo build", asked, where),
		).toBe(NOW + PASS_AFTER_MS);
		expect(
			dueToStartOf("export PI_DUE_TO_START=+30 && cargo build &", asked, where),
		).toBe(NOW + 30 * 60_000);
		expect(
			dueToStartOf(
				"{ export PI_DUE_TO_START=+30; } & cargo build",
				asked,
				where,
			),
		).toBe(NOW + PASS_AFTER_MS);
	});

	// F86 on #2506: the harness reads the time from the words, so sudo's
	// reset of its command's environment takes nothing from it.
	it("reads it past sudo, set before it or exported, or from the shell", () => {
		expect(
			dueToStartOf(
				"PI_DUE_TO_START=+15 sudo nixos-rebuild switch",
				asked,
				where,
			),
		).toBe(NOW + 15 * 60_000);
		expect(
			dueToStartOf(
				"export PI_DUE_TO_START=+30; sudo nixos-rebuild switch",
				asked,
				where,
			),
		).toBe(NOW + 30 * 60_000);
		expect(dueToStartOf("sudo nixos-rebuild switch", asked, where, "+5")).toBe(
			NOW + 5 * 60_000,
		);
	});

	it("is its kind's bound past asking without one, or with one it can't read", () => {
		expect(dueToStartOf("cargo build", asked, where)).toBe(NOW + PASS_AFTER_MS);
		// A bare number is minutes forgotten their plus, or a stamp in
		// milliseconds: neither is ten digits of epoch seconds.
		const bare = ["15", "179000000", `${IN_AN_HOUR_S}000`];
		for (const bad of [
			"soon",
			"+",
			"-5",
			"+1.5",
			"1e9",
			"$WHEN",
			"",
			...bare,
		]) {
			expect(
				dueToStartOf(`PI_DUE_TO_START=${bad} cargo build`, asked, where),
				bad,
			).toBe(NOW + PASS_AFTER_MS);
		}
		// Set for another command, it never reaches the heavy one.
		expect(
			dueToStartOf("PI_DUE_TO_START=+1 true; cargo build", asked, where),
		).toBe(NOW + PASS_AFTER_MS);
	});

	it("gives each kind the bound its own rules wait for", () => {
		expect(DUE_WITHIN_MS).toEqual({
			"vm-test": VM_SETTLE_MS,
			"vm-check": VM_SETTLE_MS,
			benchmark: PASS_AFTER_MS,
			build: PASS_AFTER_MS,
			"world-walk": JOINS_FOR_MS,
			stamp: PASS_AFTER_MS,
			"timed-run": PASS_AFTER_MS,
		});
		const walk = { ...asked, kind: "world-walk" as const };
		expect(dueBy(walk)).toBe(NOW + JOINS_FOR_MS);
		const quick = { ...asked, quick: true as const };
		expect(dueBy(quick)).toBe(NOW + QUICK_OUTRUN_MS);
	});

	it("gives a job an older harness wrote, with none, its kind's bound", () => {
		// What a job file without the field reads back as.
		const old = JSON.parse(JSON.stringify(asked));
		expect(old.dueToStart).toBeUndefined();
		expect(dueBy(old)).toBe(NOW + PASS_AFTER_MS);
		expect(dueBy({ ...asked, dueToStart: NOW + 1 })).toBe(NOW + 1);
	});
});

describe("the step a due time is read at", () => {
	const home = "/home/j";
	const where = { cwd: `${home}/src/core.nix`, home };
	/** A whole machine's evaluation, which only its quoted expression names. */
	const evaluation = (expression: string) =>
		`nix eval --raw --expr '${expression}'`;

	it("is the heavy step, even when only its quotes say it is heavy", () => {
		const system = "(nixosSystem { modules = [ ]; }).config.system.build";
		expect(
			dueToStartOf(
				`cd x && PI_DUE_TO_START=+7 ${evaluation(system)}`,
				asked,
				where,
			),
		).toBe(NOW + 7 * 60_000);
		for (const inside of ["let a = 1; in", "a && b ||", "a;b", "a&&b"]) {
			expect(
				dueToStartOf(
					`cd x; PI_DUE_TO_START=+7 ${evaluation(`${inside} nixosSystem`)}`,
					asked,
					where,
				),
				inside,
			).toBe(NOW + 7 * 60_000);
		}
	});

	it("is the first heavy step, not a light one before it", () => {
		expect(
			dueToStartOf(
				`PI_DUE_TO_START=+1 ${evaluation("1 + 1")}; PI_DUE_TO_START=+7 cargo build`,
				asked,
				where,
			),
		).toBe(NOW + 7 * 60_000);
		expect(
			dueToStartOf(
				`PI_DUE_TO_START=+7 ${evaluation("nixosSystem { }")}; PI_DUE_TO_START=+1 cargo build`,
				asked,
				where,
			),
		).toBe(NOW + 7 * 60_000);
	});
});

describe("a due time the shell gives the command", () => {
	const home = "/home/j";
	const where = { cwd: home, home };
	/** Epoch seconds an hour before {@link NOW}, set long ago and inherited since. */
	const AN_HOUR_AGO_S = NOW / 1000 - 3600;

	it("applies to a command no step of which is read as heavy", () => {
		// A search of the whole home is held as a build by the whole command,
		// and no step of it runs as heavy work on its own.
		expect(dueToStartOf("rg -l TODO ~", asked, where, "+7")).toBe(
			NOW + 7 * 60_000,
		);
		expect(dueToStartOf("rg -l TODO ~", asked, where)).toBe(
			NOW + PASS_AFTER_MS,
		);
	});

	it("is its kind's bound when it names a time already past as the job asks", () => {
		expect(dueToStartOf("cargo build", asked, where, `${AN_HOUR_AGO_S}`)).toBe(
			NOW + PASS_AFTER_MS,
		);
		expect(dueToStartOf("rg -l TODO ~", asked, where, `${AN_HOUR_AGO_S}`)).toBe(
			NOW + PASS_AFTER_MS,
		);
		expect(dueToStartOf("cargo build", asked, where, `${IN_AN_HOUR_S}`)).toBe(
			IN_AN_HOUR_S * 1000,
		);
		// The command's own word is kept, past or not: it says so now.
		expect(
			dueToStartOf(
				`PI_DUE_TO_START=${AN_HOUR_AGO_S} cargo build`,
				asked,
				where,
				"+5",
			),
		).toBe(AN_HOUR_AGO_S * 1000);
		expect(
			dueToStartOf(
				`export PI_DUE_TO_START=${AN_HOUR_AGO_S}; cargo build`,
				asked,
				where,
			),
		).toBe(AN_HOUR_AGO_S * 1000);
	});
});

describe("a due time that can't be read", () => {
	const home = "/home/j";
	const where = { cwd: home, home };

	it("is its kind's bound, never a time already past or never reached", () => {
		const forever = `+${"9".repeat(400)}`;
		for (const bad of [
			forever,
			"+99999999999999",
			"10000000000",
			"99999999999",
		]) {
			expect(
				dueToStartOf(`PI_DUE_TO_START=${bad} cargo build`, asked, where),
				bad,
			).toBe(NOW + PASS_AFTER_MS);
		}
		// The last second ten digits hold, in November 2286, still reads.
		expect(
			dueToStartOf("PI_DUE_TO_START=9999999999 cargo build", asked, where),
		).toBe(9_999_999_999_000);
	});

	it("leaves a job its kind's bound, and one with no bound never due", () => {
		for (const bad of [
			Number.NaN,
			Number.POSITIVE_INFINITY,
			Number.NEGATIVE_INFINITY,
			10_000_000_000_000,
		]) {
			expect(dueBy({ ...asked, dueToStart: bad }), `${bad}`).toBe(
				NOW + PASS_AFTER_MS,
			);
		}
		expect(dueBy({ ...asked, since: "soon" })).toBe(Number.POSITIVE_INFINITY);
		// What a job file a newer harness wrote may hold: a kind this one lacks.
		const unknown = JSON.parse(JSON.stringify({ ...asked, kind: "render" }));
		expect(dueBy(unknown)).toBe(Number.POSITIVE_INFINITY);
	});
});
