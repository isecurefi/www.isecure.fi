import {
  readFile as readArtifact,
  writeFile as writeManifest,
} from "node:fs/promises";
import { createHash } from "node:crypto";
import { build } from "esbuild";
import { mkdir, copyFile, readdir, rm } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../../", import.meta.url));
const output = `${root}.order-service-build`;
await mkdir(output, { recursive: true });
for (const name of ["api", "worker", "relay"]) {
  const dir = `${output}/${name}`;
  await mkdir(dir, { recursive: true });
  await build({
    entryPoints: [`${root}scripts/order-service/${name}.mjs`],
    outfile: `${dir}/index.mjs`,
    bundle: true,
    platform: "node",
    target: "node26",
    format: "esm",
    sourcemap: false,
    banner: {
      js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);',
    },
  });
  await copyFile(
    `${root}public/images/isecure-small-logo.png`,
    `${dir}/logo.png`,
  );
  await rm(`${output}/${name}.zip`, { force: true });
  execFileSync(
    "zip",
    ["-q", "-X", `${output}/${name}.zip`, ...(await readdir(dir)).sort()],
    { cwd: dir },
  );
}
console.log(`Built three Node.js 26 Lambda packages in ${output}`);

const manifest = { runtime: "nodejs26.x", architecture: "arm64", packages: {} };
for (const name of ["api", "worker", "relay"]) {
  const bytes = await readArtifact(`${output}/${name}.zip`);
  manifest.packages[name] = {
    file: `${name}.zip`,
    bytes: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
}
await writeManifest(
  `${output}/manifest.json`,
  JSON.stringify(manifest, null, 2) + "\n",
);
