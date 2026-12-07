/**
 * The viewer bridge that notices input: each key and resize a viewer
 * sends is noticed before the screen takes it, and nothing else is.
 */
import { describe, expect, it, vi } from "vitest";
import type {
	ViewerBridge,
	ViewerConnection,
} from "../../../host/service/server.ts";
import { noticingInput, terminalBridge } from "../../../host/service/viewer.ts";
import { ViewerTerminal } from "../../../lib/core/viewer/terminal.ts";

const attach = {
	v: 1,
	id: "r",
	op: "attach",
	sessionId: "s",
	rows: 24,
	columns: 80,
	window: "w1",
} as const;

describe("a bridge to a conversation's terminal", () => {
	it("says a window coming back to one parked, and none where no terminal is", () => {
		const terminal = new ViewerTerminal("s", () => {});
		terminal.start(
			() => {},
			() => {},
		);
		const bridge = terminalBridge((id) => {
			if (id !== "s") throw new Error(`Conversation has no screen: ${id}`);
			return terminal;
		});
		const sink = {
			write: () => {},
			disconnect: () => {},
			edit: () => {},
			suspend: () => {},
		};
		const window = bridge.attach(attach, sink);
		window.leave?.("restarting");
		window.detach();
		terminal.sleep(() => Promise.resolve());
		terminal.stop();

		expect(bridge.returning?.(attach), "the window that dropped").toBe(true);
		expect(
			bridge.returning?.({ ...attach, window: "w2" }),
			"another window",
		).toBe(false);
		expect(
			bridge.returning?.({ ...attach, sessionId: "none" }),
			"a conversation with no terminal here",
		).toBe(false);
		terminal.dispose();
	});
});

describe("a bridge noticing input", () => {
	function bridged() {
		const order: string[] = [];
		const connection: ViewerConnection = {
			input: (data) => order.push(`input ${data}`),
			resize: (rows, columns) => order.push(`resize ${rows}x${columns}`),
			edited: (id, text) => order.push(`edited ${id} ${text}`),
			leave: (why) => order.push(`leave ${why}`),
			detach: () => order.push("detach"),
		};
		const inner: ViewerBridge = { attach: () => connection };
		const noticed = vi.fn(() => order.push("noticed"));
		const attached = noticingInput(inner, noticed).attach(
			{ v: 1, id: "r", op: "attach", sessionId: "s", rows: 24, columns: 80 },
			{
				write: () => {},
				disconnect: () => {},
				edit: () => {},
				suspend: () => {},
			},
		);
		return { attached, noticed, order };
	}

	it("says a window coming back as the bridge it wraps does", () => {
		const inner: ViewerBridge = {
			attach: () => {
				throw new Error("never attached");
			},
			returning: (request) => request.window === "w1",
		};
		const bridge = noticingInput(inner, () => {});

		expect(bridge.returning?.(attach), "as the inner says").toBe(true);
		expect(
			bridge.returning?.({ ...attach, window: "w2" }),
			"as the inner says",
		).toBe(false);
		expect(
			noticingInput({ attach: inner.attach }, () => {}).returning?.(attach),
			"one that can't say",
		).toBe(false);
	});

	it("notices a key before the screen takes it", () => {
		const { attached, order } = bridged();
		attached.input("a");
		expect(order).toEqual(["noticed", "input a"]);
	});

	it("notices a resize before the screen takes it", () => {
		const { attached, order } = bridged();
		attached.resize(30, 100);
		expect(order).toEqual(["noticed", "resize 30x100"]);
	});

	it("passes an edit, a leave and a detach on without noticing them", () => {
		const { attached, noticed, order } = bridged();
		attached.edited?.("e", "text");
		attached.leave?.("closed");
		attached.detach();
		expect(noticed).not.toHaveBeenCalled();
		expect(order).toEqual(["edited e text", "leave closed", "detach"]);
	});
});
