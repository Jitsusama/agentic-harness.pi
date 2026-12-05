/**
 * The shell text that runs a command in the agent fence (fence.ts):
 * bubblewrap around landrun, with every variable the shell exports but
 * those naming the desktop and, but for an agent pi-fence starts, those
 * holding the model gateway's key, and the doors each fenced command is
 * handed to Nix, SSH's agent and GitHub, and the fence's own `wl-copy`
 * and `wl-paste` ahead on its path.
 */

import { quoted, SANDBOXED_COMMAND } from "../sandbox/sandbox-shell.ts";
import { type ArgsFile, BWRAP_MOST_ARGS } from "./fence-args-file.ts";
import {
	OWN_CGROUP_ARGS,
	OWN_CGROUP_COUNT,
	OWN_CGROUP_READ,
} from "./fence-cgroup.ts";
import {
	type GitHubDoor,
	openedOutside,
	pointedInside,
} from "./fence-github.ts";

/**
 * Variables that name the desktop, left out so a command fails at once
 * rather than looking for a socket it can't reach. And node's compile
 * cache, which names a folder the fence hides or holds read-only (the
 * runtime folder's or pi's state's), so a node inside uses its
 * temporary folder's, which the fence lets it write to a tmpfs of its
 * own (`fence-temp-caches.ts`).
 */
const UNSET = [
	"WAYLAND_DISPLAY",
	"DISPLAY",
	"XAUTHORITY",
	"DBUS_SESSION_BUS_ADDRESS",
	"SSH_AUTH_SOCK",
	"NIRI_SOCKET",
	"SWAYSOCK",
	"KITTY_LISTEN_ON",
	"KITTY_WINDOW_ID",
	"NIX_REMOTE",
	"NODE_COMPILE_CACHE",
	// The person's own cloud login and settings, which fenced gcloud never
	// uses: it is handed an empty settings folder of its own (`passed`).
	// Google's client libraries and Terraform's provider read a login
	// from the rest.
	"CLOUDSDK_*",
	"GOOGLE_APPLICATION_CREDENTIALS",
	"GOOGLE_CREDENTIALS",
	"GOOGLE_OAUTH_ACCESS_TOKEN",
	"GOOGLE_CLOUD_KEYFILE_JSON",
	"GCLOUD_KEYFILE_JSON",
	"GOOGLE_IMPERSONATE_SERVICE_ACCOUNT",
	"GOOGLE_GHA_CREDS_PATH",
	// Handed on as `passed` only when the fence lets its socket through
	// (`fence-worker-socket.ts`), so a path it refused never goes in.
	"MYCELIUM_WORKER_SOCKET",
] as const;

/**
 * The model gateway's key, by each name pi reads it from. pi's own
 * requests send it from outside the fence, so no command pi runs needs
 * it, and one there that read it could spend the person's budget or
 * carry the key off. An agent pi-fence starts inside the fence, as the
 * mycelium node starts a held pi of the fence's kind, sends its own
 * requests from there, so it keeps the key (`keepsModelKey`).
 */
const MODEL_KEY = [
	"SHOPIFY_PROXY_KEY",
	"PI_PROXY_API_KEY",
	"PI_PROXY_AUTH_HEADER",
] as const;

/**
 * The descriptor bubblewrap reads its arguments file on. bubblewrap
 * closes it once read, and the command inside closes it again before it
 * runs, so it never holds the file whatever bubblewrap does. pi-fence's
 * strict fence (`fence-run.ts`) reads its file on it too.
 */
export const ARGS_FD = 3;

/**
 * The shell text that runs `command` in the agent fence: bubblewrap
 * with `args`, around landrun with `rules`. Every variable the shell
 * exports goes in but those naming the desktop and, unless
 * `keepsModelKey`, those holding the model gateway's key, Nix is reached
 * through `door`, its daemon's door for sandboxes, SSH's agent is
 * `agent`, the proxy, GitHub is reached through `github`, its door,
 * `shims`, the fence's `wl-copy` and `wl-paste`, go first on
 * `PATH`, and `display`, the sandboxed display, is the one
 * `WAYLAND_DISPLAY` names, each when there is one. Each of `passed`,
 * gcloud's settings folder (never a token, `fenceCloud` in
 * `../sandbox/sandbox.ts`), is set for bubblewrap alone and named to
 * landrun, as `sandboxedCommand` hands strict's, so no command line of
 * bubblewrap's or landrun's shows it, and no cloud variable of the
 * person's goes in. The text itself holds the values, so pi's spawner
 * carries it in a variable rather than as an argument. When `args` is the
 * file holding them (`fence-args-file.ts`), bubblewrap reads them from
 * it, so the text stays short however many there are.
 */
export function fencedCommand(
	command: string,
	fence: {
		readonly bwrap: string;
		readonly landrun: string;
		readonly args: readonly string[] | ArgsFile;
		readonly rules: readonly string[];
		readonly door?: string;
		readonly agent?: string;
		/** Where each of `OWN_HOMES` lives inside, and direnv's own settings (`fence-direnv.ts`), by its variable. */
		readonly homes?: readonly (readonly [string, string])[];
		/** Variables set for this command alone, by name, whatever the shell exports. */
		readonly passed?: Readonly<Record<string, string>>;
		readonly github?: GitHubDoor;
		readonly shims?: string;
		readonly display?: string;
		/** Whether the command is an agent that sends its own model requests, which keeps the gateway's key. */
		readonly keepsModelKey?: boolean;
	},
): string {
	const homes = fence.homes ?? [];
	const passed = handedOn(fence.passed);
	const unset = [
		...UNSET,
		...(fence.keepsModelKey ? [] : MODEL_KEY),
		...homes.map(([name]) => name),
		...passed.map(([name]) => name),
		...(fence.shims ? ["PATH"] : []),
		SANDBOXED_COMMAND,
	].join("|");
	const file = "path" in fence.args ? fence.args.path : undefined;
	const inline = "path" in fence.args ? [] : fence.args;
	// Closed first, before the GitHub door's relay or anything else starts
	// inside, so nothing there inherits the descriptor whatever bubblewrap
	// did with it: one reopened through /proc would reach the file.
	const closed = file ? `exec ${ARGS_FD}<&-; ` : "";
	const run = `eval "unset ${SANDBOXED_COMMAND}; $${SANDBOXED_COMMAND}"`;
	const stub = `${closed}${pointedInside(fence.github, run)}`;
	const known = bwrapWords(fence);
	return [
		...openedOutside(fence.github),
		`__pi_env=(); for __pi_name in $(compgen -e); do case $__pi_name in ${unset}) ;; *) __pi_env+=(--env "$__pi_name");; esac; done`,
		OWN_CGROUP_READ,
		// The variables passed and the cgroup's words are known only here,
		// and bubblewrap counts them too, so here is where a line it would
		// refuse is said.
		`if [ $((${known} + \${#__pi_env[@]} + ${OWN_CGROUP_COUNT})) -gt ${BWRAP_MOST_ARGS} ]; then printf '%s\\n' "The fence would hand bubblewrap $((${known} + \${#__pi_env[@]} + ${OWN_CGROUP_COUNT})) arguments, past the ${BWRAP_MOST_ARGS} it takes; they grow with the trees this session holds and the variables it exports, so release the trees it is done with." >&2; exit 126; fi`,
		[
			`${SANDBOXED_COMMAND}=${quoted(command)}`,
			...passed.map(([name, value]) => `${name}=${quoted(value)}`),
			quoted(fence.bwrap),
			...(file
				? [`--args ${ARGS_FD} ${ARGS_FD}<${quoted(file)}`]
				: inline.map(quoted)),
			// After the fence's own, so the command's cgroup alone goes over
			// the tree (`fence-cgroup.ts`).
			OWN_CGROUP_ARGS,
			"--",
			quoted(fence.landrun),
			...fence.rules.map(quoted),
			`"\${__pi_env[@]}" --env ${SANDBOXED_COMMAND}`,
			...(fence.door ? [`--env ${quoted(`NIX_REMOTE=${fence.door}`)}`] : []),
			// Status and diff then take no optional lock to refresh the
			// index, so one kept read-only never stops them (ISXEG8).
			"--env GIT_OPTIONAL_LOCKS=0",
			...(fence.agent
				? [`--env ${quoted(`SSH_AUTH_SOCK=${fence.agent}`)}`]
				: []),
			// The path as the shell outside has it when the command runs,
			// the fence's shims ahead of it.
			...(fence.shims
				? [`--env ${quoted(`PATH=${fence.shims}:`)}"$PATH"`]
				: []),
			// Never the person's own display: only the sandboxed one.
			...(fence.display
				? [`--env ${quoted(`WAYLAND_DISPLAY=${fence.display}`)}`]
				: []),
			...homes.map(([name, path]) => `--env ${quoted(`${name}=${path}`)}`),
			...passed.map(([name]) => `--env ${name}`),
			`-- bash -c ${quoted(stub)}`,
		].join(" "),
	].join("\n");
}

/** Whether `name` is one a variable handed in may take, so nothing else reaches the shell. */
export function isHandedName(name: string): boolean {
	return /^[A-Z_][A-Z0-9_]*$/.test(name);
}

/** Each of `passed` whose name `isHandedName` allows. */
function handedOn(
	passed: Readonly<Record<string, string>> | undefined,
): [string, string][] {
	return Object.entries(passed ?? {}).filter(([name]) => isHandedName(name));
}

/** Each `--env NAME=value` the line passes landrun beside the variables. */
const ENV_WORDS = 2;

/**
 * How many arguments bubblewrap counts on `fence`'s line, beside the
 * `--env` pair for each variable the shell passes: those it reads from
 * the file, and every word of its own command line after its name,
 * landrun's half after `--` included. The shell counts the command's
 * own cgroup's words as well, since only it knows whether it set any.
 */
export function bwrapWords(
	fence: Pick<
		Parameters<typeof fencedCommand>[1],
		| "args"
		| "rules"
		| "door"
		| "agent"
		| "homes"
		| "passed"
		| "shims"
		| "display"
	>,
): number {
	const own =
		"path" in fence.args
			? fence.args.args.length + ["--args", `${ARGS_FD}`, "--"].length
			: fence.args.length + ["--"].length;
	const passed = [
		SANDBOXED_COMMAND,
		fence.door,
		"GIT_OPTIONAL_LOCKS",
		fence.agent,
		fence.shims,
		fence.display,
		...(fence.homes ?? []),
		...handedOn(fence.passed),
	].filter(Boolean).length;
	const landrun = ["landrun", ...fence.rules].length;
	return (
		own + landrun + passed * ENV_WORDS + ["--", "bash", "-c", "stub"].length
	);
}
