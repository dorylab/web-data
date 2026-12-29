import assert from 'node:assert/strict';
import { test } from 'vitest';
import { resolveProjectManifest } from '@getdory/app-protocol';
import { adapters } from '../../shared/model.ts';
import definition from '../../dory.manifest.json';

test('Web Data uses its official App Center identity and supports standalone launch', () => {
    const manifest = resolveProjectManifest(definition);
    assert.equal(manifest.type, 'datasource');
    assert.equal(manifest.name, 'Web Data');
    assert.equal(manifest.driver.name, 'Web Data');
    assert.equal(manifest.id, 'dory.web-data');
    assert.equal(manifest.driver.id, 'web-data');
    assert.equal(manifest.publisher, 'dorylab');
    assert.equal(manifest.workspace.standalone, true);
});

test('the default page is a local view', () => {
    const { workspace } = resolveProjectManifest(definition);
    const current = workspace.views.find((view) => view.id === workspace.defaultView);
    assert.ok(current && 'path' in current);
});

test('only embedded adapters declare sites and their request origins', () => {
    const manifest = resolveProjectManifest(definition);
    assert.equal(manifest.type, 'datasource');
    const sites = manifest.driver.browserSites;
    assert.ok(sites);
    assert.deepEqual(
        new Set(sites.map((site) => site.id)),
        new Set(
            Object.values(adapters)
                .filter((adapter) => adapter.browser)
                .map((adapter) => adapter.site),
        ),
    );
    const video = sites.find((site) => site.id === 'bilibili');
    assert.equal(video?.home, 'https://www.bilibili.com/');
    assert.equal(video.login, 'https://passport.bilibili.com/login');
    assert.ok(video.resourceOrigins.includes('https://api.bilibili.com'));
    const trends = sites.find((site) => site.id === 'zhihu');
    assert.equal(trends?.home, 'https://www.zhihu.com/');
    assert.equal(trends.login, 'https://www.zhihu.com/signin');
    assert.ok(!trends.resourceOrigins.includes('https://api.bilibili.com'));
});
