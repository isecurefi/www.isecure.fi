import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { mkdir, writeFile, utimes } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
const dir = fileURLToPath(
  new URL("../../.contact-service-build/", import.meta.url),
);
await mkdir(dir, { recursive: true });
await build({
  entryPoints: ["scripts/contact-service/index.mjs"],
  outfile: dir + "index.mjs",
  platform: "node",
  target: "node24",
  format: "esm",
  bundle: true,
  minify: true,
  banner: {
    js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);',
  },
});
await utimes(dir + "index.mjs", 946684800, 946684800);
const archive = execFileSync("zip", ["-q", "-X", "-", "index.mjs"], {
  cwd: dir,
  maxBuffer: 10000000,
});
const digest = createHash("sha256").update(archive).digest("hex");
await writeFile(dir + digest + ".zip", archive);
console.log(digest);
