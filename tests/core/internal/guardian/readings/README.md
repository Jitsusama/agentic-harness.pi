# Guardian Reading Tests

The tests of the readings the cloud guard makes of a script's text
beside the two it always made (`lib/core/internal/guardian/`, the
shell and script modules): a bracket ended where bash may end it
sooner, a bracket in command braces held as far as bash may hold it, a
`case` wherever a command could start, the lines below a heredoc name
bash may read otherwise, a name a backslash joins to the line below, a
backtick pair as bash hands it on, a `{name}` before a redirect that
bash takes as the descriptor's name and not as a word, and a script
handed on twice. The
rows that say such a reading only adds to what the first two found, and
takes no place, sum or turn from them, are in
`cloud-scripts-late.test.ts`. Each row that claims a run was run under
bash first. There is no source folder of this name: the guard's other
tests are one folder up.
