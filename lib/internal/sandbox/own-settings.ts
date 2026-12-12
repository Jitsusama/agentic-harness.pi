/**
 * What pi's git is told in a repository whose own settings a sandboxed
 * command can write, so that none of them chooses a program.
 *
 * On the desktop the fence keeps a repository's settings and hooks
 * read-only, so what git reads there is what the person or the machine
 * wrote. On a cloud room pi's git also runs in the room's checkouts and
 * World's trees (`tree-git.ts`, `roomAccepts`), whose settings and
 * hooks the room's sandboxes write: a `core.sshCommand`, a hook, a
 * clean filter or a credential helper there is a program a sandboxed
 * command names and pi's git starts outside the sandbox (ISXEG8's
 * R-room-git-check-swap-race and the key list of #2651).
 *
 * So one rule rather than a list of doors: in such a repository, a
 * program git starts is one the machine's own settings name (the
 * system's and the account's, which no sandbox writes), one git ships,
 * or one of a few known to do nothing, never one the repository's own
 * settings name. A machine's setting that leads into the working tree,
 * as a `core.hooksPath` of `.githooks` does, names what a sandboxed
 * command wrote there, so it counts as the repository's (85PKB2 on
 * #2667). Git gives no way to read a repository without its settings,
 * so the rule is kept two ways.
 *
 * What can be set from the command line, which outranks the
 * repository's settings whatever they come to say, is set there on
 * every run, and holds however the repository changes after:
 * hooks (none from the repository's folder), the filesystem monitor,
 * the pager, both editors, the password prompt, ssh, the signing
 * programs, credential helpers and the `ext` transport. Each is the
 * machine's where it names one, and what git ships otherwise.
 *
 * What goes by a name the repository chooses (a filter, a diff or
 * merge driver, a hook in the settings, a trailer command, a remote's
 * pack programs) can't be set aside before its name is known, and some
 * of it git takes from the first setting it reads, not the last. So the
 * repository's own settings are read first, and each such setting is
 * put back to the machine's, kept when it is one known to do nothing,
 * turned off when git has an off for it, and otherwise refused, since
 * dropping a filter silently would commit what it was there to change.
 * That reading is of the settings as they stand when git is asked for.
 * A git that starts at once starts as it was read. One that waits its
 * turn in the machine's queue may start hours later, so the reading
 * comes with a print of what a sandboxed command can write of it
 * (`print`), and that git reads the settings again as its turn comes
 * and runs only where the print is the same (`settled-git.sh`).
 *
 * `git help --config` lists every setting git knows; the test beside
 * this holds each one that reads as naming a program to be either set
 * aside here or named in {@link LEFT_AS_READ}, so a new one in a
 * later git is judged rather than missed.
 */

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";

/** One setting as `git config --list --show-scope` gives it. */
interface Setting {
	readonly scope: string;
	readonly key: string;
	readonly value: string;
}

/**
 * Git's answer to `args`, its standard output, or nothing when it
 * couldn't be run or failed.
 */
export type GitRead = (args: readonly string[]) => string | undefined;

/** How long the reading of a repository's settings may take. */
const READ_MS = 10_000;

/**
 * Git's own answer, with this process's environment, as the run after
 * it has. One that isn't text counts as unread: decoded loosely, two
 * settings git tells apart would read as one here.
 */
const gitReads: GitRead = (args) => {
	const ran = spawnSync("git", [...args], {
		timeout: READ_MS,
		stdio: ["ignore", "pipe", "ignore"],
	});
	if (ran.status !== 0) return undefined;
	try {
		return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
			ran.stdout,
		);
	} catch {
		return undefined;
	}
};

/** The scopes a sandboxed command on a room can write: the repository's and a tree's. */
const OWN_SCOPES = new Set(["local", "worktree"]);

/**
 * The print of what a sandboxed command on a room can write of
 * `listing`: each setting of the repository's and a tree's scopes, as
 * git listed it, and no other, so the machine's settings and the
 * environment a later reading runs in don't change it. `settled-git.sh`
 * makes the same print in a shell.
 */
function printOf(listing: string): string {
	const parts = listing.split("\0");
	const print = createHash("sha256");
	for (let at = 0; at + 1 < parts.length; at += 2) {
		const scope = parts[at] ?? "";
		if (OWN_SCOPES.has(scope)) print.update(`${scope}\0${parts[at + 1]}\0`);
	}
	return print.digest("hex");
}

/**
 * The settings of `listing`, the output of `git config --list
 * --show-scope -z`: a scope, then a key and its value a line apart.
 */
function settingsOf(listing: string): Setting[] {
	const parts = listing.split("\0");
	const settings: Setting[] = [];
	for (let at = 0; at + 1 < parts.length; at += 2) {
		const entry = parts[at + 1] ?? "";
		const line = entry.indexOf("\n");
		settings.push({
			scope: parts[at] ?? "",
			key: line < 0 ? entry : entry.slice(0, line),
			value: line < 0 ? "" : entry.slice(line + 1),
		});
	}
	return settings;
}

/**
 * What git starts for each program it ships a default for, set on
 * every run when the machine's settings name no other.
 */
const SHIPPED: ReadonlyArray<readonly [key: string, program: string]> = [
	["core.editor", "true"],
	["sequence.editor", "true"],
	["gpg.ssh.program", "ssh-keygen"],
	["gpg.x509.program", "gpgsm"],
	["protocol.ext.allow", "never"],
];

/**
 * Settings with a value that turns them off, set to the machine's value
 * or to that one, and only where the repository's own settings hold
 * one: set on every run, it would stop git reading an alternate's refs
 * its own way, which starts no program and which a room's World
 * checkout, borrowing `world.git`'s objects, leans on.
 */
const TURNED_OFF: ReadonlyArray<readonly [key: string, off: string]> = [
	["core.alternaterefscommand", ""],
];

/** Where git finds no hook: no folder, so nothing can be put in it. */
const NO_HOOKS = "/dev/null";

/**
 * The programs a filter or text conversion may name in a repository's
 * own settings and be kept: git-lfs's, as `git lfs install` writes
 * them, which World's repository holds, and `cat`, which changes
 * nothing. Kept by being set from the command line as read, so a later
 * change to them counts for nothing.
 */
const KNOWN_HARMLESS: ReadonlyArray<readonly [key: RegExp, values: string[]]> =
	[
		[/^filter\.lfs\.clean$/, ["git-lfs clean -- %f"]],
		[
			/^filter\.lfs\.smudge$/,
			["git-lfs smudge -- %f", "git-lfs smudge --skip -- %f"],
		],
		[
			/^filter\.lfs\.process$/,
			["git-lfs filter-process", "git-lfs filter-process --skip"],
		],
		[/^diff\..+\.textconv$/, ["cat"]],
		[/^remote\..+\.uploadpack$/, ["git-upload-pack"]],
		[/^remote\..+\.receivepack$/, ["git-receive-pack"]],
	];

/**
 * The settings that name a program by a name the repository chooses,
 * or that git has no setting to put aside, and what is done with one
 * the repository's own settings hold: `last` when git takes the last
 * it reads, so the command line can put the machine's back, `first`
 * when it takes the first, so nothing can.
 */
const NAMED: ReadonlyArray<readonly [key: RegExp, taken: "last" | "first"]> = [
	[/^filter\..+\.(clean|smudge|process)$/, "last"],
	[/^diff\..+\.(textconv|command)$/, "last"],
	[/^diff\.external$/, "last"],
	[/^merge\..+\.driver$/, "last"],
	[/^trailer\..+\.(command|cmd)$/, "last"],
	[/^lfs\.customtransfer\..+\.path$/, "last"],
	[/^lfs\.extension\..+\.(clean|smudge)$/, "last"],
	[/^gpg\..+\.program$/, "last"],
	[/^gpg\.ssh\.defaultkeycommand$/, "last"],
	[/^maintenance\..+\.helper$/, "last"],
	[/^remote\..+\.(uploadpack|receivepack)$/, "first"],
	[/^core\.gitproxy$/, "first"],
	// Every one given is run, so none the repository gives can stay.
	[/^gc\.recentobjectshook$/, "first"],
];

/**
 * A name the repository gives a command of its own. Git asks for one
 * whenever it is told a command it doesn't ship, and it is told some by
 * settings: a remote whose address or `vcs` names a helper has git run
 * `remote-<name>`, which an alias of that name answers (council 000001
 * on #2667, F25). Each the repository's own settings hold is set to the
 * machine's of that name, or to {@link NO_ALIAS}.
 */
const ALIAS = /^alias\./;

/** What an alias put aside runs: one of git's own commands, which starts nothing. */
const NO_ALIAS = "version";

/** A hook the settings name, which git can turn off by its name. */
const HOOK_COMMAND = /^hook\.(.+)\.command$/;

/** A credential helper, for every address or for one. */
const HELPER = /^credential\.(.+\.)?helper$/;

/**
 * Settings that read as naming a program and are left as the
 * repository has them, each judged: git starts the program only for a
 * command that asks for that tool by name, which pi's git never does
 * (a diff or merge tool, a browser, mail, a submodule's update, an
 * archive format); or reads the setting from the machine's
 * settings alone (`uploadpack.packObjectsHook`); or every run is told
 * `--no-pager`; or it names one of git's own helpers on pi's path,
 * never a program of the repository's (`remote.*.vcs`, with the `ext`
 * transport refused on every run).
 */
const LEFT_AS_READ: readonly RegExp[] = [
	/^(difftool|mergetool|guitool|man|browser)\./,
	/^(diff|merge)\.(tool|guitool)$/,
	/^(web|help|instaweb|sendemail|imap|gitcvs|svn|p4|git-p4|gui)\./,
	/^interactive\.difffilter$/,
	/^tar\..+\.command$/,
	/^submodule\..+\.update$/,
	/^pager\./,
	/^core\.pager$/,
	/^uploadpack\.packobjectshook$/,
	/^remote\..+\.vcs$/,
];

/** Whether `key` is one this sets on every run, whatever the repository holds. */
function setEveryRun(key: string): boolean {
	return (
		key === "core.fsmonitor" ||
		key === "core.hookspath" ||
		key === "core.sshcommand" ||
		key === "core.askpass" ||
		key === "gpg.program" ||
		key === "gpg.openpgp.program" ||
		SHIPPED.some(([shipped]) => shipped === key) ||
		HELPER.test(key)
	);
}

/**
 * Whether this module answers for `key`, a setting's name as git lists
 * it: set on every run, set aside by its name, or judged to need
 * neither.
 */
export function answersFor(key: string): boolean {
	return (
		setEveryRun(key) ||
		namesByName(key) ||
		LEFT_AS_READ.some((left) => left.test(key))
	);
}

/** A path git reads as it stands, wherever it runs: whole, or from a home. */
const STANDS_ALONE = /^(\/|~|%\(prefix\)\/)/;

/** A program's path a shell reads from the account's home, wherever it runs. */
const FROM_HOME = /^\$(HOME|\{HOME\})\//;

/**
 * Whether `value`, what a setting this module answers for holds, leads
 * to what a sandboxed command wrote: into the working tree, where git
 * runs what it starts, as a hooks folder not named whole does, or a
 * program whose first word is a path that isn't; or, named whole, into
 * a folder such a command writes (`written`), as a program in a tree
 * on the room is. A path a shell builds from anything but the
 * account's home (`$PWD/tool`) may lead there too, so it counts as
 * leading there. Judged by that word alone: what a shell makes of the
 * rest isn't read.
 */
function leadsIntoTree(
	key: string,
	value: string,
	written: (path: string) => boolean,
): boolean {
	if (key === "core.hookspath") {
		return !STANDS_ALONE.test(value) || written(value);
	}
	if (!setEveryRun(key) && !namesByName(key)) return false;
	const [word = ""] = value.replace(/^[!\s'"]+/, "").split(/\s/);
	if (!word.includes("/")) return false;
	// Quotes a shell would take out, taken out before the path is placed.
	return STANDS_ALONE.test(word)
		? written(word.replace(/['"\\]/g, ""))
		: !FROM_HOME.test(word);
}

/** How a repository's settings are read, where it isn't as pi's git runs. */
export interface Reading {
	/** Git's answer to the listing; git's own by default. */
	readonly read?: GitRead;
	/** The environment git runs in; this process's by default. */
	readonly env?: NodeJS.ProcessEnv;
	/**
	 * Whether a path named whole is one a sandboxed command can write:
	 * none by default.
	 */
	readonly written?: (path: string) => boolean;
}

/** Whether `key` names a program by a name a repository chooses. */
function namesByName(key: string): boolean {
	return (
		ALIAS.test(key) ||
		HOOK_COMMAND.test(key) ||
		TURNED_OFF.some(([off]) => off === key) ||
		NAMED.some(([named]) => named.test(key))
	);
}

/** A setting's name that reads the same in a shell and in a sentence. */
const PLAIN = /^[A-Za-z0-9_.=:/@+-]+$/;

/** `value` as one word of a shell command. */
const quoted = (value: string) => `'${value.replaceAll("'", "'\\''")}'`;

/**
 * Git's arguments for a repository whose own settings a sandboxed
 * command can write, or why git won't run there. `repository` is what
 * names it to git (`--git-dir=…`, with `--work-tree=…` for a tree), and
 * `top` what a refusal calls it. `print` is what a git that waits
 * before it starts must find unchanged ({@link printOf}).
 */
export function ownSettingsAside(
	top: string,
	repository: readonly string[],
	{ read = gitReads, env = process.env, written = () => false }: Reading = {},
):
	| { readonly args: readonly string[]; readonly print: string }
	| { readonly refused: string } {
	const listing = read([
		"--no-pager",
		"-c",
		"core.fsmonitor=false",
		...repository,
		"config",
		"--list",
		"--show-scope",
		"-z",
	]);
	if (listing === undefined) {
		return {
			refused: `${top}'s settings couldn't be read, and on a cloud room a sandboxed command can write them, so git won't run there for pi outside the sandbox.`,
		};
	}
	const settings = settingsOf(listing);
	const theirs = ({ scope, key, value }: Setting) =>
		OWN_SCOPES.has(scope) || leadsIntoTree(key, value, written);
	const own = settings.filter(theirs);
	const machine = settings.filter((setting) => !theirs(setting));
	const machines = (key: string) =>
		machine.filter((setting) => setting.key === key).at(-1)?.value;

	// One program under two names: both are set, so neither of the
	// repository's is the one git takes.
	const gpg =
		machines("gpg.openpgp.program") ?? machines("gpg.program") ?? "gpg";
	const set: Array<readonly [key: string, value: string]> = [
		["core.fsmonitor", "false"],
		["core.hookspath", machines("core.hookspath") ?? NO_HOOKS],
		// `GIT_SSH_COMMAND` outranks this either way; `GIT_SSH` doesn't.
		[
			"core.sshcommand",
			machines("core.sshcommand") ??
				(env.GIT_SSH ? quoted(env.GIT_SSH) : "ssh"),
		],
		// `GIT_ASKPASS` outranks this either way; `SSH_ASKPASS`, which git
		// asks only where this is unset, doesn't (council 000001, F9).
		["core.askpass", machines("core.askpass") ?? env.SSH_ASKPASS ?? ""],
		["gpg.program", gpg],
		["gpg.openpgp.program", gpg],
		...SHIPPED.map(
			([key, program]) => [key, machines(key) ?? program] as const,
		),
		// An empty helper drops every one read before it, whatever address
		// it was for; the machine's follow it, each for its own address.
		["credential.helper", ""],
		...machine
			.filter(({ key }) => HELPER.test(key))
			.map(({ key, value }) => [key, value] as const),
	];

	const unsettable: string[] = [];
	const seen = new Set<string>();
	for (const { key } of own) {
		if (seen.has(key) || setEveryRun(key)) continue;
		seen.add(key);
		const hook = HOOK_COMMAND.exec(key)?.[1];
		// The command line reads a name up to its first `=`, so one holding
		// an `=` would set another setting and leave this one as it was.
		if (key.includes("=")) {
			if (namesByName(key)) unsettable.push(key);
			continue;
		}
		if (ALIAS.test(key)) {
			set.push([key, machines(key) ?? NO_ALIAS]);
			continue;
		}
		if (hook !== undefined) {
			const ours = machines(key);
			set.push(
				ours === undefined ? [`hook.${hook}.enabled`, "false"] : [key, ours],
			);
			continue;
		}
		const off = TURNED_OFF.find(([each]) => each === key)?.[1];
		if (off !== undefined) {
			set.push([key, machines(key) ?? off]);
			continue;
		}
		const taken = NAMED.find(([named]) => named.test(key))?.[1];
		if (taken === undefined) continue;
		// Every value the repository gives it, since git may take any.
		const given = own.filter((each) => each.key === key);
		const ours = machines(key);
		const harmless = KNOWN_HARMLESS.find(([known]) => known.test(key))?.[1];
		const kept = (each: string) =>
			each === ours || (harmless?.includes(each) ?? false);
		if (taken === "last" && ours !== undefined) set.push([key, ours]);
		else if (!given.every((each) => kept(each.value))) unsettable.push(key);
		else if (taken === "last") set.push([key, given.at(-1)?.value ?? ""]);
	}

	// The same for one of the machine's own, which would be dropped.
	const unsaid = set.map(([key]) => key).filter((key) => key.includes("="));
	const keys = [...new Set([...unsettable, ...unsaid])].sort();
	if (keys.length > 0) {
		const them = keys.length === 1 ? "it" : "them";
		// A name is the repository's to write, so one that reads otherwise
		// in a shell or a sentence is never said back (council 000001, F31).
		const plain = keys.filter((key) => PLAIN.test(key));
		const hidden = keys.length - plain.length;
		const said = [
			...plain,
			...(hidden > 0 ? [`${hidden} whose name can't be said here`] : []),
		].join(", ");
		const how =
			plain[0] === undefined
				? "`git config --local --list` shows them"
				: `\`git config --unset-all ${plain[0]}\``;
		return {
			refused: `${top}'s settings, as git reads them there, name a program for ${said}, and on a cloud room a sandboxed command can write a repository's own settings and its working tree, so git won't run there for pi outside the sandbox: nothing on git's command line puts ${them} aside. Unset ${them} (${how}), or have the machine's own settings name the same program by its whole path.`,
		};
	}
	return {
		args: [
			"--no-pager",
			...set.flatMap(([key, value]) => ["-c", `${key}=${value}`]),
		],
		print: printOf(listing),
	};
}
