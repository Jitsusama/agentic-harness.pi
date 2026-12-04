/**
 * How a systemd client reaches the account's user manager from here.
 *
 * `systemctl --user` and `systemd-run --user --scope` go to the manager's
 * private socket, `$XDG_RUNTIME_DIR/systemd/private`, and the manager
 * asks the kernel who is calling. A pi on a cloud room runs in a process
 * namespace of its own, under the launcher's reaper, and for a caller in
 * another namespace the kernel answers that with no data: on 4 December
 * every such call on a room ended "Failed to connect to user scope bus
 * via local transport: No data available", so a language server there got
 * no scope and eleven of this package's own cases failed. The account's
 * bus, `$XDG_RUNTIME_DIR/bus`, carries the same calls and asks nothing of
 * the kind. A client takes it when it has no runtime folder to find the
 * private socket in.
 *
 * So where pi isn't in the machine's own process namespace and the bus
 * is there, a client is started through `env` with the runtime folder
 * taken out and the bus named, and a `systemd-run` is told to give the
 * folder back to what it starts, which keeps its environment whole.
 * Everywhere else, optimus and the Macs among them, nothing changes.
 */

import { existsSync } from "node:fs";
import { join } from "node:path";
import { systemFolders, systemProgram } from "../sandbox/system-program.ts";
import { isOwnPidNamespace, pidNamespaceHere } from "./pid-namespace.ts";

/** What deciding the way reads, for tests to stand in for. */
export interface ManagerLook {
	readonly platform: NodeJS.Platform;
	/** Whether pi is in a process namespace of its own here. */
	readonly apart: () => boolean;
	readonly exists: (path: string) => boolean;
	/** Where a program is in the system's profile, or nothing. */
	readonly find: (program: string) => string | undefined;
}

/** The way a client is started, laid round its own words. */
export interface ManagerReach {
	/** What goes before the client's program: none, where it runs as it is. */
	readonly lead: readonly string[];
	/** Options a `systemd-run` takes so what it starts keeps its runtime folder. */
	readonly keep: readonly string[];
}

/** A client run as it is. */
const PLAIN: ManagerReach = { lead: [], keep: [] };

const HERE: ManagerLook = {
	platform: process.platform,
	// As it is read, never as a suite takes it (`takePidNamespaceAs`):
	// this decides how real programs are started on the real machine.
	apart: () =>
		isOwnPidNamespace(
			process.pid,
			pidNamespaceHere(),
			process.platform === "linux",
		),
	exists: existsSync,
	find: byItsName,
};

/**
 * The system's `program` by the name it has in the first profile folder
 * that holds one root alone keeps, links unfollowed: a room's `env` is
 * a link into one program for all of coreutils, which picks what to be
 * by the name it is run as, and run by its own path it is nothing.
 */
function byItsName(program: string): string | undefined {
	const kept = systemFolders().find(
		(folder) => systemProgram(program, [folder]) !== undefined,
	);
	return kept === undefined ? undefined : join(kept, program);
}

/**
 * How a systemd client started with `env` reaches the user manager: as
 * it is, or round by the account's bus where the private socket would
 * refuse it.
 */
export function managerReach(
	env: NodeJS.ProcessEnv,
	look: ManagerLook = HERE,
): ManagerReach {
	const runtime = env.XDG_RUNTIME_DIR;
	if (look.platform !== "linux" || !runtime) return PLAIN;
	if (!look.apart()) return PLAIN;
	const bus = join(runtime, "bus");
	const through = look.find("env");
	if (through === undefined || !look.exists(bus)) return PLAIN;
	return {
		lead: [
			through,
			"-u",
			"XDG_RUNTIME_DIR",
			`DBUS_SESSION_BUS_ADDRESS=${env.DBUS_SESSION_BUS_ADDRESS || `unix:path=${bus}`}`,
		],
		keep: [`--setenv=XDG_RUNTIME_DIR=${runtime}`],
	};
}

/** `words`, a client's program and arguments, started the way `reach` says. */
export function reaching(
	reach: ManagerReach,
	words: readonly [string, ...string[]],
): [string, ...string[]] {
	const [first, ...rest] = [...reach.lead, ...words];
	return [first ?? words[0], ...rest];
}
