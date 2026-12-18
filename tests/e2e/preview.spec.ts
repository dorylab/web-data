import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { expect, test } from '@playwright/test';

test('collect, sort, page, filter, export and reopen samples in sandbox', async ({ page }) => {
    const preview = spawn('dory-app', ['preview', '--locale', 'en', '--json'], {
        stdio: ['ignore', 'pipe', 'inherit'],
        signal: AbortSignal.timeout(85_000),
    });
    try {
        for await (const line of createInterface({ input: preview.stdout })) {
            const event = JSON.parse(line);
            if (event.event === 'error') throw Error(event.error.code);
            if (event.event !== 'ready') continue;
            await page.goto(event.data.url);
            const app = page.frameLocator('iframe[sandbox]');
            const button = (name: string) => app.getByRole('button', { name, exact: true });
            await expect(app.locator('.brand')).toHaveText('OpenCLI');
            await expect(app.getByText('Sample data')).toBeVisible();
            const firstSource = app.locator('nav section h2').first();
            await expect(firstSource).toHaveText('Hacker News');
            await expect(button('Top stories')).toHaveAttribute('aria-pressed', 'true');
            await page.locator('#locale').selectOption('zh');
            await expect(firstSource).toHaveText('哔哩哔哩');
            await expect(button('热门视频')).toHaveAttribute('aria-pressed', 'true');
            await page.locator('#locale').selectOption('en');
            await expect(button('Top stories')).toHaveAttribute('aria-pressed', 'true');
            await button('Collect').click();
            const rows = app.locator('tbody tr');
            await expect(rows).toHaveCount(10);
            await button('Next page').click();
            await expect(rows.first()).toContainText('Mapping shipping routes');
            await button('score').click();
            await expect(rows.first()).toContainText('Visualizing a century');
            await app.getByLabel('Filter all columns').fill('pixel');
            await expect(rows).toHaveCount(4);
            await button('Export').click();
            await expect(app.getByText(/\.csv · 4 rows/)).toBeVisible();
            await app.getByRole('combobox', { name: 'Export' }).selectOption('json');
            await app.getByRole('combobox', { name: 'rows', exact: true }).selectOption('all');
            await button('Export').click();
            await expect(app.getByText(/\.json · 20 rows/)).toBeVisible();
            await button('Popular videos').click();
            const mode = app.getByRole('combobox', { name: 'Browser' });
            await expect(mode).toHaveValue('embedded');
            await mode.selectOption('chrome');
            await expect(app.locator('.source')).toHaveText('External Chrome');
            await mode.selectOption('embedded');
            await expect(app.locator('.source')).toHaveText('Dory browser');
            await button('Collect').click();
            await expect(rows.first()).toContainText('用一张图');
            await button('Trending').click();
            await button('Collect').click();
            await expect(rows.first()).toContainText('为什么天空');
            await button('Search').click();
            await app.getByLabel('Keywords').fill('SQL 查询');
            await app.getByLabel('Keywords').press('Enter');
            await expect(rows.first()).toContainText('SQL 入门');
            await page.locator('#theme').selectOption('dark');
            await expect(app.locator('.dory-root')).toHaveCSS('color-scheme', 'dark');
            await app.locator('button.history').click();
            await expect(app.getByRole('heading', { name: 'History' })).toBeVisible();
            await expect(app.locator('.entry').first()).toContainText('SQL 查询');
            await button('View').first().click();
            await expect(app.getByLabel('Keywords')).toHaveValue('SQL 查询');
            await app.locator('button.history').click();
            await button('Collect again').first().click();
            await expect(rows.first()).toContainText('SQL 入门');
            for (const [locale, name] of [
                ['zh', '采集历史'],
                ['ja', '収集履歴'],
                ['es', 'Historial'],
            ]) {
                await page.locator('#locale').selectOption(locale);
                await expect(app.locator('button.history')).toContainText(name);
            }
            return;
        }
        throw Error('Preview stopped before ready');
    } finally {
        preview.kill('SIGTERM');
    }
});
