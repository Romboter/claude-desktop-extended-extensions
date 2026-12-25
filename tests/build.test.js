const assert = require("assert"), zlib = require("zlib");
const { zip, notes } = require("../scripts/build");

const data = Buffer.from("hello hello hello"), z = zip([["a/b.txt", data]]);
assert(z.equals(zip([["a/b.txt", data]])), "same input, same bytes");
const size = z.readUInt32LE(18), start = 30 + z.readUInt16LE(26);
assert(zlib.inflateRawSync(z.subarray(start, start + size)).equals(data));
assert.strictEqual(z.readUInt32LE(14), zlib.crc32(data));

const log = "# Changelog\n\n## 0.1.10\nten\n\n## [0.1.1]\none\nmore\n";
assert.strictEqual(notes(log, "0.1.1"), "one more");
assert.strictEqual(notes(log, "0.1.10"), "ten");
assert.strictEqual(notes(log, "0.2.0"), "");
console.log("build.test ok");
