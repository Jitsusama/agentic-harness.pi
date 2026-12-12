import { cpus } from "node:os";
import { join } from "node:path";
import { defineConfig } from "vitest/config";
import { scriptsAsText } from "./tests/setup/scripts-as-text.ts";

/**
 * The files whose change reaches every test, so `--changed` runs them all.
 *
 * Named by absolute path rather than left to vitest's default globs
 * (`**\/package.json/**`), because a glob's `**` does not cross a folder
 * whose name starts with a dot, and every tree the work broker cuts
 * sits under `~/.local/state`. There a dependency bump matched nothing
 * and `pnpm test:changed` ran no tests at all. The setup folder is here
 * too, since no test imports a setup file, so the import graph never
 * reaches one. The browser lane's config reads it too, so the gate's
 * browser run follows the same files.
 */
export const RERUN_EVERYTHING = [
	"package.json",
	"pnpm-lock.yaml",
	"vitest.config.ts",
	"vitest.browser.config.ts",
	"tests/setup/**",
].map((file) => join(import.meta.dirname, file));

/**
 * The host's entry and the program it runs, whose change reruns this config's lanes in full,
 * though not the browser lane's, which no host code reaches. No test
 * can import it without starting a host, so the tests that guard how it
 * loads (tests/scripts/pi-host.test.ts and
 * tests/host/service/program-binds-no-pi-at-load.test.ts) are
 * otherwise never picked for a change to it alone. A pi import slipped
 * in there leaves a host systemd restarts every few seconds, which is
 * worth a whole run on a file this seldom changed. The stripped-source
 * cache's start module, which the entry and the supervisor load before
 * anything else, is reached by the tests that run it only as a path, so
 * it counts as one too.
 */
const HOST_ENTRIES = [
	join(import.meta.dirname, "scripts", "pi-host.mjs"),
	join(import.meta.dirname, "scripts", "pi-host.ts"),
	join(import.meta.dirname, "lib", "internal", "stripped-source-start.mjs"),
];

// Several suites spawn real OS processes: the reviewer supervisor
// launches node two levels deep, and the LSP suite starts its own
// servers. On a many-core machine vitest's fork pool would run
// enough of these at once to saturate the CPU, starving those
// child processes until they blow their timeouts and the suite goes
// flaky. Cap the pool so the process-heavy suites are not
// oversubscribed. The cap scales down on smaller machines and never
// drops below one worker; capping also runs the whole suite faster
// here, since the thrash it removes cost more than the lost
// parallelism.
const MAX_WORKERS = Math.max(1, Math.min(4, Math.floor(cpus().length / 2)));

/**
 * Everything that spawns a real operating system process.
 *
 * Their own lane because they cannot share the unit lane's
 * parallelism, and until they were separated they lost to it. A
 * supervisor test is node spawning a script spawning a child, so a
 * handful of them running beside four workers of ordinary tests
 * starves exactly the children they are watching, and the failure
 * reads as a reviewer that would not spawn rather than as a machine
 * that was too busy. Two cases failed that way for weeks, both green
 * whenever anybody ran them alone, which is the signature.
 *
 * Run one file at a time, but for a lent builder's host run and a
 * lent check's first run (PROCESS_WORKERS). Named individually rather
 * than matched by
 * a pattern, because what belongs here is not a directory: it is the
 * handful of suites that spawn node from node, and a rule broad
 * enough to catch them by shape would catch every test that shells
 * out to git.
 */
const PROCESS_TESTS = [
	"tests/lib/subagent/runpi/supervisor-runs.test.ts",
	"tests/lib/subagent/runpi/supervisor-environment.test.ts",
	"tests/lib/subagent/runpi/supervisor-records.test.ts",
	"tests/lib/subagent/runpi/supervisor-room.test.ts",
	"tests/lib/subagent/runpi/supervisor-parent.test.ts",
	"tests/lib/subagent/runpi/supervisor-endings.test.ts",
	"tests/lib/subagent/runpi/supervisor-wrap-up.test.ts",
	"tests/lib/subagent/runpi/detached.test.ts",
	"tests/lib/subagent/runpi/parent-exit.test.ts",
	"tests/lib/subagent/runpi/handed-over.test.ts",
	"tests/extensions/review-integration/rounds/starts-a-round-it-will-not-wait-for.test.ts",
	"tests/extensions/subagent-workflow/fleet-orphan-is-stopped.test.ts",
	"tests/extensions/subagent-workflow/fleet-transcripts-are-kept.test.ts",
	"tests/lib/internal/reload/load-check.test.ts",
	"tests/setup/scripts-as-text-changed.test.ts",
	"tests/setup/lanes-start-together.test.ts",
	"tests/setup/asked-twice.test.ts",
	"tests/setup/fails-its-first-asking.test.ts",
	"tests/lib/internal/reload/stale-rejections.test.ts",
	"tests/core/package/heavy-dependencies-load-on-use.test.ts",
	"tests/package/hosted-loads-add-no-process-listeners.test.ts",
	"tests/package/recursive-deletes-are-refused.test.ts",
	"tests/lib/internal/quest/discovery/thread-flags.test.ts",
	"tests/lib/internal/priority/fetched-git.test.ts",
	"tests/core/internal/keyring/secret-service-call.test.ts",
	"tests/lib/internal/session/rollover-pipe.test.ts",
	"tests/lib/internal/priority/push-hooks.test.ts",
	"tests/lib/internal/fence/fence-sockets.test.ts",
	"tests/lib/internal/fence/fence-quest-locks.test.ts",
	"tests/lib/internal/fence/fence-kept-asks.test.ts",
	"tests/lib/internal/files/remove-tree.test.ts",
	"tests/lib/internal/fence/fence-text-arguments.test.ts",
	"tests/lib/internal/stripped-source-node.test.ts",
	"tests/host/service/own-threads.test.ts",
	"tests/host/service/heap-summary.test.ts",
	"tests/lib/internal/shell/spawner-register-sockets.test.ts",
	"tests/lib/internal/shell/spawner-starts.test.ts",
	"tests/core/lsp/standalone/fenced-start.test.ts",
	"tests/core/lsp/standalone/own-scope.test.ts",
	"tests/extensions/session-ending-interceptor/remembered.test.ts",
	"tests/extensions/work-integration/trust/tree-trust-pi.test.ts",
	"tests/scripts/host-join.test.ts",
	"tests/scripts/lent-check-run.test.ts",
	"tests/scripts/merge-gate.test.ts",
	"tests/scripts/merge-gate-folder.test.ts",
	"tests/scripts/pi-carry.test.ts",
	"tests/scripts/pi-carry-begins.test.ts",
	"tests/scripts/pi-carry-takes.test.ts",
	"tests/scripts/pi-carry-gave-up.test.ts",
	"tests/scripts/pi-carry-older.test.ts",
	"tests/scripts/pi-carry-killed.test.ts",
	"tests/scripts/pi-carry-placed-over.test.ts",
	"tests/scripts/pi-carry-ran-here.test.ts",
	"tests/scripts/pi-carry-untold.test.ts",
	"tests/scripts/pi-carry-above.test.ts",
	"tests/scripts/pi-carry-unheld.test.ts",
	"tests/scripts/carried-join-not-whole.test.ts",
	"tests/scripts/carried-join-failed.test.ts",
	"tests/scripts/pi-fence.test.ts",
	"tests/scripts/pi-fence-nest.test.ts",
	"tests/scripts/pi-host.test.ts",
	"tests/scripts/pi-room-ask.test.ts",
	"tests/scripts/pi-recall.test.ts",
	"tests/scripts/pi-record.test.ts",
	"tests/extensions/production-cloud-guardian/pi-cloud-judge.test.ts",
	"tests/scripts/pi-sweep.test.ts",
	"tests/scripts/spawn-decide.test.ts",
	"tests/host/service/killed-host.test.ts",
	"tests/host/service/stop-backstop.test.ts",
	"tests/host/threads-as-source.test.ts",
	"tests/host/engine/hosted-agent.test.ts",
	"tests/host/engine/call-signal.test.ts",
	"tests/host/engine/compacted-reads.test.ts",
	"tests/host/engine/carried-runs.test.ts",
	"tests/host/engine/engine.test.ts",
	"tests/host/engine/stripped-start.test.ts",
	"tests/host/parity/parity.test.ts",
	"tests/host/soak/soak.test.ts",
	"tests/host/soak/soak-parked.test.ts",
	"tests/host/soak/soak-burst.test.ts",
	"tests/host/soak/soak-mid.test.ts",
	"tests/host/soak/soak-door.test.ts",
	"tests/host/soak/soak-woken.test.ts",
	"tests/host/end-to-end/sealed-host.test.ts",
	"tests/host/end-to-end/killed-busy.test.ts",
	"tests/host/end-to-end/listed-busy.test.ts",
	"tests/host/end-to-end/release-all.test.ts",
	"tests/host/end-to-end/release-parked.test.ts",
	"tests/host/end-to-end/release-queued.test.ts",
	"tests/host/end-to-end/release-reopen.test.ts",
	"tests/host/end-to-end/screens.test.ts",
	"tests/host/end-to-end/keys.test.ts",
	"tests/host/end-to-end/screen-slots.test.ts",
	"tests/host/end-to-end/screen-faults.test.ts",
	"tests/host/end-to-end/panel-sizes.test.ts",
	"tests/host/end-to-end/gate-chords.test.ts",
	"tests/host/end-to-end/budgets.test.ts",
	"tests/host/end-to-end/cutover.test.ts",
	"tests/host/end-to-end/mesh.test.ts",
	"tests/host/end-to-end/pausing.test.ts",
	"tests/host/end-to-end/restart.test.ts",
	"tests/host/end-to-end/rollback.test.ts",
	"tests/host/end-to-end/spawn.test.ts",
	"tests/host/end-to-end/steer.test.ts",
	"tests/host/end-to-end/subagents.test.ts",
	"tests/host/end-to-end/subagent-key.test.ts",
	"tests/host/end-to-end/attach-client.test.ts",
	"tests/host/end-to-end/follow-install.test.ts",
	"tests/host/end-to-end/reload-frees.test.ts",
	"tests/host/end-to-end/screen-reload.test.ts",
	"tests/host/end-to-end/quit.test.ts",
	"tests/host/end-to-end/park.test.ts",
	"tests/host/end-to-end/footer.test.ts",
	"tests/host/end-to-end/early-attach.test.ts",
	"tests/host/end-to-end/commands.test.ts",
	"tests/host/end-to-end/host-command.test.ts",
	"tests/host/end-to-end/guards-counted.test.ts",
	"tests/host/end-to-end/launched-spawn.test.ts",
	"tests/host/end-to-end/job-carry.test.ts",
	"tests/host/end-to-end/fleet-carry.test.ts",
	"tests/host/end-to-end/restart-carry.test.ts",
	"tests/host/end-to-end/restart-notice.test.ts",
	"tests/host/end-to-end/launcher-verbs.test.ts",
	"tests/host/end-to-end/steer-wake.test.ts",
	"tests/host/end-to-end/child.test.ts",
	"tests/host/end-to-end/stop-all.test.ts",
	"tests/host/fenced/fence-stage.test.ts",
];

/**
 * The most process files a lent builder runs at once, whatever it
 * names: sixteen on a machine of 64 cores or more, and eight below.
 * On 9 December a room of 88 cores ran the 56 host files eight at once
 * in about 660 s and sixteen at once in 512 s, no case failing; its
 * longest file takes 421 s either way, so past sixteen the count buys
 * little until that file is shorter. The same gate's check ran every
 * process file sixteen at once, 2,483 files in all, and passed. Below
 * 64 cores sixteen would leave a file fewer than the four cores the
 * one measured run of eight gave it (a lender of 32, 22 November),
 * which nothing has measured, so such a machine stays at eight.
 * scripts/gate-there-run.sh tells a room's door the larger figure.
 */
const MOST_PROCESS_WORKERS = cpus().length >= 64 ? 16 : 8;

/**
 * How many process files run at once: one, unless `PI_HOST_WORKERS` names
 * more, and never more than MOST_PROCESS_WORKERS. Only
 * scripts/host-run.sh, scripts/host-gate.sh and scripts/lent-check-run.sh
 * name more: on a lent builder, where nothing else runs, and on a cloud
 * room, where a gate starts through the room's door saying its cores.
 * Each file seals its host in folders of its own; on a laptop the
 * process lane stays one file at a time, as said below.
 */
const PROCESS_WORKERS = Math.min(
	MOST_PROCESS_WORKERS,
	Math.max(1, Number.parseInt(process.env.PI_HOST_WORKERS ?? "", 10) || 1),
);

/**
 * How often a failed process case is asked again: once where a room's
 * merge gate asks for it (`PI_HOST_ASKS_TWICE=1`, which
 * scripts/host-gate.sh sets for its own run of `pnpm test:host`), never
 * otherwise. A host case starts real processes and measures the machine
 * as much as the code: on 12 December 2026 one timing case of 248
 * failed off its head, and the whole gate ran again to re-ask it, 25
 * minutes of the one seat that gates merges. A case that passes at its
 * second asking is named by that run's reporter
 * (tests/host/end-to-end/support/every-case-ran.mts), and the gate
 * says and keeps the names, never hidden. Only the gate asks: a
 * runtime's proof (scripts/host-prove.ts), a lent builder's run
 * (scripts/host-run.sh) and `pnpm test:fenced` keep or say nothing of
 * a second asking, so there each case is asked once and a failure
 * fails. A soak's cases are asked once anywhere (tests/host/soak/
 * soaked.ts). It is set here and not as a flag in package.json, which
 * the pi hosts count as their own code and restart for.
 */
const HOST_CASE_RETRIES = process.env.PI_HOST_ASKS_TWICE === "1" ? 1 : 0;

// Pi's loader rewrites the @sinclair/typebox imports onto its
// bundled `typebox` package at runtime. Mirror that mapping for
// vitest so the same imports work in tests without a separate
// alias in every file.
//
// Named once and given to each project rather than set at the
// root: a project does not inherit the root's resolve, and the
// half of the suite that imports typebox stopped resolving the
// moment the projects were introduced.
const ALIAS = {
	"@sinclair/typebox/value": "typebox/value",
	"@sinclair/typebox/compile": "typebox/compile",
	"@sinclair/typebox": "typebox",
};

export default defineConfig({
	test: {
		environment: "node",
		clearMocks: true,
		forceRerunTriggers: [...RERUN_EVERYTHING, ...HOST_ENTRIES],
		globalSetup: ["./tests/setup/temp-root.ts"],
		// Only the ceiling is ours to set: vitest 4 dropped the floor
		// option and sizes the pool itself underneath the cap. The
		// "never below one worker" part of the note above is the
		// Math.max on the cap, which still holds.
		maxWorkers: Math.max(MAX_WORKERS, PROCESS_WORKERS),
		projects: [
			{
				plugins: [scriptsAsText()],
				resolve: { alias: ALIAS },
				test: {
					name: "unit",
					include: ["tests/**/*.test.ts"],
					// The browser tests have a lane of their own,
					// vitest.browser.config.ts, since they need a real Chrome.
					exclude: [...PROCESS_TESTS, "tests/core/browser/**"],
					// Says which pi install this process belongs to before
					// anything asks, so an upgrade of the pi running the
					// session cannot fail tests that never spawn anything.
					setupFiles: [
						"./tests/setup/pi-install.ts",
						"./tests/setup/xdg-sandbox.ts",
						"./tests/setup/signal-stamp.ts",
						"./tests/setup/quest-lock-folder.ts",
						"./tests/setup/pid-namespace.ts",
					],
					// A held session's variable, set before the setup files so
					// xdg-sandbox.test.ts proves the setup drops it on any runner,
					// not only one a node holds. A room's quest store, named the same
					// way, proves the setup keeps a test out of it on any runner.
					env: {
						MYCELIUM_HELD: "planted-by-the-config",
						PI_QUESTS_ROOT: "/planted-by-the-config/quests",
						PI_QUEST_WORKSPACES: "/planted-by-the-config/workspaces",
						PI_QUEUE_RECORD_COPY: "/planted-by-the-config/queue.json",
						PI_PERSON_ZONE: "Asia/Tokyo",
					},
					maxWorkers: MAX_WORKERS,
				},
			},
			{
				plugins: [scriptsAsText()],
				resolve: { alias: ALIAS },
				test: {
					name: "process",
					include: PROCESS_TESTS,
					setupFiles: [
						"./tests/setup/pi-install.ts",
						"./tests/setup/xdg-sandbox.ts",
						"./tests/setup/pid-namespace.ts",
					],
					// One at a time, and one worker. The point is not to be
					// quick here: it is that a test watching a grandchild
					// process is measuring the machine as much as the code, so
					// it must not be measuring the rest of the suite too. A lent
					// builder's host run and a lent check's first run are the
					// exceptions (PROCESS_WORKERS).
					fileParallelism: PROCESS_WORKERS > 1,
					maxWorkers: PROCESS_WORKERS,
					retry: HOST_CASE_RETRIES,
					// Given files to run at once, the lane takes a group of its
					// own, which never runs beside the unit lane's: vitest
					// refuses two lanes of one group that differ in their
					// workers and runs no test, and a process test still
					// measures none of the unit lane. It runs once the unit
					// lane has ended, or before it starts on a machine whose
					// unit lane has one worker, which vitest sets aside to run
					// last by itself, as it does this lane with one.
					...(PROCESS_WORKERS > 1 ? { sequence: { groupOrder: 1 } } : {}),
				},
			},
		],
		coverage: {
			provider: "v8",
			include: ["extensions/**/*.ts", "lib/**/*.ts"],
			exclude: ["**/index.ts", "**/types.ts"],
			reporter: ["text", "html"],
		},
	},
	// The three pi packages used to be aliased here too, from the
	// old @mariozechner names onto the current ones. The code
	// imports the current names now, so there is nothing left to
	// rewrite. The typebox mapping that remains lives on each
	// project, in ALIAS above.
	resolve: { alias: ALIAS },
});
