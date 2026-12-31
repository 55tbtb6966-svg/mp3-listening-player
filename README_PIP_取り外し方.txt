正式統合・PiP補助機能（チャプター専用）v24

【通常の設置】
このZIPの index.html、manifest、app-icon、pip-*.mp4、pip-addonフォルダを同じ階層でGitHub Pagesへ配置します。
前の版は別フォルダに保管してください。既存index.htmlを上書きする前にバックアップしてください。

【操作】
ページ最下部「PiP補助機能（Safari・チャプター移動）」を開いて起動。
再生中の±10秒ボタンはチャプター移動。停止中の連続操作はiOSで不安定なため保証しません。
PiPは音源を切替えません。Bluetoothリモコン等の通常メディア操作は従来処理です。

【PiPを取り外す方法】
このZIPに index_without_pip.html（あらかじめPiPを完全に取り外した版）を同梱しました。
1. index_without_pip.html を index.html にリネームしてアップロードします。
2. pip-addon フォルダと pip-5m.mp4、pip-15m.mp4、pip-30m.mp4、pip-60m.mp4、pip-120m.mp4、pip-240m.mp4 を削除します。
その際、通常の操作項目、音源管理、チャプター、学習記録にPiPの依存がありません。
（開発PCがあれば remove_pip_addon.py で取り外したHTMLを再生成できます）

【データ注意】
正式版は従来の localStorage キー（elp-chapter-stars-v1 / elp-chapter-history-v1）を読み書きします。
ZIPの配布やPiPを消す操作はブラウザ内の既存データを削除しませんが、Safariの保存領域は完全なバックアップではありません。
アップロード・切替前に現在のJSONバックアップを書き出すことを推奨します。
過去のpip-test試験用キーのデータは自動移行していません。必要な場合はJSONで移してください。
