"use strict";
// The policy of the
// cache warmer. One timer per session, armed when a turn ends, sends one tiny turn shortly before
// the prompt cache would lapse. Everything it touches comes in through `deps`.
// Cost units (ponytail: ratios of the base input price, so poke and rewrite compare in the same
// unit; revisit if the rates change): poke = context x the model's cache read rate (POKE below),
// rewrite = context x 1.25 (5m) or x 2 (1h), context = input + cache read + cache write of the last usage.
module.exports = function createCacheWarm(deps) {
  const MIN = 60000, HOUR = 3600000;
  const TTL = { "5m": 5 * MIN, "1h": HOUR }, MARGIN = { "5m": MIN, "1h": 5 * MIN };
  const REWRITE = { "5m": 1.25, "1h": 2 }, MIN_LEAD = 30000;
  // Cache read rate by model, from platform.claude.com/docs/en/build-with-claude/prompt-caching.
  // An unknown model gets the standard 0.1, the dearest, so warming stops early rather than late.
  const POKE = m => /(fable|mythos)-5-[12]/.test(m) ? 0.025 : /(opus|sonnet)-5-[56]/.test(m) ? 0.05 : 0.1;
  const sessions = new Map();

  const notify = () => { try { deps.changed?.(); } catch (ignored) {} };
  const off = id => { try { return deps.isOff?.(id, sessions.get(id)?.context) === true; } catch (ignored) { return false; } };
  const say = (id, what, st) => {
    st.note = what.startsWith("skip(") ? what.slice(5, -1) : undefined; // shown by the sidebar
    deps.log(`[cache-warm] ${id} ${what} read=${st.read} write=${st.write} tier=${st.ttl}`);
    notify();
  };
  // A session's tally since your last message, kept by the caller so the limits survive a restart.
  // `at`: the latest moment a call it accounts for can have; a newer one is new work.
  const keep = (id, st, at) => { try { deps.save?.(id, { lastRealAt: st.lastRealAt, spent: st.spent, pokes: st.pokes || 0, at }); } catch (ignored) {} };
  const kept = id => { try { return deps.load?.(id); } catch (ignored) { return undefined; } };
  const arm = (id, st, now) => {
    st.handle = deps.setTimer(() => fire(id), Math.max(0, st.expiresAt - MARGIN[st.ttl] - now));
  };
  const drop = id => {
    const st = sessions.get(id);
    if (st && st.handle !== undefined) deps.clearTimer(st.handle);
    sessions.delete(id);
    notify();
  };
  const fail = (id, st, reason) => {
    st.pending = undefined; say(id, `skip(${reason})`, st);
    if (reason === "gone") sessions.delete(id); // archived or deleted: nothing left to warm
  };

  function fire(id) {
    try { check(id); } catch (error) { try { deps.log("[cache-warm] " + id + " error " + String(error)); } catch (ignored) {} }
  }
  function check(id) {
    const st = sessions.get(id);
    if (!st) return;
    st.handle = undefined;
    const cfg = deps.config(), now = deps.now();
    if (!cfg.enabled) { api.stopAll(); return; }
    if (off(id)) return; // switched off for this session: its record stays for the display
    const pokeCost = st.context * POKE(st.model), limit = cfg.rewrites * st.context * REWRITE[st.ttl];
    if (now > st.expiresAt) return say(id, "skip(cold)", st);
    if (st.expiresAt - now < MIN_LEAD) return say(id, "skip(late)", st);
    if (now - st.lastRealAt > cfg.hours * HOUR) return say(id, "skip(time-cap)", st);
    if (cfg.rewrites > 0 && st.spent + pokeCost > limit) return say(id, "skip(cost-cap)", st);
    const uuid = deps.newUuid();
    st.pending = uuid;
    st.pokes = (st.pokes || 0) + 1;
    keep(id, st, now + 2 * MIN); // the app may quit while this poke is still running
    say(id, "poke", st);
    Promise.resolve().then(() => deps.sendPoke(id, uuid)).then(
      result => { if (!result || !result.delivered) fail(id, st, (result && result.reason) || "not-delivered"); },
      () => fail(id, st, "error"));
  }

  const api = {
    turnEnded(id, usage, uuid) { try { ended(id, usage, uuid); } finally { notify(); } },
    // After a restart: the last real API call of a session, read from its transcript (`at` = when
    // it finished). Same path as a turn end, with that moment as "now". A live record wins.
    seed(id, usage, at, model) {
      if (sessions.has(id)) return;
      try { ended(id, usage, undefined, at); const st = sessions.get(id); if (st) st.model = model; } finally { notify(); }
    },
    // Per-session switch: off stops the timer, on re-arms it while the cache still lives.
    setOff(id, isOff) {
      const st = sessions.get(id);
      if (st) {
        if (st.handle !== undefined) { deps.clearTimer(st.handle); st.handle = undefined; }
        if (!isOff && deps.config().enabled && st.expiresAt > deps.now()) arm(id, st, deps.now());
      }
      notify();
    },
    // A setting changed: arm or disarm records to match, without waiting for their next turn.
    refresh() {
      const now = deps.now();
      for (const [id, st] of sessions) {
        if (off(id)) { if (st.handle !== undefined) { deps.clearTimer(st.handle); st.handle = undefined; } }
        else if (st.handle === undefined && !st.pending && !st.note && st.expiresAt > now && deps.config().enabled) arm(id, st, now);
      }
    },
    // The cache lifetime counts from the START of the request, but a turn end only says when it
    // finished. A moment later the transcript's call (its start time) corrects the expiry, earlier
    // only, and only if it is the same call (same read and write counts as the record).
    refine(id, usage, startedAt, model) {
      const st = sessions.get(id);
      if (!st || st.expiresAt === undefined || !TTL[st.ttl] || !(startedAt > 0)) return;
      if (((usage && usage.cache_read_input_tokens) || 0) !== st.read || ((usage && usage.cache_creation_input_tokens) || 0) !== st.write) return;
      if (model) st.model = model;
      const expiry = startedAt + TTL[st.ttl];
      if (!(expiry < st.expiresAt)) return;
      st.expiresAt = expiry;
      if (st.handle !== undefined) { deps.clearTimer(st.handle); st.handle = undefined; arm(id, st, deps.now()); }
      notify();
    },
    // What the sidebar shows, by session id. `armed`: a poke is scheduled.
    snapshot() {
      const out = {};
      for (const [id, st] of sessions) {
        out[id] = { expiresAt: st.expiresAt, ttl: st.ttl, pokes: st.pokes || 0, note: st.note, armed: st.handle !== undefined, context: st.context };
      }
      return out;
    },
    sessionGone: drop,
    size: () => sessions.size,
    stopAll() { for (const id of [...sessions.keys()]) drop(id); },
  };
  function ended(id, usage, uuid, at) {
      const cfg = deps.config();
      if (!cfg.enabled) { drop(id); return; }
      const total = ((usage && usage.input_tokens) || 0) + ((usage && usage.cache_read_input_tokens) || 0) +
        ((usage && usage.cache_creation_input_tokens) || 0);
      if (total === 0) return; // a result with no API call behind it (a local command): nothing changed
      let st = sessions.get(id);
      if (!st) sessions.set(id, st = { spent: 0 });
      if (st.handle !== undefined) { deps.clearTimer(st.handle); st.handle = undefined; }
      const isPoke = uuid !== undefined && uuid === st.pending;
      if (isPoke) st.pending = undefined;
      const split = (usage && usage.cache_creation) || {};
      st.read = (usage && usage.cache_read_input_tokens) || 0;
      st.write = (usage && usage.cache_creation_input_tokens) || 0;
      st.context = ((usage && usage.input_tokens) || 0) + st.read + st.write;
      if (split.ephemeral_1h_input_tokens > 0) st.tier = "1h";
      else if (split.ephemeral_5m_input_tokens > 0) st.tier = "5m";
      const now = at === undefined ? deps.now() : at;
      if (!isPoke || st.lastRealAt === undefined) { st.lastRealAt = now; st.spent = 0; st.pokes = 0; }
      // seeding after a restart: the last call may be one of ours, not your message
      const was = at === undefined ? undefined : kept(id);
      if (was && at <= was.at) { st.lastRealAt = was.lastRealAt; st.spent = was.spent; st.pokes = was.pokes; }
      // The observed tier wins over the env var: the server can downgrade a session to 5m.
      st.ttl = st.tier || (TTL[cfg.ttlEnv] ? cfg.ttlEnv : undefined);
      if (!st.ttl) { st.ttl = "?"; say(id, "skip(no-tier)", st); return; }
      if (isPoke) {
        st.spent += st.read * POKE(st.model) + st.write * REWRITE[st.ttl]; // what the poke really cost
        if (st.read === 0) { say(id, "skip(cold)", st); return; } // it missed the cache: stop the chain
      }
      if (st.read === 0 && st.write === 0) { say(id, "skip(cold)", st); return; }
      st.expiresAt = now + TTL[st.ttl];
      if (at === undefined) keep(id, st, now);
      st.note = undefined;
      if (!off(id)) arm(id, st, deps.now()); // the timer runs on the real clock, `now` may be a seeded past moment
      if (at === undefined) try { deps.refine?.(id); } catch (ignored) {} // a live turn: correct to the request start
  }
  return api;
};
