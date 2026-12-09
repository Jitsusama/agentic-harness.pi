# Process

One process's shared state and how its callers take turns.

## Files

- **`async-mutex.ts`**: a FIFO mutex for critical sections within
  one process.
- **`nested.ts`**: the processes a reader sees that count their pids
  in a namespace below its own, each by the pid it counts itself as
  and its start, so a record a fenced pi wrote can be judged from
  outside its fence.
- **`pid-namespace.ts`**: whether this process is in a pid namespace
  of its own, as a fenced lane and a cloud room's pi are, where its
  pid names it to nobody outside.
- **`process-global.ts`**: singletons shared across an extension's
  module instances.
- **`single-flight.ts`**: one flight per key, which later callers
  join; work that coalesces, running once more after the run going
  for every call that came during it; and `loadOnce`, through which
  every lazy import loads its module once.
- **`stays-with-pi.ts`**: `withPi`, marking a spawn to stay where
  pi is rather than in the cgroup the priority workflow places
  children in, kept apart from that placing so a helper the
  priority workflow itself uses, as the call probe is, needn't
  import it.
