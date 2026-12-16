import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFile, lstat, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveConfig } from '@netlify/config';
import { zipFunctions } from '@netlify/zip-it-and-ship-it';
import { parse } from 'smol-toml';

const root = await realpath(fileURLToPath(new URL('../', import.meta.url)));
assert.equal(await realpath(process.cwd()), root, 'Run the release build from the repository root');
assert.match(process.version, /^v24\./, 'Use the Node 24 runtime selected by netlify.toml');

const contract = JSON.parse(await readFile(path.join(root, 'release/functions-inventory.json'), 'utf8'));
const retainedBytes = await readFile(path.join(root, 'release/public-netlify.toml'));
const retained = parse(retainedBytes.toString('utf8'));
const { config } = await resolveConfig({
  offline: true,
  config: path.join(root, 'netlify.toml'),
  cwd: root,
  repositoryRoot: root,
  context: 'production',
  branch: 'main',
  token: '',
  siteId: '',
});

// The public copy belongs to the reviewed static inventory. The root file
// drives Netlify and must express the same redirect and header rules.
assert.deepEqual(config.headers, retained.headers, 'The effective header rules changed');
assert.deepEqual(config.redirects, retained.redirects, 'The effective redirects changed');
assert.equal(path.resolve(config.build.publish), path.join(root, 'site-dist'));
assert.equal(config.build.command, 'npm run build');
assert.equal(config.build.environment.NODE_VERSION, '24');
assert.deepEqual(await readFile(path.join(config.build.publish, 'netlify.toml')), retainedBytes,
  'The published configuration asset changed');

const source = path.join(root, 'netlify/functions');
assert.equal(path.resolve(config.functionsDirectory), source);
const nodeBundler = config.functions['*'].node_bundler;
assert.equal(nodeBundler, 'nft');

const tempRoot = await realpath(os.tmpdir());
const prefix = 'jasonrae-netlify-release-';
const output = await mkdtemp(path.join(tempRoot, prefix));
try {
  const functions = await zipFunctions(source, output, {
    basePath: root,
    archiveFormat: 'zip',
    config: { '*': { nodeBundler, nodeVersion: '24.x' } },
    parallelLimit: 2,
  });
  const byName = (a, b) => a.name.localeCompare(b.name);
  const actual = await Promise.all(functions.map(async (fn) => {
    const bytes = await readFile(fn.path);
    return {
      name: fn.name,
      bytes: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      runtimeVersion: fn.runtimeVersion,
      invocationMode: fn.invocationMode,
      buildData: fn.buildData,
      priority: fn.priority,
      routes: JSON.parse(JSON.stringify(fn.routes ?? [])),
      trafficRules: fn.trafficRules ?? null,
      schedule: fn.schedule ?? null,
    };
  }));
  // POSIX ZIPs preserve the file modes of the Git checkout and npm install.
  const expected = process.platform === 'win32' ? contract.functions : contract.functions.map((row) => ({
    ...row,
    sha256: contract.posixArchiveSha256[row.name],
  }));
  assert.deepEqual(actual.sort(byName), expected, 'Function bytes or packaging metadata changed');
  // Netlify's hosted bundler upgrades independently of package-lock.json.
  // Install only the archives and manifest produced by the verified toolchain.
  if (process.argv[2] === '--install-functions') {
    const destination = await realpath(process.argv[3]);
    const names = expected.map(row => row.name + '.zip');
    const entries = await readdir(destination);
    assert.deepEqual(entries.filter(x => x.endsWith('.zip')).sort(), [...names].sort());
    const manifest = JSON.parse(await readFile(path.join(output, 'manifest.json'), 'utf8'));
    assert.deepEqual(manifest.functions.map(fn => fn.name).sort(), expected.map(fn => fn.name).sort());
    for (const name of [...names, 'manifest.json']) {
      assert((await lstat(path.join(destination, name))).isFile(), 'Unexpected function output type');
    }
    for (const fn of manifest.functions) {
      const name = fn.name + '.zip';
      fn.path = path.join(destination, name);
      await copyFile(path.join(output, name), fn.path);
    }
    await writeFile(path.join(destination, 'manifest.json'), JSON.stringify(manifest));
  }
  console.log(JSON.stringify({
    status: 'LOCAL_RELEASE_BUILD_VERIFIED',
    node: process.version,
    headers: config.headers.length,
    redirects: config.redirects.length,
    functions: actual.map(({ name, sha256, schedule }) => ({ name, sha256, schedule })),
  }));
} finally {
  if (path.dirname(output) === tempRoot && path.basename(output).startsWith(prefix)
      && await realpath(output) === output) {
    await rm(output, { recursive: true, force: true });
  }
}
