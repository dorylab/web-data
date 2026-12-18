# OpenCLI

English · [简体中文](README.zh.md) · [日本語](README.ja.md) · [Español](README.es.md)

Version 0.3.3 requires Dory Desktop with support for `driver.browserSites`. Upgrade Dory before installing the plugin. The first browser action for each site in a workspace session asks for consent. Declining does not switch to Chrome. You may need to sign in again after upgrading. Existing connections and snapshots use the same identifiers and format.

The Chinese interface lists Bilibili and Zhihu first and defaults to popular Bilibili videos. Other languages default to Hacker News top stories. A selected snapshot takes priority. Opening the workspace does not start collection.

A local data source for Dory Desktop on Apple Silicon. Collect Hacker News top stories, popular Bilibili videos, Bilibili search results and Zhihu trends. Sort and filter snapshots, export CSV or JSON and browse each snapshot in Explorer.

[OpenCLI](https://github.com/jackwener/OpenCLI) 2.1.0 runs inside Dory Desktop. No global installation is needed. Bilibili and Zhihu use the built-in Chromium browser in updated Dory Desktop by default. Sign in in the site window, close it and collect again. Clear sign-in removes local site data for this connection. Only the optional External Chrome mode requires Browser Bridge. The publication window filters the retrieved video page locally.

On updated Desktop builds, choose Save to… for a CSV or JSON file, the import wizard for an existing connection (create or append), or a new SQLite or DuckDB file. Clear Add a Dory connection to keep only the file. Older builds export to `opencli-studio/exports/`.

Install the unsigned .doryapp in App Center, allow the trusted native driver and select a writable local APFS directory. Snapshots and exports under opencli-studio contain unencrypted search terms and results. The driver runs with your operating system permissions. Review [AGENTS.md](AGENTS.md) before development.

With Node 24, run `npm ci` and `npm run preview` to try sample data. Stop with Ctrl+C. Run `npm test`, `npm run check`, then `npm run package -- --target desktop` to create the local package in dist. Run `npm run test:package` to exercise the bundled CLI with synthetic responses.
