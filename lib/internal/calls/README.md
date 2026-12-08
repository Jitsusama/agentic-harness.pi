# Calls

Whether the person is on a call, asked one way for everything that
holds work back for one: the machine's queue (`priority/call.ts`),
which starts no heavy work during a call, a prompt cache's warm
(`cache/calls.ts`), which waits one out, and a tree sweep, which
stands down for one.

## Files

- **`probe.ts`**: asking `a-call-is-on` by its exit, answering by its
  own timer and killing a program past its time with all it started,
  and telling its caller, on each ask, when the program can't be asked:
  missing, refusing its arguments, or there but unable to run. Each
  caller decides how often to say it, and to whom.
- **`watch.ts`**: watching for a call through such an ask every few
  seconds, for work that must answer at once, from where it runs,
  whether one is on: a tree sweep asks before each tree. It keeps its
  last answer through an ask that can't say.
