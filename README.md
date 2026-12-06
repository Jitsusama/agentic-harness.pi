# The Probes and Break Lists of #2836 and #2904

A branch with no parent, not for merging. It carries the tools seat
ACZWX5 used on a cloud room to land harness #2836 and #2904 (the
cloud guard's reading of scripts and heredocs), so that whoever takes
a follow-up need not write them again. They ran from a lane folder
that held checkouts side by side: `followup/` (the head), `harness3/`
(main), and `probe/` with links `fupw`, `h3w`, `mainw` and `a82` to
the guard's library of each. Paths inside the scripts name that lane;
change them to yours.

- `probe/`: the probes, run from that folder with
  `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --stack-size=4000
  FILE.mts ...`. `fuzz-files.mts`, `fuzz-files2.mts` and
  `fuzz-joined.mts COUNT SEED DIR MAIN` judge generated commands that
  run files and say what DIR lets by that MAIN asks about;
  `fuzz-more.mts` compares texts; `try-one.mts` and `steps-apart.mts`
  show one case's readings; the `cost-*.mts` probes time shapes.
  `one-run.sh SCRIPT` runs a script under bash with a stand-in gcloud
  and says whether the delete ran.
- `probe/here/`: the eight sets' runner and comparers (the sets
  themselves are on `jitsusama/heredoc-probe`).
- `tmp/`: the gate (`take-fup.sh`), the fuzz runners (`fup-fuzz.sh`,
  `wide-fuzz.sh`, `costs-late.sh`), the room's door (`let-in.sh`) and
  the one-line break lists (`brk-*.py`, `fup-breaks.py`, run by
  `run-brk-*.sh` and `fbrk.sh`): each break changes one line of the
  guard and must fail a row by an assertion.
- `tmp/runs/`: each script a test row claims bash ran, as it was run.
- `tmp/*.json`, `tmp/*.jsonl`: reduced cases the fuzzes found.

Owed after #2904 (merged as 18d301b8): the guard owner's term 1,
recorded by it as R-cloud-guard-sooner-reading-left-out-unsaid, LOW.
Past about a third of the reading sum the reading that ends a bracket
sooner is left out unsaid, so one file of 7,000,000 characters and
then a bracket a comment keeps open before a delete reads as nothing,
as on main; the ask is to say such a file unread instead.
