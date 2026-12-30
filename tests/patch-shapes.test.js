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

// app 20.10192 dropped the extra parentheses around the arrow
for (const arg of ["(()=>({a:1}))", "()=>({a:1})"])
  apply(patch("custom-models", 1), `class A{buildSessionEnv(...e){return r(${arg},...e)}}`);

// app 20.10192 moved the listener set behind shared add/notify helpers
for (const [add, notify] of [
  ["return S.add(e),()=>{S.delete(e)}", 'for(let t of[...S])try{t(e)}catch(n){U.warn("[windowMount] native-view-attached listener failed",n)}'],
  ["return h(S,e)", 'g([...S],[e],e=>U.warn("[windowMount] native-view-attached listener threw %o",{error:e}))'],
]) assert(apply(patch("jira-tracker", 1), `function x(e){${add}}function y(e){${notify}}`).includes("globalThis.__cdxJiraOnNativeViewAttached=x;"));
console.log("ok new shapes");
