#!/usr/bin/env python3
"""card-breaks.py: each one-line break of the ready line, on a copy of the crate, must turn a test red by an assertion."""
import os, shutil, subprocess, sys
lane = "/world/trees/wcjqsg-1205124927-1765835e"
zone = "/world/trees/w-qest-20261201-aczwx5/src/home/joel-gerber/dotfiles/modules/gateway-card"
work = f"{lane}/.tmp/card/brk"
BREAKS = {
    "k1 said at every read that works": ("src/watch.rs", "                if !self.ready {\n", "                if true {\n"),
    "k2 never marked as said": ("src/watch.rs", "                    self.ready = true;\n", ""),
    "k3 starts as said": ("src/watch.rs", "            ready: false,\n", "            ready: true,\n"),
    "k4 whole seconds": ("src/watch.rs", 'format!("ready in {} ms", ran.as_millis())', 'format!("ready in {} ms", ran.as_secs())'),
    "k5 another unit": ("src/watch.rs", '"ready in {} ms"', '"ready in {} s"'),
    "k6 another word": ("src/watch.rs", '"ready in {} ms"', '"reads in {} ms"'),
    "k7 a warning's mark": ("src/watch.rs", '                        "done",\n                        "success",\n                        format!("ready', '                        "caution",\n                        "success",\n                        format!("ready'),
    "k8 a warning's role": ("src/watch.rs", '                        "success",\n                        format!("ready', '                        "warning",\n                        format!("ready'),
    "k10 a turn counts from nothing": ("src/watch.rs", "self.heard(&read, began.elapsed())", "self.heard(&read, Duration::ZERO)"),
    "k11 a turn reads at another time": ("src/watch.rs", "let read = once(gateway, store, sign_in, now);", "let read = once(gateway, store, sign_in, Timestamp::now());"),
    "k12 rounded up": ("src/watch.rs", 'format!("ready in {} ms", ran.as_millis())', 'format!("ready in {} ms", (ran.as_secs_f64() * 1000.0).round())'),
    "k13 a turn counts from its own time": ("src/watch.rs", "self.heard(&read, began.elapsed())", "self.heard(&read, Instant::now().elapsed())"),
    "k9 said at a read that failed too": ("src/watch.rs", "            Err(failed) => {\n", '            Err(failed) => {\n                lines.push(line("done", "success", format!("ready in {} ms", ran.as_millis())));\n'),
}
red = 0
for name, (path, old, new) in BREAKS.items():
    shutil.rmtree(f"{work}/gateway-card", ignore_errors=True)
    shutil.copytree(zone, f"{work}/gateway-card")
    if not os.path.exists(f"{work}/terminal-kit"):
        os.symlink(f"{lane}/.tmp/card/terminal-kit", f"{work}/terminal-kit")
    p = f"{work}/gateway-card/{path}"
    s = open(p).read()
    if s.count(old) != 1:
        print(f"UNFOUND {name}: {s.count(old)}"); continue
    open(p, "w").write(s.replace(old, new))
    env = dict(os.environ, CARGO_TARGET_DIR=f"{lane}/.tmp/card/target-brk")
    r = subprocess.run(["cargo", "test"], cwd=f"{work}/gateway-card", env=env, capture_output=True, text=True)
    out = r.stdout + r.stderr
    failed = sorted({l.split()[1] for l in out.splitlines() if l.startswith("test ") and l.rstrip().endswith("FAILED")})
    asserted = "assertion" in out and "left:" in out
    built = "error[" not in out and "could not compile" not in out
    if r.returncode != 0 and failed and asserted and built:
        red += 1; print(f"RED {name}: {', '.join(f.split('::')[-1] for f in failed)}")
    else:
        print(f"SURVIVES {name}: rc={r.returncode} built={built} failed={failed}")
print(f"{red} of {len(BREAKS)} red")
