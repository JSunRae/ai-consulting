import { spawnSync } from 'node:child_process';
import path from 'node:path';

export function onPostBuild({ constants, utils }) {
  const root = path.dirname(constants.CONFIG_PATH);
  const pinned = spawnSync('node', [
    path.join(root, 'scripts', 'verify_netlify_release.mjs'),
    '--install-functions',
    constants.FUNCTIONS_DIST,
  ], { cwd: root, stdio: 'inherit' });
  if (pinned.status !== 0) {
    return utils.build.failBuild('Could not install the verified function packages.', { error: pinned.error });
  }
  const result = spawnSync('python', [
    '-B',
    path.join(root, 'scripts', 'verify_netlify_output.py'),
    constants.PUBLISH_DIR,
    constants.FUNCTIONS_DIST,
  ], { cwd: root, stdio: 'inherit' });
  if (result.status !== 0) {
    utils.build.failBuild('The native Netlify output differs from the reviewed release or could not be verified.',
      { error: result.error });
  }
}
