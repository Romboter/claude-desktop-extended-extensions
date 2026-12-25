#!/usr/bin/env node
/* diff-views dropdown in headless Chrome: a refused switch goes back to the scope still showing. Exit 3 = no Chrome. */
import bundleTools from "../scripts/bundle.js";
import assert from "node:assert";
import { writeFileSync, mkdtempSync, rmSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const CHROMIUM = ["C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/chromium", "/usr/bin/google-chrome"].find(existsSync);
if (!CHROMIUM) { console.log("  SKIP: no chromium"); process.exit(3); }
const page = bundleTools.read(fileURLToPath(new URL("../extensions/diff-views/page.js", import.meta.url)));
const dir = mkdtempSync(join(tmpdir(), "cdx-dv-page-"));
const file = join(dir, "case.html");
writeFileSync(file, `<!doctype html><body><div><button data-diff-scope-label>All</button></div><pre id=r></pre>
<script>window.cdx={invoke:function(n,m){return Promise.resolve(m==="state"
  ?{ok:true,enabled:true,available:true,isGitRepo:true,mode:"working",hasTurnSnapshot:false}:{ok:false})}};</script>
<script>${page.replace(/<\/script/gi, "<\\/script")}</script>
<script>setTimeout(function(){var s=document.querySelector("select");s.value="branch";s.dispatchEvent(new Event("change"));
setTimeout(function(){r.textContent=[s.value,s.options[2].textContent,s.getAttribute("aria-label")].join("|")},900)},300)</script>`);
const dom = execFileSync(CHROMIUM, ["--headless=new", "--disable-gpu", "--virtual-time-budget=4000", "--dump-dom", pathToFileURL(file).href],
  { encoding: "utf8", timeout: 60000, stdio: ["ignore", "pipe", "ignore"] });
rmSync(dir, { recursive: true, force: true });
assert.strictEqual(/<pre id="r">([^<]*)</.exec(dom)?.[1], "working|Latest turn (none yet)|Diff scope");
console.log("1 passed");
