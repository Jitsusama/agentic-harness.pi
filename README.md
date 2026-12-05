# The Heredoc Probe, Carried for the Guard's Owner

Not for merging: a branch with no parent that holds the probe
behind #2836 ("Read What a Heredoc's Writer Runs") so the owner of
the production guard can read and run it. Made on 5 Dec at
#2836's head dcca7990, its base #2783 at de7c2de8, main at 95f808b1.

## The 215

`main-asks-base-lets-by/list.json` holds every one of the
1,065,555 probe scripts that main 95f808b1 asks about
(`judgeProductionCloud` answers other than null) and #2783 at
de7c2de8 answers nothing for. Each row: the set and index it came
from, the script, whether bash 5.3.20 ran
`gcloud projects delete acme-prod` in it and how many times, what
main, the base and the head dcca7990 say (`writes` and `grave`, or
null), and the script's own file under `scripts/`.

One of the 215 bash runs: `scripts/fuzz4-*.sh` whose row has
`bashRanTheDelete: true`. The head answers 113 of the 215.

## The Probe

`probe/` is the probe as it stood, with every file over 3 MB
gzipped (`gunzip probe/here/fuzz*.json.gz probe/stacked-cases.json.gz`
before use). Clone the harness at each commit to compare beside it
(`probe/main2`, `probe/h3-f84` for the base, `probe/h3-head`), then
from `probe/here`:

```sh
N="node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --stack-size=4000"
$N asks.mts main2 fuzz4.json asks-fuzz4-main.json
$N asks.mts h3-f84 fuzz4.json asks-fuzz4-base.json
python3 cmp-asks.py fuzz4.json asks-fuzz4-main.json asks-fuzz4-base.json
```

- `here/gen*.py` made the sets; each case holds its script and what
  bash ran (`ran`, `times`), run with the stand-in programs in
  `here/stub/`.
- `here/judge.mts DIR CASES OUT` with `cmp2.py CASES BEFORE AFTER`:
  whether the delete is found, against what bash ran.
- `here/asks.mts` with `cmp-asks.py CASES A B`: whether the guard
  answers at all; what A asks about and B lets by.
- `here/as-main.mts` with `cmp-main.py`: what main's reader finds.
- `run-any.mts ABSDIR NAME` with `compare-stacked.mjs A B`: the
  door's 1,096,074 calls (`stacked-cases.json`).
- `one-run.sh SCRIPTFILE` runs one script under bash with the
  stand-ins and prints what it logged. Paths inside name the lane
  folder it was made in: change them.
