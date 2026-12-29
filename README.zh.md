# Web Data

[English](README.md) · 简体中文 · [日本語](README.ja.md) · [Español](README.es.md)

在 Apple Silicon Mac 上通过应用中心安装 Web Data。正式版的应用 ID 为 `dory.web-data`，发布者为 `dorylab`。如需原地升级本地测试版，请使用 `dist/local/` 中保留 `local.opencli-studio` 身份的未签名兼容包。正式版需要单独建立连接，选择原目录即可读取已有快照。

0.6.0 需要支持 `driver.browserSites` 的 Dory Desktop，请先升级宿主，再安装插件。每次打开工作台后，首次对某个站点使用内置浏览器时，Dory 会列出允许访问的地址并请求授权。拒绝后不会自动改用 Chrome。升级后可能需要重新登录网站，可继续读取已有快照。

0.6.0 要求宿主版本至少为 0.45.0。Work 可通过 `snapshotRows` 筛选、选列并分页读取已保存的快照。Chart 和 Report 固定使用当次结果。设置 `latest: true` 后，手动刷新会读取同一采集参数下最新的本地快照。刷新不会打开浏览器或访问网站。要获取网站的新数据，请先在工作台重新采集。Knowledge 的字段类型由快照推断，结构变化仅提示，Markdown 更新需手动保存。

只有中文界面的采集来源和采集历史会显示哔哩哔哩、知乎、掘金和 V2EX。切换语言会保留本地快照。没有可恢复的快照时，中文界面默认选中哔哩哔哩热门视频，其他语言默认选中 GitHub Trending 热门仓库。打开工作台不会自动采集。

适用于 Apple Silicon Mac 的 Dory Desktop 本地数据源插件。通过本机 [OpenCLI](https://github.com/jackwener/OpenCLI) 手动采集数据，每次成功采集生成独立快照。

## 安装和使用

1. 插件已包含 [OpenCLI](https://github.com/jackwener/OpenCLI) 2.1.0，直接使用 Dory Desktop 的运行环境。无需全局安装 OpenCLI 或 Node.js。
2. 8 个公开来源（含 Hacker News）无需浏览器或登录。B 站和知乎默认使用新版 Dory Desktop 的内置 Chromium。若希望复用 Chrome 的登录状态，在左下角「采集浏览器」选择「外部 Chrome」，并在 Chrome 安装 [Browser Bridge](https://chromewebstore.google.com/detail/opencli/ildkmabpimmkaediidaifkhjpohdnifk) 后打开对应网站。旧版 Dory Desktop 需升级才能使用内置模式。
3. 在 Dory Desktop 的应用中心核对发布者并允许受信任的本地原生驱动。驱动及内置 OpenCLI 以当前用户权限运行，仅使用可信安装和适配器。
4. 新建 Web Data 数据源，选择自己有读写权限的本地目录，建议使用单独的 APFS 文件夹。测试连接只验证目录，采集引擎状态在工作台显示。
5. 在采集工作台选择来源，填写参数后单击「开始采集」。例如选择 Hacker News 热榜，每页记录数填 20，采集后单击 score 排序，用筛选框搜索标题或作者，再选择筛选结果或全部记录，点击「保存到…」。
6. 在「采集历史」查看旧结果或按原参数再次采集。在 Explorer 中按表名查看字段和数据。即使离线，已有快照仍可查看和导出。
   内置模式下，点击「登录网站」或在采集要求登录时完成验证，关闭登录窗口后重新采集。登录状态按 Dory 用户、工作区、连接和网站隔离，保存在本机。点击「清除登录状态」并确认可删除此连接下该站点的浏览数据，已采集的快照仍保留。内置模式不会自动切换到 Chrome。

| 操作                     | 每页上限 | 额外参数                                           |
| ------------------------ | -------- | -------------------------------------------------- |
| GitHub Trending 热门仓库 | 25       | 日榜、周榜或月榜，可选一种编程语言                 |
| Product Hunt 每日新品    | 50       | 取公开订阅源最近发布日的产品                       |
| Hugging Face 热门论文    | 50       | 日榜、周榜或月榜                                   |
| Hugging Face 模型        | 50       | 名称或作者、排序方式、模型任务                     |
| Hugging Face 数据集      | 50       | 名称或作者、排序方式                               |
| arXiv 最新论文           | 50       | 学科分类，默认 `cs.AI`                             |
| arXiv 搜索论文           | 25       | 关键词                                             |
| Stack Overflow 热门问题  | 50       | 无                                                 |
| Stack Overflow 搜索问题  | 50       | 关键词                                             |
| 掘金热门文章             | 50       | 后端、前端、Android、iOS 或人工智能                |
| V2EX 热门话题、最新话题  | 各 50    | 无                                                 |
| Hacker News 热榜         | 50       | 无                                                 |
| B 站热门视频             | 50       | 无                                                 |
| B 站搜索                 | 20       | 关键词、视频或用户、页码，视频可按本页发布时间筛选 |
| 知乎热榜                 | 50       | 无                                                 |

实际返回数可能更少。Hugging Face 模型和数据集可按下载量、点赞量、趋势、创建时间或更新时间排序。B 站视频搜索使用的 OpenCLI 2.1.0 发布包没有发布时间参数，插件按返回记录的 pubdate_ts 在本页本地筛选。点击任意行可查看完整字段。请求超过 20 秒会停止，可减少数量或检查浏览器登录状态后重试。

## 翻页采集

在桌面端点击「下一页」会按原参数再次调用 OpenCLI，并将这一页保存为独立快照。默认每页 10 条，B 站搜索默认 20 条。修改参数后，点击「开始采集」重新查询。点击「上一页」优先打开与参数和页码匹配的已有快照。筛选、排序和导出只作用于当前页。

B 站搜索使用网站页码，每页记录数只限制保留的条数。其他命令只能取前若干条，翻页时会扩大请求范围，按排名取出本页，并尽可能多取一条判断是否还有下一页。榜单变化可能导致跨页重复或遗漏。GitHub Trending、arXiv 搜索最多取前 25 条，Hugging Face 模型和数据集、Stack Overflow 最多取前 100 条，其他榜单最多取前 50 条。实际数量取决于来源。

## 数据和权限

- 所选目录内的 `opencli-studio/snapshots/` 保存 UTF-8 JSON，包含时间、关键词等参数、列和记录。每个快照对应一张表，空结果也会记录。快照保留至用户自行清理，损坏文件会跳过并显示数量。
- 更新 Dory Desktop 后，可选择本地文件夹保存 CSV 或 JSON，也可选择已有连接，在导入向导中确认列映射、新建表或追加记录。新建 SQLite 或 DuckDB 文件时可修改表名、列名与类型，默认创建连接，可取消勾选。文件保存成功后若创建连接失败，可单独重试。
- 旧版 Dory 和浏览器预览将 CSV 或 JSON 保存到 `opencli-studio/exports/`。筛选和排序作用于整份快照。JSON 保留原值，CSV 使用 UTF-8 BOM 和双引号，并为可能被解释为公式的文本加单引号。写入使用同目录临时文件和硬链接，文件系统需要支持硬链接。
- 插件不接收 Cookie 或浏览器密码，不提供任意命令或文件路径输入。结果、搜索词和导出文件为明文，请妥善管理目录权限。网站请求由本机 OpenCLI 执行，打开工作台时会运行其版本和连接诊断。
- 仅支持 Desktop 手动采集。无自托管、定时任务或自动翻页。数据库写入由 Dory 在用户确认后执行。

## 本地开发

在项目目录执行 `npm ci`，然后运行 `npm run dev -- --desktop --channel beta --locale zh`。在 Dory Beta 中确认项目路径。桌面调试直接使用 OpenCLI，打开工作台不会自动采集。调试时使用内置浏览器需要支持该功能的新版 Desktop，旧版 Beta 可明确选择「外部 Chrome」并安装 Browser Bridge。公开来源无需浏览器。

默认调试目录是 `fixtures/data/opencli-studio/`，真实快照和导出文件单独存放在其中的 `live/`。如需指定其他目录，可追加 `--directory /path/to/existing-folder`。按 Ctrl+C 停止。浏览器预览只提供样例，安装后的数据源只提供真实采集。

使用 Node.js 24 和 npm，Dory SDK 与构建工具已固定在 vendor 目录。

```sh
npm ci
npm run preview -- --locale zh
```

打开终端打印的本地链接，按 Ctrl+C 停止。预览读取 `fixtures/data/samples.json` 的固定样例，采集和导出会写入 `fixtures/data/opencli-studio/`。预览中的 B 站搜索提供两页离线样例，其他页为空。预览不会实际访问网站。Explorer 由 Desktop 提供。

```sh
npm run typecheck
npm run lint
npm run format:check
npm test
npm run check
npx playwright install chromium
npm run test:e2e
npm run build -- --target desktop
npm run package -- --target desktop
npm run package:local
npm run test:package
```

新增浏览器站点时，在 `dory.manifest.json` 的 `driver.browserSites` 中声明站点 ID、主页、登录页和需要访问的精确 HTTPS 来源。更新 `shared/model.ts` 的操作定义、驱动的参数校验和命令映射、前端四语文字及样例测试。内置采集使用 `driver/src/browser.ts`，仅接受宿主为当前站点授权的单次通道。升级 OpenCLI 时需重新检查命令路径、页面请求及登录状态的判断，并运行 `npm run test:package`。请先阅读 [AGENTS.md](AGENTS.md)。
