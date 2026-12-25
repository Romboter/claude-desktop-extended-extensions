"use strict";
// diff-views main logic against a fake electron and a real temp git repo:
// spawn hook -> turn snapshot, ipc interception, state/set-mode, branch and turn rewrites.
const bundled = require("../scripts/bundle").read;
const Module = require("module"), assert = require("assert"), cp = require("child_process");
const fs = require("fs"), os = require("os"), path = require("path");

const listeners = {};
const fakeElectron = {
  app: { on: (ev, fn) => (listeners[ev] = listeners[ev] || []).push(fn), whenReady: () => Promise.resolve() },
  ipcMain: { handle() {} },
};
const load = Module._load;
Module._load = (req, ...r) => (req === "electron" ? fakeElectron : load(req, ...r));

const repo = fs.mkdtempSync(path.join(os.tmpdir(), "dv-test-"));
const sh = (...a) => cp.execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: repo, encoding: "utf8" }).trim();
sh("init", "-q", "-b", "main");
fs.writeFileSync(path.join(repo, "a.txt"), "one\n");
sh("add", "-A"); sh("commit", "-qm", "base");
sh("checkout", "-qb", "feature");
fs.writeFileSync(path.join(repo, "b.txt"), "branch file\n");
sh("add", "-A"); sh("commit", "-qm", "feature work");
const baseSha = sh("rev-parse", "main"), headSha = sh("rev-parse", "HEAD");

new Function(bundled(path.join(__dirname, "../extensions/diff-views/page.js"))); // page compiles
const channels = new Map(), logs = [];
require("../extensions/diff-views/main.js").start({
  name: "diff-views", log: (m) => logs.push(m), handle: (c, fn) => channels.set(c, fn),
});
const wc = { ipc: { handle: (c, fn) => (wc.reg[c] = fn) }, reg: {}, send() {}, isDestroyed: () => false, on() {} };
listeners["web-contents-created"].forEach((fn) => fn({}, wc));
const calls = [];
const PREFIX = "$eipc_message$_uuid_$_claude.web_$_LocalSessions_$_";
wc.ipc.handle(PREFIX + "getGitDiff", async (_e, ...args) => { calls.push(args); return { files: [], base_ref: "x" }; });
wc.ipc.handle(PREFIX + "getGitInfo", async () => ({ repo: "r", branch: "feature", defaultBranch: "main" }));
const diff = wc.reg[PREFIX + "getGitDiff"];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  // a CLI spawn in the repo, then one user turn
  const child = cp.spawn(process.execPath, ["-e", "setTimeout(()=>{},4000)", "--", "--output-format", "stream-json", "--input-format", "stream-json"], { cwd: repo });
  await wait(400);
  await wc.reg[PREFIX + "getGitInfo"]({}, repo); // upstream verdict marks the cwd trusted
  fs.writeFileSync(path.join(repo, "c.txt"), "uncommitted\n");
  child.stdin.write(JSON.stringify({ type: "user", message: { role: "user", content: "hi" } }) + "\n");
  for (let i = 0; i < 50 && !logs.some((l) => /turn snapshot/.test(l)); i++) await wait(100);

  let st = await channels.get("state")({ url: "https://claude.ai/" });
  assert.strictEqual(st.ok, true); assert.strictEqual(st.enabled, true);
  assert.strictEqual(st.hasTurnSnapshot, true, "turn snapshot recorded: " + logs.join(" | "));

  await diff({}, repo, "main"); // working mode registers the panel's repo
  st = await channels.get("state")({ url: "https://claude.ai/" });
  assert.strictEqual(st.isGitRepo, true); assert.strictEqual(st.mode, "working");

  assert.strictEqual((await channels.get("set-mode")({}, "bogus")).ok, false);
  const sent = [], sender = { send: (c, p) => sent.push([c, p]), isDestroyed: () => false };
  const r = await channels.get("set-mode")({ url: "https://claude.ai/", sender }, "branch");
  assert.ok(sent.length === 1 && /onEvent$/.test(sent[0][0]) && sent[0][1].type === "git_state_changed", "nudge goes to ctx.sender");
  assert.strictEqual(r.ok, true); assert.strictEqual(r.armed, true);
  calls.length = 0;
  await diff({}, repo, "main");
  const [cwd, base, head] = calls[0];
  assert.strictEqual(cwd, repo);
  assert.strictEqual(base, baseSha, "branch mode passes the merge-base sha");
  assert.strictEqual(head, headSha, "and the HEAD sha");

  fs.writeFileSync(path.join(repo, "turn-edit.txt"), "made during the turn\n");   // after the turn's "before" snapshot
  assert.strictEqual((await channels.get("set-mode")({}, "turn")).ok, true);
  calls.length = 0;
  await diff({}, repo, "main");
  assert.ok(/^[0-9a-f]{40}$/.test(calls[0][1]) && /^[0-9a-f]{40}$/.test(calls[0][2]), "turn mode passes two snapshot shas");
  assert.strictEqual(sh("cat-file", "-t", calls[0][1]), "commit", "the before side is a commit");
  assert.strictEqual(sh("cat-file", "-t", calls[0][2]), "commit", "the now side is a commit");
  assert.strictEqual(sh("merge-base", calls[0][1], calls[0][2]), calls[0][1], "the snapshots share a history (merge-base = before)");
  assert.ok(sh("diff", "--name-only", calls[0][1], calls[0][2]).includes("turn-edit.txt"), "the diff between them is the turn's change");

  assert.strictEqual((await channels.get("set-mode")({}, "working")).ok, true);

  // 19.39161 host hooks: a CLI is its object (two hosts both number ids from 1), a spare is
  // ignored until its claim_session names the real folder, and only user turns count.
  const repo2 = fs.mkdtempSync(path.join(os.tmpdir(), "dv-test2-"));
  cp.execFileSync("git", ["init", "-q", "-b", "main"], { cwd: repo2 });
  fs.writeFileSync(path.join(repo2, "x.txt"), "x\n");
  const CLI = ["--output-format", "stream-json", "--input-format", "stream-json"];
  const hostA = {}, hostB = {};
  const cliOf = (host, id) => ({ id, post: Object.assign(() => {}, { __cdxH: host }) });
  const userFrame = JSON.stringify({ type: "user", message: { role: "user", content: "hi" } }) + "\n";
  const snaps = (dir) => logs.filter((l) => l.indexOf("turn snapshot recorded for " + dir) === 0).length;
  const spare = path.join(os.homedir(), ".claude", "spares", "spare-test");
  globalThis.__cdxDvSpawn(hostA, 1, "claude", CLI, repo2);
  globalThis.__cdxDvSpawn(hostB, 1, "claude", CLI, spare);                 // same id on another host
  const cliA = cliOf(hostA, 1), cliB = cliOf(hostB, 1);
  globalThis.__cdxDvStdin(cliA, JSON.stringify({ type: "user", message: { content: [{ type: "tool_result" }] } }) + "\n");
  globalThis.__cdxDvStdin(cliA, userFrame);
  for (let i = 0; i < 50 && snaps(repo2) < 1; i++) await wait(100);
  assert.strictEqual(snaps(repo2), 1, "host A's turn is credited to its own repo: " + logs.join(" | "));
  const before = snaps(repo);
  globalThis.__cdxDvStdin(cliB, userFrame);                                // a spare that nobody claimed yet
  await wait(500);
  assert.strictEqual(snaps(repo), before); assert.strictEqual(snaps(repo2), 1, "an unclaimed spare records nothing");
  globalThis.__cdxDvStdin(cliB, JSON.stringify({ type: "control_request", request_id: "r", request: { subtype: "claim_session", cwd: repo, env: {} } }) + "\n");
  globalThis.__cdxDvStdin(cliB, userFrame);
  for (let i = 0; i < 50 && snaps(repo) <= before; i++) await wait(100);
  assert.strictEqual(snaps(repo), before + 1, "after claim_session the turn goes to the claimed folder");
  // key order must not matter: the frame need not begin with {"type":"user"
  const before2 = snaps(repo);
  globalThis.__cdxDvStdin(cliB, JSON.stringify({ session_id: "s", parent_tool_use_id: null, type: "user", message: { role: "user", content: "again" } }) + "\n");
  for (let i = 0; i < 50 && snaps(repo) <= before2; i++) await wait(100);
  assert.strictEqual(snaps(repo), before2 + 1, "a user frame with other keys first still counts");
  globalThis.__cdxDvStdin({ id: 9 }, "not json");                          // junk never throws
  try { fs.rmSync(repo2, { recursive: true, force: true }); } catch (e) {}

  child.kill();
  await wait(300);
  try { fs.rmSync(repo, { recursive: true, force: true }); } catch (e) {} // Windows may still hold the cwd
  console.log("diff-views: ok");
  process.exit(0);
})().catch((e) => { console.error(e, logs); process.exit(1); });
