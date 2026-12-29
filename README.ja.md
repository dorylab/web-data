# Web Data

[English](README.md) · [简体中文](README.zh.md) · 日本語 · [Español](README.es.md)

Apple シリコン搭載 Mac のアプリセンターから Web Data をインストールします。公式版のアプリ ID は `dory.web-data`、発行者は `dorylab` です。既存のローカル接続を引き継ぐには、従来の ID `local.opencli-studio` を維持した `dist/local/` の未署名互換パッケージを使います。公式版では別の接続を作成し、元のフォルダーを選ぶと既存のスナップショットを読み取れます。

0.5.1 のインストール前に、`driver.browserSites` に対応した Dory Desktop に更新してください。ワークスペースのセッションごとに内蔵ブラウザーで各サイトを初めて利用するときに許可を求めます。拒否しても Chrome へ自動で切り替わりません。更新後は再ログインが必要な場合があります。既存の接続とスナップショットの形式は変わりません。

0.5.1 にはホスト 0.45.0 以降が必要です。Work は `snapshotRows` で保存済みのスナップショットを絞り込み、列を選択してページごとに読み取れます。Chart と Report は取得時の結果を保持します。`latest: true` を指定すると、手動更新時に同じ収集条件の最新のローカルスナップショットを読み取ります。更新時にブラウザの起動やサイトへの接続は行いません。新しいデータが必要な場合は、ワークスペースで再収集してください。Knowledge はスナップショットからフィールドを推定し、変更を通知します。Markdown は手動で保存します。

中国語の画面では Bilibili、知乎、掘金、V2EX が先頭に並び、Bilibili の人気動画が初期選択されます。その他の言語では GitHub Trending の人気リポジトリが初期選択されます。選択済みのスナップショットが優先され、収集は自動で始まりません。

Apple Silicon 版 Dory Desktop 向けのローカルデータソースです。10 サイトで 16 種類の収集操作を利用でき、履歴の検索や CSV、JSON への出力ができます。

ログイン不要の 8 サイトでは、GitHub Trending の期間と開発言語の指定、Hacker News の人気記事、Product Hunt の新着情報、Hugging Face の人気論文とモデル・データセットの検索や並べ替えが利用できます。arXiv の分野別新着論文と Stack Overflow の人気の質問はキーワード検索にも対応しています。掘金はカテゴリー別、V2EX は人気順と新着順で閲覧できます。

OpenCLI 2.1.0 は同梱されています。新しい Dory Desktop では CSV・JSON の保存先を選べます。既存の接続にはインポート画面からテーブルを作成するか行を追加できます。SQLite・DuckDB ファイルを新規作成する場合、接続の追加は任意です。最新の Dory Desktop では Bilibili と知乎に内蔵 Chromium を使用します。ログイン後にウィンドウを閉じて再収集してください。接続ごとにサイトデータを削除できます。外部 Chrome を選択した場合のみ Browser Bridge が必要です。ネイティブドライバーを許可し、書き込み可能な APFS フォルダーを選択します。検索語と結果は平文で保存されます。

開発には Node.js 24 を使用します。`npm ci` の後に `npm run preview -- --locale ja` でサンプルを確認できます。終了は Ctrl+C です。

`npm ci` と `npm run dev -- --desktop --channel beta` を実行し、Dory Beta で承認します。右上でサンプルデータと実際のデータを切り替えます。サンプルのリンクは架空です。収集時にサイトにアクセスし、結果を `fixtures/data/opencli-studio/live/` に分けて保存します。開発時の内蔵ブラウザーに未対応の場合は Browser Bridge 付きの外部 Chrome を選択してください。ブラウザープレビューはサンプル専用です。
