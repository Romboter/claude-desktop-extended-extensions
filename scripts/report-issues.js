// Turns the check results into GitHub issues: one per broken extension, closed again when it passes.
//   node scripts/report-issues.js <dir of results .json> <versions text> [--dry-run]
// Uses the gh CLI (GH_TOKEN and GH_REPO in CI).
const fs = require("fs"), path = require("path"), cp = require("child_process");
const BREAK = "upstream-break", TESTED = "upstream-version", PREFIX = "Broken by upstream: ";
const EXPECTED = ["win32 patches", "win32 boot", "linux patches", "linux boot"];

// -> [{ kind: "create"|"comment"|"close"|"record", ... }]
function plan(results, open, versions, run = "", tested = []) {
  const have = new Set(results.map((r) => r.platform + " " + r.check));
  const complete = EXPECTED.every((k) => have.has(k));
  const broken = {}, general = results.some((r) => r.general.length);
  for (const r of results) {
    for (const [name, list] of [...Object.entries(r.problems), ["whole app", r.general]]) {
      for (const text of list) (broken[name] ||= []).push(`${r.platform} ${r.check}: ${text}`);
    }
  }
  const marker = `<!-- ${versions} -->`, actions = [];
  const text = (name) => `${marker}\nFails against ${versions}.\n\n\`\`\`\n${broken[name].join("\n")}\n\`\`\`\n${run}`;
  for (const name of Object.keys(broken).sort()) {
    const issue = open.find((i) => i.title === PREFIX + name);
    if (!issue) actions.push({ kind: "create", title: PREFIX + name, body: text(name) });
    else if (![issue.body, ...issue.comments.map((c) => c.body)].some((b) => b.includes(marker))) actions.push({ kind: "comment", number: issue.number, body: text(name) });
  }
  if (!complete) return actions; // retried next hour; an unchecked extension must not look fixed
  for (const i of open) {
    const name = i.title.slice(PREFIX.length);
    // while the app does not start properly, silence about an extension proves nothing
    if (i.title.startsWith(PREFIX) && !broken[name] && !general) actions.push({ kind: "close", number: i.number, body: `Passes against ${versions}. ${run}` });
  }
  const names = Object.keys(broken).sort();
  const title = "Tested " + versions;
  if (!tested.includes(title)) actions.push({ kind: "record", title, body: (names.length ? "Broken: " + names.join(", ") : "All extensions pass.") + " " + run });
  return actions;
}

const gh = (...a) => cp.execFileSync("gh", a, { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });

function main([dir, versions, flag]) {
  if (!dir || !versions) throw new Error("usage: report-issues.js <results dir> <versions> [--dry-run]");
  const dry = flag === "--dry-run";
  const results = (fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true }) : []).map(String).filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")));
  const open = JSON.parse(gh("issue", "list", "--label", BREAK, "--state", "open", "--limit", "200", "--json", "number,title,body,comments"));
  const tested = JSON.parse(gh("issue", "list", "--label", TESTED, "--state", "all", "--limit", "500", "--json", "title")).map((i) => i.title);
  const { GITHUB_SERVER_URL: s, GITHUB_REPOSITORY: repo, GITHUB_RUN_ID: id } = process.env;
  const actions = plan(results, open, versions, id ? `Run: ${s}/${repo}/actions/runs/${id}` : "", tested);
  if (!dry) for (const [label, color] of [[BREAK, "D73A4A"], [TESTED, "0E8A16"]]) gh("label", "create", label, "--color", color, "--force");
  for (const a of actions) {
    console.log(a.kind, a.number || a.title);
    if (dry) { console.log(a.body); continue; }
    if (a.kind === "create") gh("issue", "create", "--label", BREAK, "--title", a.title, "--body", a.body);
    if (a.kind === "comment") gh("issue", "comment", String(a.number), "--body", a.body);
    if (a.kind === "close") gh("issue", "close", String(a.number), "--comment", a.body);
    if (a.kind === "record") {
      const url = gh("issue", "create", "--label", TESTED, "--title", a.title, "--body", a.body).trim();
      gh("issue", "close", url);
    }
  }
  if (!EXPECTED.every((k) => results.some((r) => r.platform + " " + r.check === k))) { console.error("some checks did not run"); process.exit(1); }
}

module.exports = { plan };
if (require.main === module) main(process.argv.slice(2));
