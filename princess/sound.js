// 音はその場で作る（音声ファイルは使わない）
let ac = null, noise, roll = null, band, muted = false, song = 0;
export function unlock() {
  try {
    if (!ac) {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const s = ac.createBufferSource(); band = ac.createBiquadFilter(); roll = ac.createGain(); s.buffer = noise; s.loop = true; band.type = "bandpass"; roll.gain.value = 0; s.connect(band).connect(roll).connect(ac.destination); s.start();
    }
    if (ac.state !== "running") ac.resume();
  } catch { ac = null; }
}
export function setMute(m) { muted = m; rub(0); if (m) stopSong(); }
export function rub(v, f = 1500) { if (!ac || !roll) return; band.frequency.value = f; roll.gain.setTargetAtTime(muted ? 0 : v, ac.currentTime, 0.05); }
function tone(f, dur, v, f2 = f, at = 0, type = "triangle") { if (!ac || muted) return; const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + at; o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f2, t + dur); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur); }
export const sfx = {
  tap() { tone(520, 0.08, 0.16, 820); },
  pick() { tone(784, 0.14, 0.14); tone(1175, 0.22, 0.12, 1175, 0.07); },
  pop() { tone(700 + Math.random() * 500, 0.06, 0.07, 1500, 0, "sine"); },
  kira() { [1319, 1568, 2093, 2637].forEach((f, i) => tone(f, 0.35, 0.08, f, i * 0.06, "sine")); },
  yay() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.4, 0.14, f, i * 0.1)); },
};
// おひろめのワルツ
const TUNE = [76, 0, 79, 84, 0, 83, 81, 0, 79, 76, 0, 0, 77, 0, 81, 79, 0, 76, 74, 0, 76, 72, 0, 0], BASS = [48, 53, 55, 48, 53, 48, 55, 48], hz = (n) => 440 * 2 ** ((n - 69) / 12);
export function startSong() { stopSong(); let i = 0; song = setInterval(() => { if (document.hidden) return; const n = TUNE[i % 24], b = BASS[Math.floor(i / 3) % 8]; if (n) tone(hz(n), 0.7, 0.1); if (i % 3) { tone(hz(b + 12), 0.2, 0.035); tone(hz(b + 16), 0.2, 0.035); } else tone(hz(b), 0.4, 0.09); i++; }, 330); }
export function stopSong() { clearInterval(song); song = 0; }
