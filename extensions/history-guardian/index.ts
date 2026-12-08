/**
 * History Guardian Extension
 *
 * Two guards over history-rewriting git commands. `history` reports a
 * rebase, stash drop or leased force push by default and asks first in
 * block mode. `history-destructive` keeps a copy of what a command
 * that cannot be undone throws away and lets it run, refuses the ones
 * it can keep no copy for, and leases a bare force push itself.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { registerGuardian } from "../../lib/guardian/register.ts";
import { GUARDS } from "../../lib/internal/guardian/guards.ts";
import { destructiveHistoryGuardian, riskyHistoryGuardian } from "./review.ts";

export default function historyGuardianExtension(pi: ExtensionAPI) {
	registerGuardian(pi, riskyHistoryGuardian, {
		declaration: GUARDS.history,
	});
	// Neither a copy kept nor a refusal needs anybody to read a panel,
	// so it holds for headless runs and subagents too. It reads the
	// shell itself: a command in a shape it can keep no copy before is
	// refused by its review, where any guard not set to block would let
	// one the gate can't read run unreviewed.
	registerGuardian(pi, destructiveHistoryGuardian, {
		declaration: GUARDS.historyDestructive,
		enforceWithoutUI: true,
		readsShell: true,
	});
}
