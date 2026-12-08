# プロジェクトのルール

## 全アプリ共通：ダブルタップ・ピンチでの拡大を無効にする

新しいアプリ（ページ）を作るとき、既存ページを直すときは必ず次の3つを入れる。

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

- iOS は入力欄のフォントが 16px 未満だとフォーカス時に自動ズームするので、`input, select, textarea` の `font-size` は 16px 以上にする。

## 変更は確認せずに main に入れる

アプリを作ったり直したりしたら、ユーザーに聞かずにそのまま main に入れる（作業ブランチに push → プルリクエストを作ってすぐマージ）。終わったら「mainに入れた」と伝える。
