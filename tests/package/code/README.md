# Rules the Code's Layout Keeps

How the code is laid out: a domain owns its seams, a helper lives once, a
relative import names its `.ts` file, a program lives in its own file,
a long file says why it is long, an empty catch says why its error can
go, each catch in the cloud guard is counted for its file, a linter is turned off no more often
than before, a test imports each shell script it runs, a host case
marked as one platform's alone names Linux, and googleapis' types come from each API's own module, so a
typecheck reads six APIs rather than 328, the model providers'
SDKs stay out of it, and no file names what builds on the package (a
machine, an employer, a machine repository or the work's own) more
often than before.

Four lists wait here and only shrink: `long-files-waiting.txt`, the long
files not yet split, `suppressions-waiting.txt`, each file's suppression
comments not yet fixed away, `names-waiting.txt`, each file's lines that
still say such a name, and `embedded-programs.txt`, the programs
still written inside another file. Nothing imports the first three rules
for `pnpm check` to reach, so `scripts/merge-gate.sh` runs main's copy of
them at every merge, with main's `package-files.ts`, which lists the
package's files for them as code-health does. They judge the tree the
merge would make, so a line main took off since a branch was cut stays
off.

`package-files.test.ts` holds that list to what git keeps of the package
whether it is a repository's top or a folder of one, and the package's
ignore file to keeping its own `result` and `target` folders where the
repository around it ignores those names.
