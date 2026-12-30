#!/usr/bin/env node
/* cache-warm page in headless Chrome: the cold-send warning holds, cancels and sends. Exit 3 = no Chrome. */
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
const dir = mkdtempSync(join(tmpdir(), "cdx-cw-warn-"));
const file = join(dir, "case.html");
writeFileSync(file, `<!doctype html><body><div class="dframe-nav-scroll"><div data-row-key="code:s1"><button data-row-main-button aria-current="page">s</button></div></div>
<div><div><div data-testid="code-prompt-input" contenteditable="true">hello</div></div><button data-testid="code-prompt-send">Send</button></div><pre id=r></pre>
<script>var sent=0,calls=[],warn=true;
var q=function(s){return document.querySelector(s)},input=q('[data-testid="code-prompt-input"]'),send=q('[data-testid="code-prompt-send"]');
send.addEventListener("click",function(){sent++});
window.cdx={setOption:function(n,k,v){calls.push("setOption:"+k+"="+v);return Promise.resolve()},invoke:function(n,m,id){
  if(m==="snapshot")return Promise.resolve({ok:true,now:Date.now(),sessions:{},off:[],warnCold:true});
  calls.push(m); return Promise.resolve(m==="cost"?{warn:warn,cost:120000,context:60000,coldMs:8040000}:{ok:true});}};</script>
<script>${page.replace(/<\/script/gi, "<\\/script")}</script>
<script>var out=[],wait=function(){return new Promise(function(r){setTimeout(r,100)})};
var key=function(o){var e=new KeyboardEvent("keydown",Object.assign({key:"Enter",bubbles:true,cancelable:true},o));input.dispatchEvent(e);return e.defaultPrevented};
var btn=function(t){return [...document.querySelectorAll(".cdx-cold button")].find(function(b){return b.textContent===t})};
setTimeout(async function(){
  out.push(key({shiftKey:true})); await wait(); out.push(!!q(".cdx-cold"));
  out.push(key(),!!q(".cdx-cold")); await wait();
  out.push(q(".cdx-cold h2").textContent,q(".cdx-cold p").textContent,document.activeElement.textContent,sent);
  btn("Cancel").click(); await wait(); out.push(!!q(".cdx-cold"),sent);
  send.click(); await wait(); btn("Send anyway").click(); await wait(); out.push(sent,!!q(".cdx-cold"));
  warn=false; key(); await wait(); out.push(sent,!!q(".cdx-cold"));
  warn=true; input.textContent="/clear"; out.push(key()); input.textContent="hello";
  input.setAttribute("aria-expanded","true"); out.push(key()); input.removeAttribute("aria-expanded");
  input.__reactFiber$x={memoizedProps:{},return:{memoizedProps:{submitOnPlainEnter:false}}};
  out.push(key(),key({ctrlKey:true})); await wait(); btn("Cancel").click(); delete input.__reactFiber$x;
  key(); await wait(); q(".cdx-cold input").checked=true; btn("Send anyway").click(); await wait();
  out.push(sent,calls.filter(function(c){return c!=="cost"}).join(","),key());
  window.__cdxCacheWarm.stop(); out.push(key());
  r.textContent=out.join("|");
},1500)</script>`);
const dom = execFileSync(CHROMIUM, ["--headless=new", "--disable-gpu", "--virtual-time-budget=12000", "--dump-dom", pathToFileURL(file).href],
  { encoding: "utf8", timeout: 60000, stdio: ["ignore", "pipe", "ignore"] });
rmSync(dir, { recursive: true, force: true });
assert.strictEqual(/<pre id="r">([^<]*)</.exec(dom)?.[1], [
  false, false, // Shift+Enter is a new line
  true, false, "Send message?",
  "Claude will re-read 60k of context, which costs about as much as 120k input tokens. The cache expired 2 hr 14 min ago.", "Cancel", 0,
  false, 0, // cancelled: nothing sent
  1, false, // the Send button is held too, and "Send anyway" sends once
  2, false, // cheap: the held message goes on its own
  false, false, // /clear and an open suggestion menu are left alone
  false, true, // Ctrl+Enter mode: plain Enter is a new line
  3, "warnOff,setOption:warnCold=false", false, false,
].join("|"));
console.log("1 passed");
