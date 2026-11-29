# ATLAS OF RESEARCH OUTPUTS — 実装の記録（v6）

1 枚の `index.html`（CSS・JS・データをすべて内包）で、**公開プロフィール**と**隠し ATLAS ビュー**を
切り替える構成。ビルドなし・外部通信なし。この文書は現在の実装だけを説明します。

## 1. 2 つの面

- 既定は `#simple-site`（公開プロフィール）。`#playful-site` は `display:none`。
- `body.playful-mode` の付け外しで切り替える。入口は 2 つ:
  - キーボードで `atlas`（`document` の keydown で 5 文字をバッファ）
  - プロフィールのナビを **Research → Education → Contact** の順にクリック（5 秒でリセット）
- 切り替え時に `bootAtlas()` が初めて ATLAS を描画する（遅延初期化）。
  プロフィールだけを見る訪問者は、マップの力学計算も DOM 構築も負担しない。
- `document.title` も面に応じて変わる。

## 2. データモデル

```js
const BANDS = ["偽情報","陰謀論","ネットワーク分析","政治"];      // クラスタ（4）
const THEME_COLOR = { ... };
const PAPERS = [{ id, year, venue, short, kind, pubType, state, theme,
                  format, coauthor, authors, citation, note, links:[{label,url}],
                  place:{city,country,x,y} }, ...];                 // 6 件
const PAPER_MONTH = { p1:5, p2:12, ... };
const LINEAGE = [["p3","p4"],["p4","p5"],["p3","p5"],["p1","p3"]]; // 4 本
const GAME_SENTENCES = [{ jp, en, key:[[token, weight], ...] }, ...];
```

- 年月は `PAPER_MONTH` から `p.month` に入る。タイムラインは `2023.01`〜`2026.12` の 48 か月（index 0–47）。
- `place.x/y` は `assets/world-land.svg`（viewBox 1000×404）上の座標。
- `links` はドロワーでのみ描画する（DOI / IEEE Xplore / 公開記録）。
- **公開面の論文リストは別途 HTML に直書き**している。`tests/static-checks.js` が
  「`PAPERS` の全タイトルが公開面に存在する」「件数が一致する」を検証する。

## 3. ATLAS の描画

- `netSim()`: 反発・系譜ばね・テーマ重心・減衰の 4 力で 420 反復 → `fitView()` で額に収める。
- テーマごとの包絡楕円（`hull`）と、点から最も遠い位置に置くクラスタ名。
- ノード形状: 共同研究 = 六角形、ポスター = 正方形、それ以外 = 円。
- エッジは 4 本のベジェ。査読中ノードの演出はデータから消えたため削除した。
- AS OF（`#asof`）は月インデックス。`setAsof(idx, render)` が唯一の更新経路で、
  ラベル・バッジ・部分グラフ・索引を同時に更新する。
- テーマ絞り込み（`#chips`）は `ST.theme` を切り替え、`dim` クラスと索引の両方に効く。
- 統計行（`#mapnote`）はノード数・エッジ数・密度・描画 ms を出す。`g`/`F3` で計測表示に切り替わる。
- 発表地モードは同じデータから世界地図とピンを描く（`data-mode="places"`）。

## 4. 隠し部屋

- 鳥は 3 羽（`banner` / `map` / `index`）。`FOUND_BIRDS` は `Set`、保存キーは `atlas-birds-v2`。
- 同じ鳥は 1 回だけ。集めるとボタンは `disabled` + `aria-hidden`。
- 3 羽そろうと `#doordock` の `hidden` が外れる。扉は固定位置（右下）。
- 部屋はミニゲームのみ。`#room` は `aria-modal`、開閉でフォーカスを移動・返却する。
- ゲームのスコアは **文インデックスごと**に保持する（`g.scores[sent]`）。
  「もう一度（同じ文）」で再採点しても平均が二重計上されない。
- 配分はデモ用の作例であり、実測値ではない（画面にも明記）。

## 5. アクセシビリティ

- `#mapsvg` は `role="group"`（`role="img"` だと子のボタンが支援技術に露出しない）。
- 地図のノードは `tabindex=0` + `role=button`、Enter / Space で開く。
- ダイアログ（drawer / palette / room）は開くときにフォーカスを移し、閉じるときに返す。
  `Tab` は開いているダイアログ内で循環する。
- 見出し・ラベル・アンカーは静的検査（重複 id・参照切れ）で守る。
- `prefers-reduced-motion` と `m` コマンドは `body.no-motion` に集約。

## 6. パフォーマンス / アセット

- 画像はすべて WebP（OG カードのみ互換性優先で JPEG）。サムネイル 6 枚で約 280 KB（旧 PNG は 2.7 MB）、
  バナー 124 KB（旧 1.6 MB）、プロフィール写真 26 KB（旧 181 KB）。
- プロフィール写真は `width`/`height` 付き、`fetchpriority="high"`。現在は `#simple-site.no-photo` で非表示（ファイルは保持、クラスを外せば戻る）。
- ATLAS は遅延初期化。サムネイルは `loading="lazy"`。

## 7. 検証

```bash
npm run check   # ブラウザ不要
npm test        # static + Playwright（サーバ自動起動）
```

`tests/static-checks.js`: JS 構文 / CSS 括弧 / id 重複 / ARIA 参照 / JS が参照する id の存在 /
アセットの存在 / 公開リストとの一致 / ゲームデータの往復 / `font` 省略形の妥当性 / 外部参照。
`tests/run-all.js`: プロフィール、ATLAS、絞り込み、ドロワー、パレット、AS OF の永続化、
鳥と部屋、再採点、世界地図、印刷、reduced-motion、モバイル、旧キー非互換、コンソールエラー 0。

## 8. v5 からの主な変更

- 公開プロフィールを既定面にし、ATLAS は「atlas」で開く隠し面にした（v5 は逆）。
- 人物・論文を実データ（太田光紀 / 6 件 / 4 テーマ）に統一。旧ペルソナと 10 件の物語は削除。
- 猫・断片・実験ログ・実績の旧部屋を、3 羽の鳥とミニゲームだけの部屋に置き換え（v5 の仕様）。
- 未接続だった UI（`#chips` / `#mapnote` / `#toasts`）を復活させ、機能を実際に動くようにした。
- トーストを実装（「0 bytes」の約束が表示される）。
- AS OF の保存形式を月インデックスに修正（リロードで位置が戻る）。
- 再採点の二重計上、`font` 省略形の不備、クリップボードの誤成功、未定義関数 `readFrag` を修正。
- 画像を WebP 化し、未使用アセットと古いスクリーンショットを削除。

## 9. 既知の制約

- 公開論文リストは HTML と `PAPERS` の 2 か所。テストで同期を担保している。
- ゲームの課題文と配分は作例。
- 依存は Playwright のみ（実行時依存ゼロ）。
