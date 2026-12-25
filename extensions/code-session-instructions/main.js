"use strict";
// The one patch calls globalThis.__cdxCsi(options) right after upstream sets options.systemPrompt for a new Code
// session, before upstream appends the organization instructions. No text = options untouched.
const fs = require("node:fs");
const path = require("node:path");

// Same shapes as upstream's own organization-instructions append; snapshot is turned off so the CLI never pins an older prompt.
function append(opts, text) {
  const sp = opts.systemPrompt;
  if (sp === undefined) opts.systemPrompt = { type: "preset", preset: "claude_code", append: text, snapshot: false };
  else if (typeof sp === "string" || Array.isArray(sp)) opts.systemPrompt = { type: "custom", prompt: [].concat(sp, [text]), snapshot: false };
  else if (sp && sp.type === "custom") opts.systemPrompt = Object.assign({}, sp, { prompt: [].concat(sp.prompt, [text]), snapshot: false });
  else if (sp && typeof sp === "object") opts.systemPrompt = Object.assign({}, sp, { append: sp.append ? sp.append + "\n\n" + text : text, snapshot: false });
}

// Returns the text to add, or "" (with a reason in `why` when the setting is unusable).
function pick(o) {
  if (typeof o.text !== "string") return { text: "", why: o.text == null ? "" : "text must be a string" };
  const max = Number.isInteger(o.maxChars) && o.maxChars >= 1000 && o.maxChars <= 500000 ? o.maxChars : 50000;
  const text = o.text.replace(/\\n/g, "\n").trim();
  if (text.length > max) return { text: "", why: "text is longer than " + max + " characters; nothing is added" };
  return { text };
}

exports.append = append;
exports.pick = pick;
exports.start = (api) => {
  // ponytail: reads cdx.json per session so a saved change needs no restart; falls back to the start-time options.
  const current = () => {
    try {
      const f = path.join(require("electron").app.getPath("userData"), "cdx.json");
      return Object.assign({}, api.options, JSON.parse(fs.readFileSync(f, "utf8"))[api.name]);
    } catch { return api.options; }
  };
  globalThis.__cdxCsi = (opts) => {
    try {
      if (!opts || typeof opts !== "object") return;
      const { text, why } = pick(current());
      if (why) api.log(why);
      if (!text) return;
      append(opts, text);
      api.log(text.length + " characters added to the session's system prompt");
    } catch (e) { api.log(String(e && e.message || e) + " - session left untouched"); }
  };
};
