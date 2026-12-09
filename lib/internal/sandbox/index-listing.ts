/**
 * The shell that lists an index for the guard that keeps pi's git out
 * of a repository inside the one it runs in (`index-gitlinks.ts`,
 * which starts it and reads what it writes).
 *
 * Git's listing of an index is cut before it reaches pi to what isn't
 * a file or a link as git writes one: an index of millions of entries
 * is hundreds of megabytes otherwise. What is left is its gitlinks,
 * its closed folders, and any entry whose mode git doesn't write.
 * Git tells a gitlink by its mode's type bits alone, so one a command
 * wrote as 160755 is entered like any other (lab 16 on git 2.56.1:
 * `status --ignore-submodules=none` ran a planted filter there), and a
 * listing cut to `160000` named none (council 000010 on #2679, F41).
 * Git ends each entry with a NUL and spells its name as it is, so the
 * two are swapped for grep to read an entry as a line, a newline in a
 * name arriving as a NUL, which grep is told to take as text.
 *
 * A sparse index is listed as it stands, a folder it keeps closed as
 * one entry. Opening them has git read every tree under each, which in
 * a World tree on optimus, whose trees aren't all on disk, hadn't
 * ended after two minutes where this takes a twentieth of a second
 * (85PKB2's measure, 3 December).
 *
 * The listing says of itself what no entry can, each on a line of its
 * own, since every entry starts with its mode: `SPARSE` before the
 * entries, where the repository's settings allow a sparse index;
 * `FAILED`, where a git it started failed ({@link SETTINGS},
 * {@link ENTRIES}); and {@link DONE} last.
 */

/**
 * One part of a name git would put in an index, as grep reads it: not
 * empty, and none of `.`, `..` and `.git` in any case.
 */
const PART =
	"([^/.][^/]*|\\.[^/.gG][^/]*|\\.\\.[^/]+|\\.[gG]([^/iI][^/]*)?|\\.[gG][iI]([^/tT][^/]*)?|\\.[gG][iI][tT][^/]+)";

/** A name that stays inside the tree: such parts, with a slash between. */
const INSIDE = `${PART}(/${PART})*`;

/**
 * Says whether the repository's settings allow a sparse index, or
 * that git couldn't say: git answers 1, with no word, for a setting
 * nothing sets, and any other end is one that failed. Taken for no
 * sparse index, a git that never ran had the listing say git closes
 * no folder (council 000082 on #3109).
 */
const SETTINGS = `sparse="$(git "$@" config --type=bool --get index.sparse)"; case "$?:$sparse" in 0:true) printf 'SPARSE\\0' ;; 0:false|1:) ;; *) printf '\\0FAILED\\0' ;; esac`;

/**
 * Lists the entries, and says the git that listed them failed unless
 * that git is known to have ended well and said neither `error:` nor
 * `fatal:`, which it is told to say in its own English whatever
 * language the machine speaks.
 *
 * Told to fetch nothing, git says it couldn't read a closed folder's
 * tree the objects lack, lists the rest and ends 0, and the git that
 * runs next, told no such thing, fetches that tree and enters a
 * repository it names (run on git 2.56.1, 9 December; council 000081
 * on #3109). Its warnings and hints fail nothing. What it costs: a
 * tree whose settings open a sparse index over trees its objects
 * lack, as a partial clone's can, is one pi's git is refused in until
 * a plain git has read that index whole. What it gives: no repository
 * is left out of a listing and then entered.
 *
 * That the git ended well is said by the shell that waited on it, on
 * a line begun anew, since git's last line may be unended: `ended:
 * well`. Only that line alone counts as a good end, so a git that
 * failed, and a shell killed before it said so, have failed too;
 * counting the lines that say failure took such a shell's silence
 * for none. The word that it failed starts a line too: a git killed
 * as it writes leaves half an entry, and the word joined to a file's
 * half name was cut away with it (both council 000082 on #3109;
 * neither seen to happen, each run with a git of a test's own).
 */
const ENTRIES = `test "$( { LC_ALL=C git "$@" ls-files --sparse --stage --full-name -z -- :/ 2>&1 >&3 3>&- && printf '\\nended: well\\n'; } | LC_ALL=C grep -a -E '^(error|fatal|ended):')" = 'ended: well' || printf '\\0FAILED\\0'`;

/**
 * Cuts the files and links out. One is cut only where its name is one
 * git itself would put in an index ({@link INSIDE}). Git takes the
 * names of an index it reads as written, and a sandboxed command
 * writes a tree's index: an entry named `../out/s` had `add --all`,
 * `add -u` and `commit -a` copy a file outside the tree into the
 * objects the command reads, `diff` print it, and `checkout -- .`
 * write over it (lab 29 on git 2.56.1; council 000017 on #2690, F16).
 * Such an entry reaches pi, which reads an index holding one as an
 * index it can't read.
 */
const CUT = `LC_ALL=C tr '\\0\\n' '\\n\\0' | LC_ALL=C grep -a -v -E '^(100644|100755|120000) [0-9a-f]+ [0-3]\t${INSIDE}$'`;

/**
 * The listing's last line, written by the shell that started each git
 * once both have ended. A shell that ends before, killed or out of
 * processes, writes nothing after, and a listing with nothing in it
 * read as an index naming no repository. What it gives: an index
 * reads as holding no repository only where a listing said so to its
 * end.
 */
export const DONE = "DONE";

/** The listing, as one shell command given git's first words. */
export const LISTING = `{ ${SETTINGS}; ${ENTRIES}; printf '\\0${DONE}\\0'; } 3>&1 | ${CUT}`;
