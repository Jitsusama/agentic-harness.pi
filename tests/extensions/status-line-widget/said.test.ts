/**
 * The status line says its fields on the bus as it draws them, so a
 * window that frames the session can draw the one line itself; pi
 * still draws its own, and says so.
 */
import { SessionManager } from "@earendil-works/pi-coding-agent";
import { expect, it, vi } from "vitest";
import statusLine from "../../../extensions/status-line-widget/index.ts";
import {
	type FooterSaid,
	onFooter,
} from "../../../lib/internal/session/footer.ts";
import { extensionRunner } from "../../support/extension-runner.ts";

vi.mock("../../../extensions/status-line-widget/git.ts", () => ({
	Engine: class {
		ask() {}
		stop() {}
	},
}));
vi.mock(
	"../../../extensions/status-line-widget/where.ts",
	async (original) => ({
		...(await original<object>()),
		readWhere: () => ({
			engine: "fake",
			roots: [],
			marks: {
				branch: "",
				more: "~",
				complete: "c",
				active: "a",
				pending: "p",
				thinking: "",
			},
		}),
	}),
);

interface Footer {
	render(columns: number): string[];
}
type FooterFactory = (tui: unknown, theme: unknown, data: unknown) => Footer;

/** A screen that keeps the footer it's given, drawn with `statuses`. */
function screen(statuses: Map<string, string>) {
	const held: { factory?: FooterFactory } = {};
	const ui = new Proxy(
		{
			setFooter(factory: FooterFactory) {
				held.factory = factory;
			},
		},
		{
			get: (target, name) =>
				name in target ? Reflect.get(target, name) : () => undefined,
		},
	);
	const footer = (): Footer | undefined =>
		held.factory?.(
			{ requestRender() {} },
			{ fg: (_colour: string, text: string) => text },
			{
				onBranchChange: () => () => {},
				getGitBranch: () => "main",
				getExtensionStatuses: () => statuses,
			},
		);
	return { ui, footer };
}

/** A session with the status line, its screen, and what its bus hears of footers. */
async function drawing(statuses = new Map<string, string>()) {
	const manager = SessionManager.inMemory("/work/a");
	const session = extensionRunner(statusLine, "/work/a", manager);
	const heard: FooterSaid[] = [];
	onFooter(session.events, (said) => heard.push(said));
	const { ui, footer } = screen(statuses);
	session.runner.setUIContext(ui as never, "tui");
	await session.start();
	return { session, heard, drawn: footer(), id: manager.getSessionId() };
}

it("says its fields for its session as it draws, and that pi draws the line", async () => {
	const { session, heard, drawn, id } = await drawing(
		new Map([["mesh", "a status in words"]]),
	);

	const line = drawn?.render(200);
	await session.stop();

	expect(line, "the footer drew").toBeDefined();
	expect(heard).toHaveLength(1);
	expect(heard[0]?.session).toBe(id);
	expect(heard[0]?.footer).toMatchObject({ drawn: true });
	expect(heard[0]?.footer.left[0]?.text).toContain("a");
	expect(heard[0]?.footer.right.map((part) => part.text)).toEqual(
		expect.arrayContaining(["a status in words", "main"]),
	);
	expect(session.errors).toEqual([]);
});

it("says nothing again for a line drawn the same, at any width", async () => {
	const { session, heard, drawn } = await drawing();

	drawn?.render(200);
	drawn?.render(200);
	drawn?.render(40);
	await session.stop();

	expect(heard).toHaveLength(1);
});

it("says nothing more once its session is shut down, a change that waited included", async () => {
	const statuses = new Map([["mesh", "one"]]);
	const { session, heard, drawn } = await drawing(statuses);
	drawn?.render(200);
	statuses.set("mesh", "two");
	drawn?.render(200);

	await session.stop();
	session.runner.invalidate("This extension ctx is stale.");
	drawn?.render(200);

	expect(heard).toHaveLength(1);
	expect(session.errors).toEqual([]);
});
