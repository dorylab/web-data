# OpenCLI

[English](README.md) · [简体中文](README.zh.md) · 日本語 · [Español](README.es.md)

0.3.3 のインストール前に、`driver.browserSites` に対応した Dory Desktop に更新してください。ワークスペースのセッションごとに各サイトの初回利用時に許可を求めます。拒否しても Chrome へ自動で切り替わりません。更新後は再ログインが必要な場合があります。既存の接続とスナップショットの形式は変わりません。

中国語の画面では Bilibili と知乎が先頭に並び、Bilibili の人気動画が初期選択されます。その他の言語では Hacker News の人気記事が初期選択されます。選択済みのスナップショットが優先され、収集は自動で始まりません。

Apple Silicon 版 Dory Desktop 向けのローカルデータソースです。Hacker News、Bilibili、知乎のデータを収集し、履歴の検索や CSV、JSON への出力ができます。

OpenCLI 2.1.0 は同梱されています。新しい Dory Desktop では CSV・JSON の保存先を選べます。既存の接続にはインポート画面からテーブルを作成するか行を追加できます。SQLite・DuckDB ファイルを新規作成する場合、接続の追加は任意です。最新の Dory Desktop では Bilibili と知乎に内蔵 Chromium を使用します。ログイン後にウィンドウを閉じて再収集してください。接続ごとにサイトデータを削除できます。外部 Chrome を選択した場合のみ Browser Bridge が必要です。アプリセンターから未署名の .doryapp をインストールし、ネイティブドライバーを許可して書き込み可能な APFS フォルダーを選択します。検索語と結果は平文で保存されます。

開発には Node.js 24 を使用します。`npm ci` の後に `npm run preview -- --locale ja` でサンプルを確認できます。終了は Ctrl+C です。
