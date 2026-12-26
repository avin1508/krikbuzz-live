// Leader election with a Redis lock, so only ONE instance runs the simulator.
// Two simulators would both bowl ball N; the unique (matchId, seq) index would
// reject one, but the match would stutter. The lock prevents that in the first place.
//
//   SET sim:leader:demo <instanceId> NX PX 6000
//   NX  = only if nobody holds it,  PX 6000 = it expires by itself after 6 s
//
// The leader renews the lock every 2 s (3 tries before it expires). If the leader crashes,
// it stops renewing, the lock expires within 6 s, and another instance takes over and resumes
// the match from the database.

export const LOCK_TTL_MS = 6_000;
export const CHECK_EVERY_MS = 2_000;

// "Extend the lock only if it is still mine", as one atomic step inside Redis.
// (A GET followed by a separate PEXPIRE could extend a lock someone else just took.)
export const RENEW_SCRIPT = `
  if redis.call('get', KEYS[1]) == ARGV[1] then
    return redis.call('pexpire', KEYS[1], ARGV[2])
  end
  return 0`;

// "Delete the lock only if it is still mine", used on a clean shutdown so the
// other instance can take over at once instead of waiting for the expiry.
export const RELEASE_SCRIPT = `
  if redis.call('get', KEYS[1]) == ARGV[1] then
    return redis.call('del', KEYS[1])
  end
  return 0`;

export function startLeaderElection({ redis, key, instanceId, onElected, onDemoted }) {
  let isLeader = false;
  let checking = false;

  async function check() {
    if (checking) return; // the previous check (e.g. a slow simulator start) is still running
    checking = true;
    try {
      if (isLeader) {
        const renewed = await redis.eval(RENEW_SCRIPT, 1, key, instanceId, LOCK_TTL_MS);
        if (!renewed) {
          isLeader = false;
          console.log(`${instanceId} lost the simulator lock`);
          onDemoted();
        }
      } else {
        const won = await redis.set(key, instanceId, 'PX', LOCK_TTL_MS, 'NX');
        if (won === 'OK') {
          isLeader = true;
          console.log(`${instanceId} is now the simulator leader`);
          await onElected();
        }
      }
    } catch (err) {
      // Redis unreachable: keep the current role and try again on the next check.
      console.error('Leader check failed:', err.message);
    } finally {
      checking = false;
    }
  }

  check();
  const timer = setInterval(check, CHECK_EVERY_MS);

  return {
    isLeader: () => isLeader,
    async stop() {
      clearInterval(timer);
      if (!isLeader) return;
      isLeader = false;
      onDemoted();
      await redis.eval(RELEASE_SCRIPT, 1, key, instanceId).catch(() => {});
    },
  };
}
