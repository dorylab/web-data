// Only stage the official Apple silicon build. Local installations keep their own app ID.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolveProjectManifest } from '@getdory/app-protocol';

const read = (name) => JSON.parse(readFileSync(name, 'utf8'));
const sha = (data) => createHash('sha256').update(data).digest('hex');
const app = resolveProjectManifest(read('dory.manifest.json'));
const { description, version } = read('package.json');
assert.equal(process.platform, 'darwin');
assert.equal(process.arch, 'arm64');
assert.equal(app.id, 'dory.web-data');
assert.equal(app.driver.id, 'web-data');
assert.equal(app.publisher, 'dorylab');
assert.equal(app.workspace.standalone, true);
assert.equal(app.version, version);
assert(description?.trim() && description.length <= 1000);
const name = app.id + '-' + version + '-darwin-arm64.doryapp';
const file = 'dist/' + name;
const unpack = (entry) => JSON.parse(execFileSync('tar', ['-xOzf', file, entry], { encoding: 'utf8' }));
const manifest = unpack('dory.manifest.json');
assert.deepEqual(manifest, app);
assert.deepEqual(unpack('assets/dory-target.json'), { platform: 'darwin', arch: 'arm64' });
const workflow = '.github/workflows/ci.yml';
const registration = {
    id: app.id,
    publisher: app.publisher,
    repository: 'dorylab/web-data',
    workflow,
    workflowSha256: sha(readFileSync(workflow)),
    description,
    screenshots: [],
};
const archive = readFileSync(file);
assert.equal(sha(archive), read('dist/checksums.json')[name]);
const json = (value) => JSON.stringify(value, null, 4) + '\n';
const files = [
    [name, archive],
    [app.id + '.manifest.json', json(manifest)],
    [app.id + '.registration.json', json(registration)],
];
mkdirSync('dist/release', { recursive: true });
for (const [path, data] of files) writeFileSync('dist/release/' + path, data);
writeFileSync('dist/release/SHA256SUMS', files.map(([path, data]) => sha(data) + '  ' + path + '\n').join(''));
