// Keep local installs on the original OpenCLI identity. Only the official build is published.
import { dirname } from 'node:path';
import { pack } from '../node_modules/@getdory/app-kit/release.mjs';
import { readProject } from '../node_modules/@getdory/app-kit/src/project.mjs';

const root = dirname(import.meta.dirname);
const { manifest } = await readProject(root);
const local = {
    ...manifest,
    id: 'local.opencli-studio',
    publisher: 'local',
    driver: { ...manifest.driver, id: 'local-opencli-studio' },
};
const { output } = await pack({ root, manifest: local, target: 'desktop', output: 'dist/local' });
console.log('Unsigned local package', output);
