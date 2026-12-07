# Unread Write Interceptor

Keeps aside what a file held before a write replaces it, when its
conversation hadn't read it whole or it changed since the conversation
last read or wrote it, and says where in the write's result.

## What It Does

pi's write tool replaces a file whole, whether the agent read it or
not. On 25 November a session wrote a state file of asks over the one
already there, never having read it, and every ask in it was lost.

Each conversation keeps the stamp each file had (its inode, size and
modification time) when it last saw all of it. A write is caught when
the file is there, holds something, and either has no stamp or no
longer matches it.

A caught write goes. Before it does, what the file held is copied to
the session's own folder under
`~/.local/state/pi/agentic-harness.pi/unread-write/`, the folder
readable by its owner alone and each copy mode 0600, and the write's
result ends with one line naming the copy. Nothing is kept in a quest
folder, which the mycelium shares, or in any tree. A session keeps its
newest 32 copies, and a session's folder untouched for 14 days goes.

Until 6 December a caught write was refused. In the week before, 628
were, and 454 of them ended with the same content written again, each
costing a turn and saving nothing. Where no copy can be made (the
session can't be named, the folder can't be written), or the file
tools may not read or write the file under the session's sandbox, or
the agent fence hides it from a read (a key, a registry token) even
in a session that runs unfenced, since the copy lands where fenced
commands read, no copy is made and the write is refused once, as
before 6 December (for a fence-hidden file the refusal says so, and
not to read it, since that would put the secret in the context):
the same write sent again goes, with nothing kept. A copy is taken
back when the write then fails or another guard blocks it, so no
copy names a write that never happened.

- What counts as seeing all of it: a write whose text the file still
  holds when it ends; a read from the first line with no limit that
  came back whole, with the file the same at its end as at its start;
  or an edit that began from a version already seen and moved the
  file's size by just its own replacements, so edits sent together
  each count from the one before. A slice, a truncated read or an edit
  alone shows a part, so it stamps nothing, though a slice of a file
  still as it was seen keeps its stamp. A file too long for one read
  is changed with edit.
- A same-size change within the filesystem's modification-time
  resolution reads as no change, and an edit that adds or takes away
  lines in a file with CRLF endings counts as unseen, since pi writes
  its new lines with the file's own endings, moving its size by more
  than the edit's text.
- A compaction or a move in the session tree forgets every stamp,
  since the context may no longer hold what was read.
- A new file, or an empty one, has nothing to lose, so nothing is
  kept.
- The guard, `unread-write`, keeps a copy under its default mode,
  `redirect`, and reports each as fixed. Set to `block`, every caught
  write is refused; set to `off`, it goes and nothing is kept.
- A command that rewrites files the conversation wrote, as
  `pnpm lint:fix` reformatting them, moves their stamps, so the next
  write over each keeps a copy.
- The stamps live in a session slot: a reload keeps them, a new or
  resumed conversation starts with none, and a host keeps each
  conversation's apart, dropped when it closes.
