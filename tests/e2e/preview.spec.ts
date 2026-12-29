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
            const select = async (name: string, value: string) => {
                const trigger = app.getByRole('combobox', { name, exact: true });
                await trigger.click();
                await app.locator('.dory-select-item').filter({ hasText: value }).first().click();
            };
            await expect(app.locator('.brand')).toHaveText('Web Data');
            await expect(app.getByText('Sample data')).toBeVisible();
            const firstSource = app.locator('nav section h2').first();
            await expect(firstSource).toHaveText('GitHub Trending');
            await expect(app.locator('nav section')).toHaveCount(6);
            await expect(button('Trending repositories')).toHaveAttribute('aria-pressed', 'true');
            await page.locator('#locale').selectOption('zh');
            await expect(firstSource).toHaveText('哔哩哔哩');
            await expect(button('热门视频')).toHaveAttribute('aria-pressed', 'true');
            await page.locator('#locale').selectOption('en');
            await expect(button('Trending repositories')).toHaveAttribute('aria-pressed', 'true');
            await expect(app.getByRole('combobox', { name: 'Browser' })).toHaveCount(0);
            await select('Time range', 'Weekly');
            await app.getByLabel('Programming language').fill('rust');
            await button('Load sample').click();
            await expect(app.locator('tbody tr').first()).toContainText('example/column-lake');
            await expect(app.locator('.summary')).toContainText('Weekly');
            await button('example/column-lake').press('Enter');
            const detail = app.getByRole('dialog', { name: 'Row details' });
            await expect(detail).toContainText('Columnar data tools');
            await expect(detail).toContainText('https://example.org/github-trending-repos/1');
            await page.keyboard.press('Escape');
            await expect(detail).toHaveCount(0);
            await expect(button('example/column-lake')).toBeFocused();
            await app.locator('button.history').click();
            await button('View').first().click();
            await expect(app.getByLabel('Programming language')).toHaveValue('rust');
            await expect(app.getByRole('combobox', { name: 'Time range' })).toHaveAttribute('data-value', 'weekly');
            await button('Hacker News').click();
            const size = app.getByLabel('Rows per page', { exact: true });
            await size.fill('10');
            await button('Load sample').click();
            const rows = app.locator('tbody tr');
            await expect(rows).toHaveCount(10);
            await expect(button('Previous page')).toBeDisabled();
            await button('Next page').click();
            await expect(rows.first()).toContainText('Mapping shipping routes');
            await expect(button('Next page')).toBeDisabled();
            await rows.first().locator('[data-field="score"]').click();
            await expect(detail).toContainText('Mapping shipping routes with SQL');
            await expect(detail).toContainText('https://example.org/story/11');
            await button('Close').click();
            await expect(rows.first()).toContainText('Mapping shipping routes');
            await button('Previous page').click();
            await expect(rows.first()).toContainText('An illustrated guide');
            await size.fill('20');
            await expect(button('Next page')).toBeDisabled();
            await button('Load sample').click();
            await expect(rows).toHaveCount(20);
            await button('score').click();
            await expect(rows.first()).toContainText('Visualizing a century');
            await app.getByLabel('Filter all columns').fill('pixel');
            await expect(rows).toHaveCount(4);
            await button('Export').click();
            await expect(app.getByText(/\.csv · 4 rows/)).toBeVisible();
            await select('Export', 'JSON');
            await select('rows', 'All rows');
            await button('Export').click();
            await expect(app.getByText(/\.json · 20 rows/)).toBeVisible();
            const collectSample = async (text: string) => {
                await expect(app.getByRole('combobox', { name: 'Browser' })).toHaveCount(0);
                await app.getByRole('button', { name: /^(Load sample|加载样例)$/ }).click();
                await expect(rows.first()).toContainText(text);
            };
            await button('Product Hunt').click();
            await collectSample('Map Notes');
            await button('Hugging Face').click();
            await select('Period', 'Monthly');
            await collectSample('A small language model');
            await button('Models').click();
            await page.setViewportSize({ width: 540, height: 720 });
            await expect(button('Models')).toBeInViewport({ ratio: 1 });
            await page.setViewportSize({ width: 1280, height: 800 });
            await app.getByLabel('Name or owner').fill('example');
            await select('Sort by', 'Likes');
            await app.getByLabel('Model task').fill('text-generation');
            await collectSample('example/table-model');
            await button('Datasets').click();
            await expect(app.getByLabel('Model task')).toHaveCount(0);
            await collectSample('example/city-maps');
            await button('arXiv').click();
            await app.getByLabel('Subject category').fill('cs.LG');
            await collectSample('Planning database queries');
            await button('Search papers').click();
            await app.getByLabel('Keywords').fill('attention');
            await collectSample('Attention over tables');
            await button('Stack Overflow').click();
            await collectSample('How do I index');
            await button('Search questions').click();
            await app.getByLabel('Keywords').fill('C++ & SQL#');
            await collectSample('Grouping rows by month');
            await page.locator('#locale').selectOption('zh');
            await expect(app.locator('nav section')).toHaveCount(10);
            await button('掘金').click();
            await select('文章分类', '人工智能');
            await collectSample('如何优化聚合查询');
            await button('V2EX').click();
            await collectSample('大家用什么工具');
            await button('最新话题').click();
            await collectSample('分享一个本地数据看板');
            await button('哔哩哔哩').click();
            await expect(app.getByRole('combobox', { name: '采集浏览器' })).toHaveCount(0);
            await expect(app.getByRole('combobox', { name: '数据模式' })).toHaveCount(0);
            await expect(app.getByText(/链接为占位地址/)).toBeVisible();
            await button('加载样例').click();
            await expect(rows.first()).toContainText('用一张图');
            await button('知乎').click();
            await button('加载样例').click();
            await expect(rows.first()).toContainText('为什么天空');
            await button('哔哩哔哩').click();
            await button('搜索').click();
            await app.getByLabel('页码').fill('1');
            await app.getByLabel('关键词').fill('SQL 查询');
            await app.getByLabel('关键词').press('Enter');
            await expect(rows.first()).toContainText('SQL 入门');
            await expect(button('上一页')).toBeDisabled();
            await button('下一页').click();
            await expect(app.locator('.summary')).toContainText('页码 2');
            await expect(app.getByLabel('页码')).toHaveValue('2');
            await expect(rows.first()).toContainText('SQL 窗口函数详解');
            await button('上一页').click();
            await expect(app.locator('.summary')).toContainText('页码 1');
            await expect(rows.first()).toContainText('SQL 入门');
            await page.locator('#theme').selectOption('dark');
            await expect(app.locator('.dory-root')).toHaveCSS('color-scheme', 'dark');
            await rows.first().click();
            await expect(app.getByRole('dialog', { name: '记录详情' })).toContainText('SQL 入门');
            await button('关闭').click();
            await app.locator('button.history').click();
            await expect(app.getByRole('heading', { name: '采集历史' })).toBeVisible();
            await expect(app.locator('.entry').first()).toContainText('SQL 查询');
            await button('查看').first().click();
            await expect(app.getByLabel('关键词')).toHaveValue('SQL 查询');
            await app.locator('button.history').click();
            await app.locator('.entry').filter({ hasText: 'SQL 查询' }).first().getByRole('button', { name: '加载样例' }).click();
            await expect(rows.first()).toContainText('SQL 窗口函数详解');
            await expect(app.getByLabel('页码')).toHaveValue('2');
            for (const [locale, name] of [
                ['zh', '采集历史'],
                ['ja', '収集履歴'],
                ['es', 'Historial'],
            ]) {
                await page.locator('#locale').selectOption(locale);
                await expect(app.locator('button.history')).toContainText(name);
                await expect(app.locator('nav section')).toHaveCount(locale === 'zh' ? 10 : 6);
                if (locale !== 'zh') await expect(app.getByRole('heading', { level: 1 })).toContainText('GitHub Trending');
            }
            return;
        }
        throw Error('Preview stopped before ready');
    } finally {
        preview.kill('SIGTERM');
    }
});
