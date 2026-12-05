const { createHash } = require("node:crypto");
const { existsSync, readFileSync, writeFileSync } = require("node:fs");

const marker = "node_modules/.signature-lock";
const hash = createHash("sha256");
for (const name of ["package.json", "package-lock.json"]) hash.update(readFileSync(name));
hash.update(process.platform + process.arch + process.version);
const fingerprint = hash.digest("hex");
if (process.argv.includes("--record")) writeFileSync(marker, fingerprint);
else if (!existsSync("node_modules/next/package.json") || !existsSync(marker) ||
  readFileSync(marker, "utf8") !== fingerprint) process.exitCode = 1;
