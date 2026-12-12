/**
 * What other extensions say over pi's bus that the peer keeps: landings,
 * wants, its strip, ended quests, parking and restarts, and what will
 * wake it.
 */

import { carryHoldsYet } from "../../../lib/internal/carry/under-way.ts";
import { onConcluded } from "../../../lib/internal/quest/fields/concluded.ts";
import { onSessionQuest } from "../../../lib/internal/quest/sessions/session-quest.ts";
import { onCode } from "../../../lib/internal/session/code.ts";
import { onDid } from "../../../lib/internal/session/events.ts";
import { onFooter } from "../../../lib/internal/session/footer.ts";
import {
	onClosed,
	onLanded,
	onProposed,
	onUnlanded,
	withoutLanding,
} from "../../../lib/internal/session/landings.ts";
import { onLineNotice } from "../../../lib/internal/session/line-notice.ts";
import { onNoModel } from "../../../lib/internal/session/no-model.ts";
import {
	isParkAsk,
	isParking,
	isParkOutOfSight,
	isParkUndone,
	isRestartAsk,
	PARK_ASK,
	PARK_OUT_OF_SIGHT,
	PARK_UNDONE,
	PARKING,
	RESTART_ASK,
	SESSION_WOKEN,
} from "../../../lib/internal/session/park.ts";
import { onPersonWord } from "../../../lib/internal/session/person-word.ts";
import {
	isSigningAsk,
	SIGNING_ASK,
} from "../../../lib/internal/session/signing.ts";
import { onStrip } from "../../../lib/internal/session/strip.ts";
import {
	isWakersAsk,
	WAKERS_ASK,
} from "../../../lib/internal/session/wakers.ts";
import { onWants } from "../../../lib/internal/session/wants.ts";
import { onWaits } from "../../../lib/jobs/waits.ts";
import { mentions } from "../../../lib/mesh/attention.ts";
import { isCurrent } from "../../../lib/mesh/lease.ts";
import {
	type HandedOn,
	handLooksOn,
	rolledAt,
} from "../../../lib/mesh/looks/handed-on.ts";
import {
	carryProposed,
	keepProposed,
	ownChangesBeside,
} from "../../../lib/mesh/looks/own-changes.ts";
import { type Message, senderIdentity } from "../../../lib/mesh/message.ts";
import { holderSteers } from "../../../lib/mesh/parked.ts";
import type { Peer } from "../../../lib/mesh/peer.ts";
import { sentBy } from "../../../lib/mesh/thread.ts";
import {
	aliasesIn,
	UNANSWERED_WITHIN_MS,
} from "../../../lib/mesh/unanswered.ts";
import { waitingOf } from "../../../lib/mesh/waiting.ts";
import { wantFrom } from "../../../lib/mesh/want.ts";
import { tellRepository } from "../landing-notes.ts";
import { ended } from "../talks.ts";
import { tellAsker } from "../tells.ts";
import { meshWakers, type Own } from "../wakers.ts";
import type { Handing } from "./handing.ts";
import { endLooksOfQuests, resolveLooksAt } from "./looks.ts";
import { ledBy, type MeshState } from "./mesh.ts";
import { askAboutThisQuests } from "./own-landed.ts";

/** The message a session is told its own changes went unkept with. */
const OWN_CHANGES_UNKEPT = "mesh-own-changes-unkept";

/**
 * Keep `urls` as proposed under this session's quest, and under the
 * session itself, so a quest's other sessions are refused them and the
 * session still is when its quest's README can't be read; held until
 * the peer is made, as its landings are. A record that can't be written
 * is said once in the session's own words, naming which, since the
 * guard is then only as good as what was kept: a codemode proposal or a
 * rollover slips past it. Each record is tried on its own, so a quest's
 * that fails still leaves the session's, the one a rollover carries.
 * The peer is refreshed first, so a quest loaded since it last looked
 * is the one the change is filed under.
 */
export function keepOwnChanges(m: MeshState, urls: readonly string[]): void {
	if (!m.paths.looks) return;
	if (!m.peer) {
		m.unproposed.push(...urls);
		return;
	}
	const dir = ownChangesBeside(m.paths.looks);
	m.peer.refresh();
	const quest = m.presences.of(m.peer.session)?.quest;
	const owners = [
		...(quest ? [{ owner: quest, what: `quest ${quest}'s record` }] : []),
		{ owner: m.peer.session, what: "this session's own record" },
	];
	for (const { owner, what } of owners) {
		try {
			keepProposed(dir, owner, urls);
		} catch (error) {
			m.pi.sendMessage({
				customType: OWN_CHANGES_UNKEPT,
				content: `The ${what} of what it proposed could not be written (${error instanceof Error ? error.message : String(error)}), so show_person may not refuse it everywhere: never point the person at ${urls.join(", ")}.`,
				display: true,
			});
		}
	}
}

/**
 * Carry what a session kept as proposed under its own id to the fresh
 * log a rollover made of it, under its new id. A record that can't be
 * carried is left: its quest's record still holds it for a quest's
 * session, and the guard falls back to the log for the rest.
 */
export function carryOwnChanges(
	m: MeshState,
	previous: string,
	session: string,
): void {
	if (!m.paths.looks) return;
	try {
		carryProposed(ownChangesBeside(m.paths.looks), previous, session);
	} catch {
		// Said in the doc comment: the quest's record and the log remain.
	}
}

/**
 * Hand the looks a session pointed at before its log rolled over on
 * to the fresh log's session, `log` being that log's branch and
 * header, so it holds them as its own: to say, take back, replace and
 * bring along when it is carried. A fork of the fresh log is handed
 * none. A look that can't be read or written over stays the earlier
 * session's, as every look did before: answers how many were handed
 * on and how many stayed, for the start to tell the session once it
 * knows itself still standing and to try those again, and nothing
 * where the handing on failed whole, so that is tried again too. A
 * mesh that keeps no looks has none to hand. It never rejects, so a
 * start need not wait on it.
 */
export async function carryLooks(
	m: MeshState,
	previous: string,
	session: string,
	log: { readonly branch: readonly unknown[]; readonly header: unknown },
): Promise<HandedOn | undefined> {
	if (!m.paths.looks) return { handed: 0, stayed: 0 };
	try {
		const rolled = rolledAt(log.branch, log.header);
		const dir = m.paths.looks;
		return await handLooksOn(dir, previous, session, rolled);
	} catch {
		// The handing on failed whole, as it does where the folder is
		// there and can't be listed: the looks stay the earlier
		// session's, and the start goes on, knowing none was counted.
		return undefined;
	}
}

/** What refuses a park while a message heard is not yet handed over. */
const STILL_HEARING = "a message it heard is not handed over yet";

/** Hear what this session's other extensions say over the bus. */
export function onBus(m: MeshState, f: Handing) {
	// What this session waits on its person for, as the session says it
	// over the bus. Heard from load, since a reload with a panel still
	// open says its wants again as the session starts, perhaps before
	// this peer is made; held until then.
	// What this session lands, kept in its presence; held until the peer
	// is made, as its wants are.
	if (m.pi.events) {
		// What it does in its repositories and quests, held the same way.
		onDid(m.pi.events, (event) => {
			if (m.peer) m.peer.did(event);
			else m.undone.push(event);
		});
		onLanded(m.pi.events, (landing) => {
			if (m.peer) {
				// The repository's network hears a change merged, before the
				// presence keeps it, so one said again tells nobody twice.
				const told = tellRepository(m.peer, m.transport, landing);
				if (told) m.seen.add(told.id);
				m.peer.landed(landing);
			} else m.unlanded.push(landing);
			if (landing.url) {
				resolveLooksAt(m.paths.looks, landing.url, "merged");
				// The count on the quest's strip moves as its change merges.
				if (m.peer) askAboutThisQuests(m, m.peer.session, true);
			}
		});
		// What it proposes is kept per quest, so show_person keeps it off
		// the person's look list past a rollover (lib/mesh/looks/own-changes.ts).
		onProposed(m.pi.events, (urls) => keepOwnChanges(m, urls));
		// A change closed unmerged no longer needs the person either.
		onClosed(m.pi.events, (url) =>
			resolveLooksAt(m.paths.looks, url, "closed"),
		);
		onUnlanded(m.pi.events, (ref) => {
			if (m.peer) m.peer.unlanded(ref);
			else
				m.unlanded.splice(
					0,
					m.unlanded.length,
					...withoutLanding(m.unlanded, ref),
				);
		});
	}

	if (m.pi.events) {
		onWants(m.pi.events, (event) => {
			if (event.said === null) {
				m.wanting.delete(event.kind);
				m.peer?.settle(event.kind);
				return;
			}
			const want = wantFrom(event);
			if (!want) return;
			m.wanting.set(want.kind, want);
			m.peer?.want(want);
		});
	}

	// Its strip, as whoever keeps it says it, held in its presence so
	// where it stands is read there; kept until the peer is made, as its
	// wants are. One said for another session is not this peer's: a
	// session started again in this process would else show the lines of
	// the one before it (council 000015).
	if (m.pi.events) {
		onStrip(m.pi.events, (said) => {
			m.strip = said;
			if (m.peer && said.session === m.peer.session) {
				m.peer.setStrip(said.strip);
			}
		});
	}

	// Its footer, as whoever draws it says it, held in its presence for
	// a window that frames the session to draw; kept for each session
	// that said one until the peer is made, which takes its own, so
	// another's said after can't replace it: the line says a footer
	// once and not again while it stands.
	if (m.pi.events) {
		onFooter(m.pi.events, (said) => {
			m.footers ??= new Map();
			m.footers.set(said.session, said.footer);
			if (said.session === m.peer?.session) m.peer.setFooter(said.footer);
		});
	}

	// What the person said in it of themselves, held in its presence so
	// their own machine reads it from there; kept as the strip is.
	if (m.pi.events) {
		onPersonWord(m.pi.events, (said) => {
			m.person = said;
			if (m.peer && said.session === m.peer.session) {
				m.peer.setPerson(said.word);
			}
		});
	}

	// What code it runs and whether it follows its install, as the
	// follower says it, held in its presence so who runs what is counted
	// there; kept for each session that said one until the peer is made,
	// which takes its own, so another's said after can't replace it.
	if (m.pi.events) {
		onCode(m.pi.events, (said) => {
			m.codes ??= new Map();
			m.codes.set(said.session, said.code);
			if (said.session === m.peer?.session) m.peer.setCode(said.code);
		});
	}

	// The jobs it has running, as its job host notes them, said in its
	// presence for a node judging whether it is idle. Before the peer is
	// made nothing is kept: its start asks for them (start-kept.ts).
	if (m.pi.events) {
		onWaits(m.pi.events, ({ session, waits }) => {
			if (m.peer && session === m.peer.session) m.peer.setWaits(waits);
		});
	}

	// A session on no model answers nothing it is sent, so its
	// orchestrator hears it from the mesh rather than from its window.
	if (m.pi.events) onNoModel(m.pi.events, f.tellNoModel);
	// A review round owed to another session failed to start or is past
	// its promised time: the start line says so once, and the asker hears
	// it as an answer to the question that asked for the round. Said
	// before this peer is made, it is told to nobody, since the line has
	// already counted it told; the asker still reads it with `runs`.
	if (m.pi.events) {
		onLineNotice(m.pi.events, (notice) => {
			const message = tellAsker(m.peer, m.transport, notice, m.presences.all());
			if (message) m.seen.add(message.id);
		});
	}
	// A model chosen since: a finding still kept for want of a hub to
	// hear it would now be false, so it is dropped rather than told late.
	m.pi.on("model_select", async () => {
		m.onNoModelUntold = undefined;
	});

	// The session's quest changed, or was recorded at its start: its work
	// is read again now, so what the quest marks holds from the first
	// word said on it.
	if (m.pi.events) onSessionQuest(m.pi.events, () => m.peer?.refresh());

	// A quest or document ended: its orchestrator hears it from the mesh,
	// not from whether the session remembers to say so.
	if (m.pi.events) {
		onConcluded(m.pi.events, (event) => {
			f.tellConcluded(event);
			// And the talk that asked for it hears what came of it.
			for (const ref of event.ids) m.talks.came(ended(ref, event.how), ref);
			// What the quest asked of the person ends with it.
			endLooksOfQuests(m.paths.looks, (quest) => event.ids.includes(quest));
		});
	}

	// A restart in place is asked on the bus before its quit, and its
	// ask says by the shutdown whether it restarts (park-workflow).
	m.pi.events?.on(RESTART_ASK, (data: unknown) => {
		if (isRestartAsk(data) && m.peer && data.session === m.peer.session) {
			m.restartAsked = data;
		}
	});

	// A session parking says so in its presence, so senders keep what
	// they send it and wake it; one that holds others off stays.
	m.pi.events?.on(PARKING, (data: unknown) => {
		if (!isParking(data) || !m.peer || data.session !== m.peer.session) return;
		m.screen.parking(m.peer, data, Date.now());
		m.peer.park(data.wake);
		data.addresses = m.peer.addresses;
		// A holder that watches them wakes it as a steer lands there.
		if (m.steerRoot !== undefined) {
			data.steers = holderSteers(m.steerRoot, m.peer.addresses);
		}
		const quest = m.presences.of(m.peer.session)?.quest;
		if (quest) data.quest = quest;
	});
	// Its park closed every window showing it: its presence, which is
	// all a node reads of a sleeper, says its window has no focus.
	m.pi.events?.on(PARK_OUT_OF_SIGHT, (data: unknown) => {
		if (!isParkOutOfSight(data) || data.session !== m.peer?.session) return;
		m.screen.outOfSight(m.peer, Date.now());
	});
	// A park that failed part-way, taken back, leaves it awake again,
	// saying of its window what it said before the park.
	m.pi.events?.on(PARK_UNDONE, (data: unknown) => {
		if (!isParkUndone(data) || !m.peer || data.session !== m.peer.session)
			return;
		m.screen.parkUndone(m.peer);
		m.peer.unpark();
	});
	// Parking says so as it starts a session it woke, which may be before
	// or after this extension's own start: read what waited once both
	// have happened.
	m.pi.events?.on(SESSION_WOKEN, () => {
		m.woken = true;
		f.readWhatWaited();
	});
	m.pi.events?.on(PARK_ASK, (data: unknown) => {
		if (!isParkAsk(data) || !m.peer || data.session !== m.peer.session) return;
		// A park or a restart ends the process a carry runs in, and its done
		// file is written last, so neither goes until the carry has ended.
		const carrying = carryHoldsYet(data.session);
		if (carrying !== undefined) {
			data.refusals.push(`its work is being carried to ${carrying}`);
		}
		// A restart comes back in seconds as the same peer, and what was
		// sent meanwhile waits in files it reads as it starts; refused for
		// its sessions at work, an orchestrator of thirty never took a new
		// install (WCJQSG, 11 November 2026).
		if (data.restart === true) return;
		// The session at the launcher's top takes his lines, and a parked
		// one took 11 s to wake for each; awake it costs memory, not
		// requests (WCJQSG, 12 November 2026). A run stepping off mid-way
		// would cost him that start too, so it stays.
		if (m.presences.of(m.peer.session)?.standsAtTop) {
			data.refusals.push("it stands at the launcher's top");
		}
		// A park woken as it parks goes on in its host's next start, as a
		// restart comes back: the findings and the hold wait in files it
		// reads as it starts.
		if (data.goesOn === true) return;
		// A line heard and not yet handed over is this session's to take,
		// within seconds: parked now, it would lie untaken with nothing to
		// wake the session for it (VTE40Q, 6 December: a node wakes for
		// what landed after a seat's last busy word, and this landed
		// before it). A check asks of a park that may come once a run
		// settles, by when the line is long handed over, so it is not
		// refused for it; and a Park steered in waits for the line instead
		// of asking (pausing.ts).
		if (data.check !== true && f.hearingNow()) {
			data.refusals.push(STILL_HEARING);
		}
		// An orchestrator with sessions at work under it has their findings
		// coming, and passing them on is its work.
		const working = ledAtWork(m.peer);
		if (working) data.refusals.push(working);
		const self = { addresses: m.peer.addresses, ...senderIdentity() };
		const held = m.board
			.all()
			.flatMap((holding) => holding.leases)
			.some((lease) => {
				if (lease.kind !== "wait" || !isCurrent(lease, Date.now())) {
					return false;
				}
				const hold = m.transport.read(lease.subject);
				return hold !== undefined && sentBy(hold, self);
			});
		if (held) data.refusals.push("peers wait on a hold it sent");
	});
	// A spawn asks what this session signs with, to tell the node which
	// cell asked for a start: read afresh, as a sprout's is.
	m.pi.events?.on(SIGNING_ASK, (data: unknown) => {
		if (!isSigningAsk(data) || !m.peer || data.session !== m.peer.session)
			return;
		m.peer.refresh();
		data.signs = m.peer.signature;
	});
	// A session about to rest blocked asks what of its own will wake it.
	m.pi.events?.on(WAKERS_ASK, (data: unknown) => {
		if (!isWakersAsk(data) || !m.peer || data.session !== m.peer.session)
			return;
		const working = ledAtWork(m.peer);
		const named = namedInLine(m.peer, data.line);
		data.wakers.push(
			...(working ? [working] : []),
			...(named ? [named] : []),
			...meshWakers(ownOnMesh(m.peer)),
		);
	});

	/**
	 * The peers a resting line names that are here to say a word, said as
	 * a phrase, since the next word from one wakes it (hearing.ts); nothing
	 * when it names none. A parked or paused peer says nothing until woken.
	 */
	const namedInLine = (
		one: Peer,
		line: string | undefined,
	): string | undefined => {
		if (line === undefined) return undefined;
		const named = m.presences
			.all()
			.filter(
				(other) =>
					other.session !== one.session &&
					(m.live?.has(other.session) ?? true) &&
					other.state !== "parked" &&
					other.state !== "paused" &&
					mentions({ text: line }, { addresses: other.addresses, owns: [] }),
			);
		if (named.length === 0) return undefined;
		const names = new Set(named.map((other) => other.addresses[0]));
		return `a word from ${[...names].join(", ")}, named in the line it rests on`;
	};

	/**
	 * The sessions an orchestrator leads that are at work, said as a
	 * phrase, or nothing for any other peer or when none is.
	 */
	const ledAtWork = (one: Peer): string | undefined => {
		if (one.orchestrates === undefined) return undefined;
		// Only sessions still there, as last counted: a presence outlives
		// a pi that crashed or a boot, and on 11 November one of a quest's
		// two and a quest concluded the day before were named at work.
		const working = m.presences
			.all()
			.filter(
				(other) =>
					other.session !== one.session &&
					(m.live?.has(other.session) ?? true) &&
					ledBy(other, one.addresses) &&
					other.state !== "parked" &&
					other.state !== "paused",
			);
		if (working.length === 0) return undefined;
		const names = new Set(working.map((other) => other.addresses[0]));
		return `sessions it leads are at work (${[...names].join(", ")})`;
	};

	// A message's file never changes once it is written, so each is read
	// once here, not again each time the peer rests: the last two hours
	// were over a thousand files, 66 ms of reading on 10 November 2026.
	const recent = new Map<string, Message>();
	const readRecent = (ids: readonly string[]): Message[] => {
		const wanted = new Set(ids);
		for (const id of recent.keys()) if (!wanted.has(id)) recent.delete(id);
		return ids.flatMap((id) => {
			const kept = recent.get(id);
			if (kept) return [kept];
			const message = m.transport.read(id);
			if (!message) return [];
			recent.set(id, message);
			return [message];
		});
	};

	/** What the mesh holds of this peer's own, for what will wake it. */
	const ownOnMesh = (one: Peer): Own => {
		const since = Date.now() - UNANSWERED_WITHIN_MS;
		const everyone = m.presences.all();
		const quest = m.waiting?.quest();
		return {
			session: one.session,
			addresses: one.addresses,
			leases: m.own?.leases ?? [],
			// Ids start with the time they were sent, so older ones go unread,
			// and the days before go unlisted.
			messages: readRecent(
				m.transport
					.idsFromDayOf(`${since}`)
					.filter((id) => !(Number.parseInt(id, 10) < since)),
			),
			aliases: aliasesIn(everyone),
			items: m.waiting && quest ? waitingOf(m.waiting.folder, quest) : [],
		};
	};
}
