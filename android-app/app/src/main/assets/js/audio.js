(function () {
  const C = window.ClusterApp;
  let audioCtx = null;

  async function unlockAudio() {
    try {
      if (!audioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) audioCtx = new AC();
      }
      if (audioCtx && audioCtx.state === "suspended") {
        await audioCtx.resume();
      }
    } catch {}
  }

  function playBeep(freq = 880, dur = 0.12, vol = 0.1) {
    if (!C.settings.sound || !audioCtx || audioCtx.state !== "running") return;
    try {
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(vol, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.onended = () => { osc.disconnect(); gain.disconnect(); };
      osc.start(now);
      osc.stop(now + dur + 0.01);
    } catch {}
  }

  async function playEvChime(kind) {
    if (!C.settings.sound) return;
    await unlockAudio();
    if (!audioCtx || audioCtx.state !== "running") return;
    let notes = [523.25, 659.25, 783.99];
    if (kind === "shutdown") notes = [783.99, 659.25, 523.25];
    else if (kind === "warmup") notes = [587.33, 880.0];
    notes.forEach((freq, idx) => {
      try {
        const t0 = audioCtx.currentTime + idx * 0.12;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, t0);
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.linearRampToValueAtTime(0.065, t0 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.28);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.onended = () => { osc.disconnect(); gain.disconnect(); };
        osc.start(t0);
        osc.stop(t0 + 0.3);
      } catch {}
    });
  }

  function speakClusterText(text) {
    if (!C.settings.sound || !text) return;
    const bridge = window.AndroidOBD;
    if (typeof bridge === "object" && bridge) {
      try {
        if (typeof bridge.speakWithDuck === "function") {
          bridge.speakWithDuck(text, Boolean(C.settings.audioDuck));
          return;
        }
        if (typeof bridge.speak === "function") {
          bridge.speak(text);
          return;
        }
      } catch {}
    }
    if ("speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = "th-TH";
        utter.rate = 1.0;
        const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
        const thVoice = voices.find(v => v.lang && v.lang.toLowerCase().indexOf("th") === 0);
        if (thVoice) utter.voice = thVoice;
        window.speechSynthesis.speak(utter);
      } catch {}
    }
  }

  window.addEventListener("pointerdown", () => { unlockAudio(); }, { once: true });

  C.audio = { unlockAudio, playBeep, playEvChime, speakClusterText };
})();
