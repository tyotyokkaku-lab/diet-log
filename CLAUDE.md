# プロジェクトのルール

## 全アプリ共通：ダブルタップ・ピンチでの拡大、長押しでのコピー、引っぱって伸びる動きを無効にする

新しいアプリ（ページ）を作るとき、既存ページを直すときは必ず次の5つを入れる。

1. viewport メタタグ

```html
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
```

2. CSS（iOS Safari は user-scalable=no を無視するため、こちらも必須）

```css
html, body, button, input, select, textarea, label, a { touch-action: manipulation; }
```

3. JavaScript（iPhone の Safari は上の2つを入れてもピンチで拡大できてしまうため、`<head>` の viewport の直後に入れる）

```html
<script>["gesturestart","gesturechange","gestureend"].forEach(function(n){document.addEventListener(n,function(e){e.preventDefault()},{passive:false})});document.addEventListener("touchmove",function(e){if(e.touches.length>1)e.preventDefault()},{passive:false});</script>
```

4. 長押しで文字を選択・コピーできないようにする（入力欄と `data-copy` を付けた要素だけは選択・コピーできるように残す）。CSS だけでは iPhone で選択できてしまうことがあるので JavaScript も入れる。`<head>` の上の JavaScript の直後に入れる
   - バージョン確認（`version.txt`）があるアプリは、直したらバージョンも上げる（上げないと iPhone で古いページのまま残る）

```html
<style>*{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}input,textarea,select,[contenteditable],[data-copy]{-webkit-user-select:text;user-select:text;-webkit-touch-callout:default}</style>
<script>(function(){function ok(t){t=t&&t.nodeType===3?t.parentNode:t;return !!(t&&t.closest&&t.closest("input,textarea,select,[contenteditable],[data-copy]"))}["selectstart","contextmenu"].forEach(function(n){document.addEventListener(n,function(e){if(!ok(e.target))e.preventDefault()})})})();</script>
```

5. 画面を上下に引っぱっても伸びない（ゴムのように戻る動きをしない）ようにする。4. の直後に入れる。スクロールできる中身の一番上・一番下で、それ以上引っぱる指の動きを止める

```html
<style>html,body{overscroll-behavior:none}</style><script>(function(){var x0=0,y0=0,yp=0;document.addEventListener("touchstart",function(e){if(e.touches.length===1){x0=e.touches[0].clientX;y0=yp=e.touches[0].clientY}},{passive:true});document.addEventListener("touchmove",function(e){if(e.touches.length!==1||!e.cancelable)return;var t=e.touches[0],d=t.clientY-yp;yp=t.clientY;if(Math.abs(t.clientX-x0)>Math.abs(t.clientY-y0)||Math.abs(t.clientY-y0)<10)return;var el=e.target.nodeType===3?e.target.parentNode:e.target,sc=null;for(;el&&el.nodeType===1&&el!==document.body&&el!==document.documentElement;el=el.parentNode){var o=getComputedStyle(el).overflowY;if((o==="auto"||o==="scroll")&&el.scrollHeight>el.clientHeight+1){sc=el;break}}sc=sc||document.scrollingElement||document.documentElement;var top=sc.scrollTop<=0,bot=sc.scrollTop+sc.clientHeight>=sc.scrollHeight-1;if((top&&d>0)||(bot&&d<0))e.preventDefault()},{passive:false})})();</script>
```

- iOS は入力欄のフォントが 16px 未満だとフォーカス時に自動ズームするので、`input, select, textarea` の `font-size` は 16px 以上にする。

## 全アプリ共通：バージョン更新は設定のところに入れる

新しいアプリを作るとき、既存アプリを直すときは、必ず「設定」の中に次の2つを入れる。

- 今のバージョンの表示
- 「最新バージョンに更新」ボタン（押すとキャッシュを使わずに最新のページを読み込み直す。保存してあるデータは消さない）

設定の画面がないアプリには、設定を作ってその中に入れる。

## 変更は確認せずに main に入れる

アプリを作ったり直したりしたら、ユーザーに聞かずにそのまま main に入れる（作業ブランチに push → プルリクエストを作ってすぐマージ）。終わったら「mainに入れた」と伝える。
