# ATLAS OF RESEARCH OUTPUTS

太田光紀（東京大学大学院・鳥海研究室）の研究者サイト。**ビルド不要の静的 HTML 1 枚**（`index.html`）に、
公開プロフィールと、その裏にある「ATLAS」ビューの 2 面を収めています。外部通信は 0、トラッカーも 0 です。

## 2 つの面

| 面 | 既定 | 入口 |
|---|---|---|
| プロフィール | ✅ 表示 | そのまま開く |
| ATLAS（研究業績マップ） | 非表示 | キーボードで `atlas` と入力 / ナビを **Research → Education → Contact** の順にクリック |

ATLAS の中には 3 羽の鳥が隠れています（バナー・地図・INDEX）。3 羽すべてを集めると右下に扉が現れ、
隠し部屋（注視配分のミニゲーム）が開きます。収集状態は `atlas-birds-v2` に保存されます。

コマンド（ATLAS 内で `?`）: `d` 紙/暗 · `l` 系譜ラベル · `r` 配置の組み直し · `m` 動き · `k` 開発者モード ·
`g`/`F3` 計測 · `▶` タイムライン再生。`esc` で閉じます。

## クイックスタート

```bash
npm install
npm run serve        # http://localhost:8000
```

`index.html` は `file://` でも開けます（フォント・画像はすべて同梱）。

## 検証

```bash
npm run check        # ブラウザ不要: id/アセット/公開リスト/ゲームデータの整合性
npm test             # 上記 + Playwright chromium の E2E（サーバは自動起動）
```

初回だけ `npx playwright install chromium`（または `npm run test:install`）が必要です。
`npm test` は `shots/` にスクリーンショットを書き出します（Git 管理外）。

主なチェック:

- プロフィール面: 見出し・論文 6 件・写真・アンカー・文字サイズ・横はみ出し
- ATLAS: ノード 6 / エッジ 4 / クラスタ 4 / テーマ絞り込み / ドロワーと DOI リンク
- AS OF の保存・復元（月インデックスで保存）
- 3 羽 → 扉 → 部屋、再読み込み後の保持、旧キーでは解錠されないこと
- ミニゲームの採点・再採点（同じ文を二重計上しないこと）
- 印刷・reduced-motion・モバイル 390px

## データの編集

公開論文は **2 か所**にあります。片方だけ直すと `npm run check` が落ちます。

1. `index.html` の `#simple-research` 内の `<li class="simple-paper">`（公開面）
2. 同じファイル内の `const PAPERS = [...]`（ATLAS 面。`title` が公開面と一致している必要あり）

サムネイルは `assets/thumbnails/<short を小文字>.webp`（例: `ICWSM` → `icwsm.webp`、682×384）。

トップのプロフィール写真は現在 `#simple-site` の `no-photo` クラスで非表示にしています。表示に戻すときはこのクラスを外してください（写真ファイルはそのまま残っています）。
`links` は `{label, url}` の配列で、ドロワーにボタンとして表示されます。

## 公開

GitHub Pages（`main` ブランチのルート）で公開しています。

- 公開 URL: <https://kokilux.github.io/atlas-of-publications/>
- `main` に push すると Pages が自動でビルドします（テストは `.github/workflows/ci.yml`）。
- ドメインを変える場合は `index.html` の `canonical` / `og:url` / `og:image` と JSON-LD の `url` / `image` を更新してください。

## 構成

```
index.html                 # すべて（CSS + JS + データ）
assets/                    # プロフィール写真・バナー・サムネイル・世界地図・favicon
scripts/serve.js           # 依存なしの静的サーバ（テストもこれを使う）
tests/static-checks.js     # ブラウザ不要の整合性チェック
tests/run-all.js           # Playwright E2E
docs/superpowers/          # 設計メモ（隠し部屋の仕様と計画）
DESIGN.md                  # 現在の実装の設計記録
```

## 既知の制約

- 部屋のミニゲームの配分は**デモ用の作例**で、実測値ではありません（画面にもそう表示しています）。
- 公開論文リストは上記のとおり 2 か所管理です（テストで同期を担保）。
- スクリーンショットはリポジトリに含めず、`npm test` で再生成します。
