G='../../../../lib/core/internal/guardian/'
def patch(p, pairs):
    s=open(p).read()
    for a,b in pairs:
        assert s.count(a)==1,(p,a,s.count(a))
        s=s.replace(a,b)
    open(p,'w').write(s)
T='tests/core/internal/guardian/'
patch(T+'cloud-argv.test.ts',[
 ('import { shellReadings } from "'+G+'cloud-shell.ts";','import { shellReadings } from "'+G+'cloud-shell-readings.ts";'),
 ('''	shellReadings(shellTextOf(argv))
		.flat()[0]
		?.words.map((word) => word.text);''','''	shellReadings(shellTextOf(argv))
		.flatMap((reading) => reading.all)[0]
		?.words.map((word) => word.text);'''),
 ('expect(shellReadings(shellTextOf(argv)).flat()).toHaveLength(1);','expect(shellReadings(shellTextOf(argv))[0]?.all).toHaveLength(1);'),
])
patch(T+'cloud-dollar-quote.test.ts',[
 ('''import {
	callReadings,
	mainReadings,
	shellReadings,
} from "'''+G+'cloud-shell.ts";','''import {
	callReadings,
	mainReadings,
	shellReadings,
} from "'''+G+'cloud-shell-readings.ts";'),
 ('''	shellReadings(script, budget).map((reading) =>
		reading.map((one) => one.words.map((w) => w.text).join(" ")),
	);''','''	shellReadings(script, budget).map((reading) =>
		reading.all.map((one) => one.words.map((w) => w.text).join(" ")),
	);'''),
 ('''			reading?.map((one) => one.words.map((w) => w.text).join(" "));''','''			reading?.all.map((one) => one.words.map((w) => w.text).join(" "));'''),
 ('''		const found = asBash.map((reading) =>
			reading.map((one) => one.words.map((w) => w.text).join(" ")),
		);''','''		const found = asBash.map((reading) =>
			reading.all.map((one) => one.words.map((w) => w.text).join(" ")),
		);'''),
])
patch(T+'cloud-heredoc.test.ts',[
 ('''import {
	callReadings,
	ReadBudgetSpent,
	shellCommands,
	shellReadings,
} from "'''+G+'cloud-shell.ts";','''import {
	ReadBudgetSpent,
	shellCommands,
} from "'''+G+'''cloud-shell.ts";
import {
	callReadings,
	shellReadings,
} from "'''+G+'cloud-shell-readings.ts";'),
])
patch(T+'cloud-runs.test.ts',[
 ('''import {
	ReadBudgetSpent,
	shellCommands,
	shellReadings,
} from "'''+G+'cloud-shell.ts";','''import {
	ReadBudgetSpent,
	shellCommands,
} from "'''+G+'''cloud-shell.ts";
import { shellReadings } from "'''+G+'cloud-shell-readings.ts";'),
])
patch(T+'cloud-shell.test.ts',[
 ('''import {
	callReadings,
	ReadBudgetSpent,
	readingAsMain,
	type ShellCommand,
	shellAsMain,
	shellCommands,
	shellReadings,
} from "'''+G+'cloud-shell.ts";','''import {
	ReadBudgetSpent,
	type ShellReading,
	shellCommands,
} from "'''+G+'''cloud-shell.ts";
import {
	callReadings,
	readingAsMain,
	shellAsMain,
	shellReadings,
} from "'''+G+'cloud-shell-readings.ts";'),
 ('function judgedFrom(script: string): ShellCommand[][] {','function judgedFrom(script: string): ShellReading[] {'),
])
L='lib/core/internal/guardian/'
patch(L+'cloud-shell.ts',[
 ('''import {
	aside,
	type ReadBudget,
	readAsBash,
	spend,
	sumAsBash,
} from "./cloud-read-budget.ts";''','''import { type ReadBudget, spend } from "./cloud-read-budget.ts";'''),
 ('''	putBefore,
	type ShellReading,
	saidIn,''','''	putBefore,
	saidIn,'''),
])
patch(L+'production-cloud-gate.ts',[
 ('''import {
	callReadings,
	lengthOf,''','''import {
	lengthOf,'''),
 ('''	type ShellCommand,
	type ShellWord,
	spend,
} from "./cloud-shell.ts";
import { unsaid } from "./cloud-shell-beside.ts";''','''	type ShellCommand,
	type ShellReading,
	type ShellWord,
	spend,
} from "./cloud-shell.ts";
import { unsaid } from "./cloud-shell-beside.ts";
import { callReadings } from "./cloud-shell-readings.ts";'''),
])
patch(L+'cloud-script-steps.ts',[
 ('''import {
	callReadings,
	programName,
	type ReadBudget,
	readingAsMain,
	type ShellCommand,''','''import {
	programName,
	type ReadBudget,
	type ShellCommand,'''),
 ('''	spend,
} from "./cloud-shell.ts";''','''	spend,
} from "./cloud-shell.ts";
import { callReadings, readingAsMain } from "./cloud-shell-readings.ts";'''),
])
