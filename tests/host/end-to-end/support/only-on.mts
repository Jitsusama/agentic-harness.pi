// A host case that only one platform can run, skipped elsewhere saying which platform, in its note and its meta.
/**
 * Some host cases read what only Linux has, as its /proc. On a Mac they
 * can't run, which is no check left unmade, so `pnpm test:host`'s reporter
 * (every-case-ran.mts) and the proof's judge (host/service/proof.ts) let
 * such a skip by, rather than failing the Mac's whole run for it. That is
 * the one pair let by, LINUX_ONLY_ON_A_MAC: optimus, on Linux, is the only
 * platform whose run clears a merge, so a case marked as only a Mac's, or
 * any other platform's, still fails there as any skip does. The meta is
 * the test's own to write, so nothing here could hold a case to the
 * truth; the pair is what keeps a skip from hiding on optimus, and
 * tests/package/code/host-cases-skip-only-off-linux.test.ts refuses a
 * call naming any platform but Linux.
 */
import { it, type TestFunction } from "vitest";
import { ONLY_ON_KEY, SKIPPED_ON_KEY } from "../../../../host/service/proof.ts";

declare module "vitest" {
	interface TaskMeta {
		/** The one platform this case runs on, once it skipped on another. */
		onlyOn?: NodeJS.Platform;
		/** The platform it skipped on, so its report alone tells it from its own run's. */
		skippedOn?: string;
	}
}

/**
 * Why a case driving pi in a terminal of BSD script's skips on a Mac:
 * there it ends as it starts, script saying `tcgetattr/ioctl: Operation
 * not supported on socket`, until #2481 makes it run.
 */
export const SCRIPT_REFUSES_A_SOCKET =
	"on a Mac, BSD script refuses a socket as its terminal's input (#2481)";

/** What a platform's own case says as it skips elsewhere. */
export function onlyOnNote(platform: NodeJS.Platform, why: string): string {
	return `only on ${platform}: ${why}`;
}

/**
 * The body a case only `platform` runs registers on `here`: `fn` itself
 * there, and elsewhere a skip naming `platform`, and `here`, in its meta
 * and, with `why`, in its note.
 */
export function onlyOnBody(
	platform: NodeJS.Platform,
	why: string,
	fn: TestFunction,
	here: string = process.platform,
): TestFunction {
	if (here === platform) return fn;
	return ({ skip, task }) => {
		task.meta[ONLY_ON_KEY] = platform;
		task.meta[SKIPPED_ON_KEY] = here;
		skip(onlyOnNote(platform, why));
	};
}

/**
 * `it`, on `platform`; on any other, a case of the same name that skips
 * saying it runs only on `platform`, and `why`.
 */
export function itOnlyOn(platform: NodeJS.Platform, why: string) {
	return (name: string, fn: TestFunction, timeout?: number): void => {
		it(name, onlyOnBody(platform, why, fn), timeout);
	};
}
