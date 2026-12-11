# Logs

Session logs read back, for the sensors that mine them, the governance
distiller and the session's own search.

## Files

- **`session-logs.ts`**: every session log a span holds, those still
  on the machine and those only on Drive, read back through
  session-backup's index one at a time and removed once read, for
  the sensors that mine the logs.
- **`transcript.ts`**: pi's session entries as the plain turns the
  governance distiller reads.
- **`recall.ts`**: searching a session's own log, or reading one
  entry of it, so what a compaction dropped stays within reach.
- **`recall-on-disk.ts`**: the history a rolled-over session left in
  its older logs, marked for one recall a line at a time, so a search
  never holds a whole log.
- **`wrote.ts`**: what a log's line holds of the person's words and
  the model's, and the lines of them that say something, each one
  printable line.
- **`recall-ask.ts`**: a recall of what sessions wrote, read within
  what one ask may hold.
- **`recall-lines.ts`**: the lines sessions on this machine wrote
  that answer such a recall, read from their logs for the program a
  node runs (`scripts/pi-recall.ts`).
- **`record.ts`**: a session's record said as data, its log's lines
  unchanged from the first or from after an entry, then each as it
  lands, for the program a history page reads
  (`scripts/pi-record.ts`). A long record is asked for from its
  newest: so many of the last entries, or of those before one,
  found by reading the log back from its end.
- **`record-lean.ts`**: the little of an entry a history page
  shows, as a list of what is kept, which a record says in the
  entry's place where asked to.
