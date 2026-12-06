seikyu-gothic-p.ttf は IPA Pゴシック（ipagp.ttf, IPAフォント Ver.003.03）から、
JIS第1・第2水準の漢字・かな・英数記号だけを抜き出し（サブセット化）、名前を「Seikyu Gothic P」に変えた派生フォントです。
IPAフォントライセンスv1.0（同じフォルダの IPA_Font_License_Agreement_v1.0.txt）に従って配布しています。
元のフォント：https://moji.or.jp/ipafont/
作り方：pyftsubset ipagp.ttf --text-file=（JIS第1・第2水準＋かな・英数記号） --no-hinting のあと、fontTools で名前を変え、glyf を4バイト境界にそろえ（padding=4）、loca を長い形式（indexToLocFormat=1）にして保存。
（4バイトにそろえないと、PDFに埋め込むときの文字の抜き出し（pdf-lib／fontkit）で字形が壊れ、iPhoneで文字が消える）
