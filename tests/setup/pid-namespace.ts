/**
 * Take every test's process to share the machine's own pid namespace.
 *
 * A pi in a pid namespace of its own, as on a cloud room or in a fence,
 * signs its mesh messages with the pid that names no one and knows its
 * own only by address. The suites about one process knowing its own
 * messages were written on a desktop, and a run on a room must read as
 * one there does; the cases about a namespace say so themselves.
 */

import { beforeEach } from "vitest";
import { takePidNamespaceAs } from "../../lib/internal/process/pid-namespace.ts";

beforeEach(() => {
	takePidNamespaceAs(false);
});
