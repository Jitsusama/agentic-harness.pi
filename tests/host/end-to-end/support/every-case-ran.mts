// A vitest reporter for `pnpm test:host`, failing the run when any host case skipped, naming each and why, and naming each case asked twice.
/**
 * `pnpm test:host` is the host's one gate, and no CI runs it, so a case
 * that skipped there is a check nobody made. An ordinary run skips a host
 * case saying which build to point it at; under this reporter any skip,
 * for want of a pi, a hook the pi lacks or a flag, fails the run and is
 * listed with its note. On a Mac, a case whose meta names Linux as the
 * only platform it runs on (only-on.mts) is the one skip let by, listed as
 * such, so the Mac's run proves the rest. On Linux nothing is let by:
 * only a Linux run clears a merge, so every case must run there, and a
 * case marked as only a Mac's, or any other
 * platform's, is refused like any other skip (LINUX_ONLY_ON_A_MAC).
 *
 * A room's merge gate has `pnpm test:host` ask a failed case once more
 * in the same run (`PI_HOST_ASKS_TWICE`, vitest.config.ts). On 12
 * December 2026 one timing case of 248 failed off its head, and the
 * whole gate ran again to re-ask it: 25 minutes of the one seat that
 * gates merges, with three finished heads standing behind it. A case
 * that passes at its second asking fails no run, and is never hidden:
 * the reporter names each in one block, last, with how its first asking
 * failed, and the gate says that block in its own lines and keeps it
 * (scripts/gate-here.sh), so a case that needs asking twice often is
 * counted and mended.
 */
import { relative } from "node:path";
import type { Reporter, TestModule } from "vitest/node";
import { letsBy, ONLY_ON_KEY } from "../../../../host/service/proof.ts";

/** A case as the reporter reads it: its name, how it ended and its meta. */
interface Ended {
	readonly fullName: string;
	result(): {
		readonly state: string;
		readonly note?: string | undefined;
		/** What each failed asking threw, kept though a later one passed. */
		readonly errors?: readonly { readonly message?: string }[] | undefined;
	};
	meta(): { readonly [ONLY_ON_KEY]?: unknown };
	diagnostic(): { readonly flaky?: boolean } | undefined;
}

/** A test file as the reporter reads it. */
interface Ran {
	readonly moduleId: string;
	readonly children: { allTests(): Iterable<Ended> };
}

/** The cases that skipped, split by whether the run may let them by. */
export interface Skips {
	/** Each that skipped but as LINUX_ONLY_ON_A_MAC lets by, failing the run. */
	readonly refused: string[];
	/** Each only Linux runs, skipped on a Mac. */
	readonly elsewhere: string[];
}

/**
 * Each case that skipped, as a line naming its file (from `root`, when
 * given), its name and why, split by whether it is a case only Linux
 * runs while `platform` is a Mac's.
 */
export function skipsIn(
	modules: readonly Ran[],
	root = "",
	platform: string = process.platform,
): Skips {
	const refused: string[] = [];
	const elsewhere: string[] = [];
	for (const module of modules)
		for (const test of module.children.allTests()) {
			const result = test.result();
			if (result.state !== "skipped") continue;
			const line = `${root ? relative(root, module.moduleId) : module.moduleId}: ${test.fullName}: ${result.note ?? "skipped, saying nothing of why"}`;
			const only = test.meta()[ONLY_ON_KEY];
			if (letsBy(only, platform)) elsewhere.push(line);
			else refused.push(line);
		}
	return { refused, elsewhere };
}

/** How much of a first asking's failure a line keeps. */
const FIRST_KEPT = 160;

/**
 * Each case that was asked twice and passed the second time, as a line
 * naming its file (from `root`, when given), its name and the first
 * line of what its first asking failed with, where vitest kept it.
 */
export function twiceIn(modules: readonly Ran[], root = ""): string[] {
	const twice: string[] = [];
	for (const module of modules)
		for (const test of module.children.allTests())
			if (test.diagnostic()?.flaky === true)
				twice.push(
					`${root ? relative(root, module.moduleId) : module.moduleId}: ${test.fullName}${firstOf(test.result().errors)}`,
				);
	return twice;
}

/** How a case's first asking failed, as the end of its line, or nothing. */
function firstOf(
	errors: readonly { readonly message?: string }[] | undefined,
): string {
	const line = errors?.[0]?.message?.split("\n", 1)[0]?.trim() ?? "";
	if (line === "") return "";
	const kept =
		line.length > FIRST_KEPT ? `${line.slice(0, FIRST_KEPT)}...` : line;
	return ` (first: ${kept})`;
}

/**
 * The block that names the cases asked `twice`. A room's gate finds it
 * in the run's log by its first line, whole (`gate_here_twice`,
 * scripts/gate-here.sh), so the two change together.
 */
export function saidTwice(twice: readonly string[]): string {
	return `pnpm test:host asked ${twice.length} case(s) twice, each passing the second time:\n${indented(twice)}`;
}

/** Fails the run, listing them, when any case skipped but one only Linux runs on a Mac. */
export default class EveryCaseRan implements Reporter {
	onTestRunEnd(modules: readonly TestModule[]): void {
		const { refused, elsewhere } = skipsIn(modules, process.cwd());
		const twice = twiceIn(modules, process.cwd());
		// What passed, though not plainly: each a block of its own.
		const letBy: string[] = [];
		if (twice.length > 0) letBy.push(saidTwice(twice));
		if (elsewhere.length > 0)
			letBy.push(
				`pnpm test:host let by ${elsewhere.length} only Linux runs:\n${indented(elsewhere)}`,
			);
		if (letBy.length > 0)
			// biome-ignore lint/suspicious/noConsole: the gate says what it let by, as vitest's own reporters do.
			console.info(letBy.join("\n"));
		if (refused.length === 0) return;
		// biome-ignore lint/suspicious/noConsole: the gate says what it refused, as vitest's own reporters do.
		console.error(
			`pnpm test:host runs every host case; ${refused.length} skipped:\n${indented(refused)}`,
		);
		process.exitCode = 1;
	}
}

/** Lines as the reporter lists them, one a line, indented. */
function indented(lines: readonly string[]): string {
	return lines.map((line) => `  ${line}`).join("\n");
}
