// Synthesized Web Audio sound effects for the virtual ESP32 Hardware Bench
// Produces realistic piezo buzzer alarms, relay mechanical clicks, keypad chirps, and RFID tones.

let sharedCtx: AudioContext | null = null;

function getAudioCtx(): AudioContext | null {
  try {
    const Ctor = window.AudioContext;
    if (!Ctor) return null;
    if (!sharedCtx) {
      sharedCtx = new Ctor();
    }
    if (sharedCtx.state === 'suspended') {
      void sharedCtx.resume();
    }
    return sharedCtx;
  } catch {
    return null;
  }
}

export function playPiezoBeep(frequency = 1800, durationSec = 0.22, volume = 0.05): void {
  const ctx = getAudioCtx();
  if (!ctx) return;
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(frequency, ctx.currentTime);
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + durationSec + 0.01);
  } catch {
    // ignore audio policy restrictions
  }
}

export function playRelayClick(): void {
  const ctx = getAudioCtx();
  if (!ctx) return;
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(920, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(140, ctx.currentTime + 0.028);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.032);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.035);
  } catch {
    // ignore
  }
}

export function playKeypadTone(): void {
  playPiezoBeep(2350, 0.055, 0.03);
}

export function playAccessGrantedChime(): void {
  const ctx = getAudioCtx();
  if (!ctx) return;
  playPiezoBeep(1480, 0.09, 0.04);
  window.setTimeout(() => playPiezoBeep(2220, 0.14, 0.045), 95);
}

export function playAccessDeniedBuzz(): void {
  playPiezoBeep(380, 0.14, 0.05);
  window.setTimeout(() => playPiezoBeep(310, 0.18, 0.05), 160);
}

export function playServoMoveSound(): void {
  const ctx = getAudioCtx();
  if (!ctx) return;
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, ctx.currentTime);
    osc.frequency.linearRampToValueAtTime(310, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.018, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.16);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.17);
  } catch {
    // ignore
  }
}
