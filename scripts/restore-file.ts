/**
 * Write the launcher's restore file with no pi running, as a user
 * service does when the account's session starts: which sessions the
 * last boot's end took away (lib/internal/quest/reopening/restore-file.ts).
 *
 * Each pi rewrites the file as it starts, but until one does, the file
 * would still describe an older boot, and the launcher would offer that
 * boot's sessions. It reads only the quest workflow's session records
 * and probes no process, so it takes a moment.
 *
 * Node runs it as it stands, stripping the types:
 *
 *   node scripts/restore-file.ts
 */

import { refreshRestoreFile } from "../extensions/quest-workflow/sessions/restore.ts";
import { questsDir } from "../lib/internal/paths.ts";

refreshRestoreFile(questsDir());
