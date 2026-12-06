def patch(p, pairs):
    s=open(p).read()
    for a,b in pairs:
        assert s.count(a)==1,(p,a,s.count(a))
        s=s.replace(a,b)
    open(p,'w').write(s)
patch('lib/core/internal/guardian/production-cloud-gate.ts',[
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
import { callReadings, mainReadings } from "./cloud-shell-readings.ts";'''),
])
patch('lib/core/internal/guardian/cloud-shell-readings.ts',[
 ('''export function mainReadings(
	script: string,
	budget?: ReadBudget,
): ShellCommand[][] {
	sumAsBash(budget);
	const main: Reading = { ...AS_MAIN };
	const first = readAsMain(script, budget, main).all;
	const more = mainAsBash(script, budget, main.met);
	return [first, ...more.map((one) => one.all)];
}''','''export function mainReadings(
	script: string,
	budget?: ReadBudget,
): [ShellReading, ...ShellReading[]] {
	sumAsBash(budget);
	const main: Reading = { ...AS_MAIN };
	const first = readAsMain(script, budget, main);
	return [first, ...mainAsBash(script, budget, main.met)];
}'''),
])
