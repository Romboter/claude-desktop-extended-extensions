#!/usr/bin/env node
/* cache-warm page in headless Chrome: the cold row, the no-data row, and keep-alive folding. Exit 3 = no Chrome. */
import bundleTools from "../scripts/bundle.js";
import assert from "node:assert";
import { writeFileSync, mkdtempSync, rmSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const CHROMIUM = ["C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/chromium", "/usr/bin/google-chrome"].find(existsSync);
if (!CHROMIUM) { console.log("  SKIP: no chromium"); process.exit(3); }
const page = bundleTools.read(fileURLToPath(new URL("../extensions/cache-warm/page.js", import.meta.url)));
const POKE = "(cache keep-alive: reply with the single word ok)";
const turn = (who, text) => `<div data-testid="transcript-row" data-perf-row="${who}"><div data-epitaxy-entry><div data-testid="${who === "human" ? "user-message" : "x"}">${text}</div></div></div>`;
const dir = mkdtempSync(join(tmpdir(), "cdx-cw-page-"));
const file = join(dir, "case.html");
writeFileSync(file, `<!doctype html><body><div class="dframe-nav-scroll"><div data-row-key="code:s1"><button data-row-main-button aria-current="page">s</button></div>
<div><div class="dframe-recents-by-mode"><div class="df-label-inset"><span>Recents</span></div></div></div></div>
<div id=t>${turn("human", POKE)}${turn("assistant", "ok")}${turn("human", POKE)}${turn("assistant", "ok")}${turn("human", POKE)}${turn("assistant", "something else")}</div><pre id=r></pre>
<script>var mode="all",offList=[],onList=[],sessions={s1:{expiresAt:1000,ttl:"1h",pokes:1,note:"cold",context:100000}};
window.cdx={invoke:function(n,m){return Promise.resolve({ok:true,now:181000,sessions:sessions,off:offList,on:onList,warm:mode,largeAbove:100000})}};</script>
<script>${page.replace(/<\/script/gi, "<\\/script")}</script>
<script>var q=function(s){return document.querySelector(s)},out=[];
setTimeout(function(){
  out.push(q(".cdx-cw-meta").textContent, q(".cdx-cw-note").textContent);
  out.push([...document.querySelectorAll("#t>div")].map(function(d){return d.dataset.cdxPoke||"-"}).join(","));
  out.push(q(".cdx-poke-label").textContent, q(".cdx-poke-replied").textContent);
  var row=function(){out.push(q(".cdx-cw-meta").textContent+" / "+q(".cdx-cw-note").textContent)};
  var steps=[
    function(){sessions={}},
    function(){mode="large"},
    function(){sessions={s1:{expiresAt:1000,ttl:"1h",context:60000,off:true}}},
    function(){mode="manual"},
    function(){sessions={s1:{expiresAt:781000,ttl:"1h",context:1250000,off:true}};offList=["s1"]},
    function(){sessions.s1.off=false;offList=[];onList=["s1"]}
  ];
  (function next(){
    var step=steps.shift();
    if(!step){
      window.__cdxCacheWarm.stop();
      out.push(document.querySelectorAll("#cdx-cache-warm,.cdx-poke-card,[data-cdx-poke]").length);
      r.textContent=out.join("|");
      return;
    }
    step();
    setTimeout(function(){row();next()},6000);
  })();
},1500)</script>`);
const dom = execFileSync(CHROMIUM, ["--headless=new", "--disable-gpu", "--virtual-time-budget=45000", "--dump-dom", pathToFileURL(file).href],
  { encoding: "utf8", timeout: 60000, stdio: ["ignore", "pipe", "ignore"] });
rmSync(dir, { recursive: true, force: true });
assert.strictEqual(/<pre id="r">([^<]*)</.exec(dom)?.[1].replace(/09:5\d/g, "10:00"), // the countdown ticks while the page runs
  "cold 3 min ago|rewrite ~200k · 1 poke · stopped: cache expired|ask,reply,follow,reply,ask,-|cache keep-alive ×2|Claude replied ×2: ok" +
  "|no cache seen / |off / turns on after a reply, if over 100k|cold 3 min ago / 60k of 100k to turn on|cold 3 min ago / switch on to warm · rewrite ~120k" +
  // a live cache that is not being warmed: just the time, and why it is off
  "|10:00 / off for this session|10:00 / on for this session|0");
console.log("1 passed");
