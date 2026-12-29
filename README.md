# Web Data

English · [简体中文](README.zh.md) · [日本語](README.ja.md) · [Español](README.es.md)

Install Web Data from App Center on an Apple silicon Mac. The official app ID is `dory.web-data` and the publisher is `dorylab`. To keep an existing local OpenCLI connection, install the unsigned compatibility build from `dist/local/` with its original ID `local.opencli-studio`. The official app needs a separate connection. Select the previous snapshot folder to use those files.

Version 0.6.0 requires Dory Desktop with support for `driver.browserSites`. Upgrade Dory before installing the plugin. The first browser action for each site in a workspace session asks for consent. Declining does not switch to Chrome. You may need to sign in again after upgrading. Existing snapshots remain readable.

Version 0.6.0 requires host 0.45.0 or later. Work can filter, select columns and page through saved snapshots with `snapshotRows`. Chart and Report keep the captured result. With `latest: true`, manual refresh reads the newest local snapshot for the same collection parameters. Refresh never opens a browser or contacts a site. Collect again in the workspace to retrieve new site data. Knowledge infers fields from snapshots and flags changes. Save Markdown edits manually.

Only the Chinese interface shows Bilibili, Zhihu, Juejin and V2EX in Sources and History. Changing languages preserves saved snapshots. The workspace restores a visible selection or defaults to popular Bilibili videos in Chinese and GitHub Trending in other languages. Opening it does not start collection.

Click a row to view all its fields. Next page runs OpenCLI again and saves that page as a separate snapshot. Previous page reuses a matching saved snapshot when available. Filtering, sorting and export apply to the current page.

Bilibili search passes the page number to OpenCLI. For other commands each request fetches a larger ranked list and keeps the requested range. Rankings can change between requests. GitHub Trending and arXiv search stop at 25 results, Hugging Face models and datasets and Stack Overflow at 100, and other lists at 50. A source may return fewer results.

A local data source for Dory Desktop on Apple Silicon. Choose from 16 operations across 10 sites. Sort and filter snapshots, export CSV or JSON and browse each snapshot in Explorer.

Eight sources work without signing in or opening a browser.

- Filter GitHub Trending by time range and language, read Hacker News top stories or browse the latest day of Product Hunt launches.
- Browse Hugging Face papers by period. Search and sort models and datasets, or filter models by task.
- Browse recent arXiv papers by category and hot Stack Overflow questions. Both support keyword search.
- Filter Juejin articles by category or choose hot or latest V2EX topics.

Pages default to 10 rows, or 20 for Bilibili search. GitHub Trending and arXiv search allow up to 25, Bilibili search up to 20 and other operations up to 50 per page. Actual counts vary by source.

[OpenCLI](https://github.com/jackwener/OpenCLI) 2.1.0 runs inside Dory Desktop. No global installation is needed. Bilibili and Zhihu use the built-in Chromium browser in updated Dory Desktop by default. Sign in in the site window, close it and collect again. Clear sign-in removes local site data for this connection. Only the optional External Chrome mode requires Browser Bridge. The publication window filters the retrieved video page locally.

On updated Desktop builds, choose Save to… for a CSV or JSON file, the import wizard for an existing connection (create or append), or a new SQLite or DuckDB file. Clear Add a Dory connection to keep only the file. Older builds export to `opencli-studio/exports/`.

Allow the trusted native driver and select a writable local APFS directory. Snapshots and exports under opencli-studio contain unencrypted search terms and results. The driver runs with your operating system permissions. Review [AGENTS.md](AGENTS.md) before development.

With Node 24, run `npm ci` and `npm run preview` to try sample data. Stop with Ctrl+C. Run `npm test`, `npm run check`, then `npm run package -- --target desktop` to build the official archive in `dist/`. Run `npm run package:local` for the compatibility archive in `dist/local/`. Run `npm run test:package` to exercise the bundled CLI with synthetic responses.

Run `npm ci` and `npm run dev -- --desktop --channel beta`. Approve the project in Dory Beta. Desktop development uses live collection. Select Collect or Next page to fetch from the site. Live snapshots and exports are separate in `fixtures/data/opencli-studio/live/`. For a custom directory, append `--directory /path/to/existing-folder` to start live. Use a Desktop build with browser support in development, or select external Chrome with Browser Bridge. Browser preview uses samples only. Installed connections use live data.
