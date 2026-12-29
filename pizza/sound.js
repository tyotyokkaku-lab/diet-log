// 音はその場で作る（音声ファイルは使わない）
let ac = null, noise, roll = null, muted = false;
export function unlock() {
  try {
    if (!ac) {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const [s, g] = src("bandpass", 1500); s.loop = true; g.gain.value = 0; s.start(); roll = g;
    }
    if (ac.state !== "running") ac.resume();
  } catch { ac = null; }
}
function src(type, f) { const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise; b.type = type; b.frequency.value = f; s.connect(b).connect(g).connect(ac.destination); return [s, g]; }
export function setMute(m) { muted = m; rolling(0); }
export function rolling(v) { if (ac && roll) roll.gain.setTargetAtTime(muted ? 0 : v, ac.currentTime, 0.04); }
function hiss(type, f, dur, v) { if (!ac || muted) return; const [s, g] = src(type, f), t = ac.currentTime; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); s.start(t, Math.random()); s.stop(t + dur); }
function tone(f, dur, v, f2 = f, at = 0, type = "triangle") { if (!ac || muted) return; const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + at; o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f2, t + dur); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur); }
export const sfx = {
  tap() { tone(420, 0.08, 0.2, 700); },
  cut() { hiss("highpass", 2200, 0.12, 0.35); tone(170, 0.12, 0.4, 70); },
  bell() { tone(1568, 0.5, 0.14, 1568, 0, "sine"); tone(2093, 0.6, 0.1, 2093, 0.09, "sine"); },
  yay() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, 0.16, f, i * 0.1)); },
  ok() { tone(523, 0.2, 0.16); tone(659, 0.3, 0.16, 659, 0.12); },
  bad() { tone(330, 0.25, 0.16, 300); tone(262, 0.4, 0.16, 220, 0.2); },
  coin() { tone(988, 0.08, 0.1, 988, 0, "square"); tone(1319, 0.3, 0.1, 1319, 0.08, "square"); },
};
