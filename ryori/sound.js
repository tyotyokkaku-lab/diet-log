// 音もその場で作る（音声ファイルは使わない）
let ac = null, noise, loops = {}, muted = false;
export function unlock() {
  prime();
  try {
    if (!ac) {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      for (const [k, type, f] of [["water", "lowpass", 1300], ["fry", "highpass", 3800], ["boil", "lowpass", 380]]) { const [s, g] = src(type, f); s.loop = true; g.gain.value = 0; s.start(); loops[k] = g; }
    }
    if (ac.state !== "running") ac.resume();
  } catch { ac = null; }
}
function src(type, f) { const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise; b.type = type; b.frequency.value = f; s.connect(b).connect(g).connect(ac.destination); return [s, g]; }
// 案内を声で読む（字がまだ読めなくても遊べるように）。声のないスマホでは何もしない
let primed = false;
export function say(t) {
  const v = window.speechSynthesis; if (!v) return;
  v.cancel(); if (muted || !t) return;
  const u = new SpeechSynthesisUtterance(t); u.lang = "ja-JP"; u.rate = 0.95; u.pitch = 1.25; v.speak(u);
}
function prime() { if (primed || !window.speechSynthesis) return; primed = true; const u = new SpeechSynthesisUtterance(" "); u.volume = 0; speechSynthesis.speak(u); } // iPhone は最初に触れたときに一度しゃべらせないと声が出ない
export function setMute(m) { muted = m; if (m) window.speechSynthesis?.cancel(); if (m) for (const k in loops) loop(k, 0); }
export function loop(k, v) { if (ac && loops[k]) loops[k].gain.setTargetAtTime(muted ? 0 : v, ac.currentTime, 0.08); }
export function stopLoops() { for (const k in loops) loop(k, 0); }
function hiss(type, f, dur, v) { if (!ac || muted) return; const [s, g] = src(type, f), t = ac.currentTime; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); s.start(t, Math.random()); s.stop(t + dur); }
function tone(f, dur, v, f2 = f, at = 0, type = "sine") { if (!ac || muted) return; const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + at; o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f2, t + dur); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur); }
export const sfx = {
  chop() { hiss("bandpass", 2600, 0.05, 0.5); tone(210 + Math.random() * 40, 0.09, 0.35, 90); },
  peel() { hiss("highpass", 2400, 0.12, 0.16); },
  rub() { hiss("bandpass", 1500, 0.09, 0.14); },
  pop() { tone(420, 0.1, 0.22, 820); },
  drop() { tone(300, 0.12, 0.2, 140); hiss("lowpass", 900, 0.1, 0.2); },
  crack() { hiss("highpass", 1800, 0.05, 0.5); tone(600, 0.05, 0.15, 300); },
  shake() { hiss("highpass", 5000, 0.09, 0.2); },
  munch() { hiss("bandpass", 900, 0.09, 0.45); },
  clean() { tone(1050, 0.18, 0.12); tone(1575, 0.25, 0.1, 1575, 0.07); },
  yay() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, 0.16, f, i * 0.11, "triangle")); },
};
