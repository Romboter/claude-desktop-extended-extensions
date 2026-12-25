// Every page that imports shared code must bundle to a plain script. "__commonJS" means the bundler found
// module/exports/require in the file and gave it fakes, which changes how it behaves in the app.
const assert = require("assert"), fs = require("fs"), path = require("path");
const { read } = require("../scripts/bundle");
const ext = path.join(__dirname, "..", "extensions");
for (const name of fs.readdirSync(ext)) {
  const file = path.join(ext, name, "page.js");
  if (!fs.existsSync(file)) continue;
  const out = read(file);
  assert(!/^import /m.test(out) && !out.includes("__commonJS"), name + "/page.js did not bundle cleanly");
  new Function(out);
}
console.log("bundle.test ok");
