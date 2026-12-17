# OpenCLI Studio

[English](README.md) · [简体中文](README.zh.md) · 日本語 · [Español](README.es.md)

Apple Silicon 版 Dory Desktop 向けのローカルデータソースです。Hacker News、Bilibili、知乎のデータを収集し、履歴の検索や CSV、JSON への出力ができます。

OpenCLI 2.1.0 は同梱されています。新しい Dory Desktop では CSV・JSON の保存先を選べます。既存の接続にはインポート画面からテーブルを作成するか行を追加できます。SQLite・DuckDB ファイルを新規作成する場合、接続の追加は任意です。最新の Dory Desktop では Bilibili と知乎に内蔵 Chromium を使用します。ログイン後にウィンドウを閉じて再収集してください。接続ごとにサイトデータを削除できます。外部 Chrome を選択した場合のみ Browser Bridge が必要です。アプリセンターから未署名の .doryapp をインストールし、ネイティブドライバーを許可して書き込み可能な APFS フォルダーを選択します。検索語と結果は平文で保存されます。

開発には Node.js 24 を使用します。`npm ci` の後に `npm run preview -- --locale ja` でサンプルを確認できます。終了は Ctrl+C です。
