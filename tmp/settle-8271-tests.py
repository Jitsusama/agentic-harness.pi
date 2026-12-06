# Settles HBZALA's rows for callReadings on the heredoc branch, whose readings are { all, own, again }.
p='tests/core/internal/guardian/cloud-shell.test.ts'
s=open(p).read()
a='''	callReadings,
	ReadBudgetSpent,
	shellAsMain,
'''
assert s.count(a)==1
s=s.replace(a,'''	callReadings,
	ReadBudgetSpent,
	readingAsMain,
	shellAsMain,
''')
for name in ['PAST','script']:
    old='''			...shellReadings(%s),
			shellAsMain(%s),
'''%(name,name)
    assert old in s, name
    s=s.replace(old,'''			...shellReadings(%s),
			readingAsMain(%s),
'''%(name,name))
old='''		const left = { left: 1_000_000 };
		callReadings(PAST, left);
		const main = { left: 1_000_000 };
		shellAsMain(PAST, main);

		expect(1_000_000 - left.left).toBe(spent(PAST));
		expect(main.left).toBeLessThan(left.left);
		// Main's own sum can't buy its reading, though this one's could.
		expect(() => callReadings(PAST, { left: spent(PAST) })).toThrow(
			ReadBudgetSpent,
		);'''
assert s.count(old)==1
s=s.replace(old,'''		const left = { left: 1_000_000 };
		callReadings(PAST, left);
		const alone = { left: 1_000_000 };
		shellReadings(PAST, alone);
		const main = { left: 1_000_000 };
		shellAsMain(PAST, main);

		expect(left.left).toBe(alone.left);
		expect(main.left).toBeLessThan(left.left);
		// Main's own sum can't buy its reading, though this one's could.
		const cost = 1_000_000 - alone.left;
		expect(() => callReadings(PAST, { left: cost })).toThrow(ReadBudgetSpent);
		expect(shellReadings(PAST, { left: cost })).toHaveLength(1);''')
open(p,'w').write(s)
