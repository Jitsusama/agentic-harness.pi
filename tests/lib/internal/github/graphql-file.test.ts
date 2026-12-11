import { describe, expect, it } from "vitest";
import { graphqlFile } from "../../../../lib/internal/github/graphql-file.ts";

describe("a GraphQL document kept in a file of its own", () => {
	it("is read whole, as written", () => {
		const read = graphqlFile(
			new URL(
				"../../../../lib/core/work/standing-branches.graphql",
				import.meta.url,
			),
		);
		expect(read).toContain("query StandingBranches(");
		expect(read.endsWith("}\n"), "its last line is read too").toBe(true);
	});

	it("throws where there is no such file, rather than send nothing", () => {
		expect(() =>
			graphqlFile(new URL("./no-such.graphql", import.meta.url)),
		).toThrow(/ENOENT/);
	});
});
