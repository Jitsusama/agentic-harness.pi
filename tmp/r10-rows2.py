p='tests/core/internal/guardian/cloud-heredoc.test.ts'
s=open(p).read()
def rep(a,b):
    global s
    assert s.count(a)==1,(a[:60],s.count(a))
    s=s.replace(a,b)
rep('''import {
	ReadBudgetSpent,
	shellCommands,
} from "../../../../lib/core/internal/guardian/cloud-shell.ts";
''','''import { cutShort } from "../../../../lib/core/internal/guardian/cloud-read-budget.ts";
import {
	ReadBudgetSpent,
	shellCommands,
} from "../../../../lib/core/internal/guardian/cloud-shell.ts";
''')
rep('''		expect(found("bash t.sh; bash u.sh", kept, 1493)).toEqual([SEND]);
	});
''','''		expect(found("bash t.sh; bash u.sh", kept, 1493)).toEqual([SEND]);
	});

	// Thirty names in one command are thirty calls, each read from its
	// own name on: far dearer than the text, and paid for from a sum
	// of their own, as large as what the text's own calls left.
	it("pays for a writer's calls apart from the text's own", () => {
		const names = Array.from({ length: 30 }, () => "gcloud").join(" ");
		const script = `cat <<EOF\\n$(${names})\\nEOF\\n${DELETE}\\n`;
		const budget = { left: 4000 };
		const judged = judgeProductionCloud(script, { projects: PROJECTS, budget });

		expect(judged?.writes).toHaveLength(31);
	});
''')
rep('''		expect(judgedFrom(script.replace("x\\n", "x \\\\\\n"))).toHaveLength(2);
''','''		expect(judgedFrom(script.replace("x\\n", "x \\\\\\n"))).toHaveLength(2);
		// And not as bash, which main read it as only where it met cause.
		expect(callReadings(script.replace("x\\n", "x \\\\\\n")).asBash).toEqual([]);
''')
rep('''	it("has a file a writer's command runs read, named past one", () => {''','''	// The reading as ever spends the budget first: the one as bash is
	// read whole from the sum such readings have, as large as the
	// budget came, and not from what is left of it.
	it("is read whole from a sum as large as the budget came", () => {
		const script = `cat <<EOF\\n$(${past(DELETE)})\\nEOF\\n`;
		const budget = { left: 180 };
		const judged = judgeProductionCloud(script, { projects: PROJECTS, budget });

		expect(judged?.writes).toEqual([DELETE]);
	});

	// Thirty names in one command are thirty calls, far dearer than
	// the text: the sum beside can't pay for them, and the text's own
	// call is found still, with nothing cut short.
	it("has the text's own call found where the whole's can't be paid for", () => {
		const names = Array.from({ length: 30 }, () => "gcloud").join(" ");
		const script = `cat <<EOF\\n$(${names})\\nEOF\\n${past(DELETE)}\\n`;
		const budget = { left: 2000 };
		const judged = judgeProductionCloud(script, { projects: PROJECTS, budget });

		expect(judged?.writes).toEqual([DELETE]);
		expect(cutShort(budget)).toBe(0);
	});

	it("has a file a writer's command runs read, named past one", () => {''')
open(p,'w').write(s)
