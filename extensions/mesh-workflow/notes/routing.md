# Routing

The sender knows what a message is about, so it chooses who
hears; but a sender made to name a group before it may speak
often names the wrong one or none, and a refused message is
one nobody hears. So a message with no `to` is routed, by the
first of these that answers (a question is the exception: one
routed to a named group is refused, since it would start a
turn in every member, see [mesh_send](mesh-send.md)):

- **references:** the named groups the text mentions as
  people write them (`core.nix` for `#repo/core-nix`, "the
  stick" for `#stick`), a group a broader one it mentions
  already reaches left out, and the home of each peer it names
  by address or by something it owns that those do not reach.
  A name shorter than four letters is too common a word to
  count.
- **the classifier:** asked to pick, among the named groups
  other peers are in and the whole machine, the one whose work
  the message is about, and trusted only at 0.8 or more, or
  0.95 for the whole machine, which costs every peer a line.
  Asked live about thirteen messages, the five groups it
  picked at 0.8 or more were all right and its wrong groups
  came at two in three or less; it gave the whole machine 0.97
  and 1.0 for two reboots, but 0.92 for "going to lunch".
- **a rule:** a hold holds the whole machine; anything else
  goes to this peer's scopes that another peer is in; failing
  those, to the nearest quest above this peer's own that
  another peer hears, since a subquest alone on its scope is
  still its parent's work; failing that, to this peer's own
  orchestration, quest or repository group, where it waits for
  whoever joins. Only a hold, or a message from a peer on no
  work at all, goes to the whole machine.

A peer that stopped the sender is never routed to. The sender
is told where the message went and why, so it can send again
naming the groups.

A message that opens by naming peers ("P9R1KI: may I", or
"@WCJQSG the schema") is for them, so it goes to their homes
alone, wherever it was sent and whether or not it named a
group. Sent to a group they share, every other member would
read it only to learn it was not theirs: on 22 October
questions meant for one session went to a design group of
five.
Two are left where they were sent: an answer, since the group
its question went to sees by it that the question is
answered, and a replacement, which goes wherever what it
replaces went. An opening that names anything but other
peers, as a sender signing its own message does, is not
read as an address.
