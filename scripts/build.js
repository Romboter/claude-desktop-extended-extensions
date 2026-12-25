// Zips every extensions/<name>/ into dist/<name>-<version>.zip (deterministic, so the hash is stable)
// and writes dist/index.json for the app's Browse catalog.
//
//   node scripts/build.js <download-base-url>
//
// The url of each entry is <download-base-url>/<name>-<version>.zip, e.g. a GitHub release's download path.
// Copy dist/index.json over index.json once the zips are uploaded.
const fs = require("fs"), path = require("path"), zlib = require("zlib"), crypto = require("crypto");
const { writeAll } = require("./bundle");

// Node has no zip writer. Every entry gets the same date (1980-01-01) and mode (0644).
function zip(files) { // [[name, Buffer]]
  const out = [], central = [];
  let offset = 0;
  for (const [name, data] of files) {
    const nameBytes = Buffer.from(name), packed = zlib.deflateRawSync(data);
    const common = Buffer.alloc(26); // fields that the local and the central header share
    common.writeUInt16LE(20, 0); // version needed
    common.writeUInt16LE(nameBytes.length === name.length ? 0 : 0x800, 2); // UTF-8 name
    common.writeUInt16LE(8, 4); // deflate
    common.writeUInt16LE(0x21, 8); // date; the time stays 0
    common.writeUInt32LE(zlib.crc32(data), 10);
    common.writeUInt32LE(packed.length, 14);
    common.writeUInt32LE(data.length, 18);
    common.writeUInt16LE(nameBytes.length, 22);
    const local = Buffer.alloc(4), entry = Buffer.alloc(6), tail = Buffer.alloc(14);
    local.writeUInt32LE(0x04034b50);
    entry.writeUInt32LE(0x02014b50);
    entry.writeUInt16LE(0x0314, 4); // made by: Unix, so the mode below counts
    tail.writeUInt32LE(0o100644 * 0x10000, 6);
    tail.writeUInt32LE(offset, 10);
    out.push(local, common, nameBytes, packed);
    central.push(entry, common, tail, nameBytes);
    offset += 30 + nameBytes.length + packed.length;
  }
  const dir = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...out, dir, end]);
}

// The CHANGELOG.md section headed `## <version>` (or `## [<version>]`), clipped to 500 characters.
function notes(changelog, version) {
  const wanted = new RegExp("^##\\s+\\[?v?" + version.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?![\\w.])");
  const section = changelog.split(/^(?=##\s)/m).find((s) => wanted.test(s));
  const text = section ? section.split("\n").slice(1).join(" ").split(/\s+/).filter(Boolean).join(" ") : "";
  return text.length <= 500 ? text : text.slice(0, 497) + "...";
}

function build(base) {
  const dist = path.join(__dirname, "..", "dist"), unpacked = path.join(dist, "unpacked");
  writeAll(unpacked); // pages with imports become one script
  const entries = [];
  for (const folder of fs.readdirSync(unpacked).sort()) {
    const dir = path.join(unpacked, folder), manifest = path.join(dir, "manifest.json");
    if (!fs.existsSync(manifest)) continue;
    const m = JSON.parse(fs.readFileSync(manifest, "utf8"));
    if (m.name !== folder || !/^[a-z0-9][a-z0-9_-]{0,63}$/i.test(m.name) || !m.version) throw new Error(folder + ": manifest needs name equal to its folder, and a version");
    const log = path.join(dir, "CHANGELOG.md");
    const changelog = fs.existsSync(log) ? notes(fs.readFileSync(log, "utf8"), m.version) : "";
    if (!changelog) throw new Error(`${folder}: CHANGELOG.md has no '## ${m.version}' section`);
    const files = fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
      .map((f) => path.relative(dir, path.join(f.parentPath, f.name)).split(path.sep).join("/")).sort();
    const bytes = zip(files.map((f) => [f, fs.readFileSync(path.join(dir, f))]));
    const file = `${m.name}-${m.version}.zip`;
    fs.writeFileSync(path.join(dist, file), bytes);
    entries.push({
      name: m.name, title: m.title, version: m.version, description: m.description || "", details: m.details, author: m.author || "", tags: m.tags || [], deprecated: m.deprecated, platforms: m.platforms, repository: m.repository, info: m.info,
      changelog, url: `${base}/${file}`, sha256: crypto.createHash("sha256").update(bytes).digest("hex"),
    });
  }
  fs.writeFileSync(path.join(dist, "index.json"), JSON.stringify({ version: 1, extensions: entries }, null, 2) + "\n");
  console.log(`built ${entries.length} extension(s) into ${dist}`);
}

module.exports = { zip, notes };
if (require.main === module) {
  if (!process.argv[2]) { console.error("usage: node scripts/build.js <download-base-url>"); process.exit(1); }
  build(process.argv[2].replace(/\/+$/, ""));
}
