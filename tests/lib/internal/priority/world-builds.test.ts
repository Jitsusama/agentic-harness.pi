/**
 * Where World builds: refused on the person's own machine, naming a
 * lent builder or a room, and left alone everywhere else and for
 * anything that only reads.
 */

import { describe, expect, it } from "vitest";
import {
	lentBuilderCall,
	worldBuildOf,
	worldBuildRefusal,
} from "../../../../lib/internal/priority/world-builds.ts";

const home = "/home/joel";
const tree = `${home}/world/trees/fix/src`;
const inTree = { home, cwd: `${tree}/areas/tools`, machine: "optimus" };
const inSrc = { home, cwd: `${home}/src/core.nix`, machine: "optimus" };

const TEC_BUILDS = [
	"tec build //areas/tools/x:y",
	"tec test //areas/tools/x/...",
	"tec install //a:b",
	"timeout 3000 tec build //a:b 2>&1 | tail -5",
	"cd ~/world/trees/fix/src && tec --verbose build //a:b",
	"bash -c 'tec test //a:b'",
	"find . -name BUILD -exec tec build {} +",
	"/usr/bin/nice tec build //a:b",
	"nice -n 19 tec build //a:b",
	"ionice -c 3 tec build //a:b",
	"nohup tec build //a:b",
	"timeout -s KILL 600 tec build //a:b",
	"systemd-run --user --scope tec build //a:b",
	"jobs-broker run --quest X -- tec build //a:b",
	"stdbuf -o L tec build //a:b",
	"/run/current-system/sw/bin/timeout 60 tec test //a:b",
	"env -C /tmp tec build //a:b",
	// An option's folder named for a builder, or a sender, hides nothing.
	"env -C ~/world/trees/fix/src/nix tec build //a:b",
	"env -C /tmp/ssh tec build //a:b",
	"/usr/bin/nice nix shell nixpkgs#jq -c tec build //a:b",
	// A shell's body under a wrapper the queue doesn't strip.
	"jobs-broker run -- bash -c 'tec build //a:b'",
	"/usr/bin/nice sh -c 'tec test //a:b'",
	"env -C /tmp bash -c 'tec build //a:b'",
	"watch -n 60 tec build //a:b",
	"strace -f tec build //a:b",
	"systemd-inhibit --what=idle tec test //a:b",
	"xargs -n 1 tec build < targets",
	// A verb that ends at a redirect, with no space before it.
	"tec build>log",
	"tec test>/tmp/out 2>&1",
	"tec test<targets",
	"/usr/bin/nice ~/.bin/tec build //a:b",
	// A sender's name given as an option's value sends nothing away.
	"env -C ssh tec build //a:b",
	"jobs-broker run --quest ssh -- tec build //a:b",
	// Wrappers that hand their quoted words to a shell.
	"watch -n 60 'tec build //a:b'",
	"flock /tmp/l -c 'tec build //a:b'",
	"nice watch 'tec test //a:b'",
	"parallel tec build ::: //a:b //c:d",
	"chronic tec build //a:b",
	"flock -xn /tmp/l tec build //a:b",
] as const;

const NIX_BUILDS = [
	"nix build .#checks.x86_64-linux.lint",
	"nix flake check",
	"nix --option tarball-ttl 86400 build .#x",
	"nix-build -A x",
	"nice nix build .#x",
	"/usr/bin/ionice -c 3 nix flake check",
	"timeout -s KILL 600 nix build .#x",
	"systemd-run --user --scope nix-build -A x",
	"sudo -u mosh nix build .#x",
	"/usr/bin/flock -xn /tmp/l nix build .#x",
	"flock -w5 /tmp/l nix build .#x",
] as const;

const NIX_NAMING_WORLD = [
	"nix build ~/world/trees/fix/src/areas/tools#x",
	"nom build ~/world/trees/fix/src/areas/tools#x",
	"cd '/home/joel/world/trees/fix/src' && nix build .#x",
	"cd ~/world/trees/fix/src && nix-offload there --here",
	"cd ~/world/trees/fix/src && nix-fast-build --flake .#checks",
	"(cd ~/world/trees/fix/src && nix build .#x)",
	"cd ~/world/trees/fix/src >/dev/null 2>&1 && nix build .#x",
	"X=$(cd ~/world/trees/fix/src && nix build .#x)",
	"pushd ~/world/trees/fix/src && nix build .#x",
	"nix flake check $HOME/world/trees/fix/src/areas/tools",
	"cd ~/world/trees/fix/src/areas/tools && nix build .#x",
	"nix build path:/home/joel/world/trees/fix/src#x",
	"nice nom build ~/world/trees/fix/src/areas/tools#x",
	// A wrapper that moves the build into World, from outside it.
	"env -C ~/world/trees/fix/src nix build .#x",
	"direnv exec ~/world/trees/fix/src nix build .#x",
	"systemd-run --user --scope --working-directory=/home/joel/world/trees/fix/src nix build .#x",
	"env -C ../../world/trees/fix/src nix build .#x",
	"systemd-run --user --scope --working-directory=../../world nix build .#x",
	// Round 000015 on #2768: a property, a folder only the shell works
	// out, grouped and shortened options, and a tree run inside.
	"systemd-run --user --scope -p WorkingDirectory=/home/joel/world/trees/fix/src nix build .#x",
	"systemd-run --user --property=WorkingDirectory=~/world/trees/fix/src nix build .#x",
	"env -C ~/world/trees/$T/src nix build .#x",
	'direnv exec "$HOME/world/trees/$TREE/src" nix build .#x',
	"env -iC ~/world/trees/fix/src nix build .#x",
	"env --chd ~/world/trees/fix/src nix build .#x",
	"bwrap --bind ~/world/trees/fix/src /src --chdir /src nix build .#x",
	"chroot ~/world/trees/fix/src nix build .#x",
	"systemd-run --user -p 'WorkingDirectory=~/world/trees/fix/src' nix build .#x",
	"env -vC/home/joel/world/trees/fix/src nix build .#x",
	// A bwrap with no --chdir runs at the caller's path, bound from World.
	'bwrap --bind ~/world/trees/fix/src "$PWD" nix build .#x',
	"bwrap --bind ~/world/trees/fix/src /home/joel/src/core.nix nix build .#x",
	// Round 000001 on #2772: the caller's folder spelled as the shell
	// reads it, a mount at the root, a wrapper's move before bwrap, the
	// last mount winning, and an overlay.
	"bwrap --bind ~/world/trees/fix/src ~/src/core.nix nix build .#x",
	'bwrap --bind ~/world/trees/fix/src "$PWD"/ nix build .#x',
	"bwrap --bind ~/world/trees/fix/src /home/joel/src/core.nix/ nix build .#x",
	"bwrap --bind ~/world / nix build .#x",
	"env -C /tmp bwrap --bind ~/world/trees/fix/src /tmp nix build .#x",
	"bwrap --bind /tmp/y /home/joel --bind ~/world/trees/fix/src /home/joel/src/core.nix nix build .#x",
	'bwrap --overlay-src ~/world/trees/fix/src --tmp-overlay "$PWD" nix build .#x',
	// Round 000005 on #2775: a sure World mount before one it can't read,
	// a relative folder outside read from where bwrap was started, and a
	// wrapper inside bwrap moving into a World mount.
	'bwrap --bind ~/world/trees/fix/src /home/joel/src/core.nix --bind /tmp/y "$TMPDIR" nix build .#x',
	"env -C /home/joel bwrap --bind world/trees/fix/src /home/joel nix build .#x",
	"bwrap --bind ~/world/trees/fix/src /src env -C /src nix build .#x",
	// Round 000008 on #2776: a quoted inside with a space, which reaches
	// the reader empty; a relative folder mounted from a folder in doubt;
	// bwrap's HOME where no mount holds the caller's folder; and a
	// relative inside, which bwrap reads from its root.
	'bwrap --bind ~/world/trees/fix/src /home/joel/src/core.nix --bind /tmp/y "/tmp/a b" nix build .#x',
	'env -C "$T" bwrap --bind world/trees/fix/src "$PWD" nix build .#x',
	"env -C /tmp bwrap --bind ~/world/trees/fix/src /home/joel nix build .#x",
	"bwrap --bind ~/world/trees/fix/src home/joel/src/core.nix nix build .#x",
	// Round 000013 on #2779: a relative source below bwrap's --chdir from a
	// folder in doubt, an inner wrapper's relative folder, a HOME the shell
	// gives bwrap, and a HOME fallen back on where the source holding the
	// caller's folder lacks it (round 000008 on #2782, D).
	'env -C "$T" bwrap --bind world/trees/fix/src /src --chdir /src/a nix build .#x',
	"bwrap --bind /tmp/y /home/joel/src/core.nix --bind ~/world/trees/fix/src /home/joel/src/core.nix/sub env --chdir sub nix build .#x",
	"HOME=/tmp/h bwrap --bind ~/world/trees/fix/src /tmp/h nix build .#x",
	"env HOME=/tmp/h bwrap --bind ~/world/trees/fix/src /tmp/h nix build .#x",
	"bwrap --bind ~/world/trees/fix/src /home/joel --bind /tmp/empty /home/joel/src nix build .#x",
	// Round 000005 on #2779: a two-value option bwrap's list lacked, and
	// an option newer than bwrap 0.13.1, before the mounts.
	"bwrap --chmod 0755 /tmp --bind ~/world/trees/fix/src /src --chdir /src nix build .#x",
	"bwrap --newer-than-these --bind ~/world/trees/fix/src /src --chdir /src nix build .#x",
	// Round 000008 on #2782: a folder bound from a descriptor, a link
	// bwrap's --chdir follows, options read from a descriptor, and an
	// inner --chdir past an option bwrap's list lacks.
	"bwrap --bind-fd 3 /src --chdir /src nix build .#x 3<~/world/trees/fix/src",
	"bwrap --bind ~/world/trees/fix/src /src --symlink /src /w --chdir /w nix build .#x",
	"bwrap --args 3 nix build .#x 3<args.bin",
	// Round 000013 on #2787: a bind through a link made before it, and a
	// World folder a redirect alone names.
	"bwrap --dir /src --symlink src /x --bind ~/world/trees/fix/src /x/a --chdir /src/a nix build .#x",
	"nix build .#x <~/world/trees/fix/src/in",
	// A HOME= word that is flock's lock file, not the HOME bwrap is given,
	// and a World tree at bwrap's root, where it falls back to running.
	"flock HOME=/tmp bwrap --bind ~/world/trees/fix/src /home/joel --bind /tmp/empty /home/joel/src nix build .#x",
	"bwrap --bind ~/world/trees/fix/src / --bind /tmp/e /home nix build .#x",
	// Round 000022 on #2789: a link onto the caller's folder (a), a mount
	// climbing out past a link (b), a link onto a folder only the shell
	// names (c), and a root under a caller's folder bwrap may leave
	// unmade, or a HOME it may unset (d).
	'bwrap --bind ~/world/trees/fix/src /w --symlink /w "$PWD" nix build .#x',
	"bwrap --bind /tmp/e /src/sub --symlink /src/sub /l --bind ~/world/trees/fix/src /l/../sub --chdir /src/sub nix build .#x",
	'bwrap --bind ~/world/trees/fix/src /w --symlink /w "$T" nix build .#x',
	"bwrap --bind ~/world/trees/fix/src / --bind /tmp/h /home --bind-try /tmp/e /home/joel/src/core.nix nix build .#x",
	"bwrap --bind ~/world/trees/fix/src / --bind /tmp/h /home/joel --unsetenv HOME nix build .#x",
	"bwrap --newer-than-these --bind ~/world/trees/fix/src /home/joel/src/core.nix env --chdir /tmp nix build .#x",
	"/usr/bin/nice nix-fast-build --flake ~/world/trees/fix/src#checks",
	// A folder climbing past a link may be anywhere below a mount, World
	// under the root's, and a mount past a link in doubt may be anywhere
	// (round 000036 on #2789, F4 and F2).
	"bwrap --ro-bind / / --symlink usr/lib /lib64 --chdir /home/joel env -C world/trees/fix/src/a/.. nix build .#x",
	"bwrap --ro-bind / / --symlink usr/lib /lib64 --chdir home/joel/world/trees/fix/src/a/.. nix build .#x",
	"bwrap --bind ~/world/trees/fix/src / --symlink /tmp/s /home/x/../joel/src --bind /tmp/c /home/joel/src/core.nix --bind /tmp/hh /tmp --setenv HOME /tmp/h nix build .#x",
	// A try-bind may leave the mount before it in place, a tmpfs hides
	// the caller's folder, and a quoted or HOME climb is still a climb.
	'bwrap --bind ~/world/trees/fix/src "$PWD" --bind-try /tmp/missing "$PWD" nix build .#x',
	"bwrap --bind ~/world/trees/fix/src / --bind /tmp/c /home/joel/src/core.nix --bind /tmp/h /tmp/h --setenv HOME /tmp/h --tmpfs /home nix build .#x",
	'bwrap --bind /tmp/e /src/sub --symlink /src/sub /l --bind ~/world/trees/fix/src "/l/.."/sub --chdir /src/sub nix build .#x',
	"bwrap --bind ~/world/trees/fix/src /home/joel/src/core.nix --bind-try /tmp/missing /home/joel/src/core.nix nix build .#x",
	// A quoted source, and a link a later tmpfs hides (round 000006 on
	// #2794, F2 and F1).
	'bwrap --bind "/home/joel/world" "$T" nix build .#x',
	"bwrap --symlink /src /tmp/l --tmpfs /tmp --bind ~/world/trees/fix/src /tmp/l --chdir /tmp/l nix build .#x",
	"bwrap --bind ~/world/trees/fix/src /src --symlink /src/sub /l --setenv HOME /l/.. --bind /tmp/c /home/joel/src/core.nix nix build .#x",
	// A World tree bound past more places than are walked after an option
	// bwrap's list lacks (round 000005 on #2789, A).
	`bwrap --newer-than-these ${"--ro-bind /tmp/e /tmp/e ".repeat(20)}--bind ~/world/trees/fix/src /home/joel/src/core.nix nix build .#x`,
] as const;

const LEFT_ALONE = [
	"tec query //a/...",
	"tec --help build",
	"nix eval --raw .#x.drvPath",
	"nix path-info .#x",
	"nix derivation show .#x",
	"echo 'tec build //a:b'",
	"nix-offload there --changed",
	"nix-offload there --run -- tec build //a:b",
	"ssh room tec build //a:b",
	"nice ssh room tec build //a:b",
	"/usr/bin/timeout 600 nix-offload there --run -- tec build //a:b",
	"nohup tec query //a/...",
	"/usr/bin/nice /usr/bin/ssh room tec build //a:b",
	// A folder named for a verb is a search, not a build.
	"timeout 30 rg tec build/",
	"jobs-broker run -- ssh room bash -c 'tec build //a:b'",
	"git log --grep 'nix build'",
	"nix build --help",
	"cd ~/src/mycelium && nix build .#x",
	"nix build github:Jitsusama/mycelium/abc#checks.x",
	"nix build nixpkgs#hello",
	"nix build path:/home/joel/src/core.nix#x",
	"nix build git+file:///home/joel/src/core.nix#x",
	// The integration cell's Mac builds, typed from a World folder.
	`timeout 900 ssh -o BatchMode=yes equilibrius 'nix build --no-link "github:Jitsusama/mycelium/abc#checks.aarch64-darwin.mycelium" > /tmp/x.out 2>&1'`,
	// A sender after a wrapper's option that takes no value sends away.
	"env -i ssh room tec build //a:b",
	"timeout --foreground 60 ssh room tec build //a:b",
	"timeout -s KILL 60 ssh room tec build //a:b",
	"systemd-run --user --scope ssh room tec build //a:b",
	"sudo -E nice -n 5 ssh room tec build //a:b",
] as const;

/**
 * A Nix build outside World whose wrapper's words name World without
 * moving it there (round 000001 on #2765, G).
 */
const NAMING_WORLD_IN_PLACE = [
	"WORLD=~/world/trees/fix/src nix build .#x",
	"env WORLD=~/world/trees/fix/src nix build .#x",
	"flock ~/world/.lock nix build .#x",
	"timeout 60 flock /home/joel/world/.lock nix build .#x",
	"systemd-run --user -p WorkingDirectory=/home/joel/src/x nix build .#x",
	"bwrap --ro-bind ~/world /world --chdir /tmp nix build .#x",
	"bwrap --setenv WORLD ~/world/trees/fix/src nix build .#x",
	"bwrap --bind ~/world/trees/fix/src /home/joel/src/core.nix --bind /tmp/y /home/joel nix build .#x",
	// A mount in doubt below a folder World is never in (round 000036 on
	// #2789, F4).
	'bwrap --ro-bind /nix /nix --bind /tmp/x "$T" --chdir /nix/store nix build .#x',
	// A folder bound onto itself stays where it was (round 000006 on
	// #2794, F3).
	'bwrap --ro-bind / / --bind "$TMPDIR" "$TMPDIR" nix build .#x',
	// A builder's own folder option moves no wrapper (round 000001 on
	// #2772, E).
	"env nix-fast-build --chdir ../../world/trees/fix/src",
] as const;

/** A zone's dev environment built here, by dev or by Nix, however wrapped. */
const DEV_ENV_BUILDS = [
	"dev up",
	"dev up --bare",
	"timeout 1200 dev up --bare 2>&1 | tail -5",
	"cd system/scm/delta && dev up",
	"/usr/bin/env dev up",
	"/usr/bin/timeout 600 dev up --bare",
	"env -- dev up",
	"dev --verbose up",
	"jobs-broker run -- dev up --bare",
	"nix develop",
	"nix develop -c make",
	"nix print-dev-env .#default",
	"nix shell .#tools -c true",
	"nix --option tarball-ttl 86400 develop",
	"/usr/bin/env nix develop",
	"/usr/bin/timeout 600 nix print-dev-env",
	"env -- nix shell .#tools -c true",
	"nice -n 5 nohup nix develop",
	"jobs-broker run -- nix develop -c make",
	"nix develop --override-input nixpkgs github:NixOS/nixpkgs",
	"nix develop --profile /tmp/p",
	"nix develop -c psql -h localhost",
	"/usr/bin/ionice -c 3 nix develop",
	"ionice -c 3 dev up",
	// An option's folder hides nothing, and each dev past a wrapper is read.
	"env -C /tmp/dev dev up",
	"env -C /usr/bin/dev dev up",
	"/usr/bin/timeout -s KILL 600 dev up",
	"/usr/bin/env -u VAR nix develop",
	"env -C /dir dev up",
	"systemd-run --unit x dev up",
	"stdbuf -o L nix develop",
	"jobs-broker run --quest X -- dev up",
	"nix develop --override-flake nixpkgs github:o/r",
	"nix develop --system x86_64-linux",
	"nix develop --some-setting value",
	"nix develop -f . shell",
] as const;

/** Dev environments built elsewhere, or asked about, or another verb. */
const DEV_ENV_LEFT = [
	"dev up --help",
	"dev tree list",
	"dev cd x",
	"git commit -m 'dev up'",
	"echo dev up later",
	"nix-offload there --run -- dev up",
	"ssh room dev up",
	"nix shell nixpkgs#git -c git status",
	"nix develop github:o/r#x -c true",
	"nix develop --help",
	"make -C dev up",
	"docker compose -p dev up -d",
	"npm run dev -- up",
	"mkdir dev up",
	"timeout 60 ssh room dev up",
	"/usr/bin/env nix-offload there --run -- dev up",
	"timeout 60 ssh room nix develop",
	"nix develop -f ~/src/x/default.nix shell",
	"nix develop --impure github:o/r -c true",
] as const;

describe("a World build on the person's machine", () => {
	it.each(TEC_BUILDS)("is refused for tec: %s", (command) => {
		const reason = worldBuildRefusal(command, inSrc);
		expect(reason, "refused wherever it stands").toMatch(/builds World on/u);
		expect(reason).toContain("mesh_sprout");
	});

	it.each(NIX_BUILDS)("is refused for nix in a World tree: %s", (command) => {
		const reason = worldBuildRefusal(command, inTree);
		expect(reason).toContain("nix-offload there --changed");
	});

	it.each(NIX_NAMING_WORLD)("is refused naming World: %s", (command) => {
		expect(worldBuildRefusal(command, inSrc), command).toContain(
			"lent builder",
		);
	});

	it.each(LEFT_ALONE)("is left alone as a read: %s", (command) => {
		expect(worldBuildRefusal(command, inTree)).toBeUndefined();
	});

	it.each(NAMING_WORLD_IN_PLACE)(
		"is left alone where it stands: %s",
		(command) => {
			expect(worldBuildOf(command, inSrc), command).toBeUndefined();
		},
	);

	it("leaves a Nix build outside World alone", () => {
		expect(worldBuildRefusal("nix build .#x", inSrc)).toBeUndefined();
		expect(
			worldBuildRefusal("nixos-rebuild build --flake .#optimus", inSrc),
		).toBeUndefined();
	});

	it.each(["path:.#x", "path:./areas#x", "git+file:.#x", "path:$PWD#x"])(
		"counts %s as the flake where it stands",
		(flake) => {
			expect(worldBuildOf(`nix build ${flake}`, inTree)?.by).toBe("nix");
		},
	);

	it("keeps a subshell's cd to the subshell", () => {
		const out = "(cd ~/src/core.nix && nix build .#y); nix build .#x";
		expect(worldBuildOf(out, inTree)?.run).toBe("nix build .#x");
		const away = "(cd ~/world/trees/fix/src); nix build .#x";
		expect(worldBuildOf(away, inSrc)).toBeUndefined();
	});

	it("follows each cd to where the build runs", () => {
		const away =
			"cd ~/world/trees/fix/src && nix eval .#x; cd ~/src/core.nix && nix build .#y";
		expect(
			worldBuildRefusal(away, inSrc),
			"a build after a cd out",
		).toBeUndefined();
		const back =
			"cd ~/src/core.nix && nix build .#y; cd ~/world && nix build .#x";
		expect(worldBuildOf(back, inSrc)?.run).toBe("nix build .#x");
		expect(
			worldBuildOf("cd && nix build .#x", inTree),
			"cd alone goes home",
		).toBeUndefined();
		expect(
			worldBuildOf("cd /tmp; bash -c 'nix build .#x'", inTree),
			"a shell started after the cd",
		).toBeUndefined();
		expect(worldBuildOf("cd ~/world; bash -c 'nix build .#x'", inSrc)?.by).toBe(
			"nix",
		);
	});

	it.each(DEV_ENV_BUILDS)("is refused for a zone's dev env: %s", (command) => {
		const reason = worldBuildRefusal(command, inTree);
		expect(reason, "refused in a World tree").toContain("home line");
		expect(reason, "not the cores' night").not.toContain("load to 38");
		expect(reason).toContain("mesh_sprout");
	});

	it.each(DEV_ENV_LEFT)("leaves a dev env alone: %s", (command) => {
		expect(worldBuildRefusal(command, inTree)).toBeUndefined();
	});

	it("leaves dev up and nix develop outside World alone", () => {
		expect(worldBuildRefusal("dev up", inSrc), "dev up").toBeUndefined();
		expect(worldBuildRefusal("nix develop", inSrc), "develop").toBeUndefined();
		expect(
			worldBuildRefusal(`nix shell nixpkgs#jq -c jq . ${tree}/a.json`, inSrc),
			"a World path given to the program within",
		).toBeUndefined();
	});

	it("refuses a Nix dev env naming a World flake from outside World", () => {
		const reason = worldBuildRefusal(`nix develop ${tree}#x`, inSrc);
		expect(reason, "named by its path").toContain("home line");
	});

	it("leaves every other machine alone", () => {
		const room = { ...inTree, machine: "v2s-gcp-provider-pur3w9" };
		expect(worldBuildRefusal("tec build //a:b", room)).toBeUndefined();
		expect(worldBuildRefusal("nix build .#x", room)).toBeUndefined();
	});

	it("quotes what it refuses, cut short when long", () => {
		const long = `tec build //${"a".repeat(300)}:b`;
		const reason = worldBuildRefusal(long, inSrc) ?? "";
		expect(reason.startsWith("`tec build //aaa"), reason).toBe(true);
		expect(reason).toContain("...` builds World");
	});

	const SENT = `nix-offload there "$drv^*"`;
	it.each([
		["nix build .#x", `drv=$(nix eval --raw .#x.drvPath) && ${SENT}`],
		[
			"nix build -L .#checks.x86_64-linux.unit",
			`drv=$(nix eval --raw .#checks.x86_64-linux.unit.drvPath) && nix-offload there -L "$drv^*"`,
		],
		[
			"nix build --print-build-logs -L --keep-going --print-out-paths --no-link .#x",
			`drv=$(nix eval --raw .#x.drvPath) && nix-offload there -L --keep-going --print-out-paths "$drv^*"`,
		],
		["nix build .#x 2>&1", `drv=$(nix eval --raw .#x.drvPath) && ${SENT} 2>&1`],
		["  nix build   .#x  ", `drv=$(nix eval --raw .#x.drvPath) && ${SENT}`],
	])(
		"sends a plain Nix build of one attribute to a lent builder: %s",
		(command, sent) => {
			expect(lentBuilderCall(command, inTree)).toBe(sent);
			expect(worldBuildRefusal(sent, inTree), "what is sent").toBeUndefined();
		},
	);

	it("sends one that moves into World or names it, from outside", () => {
		const outside = { ...inTree, cwd: "/tmp" };
		expect(
			lentBuilderCall("cd ~/world/trees/fix/src && nix build .#x", outside),
		).toBe(
			`cd ~/world/trees/fix/src && drv=$(nix eval --raw .#x.drvPath) && ${SENT}`,
		);
		expect(lentBuilderCall("nix build ~/world/trees/fix/src#x", outside)).toBe(
			`drv=$(nix eval --raw ~/world/trees/fix/src#x.drvPath) && ${SENT}`,
		);
	});

	it.each([
		["with nothing named", "nix build"],
		["of two attributes", "nix build .#x .#y"],
		["of a flake with no attribute named", "nix build ."],
		["of an attribute with a second mark in it", "nix build .#x#y"],
		["with a link named", "nix build -o out .#x"],
		["with an option it does not know", "nix build --impure .#x"],
		["with a step after it", "nix build .#x && echo done"],
		["into a pipe", "nix build .#x | cat"],
		["with its output kept", "nix build .#x > log"],
		["with a word in quotes", 'nix build ".#x"'],
		["of every output by a pattern", "nix build .#x^*"],
		["with a setting of its own", "FOO=1 nix build .#x"],
		["by nom", "nom build .#x"],
		["by nix-build", "nix-build -A x"],
		["that is a check of the flake", "nix flake check"],
		["by tec", "tec build //a:b"],
		["of a dev environment", "nix develop"],
		["in a folder only the shell can name", 'cd "$TREE" && nix build .#x'],
	])("sends none %s, which stays refused", (_what, command) => {
		expect(lentBuilderCall(command, inTree)).toBeUndefined();
	});

	it("sends none that is no build of World, or on another machine", () => {
		expect(
			lentBuilderCall("nix build .#x", { ...inTree, cwd: "/tmp" }),
			"outside World",
		).toBeUndefined();
		expect(
			lentBuilderCall("nix build .#x", { ...inTree, machine: "a-room" }),
			"another machine",
		).toBeUndefined();
	});

	it("says which tool builds", () => {
		expect(worldBuildOf("tec build //a:b", inSrc)).toEqual({
			run: "tec build //a:b",
			by: "tec",
		});
		expect(worldBuildOf("nix build .#x", inTree)?.by).toBe("nix");
	});
});
