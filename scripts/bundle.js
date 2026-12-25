// Extensions share code with plain imports from shared/. A page.js that imports is bundled into one
// standalone script; every other file ships as it is.
//   node scripts/bundle.js      write each extension, ready to install, to dist/unpacked/<name>/
const fs = require("fs"), path = require("path"), esbuild = require("esbuild");
const root = path.join(__dirname, "..");
function read(file) { // the script as it ships
  const text = fs.readFileSync(file, "utf8");
  if (!/^import /m.test(text)) return text;
  return esbuild.buildSync({ entryPoints: [file], absWorkingDir: root, bundle: true, format: "iife", write: false, logLevel: "error" }).outputFiles[0].text;
}
function writeAll(out) {
  fs.rmSync(out, { recursive: true, force: true });
  fs.cpSync(path.join(root, "extensions"), out, { recursive: true });
  for (const name of fs.readdirSync(out)) {
    const page = path.join(root, "extensions", name, "page.js");
    if (fs.existsSync(page)) fs.writeFileSync(path.join(out, name, "page.js"), read(page));
  }
}
module.exports = { read, writeAll };
if (require.main === module) { writeAll(path.join(root, "dist", "unpacked")); console.log("built dist/unpacked"); }
