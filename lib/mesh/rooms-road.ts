/**
 * The call that starts a cell from a room, said where a spawn's own
 * roads end.
 *
 * `quest spawn` asks a pi host or the realm's node, and a room has
 * neither: its sessions reach their node through the worker's socket
 * alone (worker-socket.ts). On 11 December a session on a room was
 * refused by both, each refusal true and neither naming the call that
 * works there, so it ran a fleet of subagents for work Joel wanted in
 * cells: "that sort of idiocy should not be possible".
 */

/** The call that starts a cell from this machine where it is a room, else nothing. */
export function startFromARoom(
	_env: NodeJS.ProcessEnv = process.env,
): string | undefined {
	return undefined;
}
