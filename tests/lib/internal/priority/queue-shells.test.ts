import { describe, expect, it } from "vitest";
import { kindOf } from "../../../../lib/internal/priority/queue.ts";

describe("the heavy work a shell's quoted words or a merge gate's check runs", () => {
	it("reads a build a shell runs from its quoted words", () => {
		for (const build of [
			// Lean 000039 on #2709: a shell given the build as one quoted word.
			"bash -c 'tec build //a:b'",
			"timeout 600 bash -lc 'cd x && nix build .#y'",
			'sh -ec "pnpm test"',
			"/bin/bash -o pipefail -c 'cargo build 2>&1 | tail'",
			"bash --norc -c 'make -j8'",
			"sudo -u x bash -c 'tec build //a:b'",
			"x=$(bash -c 'tec build //a:b')",
			"bash -c \"sh -c 'tec build //a:b'\"",
			'bash -c "cd \\"$D\\" && tec build //a:b"',
			"systemd-run --user --scope -- bash -c 'tec build //a:b'",
			"cd x; bash -c 'tec build //a:b' > log 2>&1",
			// Lean 000004 on #2715, C: options after c, shopt's, and $'...'.
			"sh -ce 'make -j8'",
			"bash -O globstar -c 'tec build //a:b'",
			"bash +o history -c 'cargo build'",
			"bash -c $'cd x\\ntec build //a:b'",
			"bash -c $'tec build \\'//a:b\\''",
			// Round 000001 on #2765, H: past a wrapper the queue doesn't strip.
			"jobs-broker run -- bash -c 'tec build //a:b'",
			"/usr/bin/nice sh -c 'tec build //a:b'",
			"env -C /tmp bash -c 'tec build //a:b'",
			"watch -n 60 'tec build //a:b'",
			"flock /tmp/l -c 'tec build //a:b'",
		]) {
			expect(kindOf(build), build).toBe("build");
		}
	});

	it("reads a merge gate's check as a build", () => {
		for (const build of [
			// 76BFA599, 3 December: three gates' checks evaluated here at once.
			"bash ~/x/merge-gate-main3.sh check --there f2545bd6",
			"./main-gate.sh check --there 2ccc277b",
			"sh merge-gate-main.sh check --there ce785801 > log 2>&1",
			"timeout 3600 merge-gate.sh check",
			"gate.sh check //home/joel-gerber",
			// Lean 000013 on #2715: a name of more words before gate.
			"./pre-merge-gate.sh check",
			"harness-merge-gate.sh check --there x",
		]) {
			expect(kindOf(build), build).toBe("build");
		}
	});

	it("reads a shell's quoted words only where that shell runs here", () => {
		for (const light of [
			`echo "bash -c 'tec build //a:b'"`,
			"echo bash -c 'tec build //a:b'",
			"nix-offload there --run -- bash -c 'tec build //a:b'",
			"ssh host bash -c 'tec build //a:b'",
			"ls # bash -c 'tec build //a:b'",
			"cat <<'EOF' > x.sh\nbash -c 'tec build //a:b'\nEOF",
			"bash -c 'echo tec build is slow'",
			"bash -c 'ls -la'",
			`grep "bash -c 'nix build'" x`,
			"bash x.sh -c 'nix build'",
			"bash -O globstar -c 'ls **/x'",
			"bash -c $'echo tec build'",
			"jobs-broker run -- ssh host bash -c 'tec build //a:b'",
			"watch -n 60 'tec query //a/...'",
		]) {
			expect(kindOf(light), light).toBeUndefined();
		}
	});

	it("reads no check where a gate is only named, or asked how to call", () => {
		for (const light of [
			"cat merge-gate.sh check",
			"merge-gate.sh status",
			"vim merge-gate.sh",
			"bash merge-gate.sh checks",
			"git log merge-gate.sh check",
			// Lean 000004 on #2715, A: gate as a word of the name, and help.
			"./navigate.sh check",
			"bash ~/x/gateway-health.sh check",
			"merge-gate.sh check --help",
		]) {
			expect(kindOf(light), light).toBeUndefined();
		}
	});

	it("reads a shell's long options in one way", () => {
		const many = (word: string) =>
			Array.from({ length: 20_000 }, () => word).join(" ");
		const started = performance.now();
		// 1OGSE7 on #2716: an option's word read as an option too doubles
		// the readings with each pair.
		expect(kindOf(`sh ${many("-o")} x`)).toBeUndefined();
		expect(kindOf(`bash ${many("-O")} -c x`)).toBeUndefined();
		// About 60 ms alone on 3 December, where twenty pairs read both ways
		// took seconds.
		expect(performance.now() - started).toBeLessThan(3000);
	});

	it("asks about eight shells a command runs, and no more", () => {
		// Lean 000039 on #2709: each shell asked about reads the command up
		// to it, so the cost grows with the square of their count.
		const asked = (count: number) =>
			Array.from({ length: count }, () => "echo sh -c 'a b'").join("; ");
		expect(kindOf(`${asked(7)}; bash -c 'tec build //a:b'`)).toBe("build");
		expect(kindOf(`${asked(8)}; bash -c 'tec build //a:b'`)).toBeUndefined();
	});
});
