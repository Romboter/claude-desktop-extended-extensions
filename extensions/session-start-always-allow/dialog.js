"use strict";
// The dialog flow, ported from the fork's session_start_permission.js. Returning undefined leaves
// upstream's in-chat card in charge (nothing eligible, no visible window, any failure before an answer).
// After an answer, a failure denies. No CLI rule or child-session permission is ever written.
const fs = require("fs");
const path = require("path");

// Upstream's own ranking; an unknown mode never qualifies for a remembered approval.
const MODE_RANK = { plan: 0, default: 1, dontAsk: 1, acceptEdits: 2, auto: 3, bypassPermissions: 4 };
const PLACE_FIELDS = ["host", "environment", "preset", "repository"];
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const absolute = (v) => typeof v === "string" && v.length <= 4096 && path.isAbsolute(v) && !/[\u0000-\u001f\u007f]/.test(v);

function destination(input) {
  if (input.cwd === undefined) return;
  if (!absolute(input.cwd)) throw Error("Invalid local destination");
  const resolved = fs.realpathSync(input.cwd);
  if (!fs.statSync(resolved).isDirectory()) throw Error("Destination is not a directory");
  return resolved;
}

// The asking session's project (originCwd || cwd) on this computer only. undefined = no remembered scope.
function projectKey(session) {
  if (!session || typeof session !== "object") return;
  if (session.sshConfig || session.wslConfig) return;
  if (session.backend && session.backend.remoteTarget !== undefined) return;
  const dir = session.originCwd || session.cwd;
  if (!absolute(dir)) return;
  let key = path.normalize(dir);
  if (key.length > path.parse(key).root.length && key.endsWith(path.sep)) key = key.slice(0, -1);
  return key;
}

// A request a remembered approval may cover: this project's default destination, at this session's mode or lower.
function inScope(input, session) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return false;
  for (const f of PLACE_FIELDS) if (has(input, f) && input[f] !== undefined) return false;
  if (input.target !== undefined && input.target !== "local") return false;
  if (input.permission_mode === undefined) return true;
  const parent = session && session.permissionMode, child = input.permission_mode;
  if (typeof child !== "string" || !has(MODE_RANK, child) || typeof parent !== "string" || !has(MODE_RANK, parent)) return false;
  if (MODE_RANK[child] > MODE_RANK[parent]) return false;
  if (child === "dontAsk" && parent !== "dontAsk") return false; // dontAsk refuses instead of asking
  return true;
}

// Hidden, minimized or gone: no dialog.
function sessionWindow(getWindow) {
  let win;
  try { win = getWindow(); } catch { return; }
  if (!win || win.isDestroyed() || !win.isVisible() || win.isMinimized()) return;
  return win;
}

const clip = (t, max) => { const c = Array.from(String(t)); return c.length > max ? c.slice(0, max).join("") + "…" : c.join(""); };
const oneLine = (v, max) => (typeof v === "string" && v.trim() ? clip(v.replace(/\s+/g, " ").trim(), max) : undefined);

function describe(input, session, sessionId, key, target, place, canRemember) {
  const title = oneLine(input.title, 120);
  const lines = ["Asked by: " + (oneLine(session && session.title, 120) || String(sessionId)), "Project: " + key];
  lines.push(target === undefined
    ? "Destination: this project, " + (input.use_worktree === false ? "sharing this session's checkout" : "its default checkout or worktree")
    : "Destination directory: " + target);
  if (place) lines.push("", place.sentence);
  lines.push("Permission mode: " + (typeof input.permission_mode === "string" ? oneLine(input.permission_mode, 40) : "this session's (" + (oneLine(session && session.permissionMode, 40) || "unknown") + ")"));
  if (oneLine(input.model, 80)) lines.push("Model: " + oneLine(input.model, 80));
  if (oneLine(input.effort, 40)) lines.push("Effort: " + oneLine(input.effort, 40));
  const prompt = typeof input.prompt === "string" && input.prompt.trim() ? clip(input.prompt.trim(), 300) : "(none)";
  lines.push("", "Prompt Claude wrote:", prompt, "");
  if (canRemember) lines.push(target === undefined
    ? "\"Allow always\" remembers this for THIS project and the default destination only. "
    : "\"Allow always\" remembers this for THIS asking project and ONLY the destination directory shown above, while the asking session stays the same. A new asking session or an app restart asks again for the folder. It does not trust other folders. ");
  lines.push("Sessions started this way run in this session's permission mode (or a lower one) from a prompt Claude wrote; nothing inside them is approved by this.");
  return {
    title: "Start another session?",
    message: title ? "Claude wants to start the session \"" + title + "\"" : "Claude wants to start another session",
    detail: lines.join("\n"),
  };
}

// env: { store, getWindow, dialog, canRemember, log }
async function run(input, signal, eligible, ctx, env) {
  const { store, canRemember } = env;
  let answered = false;
  try {
    if (!(await eligible())) return;
    const session = ctx.session, key = projectKey(session);
    if (key === undefined) return env.log("card kept: scope:project");
    if (!inScope(input, session)) return env.log("card kept: scope:input");
    const target = destination(input);
    const grantKey = target === undefined ? key : JSON.stringify([key, target]);
    const place = await ctx.place();
    if (signal && signal.aborted) return { behavior: "deny", message: "Request aborted" };
    // A first-use destination still needs visible consent, even if an older remembered start exists.
    if (!place && canRemember && store.has(grantKey)) {
      if (destination(input) !== target || projectKey(ctx.session) !== key) {
        return { behavior: "deny", message: "The remembered session-start destination changed. Nothing was started." };
      }
      return { behavior: "allow", updatedInput: input };
    }
    const win = sessionWindow(env.getWindow);
    if (!win) return env.log("card kept: window");
    const revision = store.revision;
    const text = describe(input, session, ctx.sessionId, key, target, place, canRemember);
    win.show(); win.focus();
    const answer = await env.dialog.showMessageBox(win, {
      type: "question", title: text.title, message: text.message, detail: text.detail,
      buttons: canRemember ? ["Deny", "Allow once", "Allow always"] : ["Deny", "Allow once"],
      defaultId: 0, cancelId: 0, noLink: true, ...(signal ? { signal } : {}),
    });
    answered = true;
    const stale = () => (signal && signal.aborted) || store.revision !== revision;
    const cancelled = { behavior: "deny", message: "Session-start approval was cancelled or revoked. Nothing was started." };
    if (stale()) return cancelled;
    if (!answer || (answer.response !== 1 && answer.response !== 2)) return { behavior: "deny", message: "User rejected starting another session.", interrupt: false };
    // Re-read the host's rules after the person answers: a changed policy must not fall through with a stale approval.
    if (!(await eligible(true))) return { behavior: "deny", message: "Session-start policy or destination changed while awaiting approval. Nothing was started. Call the tool again for a fresh approval." };
    if (stale()) return cancelled;
    const currentPlace = await ctx.place();
    if (destination(input) !== target || projectKey(ctx.session) !== key || JSON.stringify(currentPlace) !== JSON.stringify(place) || stale() || !inScope(input, ctx.session)) {
      return { behavior: "deny", message: "The session-start destination or consent changed. Nothing was started; request fresh approval." };
    }
    if (answer.response === 2) {
      const saved = store.grant(grantKey);
      if (!saved || saved.ok !== true) return { behavior: "deny", message: "The remembered session-start approval could not be saved. Nothing was started; choose Allow once to continue." };
    }
    const result = { behavior: "allow", updatedInput: input };
    ctx.onApproved(result);
    return result;
  } catch (error) {
    // An unavailable store, window, dialog or host-policy check never approves.
    env.log("error: " + String(error));
    if (answered) return { behavior: "deny", message: "The session-start approval could not be revalidated or saved. Nothing was started. Call the tool again for a fresh approval." };
  }
}

module.exports = { run, inScope, projectKey, destination, describe, absolute, MODE_RANK };
