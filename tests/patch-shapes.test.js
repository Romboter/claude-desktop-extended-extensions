// Patches that must match builds which compile the same logic differently (Windows lags Linux).
// The snippets are stand-ins written for this test, not application code.
const assert = require("assert");
const patch = (name, i) => require(`../extensions/${name}/manifest.json`).patches[i];
function apply(p, text) {
  assert.strictEqual((text.match(new RegExp(p.find, "g")) || []).length, p.count, "matches in: " + text);
  const out = text.replace(new RegExp(p.find, "g"), p.replace);
  new Function(out);
  return out;
}

// a finished turn reaches turnResult; a failed-to-qualify one does not
for (const cond of [
  'm.type!=="result"||m.subtype!=="success"||m.is_error||m.parent_tool_use_id||side(m)||s.isRunning||s.query!==q||this.deps.remoteControlLifecycle().raiseOwedLapseNotice(s)',
  'm.type==="result"&&m.subtype==="success"&&!m.is_error&&!m.parent_tool_use_id&&!side(m)&&!s.isRunning&&s.query===q&&this.deps.remoteControlLifecycle().raiseOwedLapseNotice(s)',
]) {
  const out = apply(patch("custom-models", 16), `function f(m,s,q){x(),${cond}}`);
  const seen = [];
  globalThis.__cdxCustomModels = { turnResult: (s) => seen.push(s) };
  const run = new Function("x", "side", "q0", "m", "s", out + ";return f.call({deps:{remoteControlLifecycle:()=>({raiseOwedLapseNotice(){}})}},m,s,q0)");
  const s = { query: 1, isRunning: false };
  run(() => {}, () => false, 1, { type: "result", subtype: "success" }, s);
  run(() => {}, () => false, 1, { type: "assistant" }, s);
  assert.deepStrictEqual(seen, [s]);
}

// Stop Computer Use gets hold of the app's own "stop every session"
for (const body of [
  'h&&stop(h,"[cu-esc] escape pressed")',
  '(!h||stop(h,"[cu-esc] escape pressed").length===0)&&log.debug("[cu-esc] escape with no holder, dropping")',
]) {
  const out = apply(patch("custom-shortcuts", 1), `var h="holder";function stop(e,t){return [e,t]}function press(){${body}}function next(){}`);
  delete globalThis.__cdxCuStopAll;
  new Function(out)();
  assert.deepStrictEqual(globalThis.__cdxCuStopAll("why"), ["holder", "why"]);
}
console.log("ok patch-shapes");
