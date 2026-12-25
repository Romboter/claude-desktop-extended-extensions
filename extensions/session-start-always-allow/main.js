"use strict";
// Wires the dialog into the permission broker. Two spliced hooks (see manifest patches):
//   prompter.__cdxSsDeps  the broker's collaborators, handed to the prompter in the broker's constructor
//   globalThis.__cdxSs.ask(...)  called right before upstream raises its in-chat card for a tool ask
// If this module did not load, both are inert and upstream's card is untouched.
const fs = require("fs");
const path = require("path");
const { run, absolute } = require("./dialog");
const { names, matcher } = require("./resolve");

const MAX_GRANTS = 50;
const TOOL = "mcp__ccd_session__start_session";

function makeStore(file) {
  let revision = 0;
  const read = () => {
    try {
      const raw = JSON.parse(fs.readFileSync(file, "utf8")), out = {};
      for (const [k, v] of Object.entries(raw || {})) if (v && typeof v.grantedAt === "number" && validKey(k)) out[k] = { grantedAt: v.grantedAt };
      return out;
    } catch { return {}; }
  };
  const validKey = (k) => {
    if (absolute(k)) return true;
    try { const p = JSON.parse(k); return Array.isArray(p) && p.length === 2 && p.every(absolute) && JSON.stringify(p) === k; } catch { return false; }
  };
  return {
    get revision() { return revision; },
    has: (k) => typeof k === "string" && Object.prototype.hasOwnProperty.call(read(), k),
    grant(k) {
      if (!validKey(k)) return { ok: false };
      try {
        const g = read(); g[k] = { grantedAt: Date.now() };
        const keep = Object.keys(g).sort((a, b) => g[b].grantedAt - g[a].grantedAt).slice(0, MAX_GRANTS);
        const out = {}; for (const x of keep) out[x] = g[x]; out[k] = g[k];
        fs.writeFileSync(file + ".tmp", JSON.stringify(out, null, 1));
        fs.renameSync(file + ".tmp", file);
        revision++;
        return { ok: true };
      } catch { return { ok: false }; }
    },
    count: () => Object.keys(read()).length,
    forget() { try { fs.rmSync(file, { force: true }); } catch {} revision++; },
  };
}

exports.start = (api) => {
  const electron = require("electron");
  const canRemember = true; // "Allow always" is always offered; turning the extension off returns to upstream's card
  const store = makeStore(path.join(api.dataDir(), "grants.json"));
  api.handle("forget", () => { const n = store.count(); store.forget(); return { ok: true, message: n ? "Forgot " + n + " remembered approval" + (n === 1 ? "" : "s") : "Nothing was remembered" }; });
  const log = (m) => api.log(m);
  const resolved = new Map(); // broker chunk file -> resolved names

  // The app's main window is a BaseWindow (with web views), which BrowserWindow.getAllWindows() does not list.
  const getWindow = () => [...new Set([...(electron.BaseWindow ? electron.BaseWindow.getAllWindows() : []), ...electron.BrowserWindow.getAllWindows()])]
    .find((w) => !w.isDestroyed() && w.isVisible() && !w.isMinimized());

  globalThis.__cdxSs = {
    // self: the prompter; y: upstream's ask context {sessionId, toolName, diag, session}; data: the tool input.
    async ask(self, y, data, signal, ev, file) {
      try {
        if (!y || y.toolName !== TOOL) return;
        const deps = self.__cdxSsDeps;
        let n = resolved.get(file);
        if (!n) resolved.set(file, (n = names(fs.readFileSync(file, "utf8"))));
        const apiNs = ev(n.api), gate = ev(n.gate);
        for (const k of [n.hostCli, n.hostPolicy, n.ownAsk, n.unattended]) if (typeof apiNs[k] !== "function") throw new Error("api export " + k + " is not a function");
        if (typeof gate !== "function") throw new Error("start gate is not a function");
        const match = matcher(apiNs);
        const sid = y.sessionId, tool = y.toolName, o = y.diag, session = y.session;
        const cwdAbs = typeof data?.cwd === "string" && absolute(data.cwd);

        const eligible = async (recheck) => {
          const tok = (v) => (typeof v === "string" && /^[A-Za-z][\w-]{0,39}$/.test(v) ? v : typeof v);
          const keep = (r) => { if (!recheck) log("card kept: " + r); return false; };
          if (!deps) return keep("wiring");
          const place = await deps.starts.firstUseSidePlace(sid, tool, data);
          const hasSentence = place !== undefined && typeof place.sentence === "string";
          // The ask is only the first-use folder sentence (a hook ask may arrive as that); it is answered in the dialog.
          const placeAsk = data?.cwd !== undefined && hasSentence && o?.decisionReason === place.sentence && (o?.decisionReasonType === "hook" || o?.decisionReasonType === undefined);
          // Upstream's ordinary card (no reason, or a server-policy rule reason) for an explicit local folder first used here.
          const placeOrdinary = hasSentence && cwdAbs && o !== undefined && o.handedToPerson !== true && ((o.decisionReason === undefined && o.decisionReasonType === undefined) || o.decisionReasonType === "rule");
          if (o === undefined) return keep("gate:options");
          if (session === undefined) return keep("gate:session");
          if (!(o.decisionReasonType === undefined || o.decisionReasonType === "rule" || placeAsk)) return keep("gate:decisionReasonType=" + tok(o.decisionReasonType));
          if (!(o.forceAskCause === undefined || o.forceAskCause === "ordinary")) return keep("gate:forceAskCause=" + tok(o.forceAskCause));
          for (const f of ["firstDriveReference", "rulesLock", "connectorAsk"]) if (o[f] !== undefined) return keep("gate:" + f);
          for (const f of ["nameTrustWithheld", "defaultToNo", "settingsFileRuleAsk", "suppressAlwaysAllowRule", "viaHostCliLauncher"]) if (o[f] === true) return keep("gate:" + f);
          if (o.handedToPerson === true && !placeAsk) return keep("gate:handedToPerson");
          if (self.config.getSession(sid) !== session) return keep("sessionChanged");
          if (apiNs[n.hostCli](session)) return keep("hostCliLauncher");
          if (session.permissionMode === "plan") return keep("planMode");
          if (self.config.laptopMcpToolAsksEveryCall?.(sid, tool) === true) return keep("laptopAsksEveryCall");
          if (apiNs[n.hostPolicy](tool)) return keep("hostPolicy");
          if (apiNs[n.unattended](sid, (e) => self.config.getSession(e))) return keep("unattended");
          if (deps.lookups.internalNameProvenanceVerdict(sid, tool) !== undefined) return keep("provenance");
          if (gate(tool, data, sid, (e) => self.config.getSession(e), o.toolUseID, "canUseTool")) return keep("startGate");
          if (place !== undefined && !placeAsk && !placeOrdinary) return keep("firstUsePlace");
          const verdict = await deps.forceAsk.forceAskVerdict(tool, data, sid);
          if (!(verdict.cause === "ordinary" || verdict.standDown === "bypass")) return keep("forceAsk:" + tok(verdict.cause ?? verdict.standDown));
          if ((await apiNs[n.ownAsk](session.query, tool)) !== false) return keep("ownAskRules");
          const listing = await session.query?.listPermissionRules?.();
          const rules = listing?.state?.rules;
          if (!(listing?.state?.managedOnly === false && Array.isArray(rules) && rules.every((r) => r && typeof r.rule === "string" && typeof r.behavior === "string" && typeof r.source === "string"))) return keep("rules:listing");
          const policyAsk = o.decisionReasonType === "rule" && o.reasonFromApp !== true && rules.some((r) => r.notInEffect !== true && r.behavior === "ask" && r.source === "mcpServerPolicy" && match(r.rule, tool));
          if (!(placeAsk || (o.decisionReason === undefined && o.decisionReasonType === undefined) || policyAsk)) return keep("reason");
          if (rules.some((r) => r.notInEffect !== true && r.behavior === "deny" && match(r.rule, tool))) return keep("rules:deny");
          return true;
        };

        return await run(data, signal, eligible, {
          session, sessionId: sid,
          place: () => deps.starts.firstUseSidePlace(sid, tool, data),
          onApproved: (r) => deps.answers.allowedOnCardJustNow.add(r),
        }, { store, canRemember, getWindow, dialog: electron.dialog, log });
      } catch (e) {
        log("card kept, error before an answer: " + String(e));
      }
    },
  };
  api.log("ready");
};
