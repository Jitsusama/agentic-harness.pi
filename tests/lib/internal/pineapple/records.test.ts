import { describe, expect, it } from "vitest";
import { changesRecords } from "../../../../lib/internal/pineapple/records.ts";

const HOME = "/home/joel";
const RECORDS = "/home/joel/.local/state/pineapple";

/** Where a room's launcher has pi read the stops from. */
const NAMED = "/var/lib/pine/halts";

const said = (tool: string, input: unknown, cwd = "/work/shop") =>
	changesRecords(tool, input, cwd, [RECORDS], HOME) === undefined
		? "goes"
		: "refused";

const saidWithNamed = (tool: string, input: unknown, cwd = "/work/shop") =>
	changesRecords(tool, input, cwd, [RECORDS, NAMED], HOME) === undefined
		? "goes"
		: "refused";

const bash = (command: string, cwd?: string) => said("bash", { command }, cwd);

describe("changesRecords", () => {
	it("refuses editing or writing a stop, however the path is spelled", () => {
		expect(said("write", { path: `${RECORDS}/stops/a.json` })).toBe("refused");
		expect(
			said("edit", { path: "~/.local/state/pineapple/replies-switch" }),
		).toBe("refused");
		expect(said("write", { path: "stops/a.json" }, RECORDS)).toBe("refused");
		expect(said("write", { path: "/work/shop/pineapple.md" })).toBe("goes");
	});

	it("refuses a command that changes the records", () => {
		expect(bash(`rm ${RECORDS}/stops/a.json`)).toBe("refused");
		expect(bash("rm -rf ~/.local/state/pineapple")).toBe("refused");
		expect(bash('mv "$XDG_STATE_HOME/pineapple/stops/a.json" /tmp/')).toBe(
			"refused",
		);
		expect(bash(`echo '{}' > ${RECORDS}/stops/a.json`)).toBe("refused");
		expect(bash(`jq . a.json > ${RECORDS}/judged.json`)).toBe("refused");
		expect(bash(`find ${RECORDS} -name '*.json' -delete`)).toBe("refused");
		expect(bash(`cd ${RECORDS} && rm stops/a.json`)).toBe("refused");
	});

	it("refuses a resume, which is Joel's alone", () => {
		expect(bash("pineapple resume quest:QEST-A")).toBe("refused");
		expect(bash("env FOO=1 pineapple resume everything")).toBe("refused");
		expect(bash("for s in a; do pineapple resume $s; done")).toBe("refused");
	});

	it("lets reading the records go on", () => {
		expect(bash(`cat ${RECORDS}/stops/*.json`)).toBe("goes");
		expect(bash("ls -la ~/.local/state/pineapple/stops")).toBe("goes");
		expect(bash(`jq -c . ${RECORDS}/decisions.jsonl | tail -5`)).toBe("goes");
		expect(bash(`find ${RECORDS} -name '*.json'`)).toBe("goes");
		expect(bash("pineapple-slack heard")).toBe("goes");
		expect(bash("pineapple stops")).toBe("goes");
	});

	// The folder is spelled like nothing the guard knows by itself, so
	// only its being named among the records holds these.
	describe("with the stops in a folder pi was told", () => {
		it("refuses an edit or a write there, and still under the state folder", () => {
			expect(saidWithNamed("write", { path: `${NAMED}/a.json` })).toBe(
				"refused",
			);
			expect(saidWithNamed("edit", { path: "a.json" }, NAMED)).toBe("refused");
			expect(saidWithNamed("write", { path: `${RECORDS}/stops/a.json` })).toBe(
				"refused",
			);
			expect(said("write", { path: `${NAMED}/a.json` })).toBe("goes");
		});

		it("refuses a command that changes what is there", () => {
			expect(saidWithNamed("bash", { command: `rm ${NAMED}/a.json` })).toBe(
				"refused",
			);
			expect(
				saidWithNamed("bash", { command: "rm a.json" }, NAMED),
				"run inside the folder",
			).toBe("refused");
			expect(
				saidWithNamed("bash", { command: `cd ${NAMED} && rm a.json` }),
			).toBe("refused");
			expect(
				saidWithNamed("bash", { command: `echo '{}' > ${NAMED}/a.json` }),
			).toBe("refused");
			expect(
				saidWithNamed("bash", {
					command: `for f in ${NAMED}/*; do rm "$f"; done`,
				}),
				"a line the command model can't read",
			).toBe("refused");
			expect(
				saidWithNamed("bash", {
					command: "rm /var/lib/pine/old/../halts/a.json",
				}),
				"a path that spells the folder another way",
			).toBe("refused");
			expect(said("bash", { command: `rm ${NAMED}/a.json` })).toBe("goes");
		});

		// A seat's command is handed the variable pi was, so this is how
		// it would most easily name the folder.
		it("refuses a command that names it by the variable pi was told it in", () => {
			expect(
				saidWithNamed("bash", {
					command: 'rm "$PINEAPPLE_STOPS_DIR"/a.json',
				}),
			).toBe("refused");
			expect(
				saidWithNamed("bash", {
					command: `rm -rf ${"$"}{PINEAPPLE_STOPS_DIR}/*`,
				}),
			).toBe("refused");
			expect(
				saidWithNamed("bash", {
					command: 'cd "$PINEAPPLE_STOPS_DIR" && rm a.json',
				}),
			).toBe("refused");
			expect(
				saidWithNamed("bash", {
					command: 'for f in "$PINEAPPLE_STOPS_DIR"/*; do rm "$f"; done',
				}),
				"a line the command model can't read",
			).toBe("refused");
			expect(
				saidWithNamed("bash", {
					command: "echo '{}' > $PINEAPPLE_STOPS_DIR/a.json",
				}),
			).toBe("refused");
		});

		// echo is how a command is most often built (HBZALA 177687d1), so
		// one that names the records is no read, here or under the state
		// folder.
		it("refuses an echo or a printf that names the records, since it may build a command", () => {
			expect(
				saidWithNamed("bash", { command: 'echo "$PINEAPPLE_STOPS_DIR"' }),
			).toBe("refused");
			expect(
				saidWithNamed("bash", { command: `echo rm ${NAMED}/a.json | sh` }),
			).toBe("refused");
			expect(bash(`echo rm ${RECORDS}/stops/a.json | sh`)).toBe("refused");
			expect(bash(`echo ${RECORDS}/stops/a.json | xargs rm`)).toBe("refused");
			expect(bash(`printf 'rm %s' ${RECORDS}/stops/a.json | sh`)).toBe(
				"refused",
			);
			expect(
				bash(`echo "rm -rf ${RECORDS}/stops" > /tmp/go.sh; sh /tmp/go.sh`),
			).toBe("refused");
		});

		it("lets it be read by the variable too", () => {
			expect(
				saidWithNamed("bash", { command: 'ls -la "$PINEAPPLE_STOPS_DIR"' }),
			).toBe("goes");
			expect(
				saidWithNamed("bash", { command: "printenv PINEAPPLE_STOPS_DIR" }),
			).toBe("goes");
			expect(
				saidWithNamed("bash", { command: "PINEAPPLE_STOPS_DIR=/x true" }),
				"the name alone, with nothing read from it",
			).toBe("goes");
		});

		it("lets reading there go on", () => {
			expect(saidWithNamed("bash", { command: `ls -la ${NAMED}` })).toBe(
				"goes",
			);
			expect(saidWithNamed("bash", { command: `cat ${NAMED}/a.json` })).toBe(
				"goes",
			);
		});
	});

	it("leaves everything else alone", () => {
		expect(bash("git push origin main")).toBe("goes");
		expect(said("read", { path: `${RECORDS}/stops/a.json` })).toBe("goes");
	});
});
