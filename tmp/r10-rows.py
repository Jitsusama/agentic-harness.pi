p='tests/core/internal/guardian/cloud-heredoc.test.ts'
s=open(p).read()
s=s.rstrip('\n')+'''

// Bash takes a `$'...'` whole for its text, past an apostrophe a
// backslash stands before, and what a heredoc's writer runs is read
// once more so too. Bash 5.3.20 ran the call in each, with a
// stand-in for gcloud.
describe("a `$'...'` in a text read beside its own reading", () => {
	const past = (runs: string) => String.raw`echo $'it\\'s' && ${runs}; echo it\\'s`;
	const nest = (deep: number): string =>
		deep === 0 ? "true" : `echo "$(${nest(deep - 1)})"`;

	it("is read as bash has it where only a writer's command holds one", () => {
		const script = `cat <<EOF\\n$(${past(DELETE)})\\nEOF\\n`;

		expect(commands(script)).toContain(DELETE);
		expect(writes(script)).toEqual([DELETE]);
	});

	it("is read as bash has it where the sum beside ran out before one", () => {
		const script = `cat <<EOF\\n$(${nest(6)})\\nEOF\\n${past(DELETE)}\\n`;
		const budget = { left: spent(script) - 1 };
		const judged = judgeProductionCloud(script, { projects: PROJECTS, budget });

		expect(judged?.writes).toEqual([DELETE]);
	});

	it("has a file a writer's command runs read, named past one", () => {
		const script = `cat <<EOF\\n$(${past("bash deploy.sh")})\\nEOF\\n`;
		const read = (path: string) =>
			path === "deploy.sh" ? `${DELETE}\\n` : undefined;
		const judged = judgeWithScripts(script, { projects: PROJECTS }, read);

		expect(judged?.scripts).toEqual(["deploy.sh"]);
		expect(judged?.grave).toHaveLength(1);
	});
});
'''
open(p,'w').write(s)
