import fs from "node:fs";
import path from "node:path";

const outDir = path.join(process.cwd(), "public", "sfx");
fs.mkdirSync(outDir, { recursive: true });

function writeStereoWav(filename, durationSec, sampleFn) {
  const sampleRate = 44100;
  const numChannels = 2;
  const numSamples = Math.floor(sampleRate * durationSec);
  const blockAlign = numChannels * 2;
  const byteRate = sampleRate * blockAlign;
  const dataSize = numSamples * blockAlign;
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write("WAVE", 8);
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(numChannels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(byteRate, 28);
  buffer.writeUInt16LE(blockAlign, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const [rawL, rawR] = sampleFn(t, durationSec);
    // Soft-clip saturation prevents digital harshness while maximizing punch
    const l = Math.tanh(rawL * 0.95);
    const r = Math.tanh(rawR * 0.95);
    buffer.writeInt16LE(Math.round(l * 32767), 44 + i * 4);
    buffer.writeInt16LE(Math.round(r * 32767), 44 + i * 4 + 2);
  }
  fs.writeFileSync(path.join(outDir, filename), buffer);
}

function pseudoNoise(t, salt = 1) {
  const x = Math.sin(t * 43758.5453 * salt + 1.234) * 9137.13;
  return (x - Math.floor(x)) * 2 - 1;
}

// 1. Heavy Sub-Bass Impact + Transient Click
writeStereoWav("impact_heavy.wav", 0.9, (t) => {
  const subEnv = Math.exp(-t * 5.2);
  const punchEnv = Math.exp(-t * 42.0);
  const pitch = 180 * Math.exp(-t * 22) + 41.2; // drops down to low E1
  const sub = Math.sin(2 * Math.PI * pitch * t) * subEnv * 0.85;
  const crack = pseudoNoise(t, 3.1) * punchEnv * 0.45;
  const body = Math.sin(2 * Math.PI * 110 * t) * Math.exp(-t * 14) * 0.25;
  return [sub + crack + body, sub - crack * 0.35 + body];
});

// 2. Directional Stereoscopic Whip Pan Whoosh
writeStereoWav("whip_pan.wav", 0.38, (t, dur) => {
  const p = t / dur;
  const env = Math.sin(p * Math.PI);
  const sweep = 240 + 2600 * Math.pow(p, 1.4);
  const airL =
    (pseudoNoise(t, 1.9) * 0.3 +
      Math.sin(2 * Math.PI * sweep * t) * 0.32 +
      Math.sin(2 * Math.PI * (sweep * 0.5) * t) * 0.2) *
    env;
  const panR = 0.4 + 0.6 * p;
  const panL = 1.0 - 0.5 * p;
  return [airL * panL * 0.55, airL * panR * 0.55];
});

// 3. Tension Exponential Riser (1.2s)
writeStereoWav("riser_sweep.wav", 1.2, (t, dur) => {
  const p = t / dur;
  const env = Math.pow(p, 1.65) * (1 - Math.max(0, (p - 0.94) / 0.06));
  const f = 95 * Math.pow(8, p * p);
  const toneL = Math.sin(2 * Math.PI * f * t) + 0.5 * Math.sin(2 * Math.PI * f * 1.498 * t);
  const toneR = Math.sin(2 * Math.PI * (f * 1.006) * t) + 0.5 * Math.sin(2 * Math.PI * f * 1.503 * t);
  const shimmer = pseudoNoise(t, 7.7) * 0.16 * p;
  return [(toneL * 0.32 + shimmer) * env, (toneR * 0.32 - shimmer) * env];
});

// 4. Crisp Tactile Mechanical UI Snap
writeStereoWav("ui_snap.wav", 0.14, (t) => {
  const env = Math.exp(-t * 58);
  const blip =
    Math.sin(2 * Math.PI * 1240 * Math.exp(-t * 12) * t) * 0.55 +
    Math.sin(2 * Math.PI * 2480 * t) * 0.25 +
    pseudoNoise(t, 5.2) * Math.exp(-t * 95) * 0.25;
  return [blip * env * 0.7, blip * env * 0.7];
});

// 5. Shimmer Harmonic End Chime (F minor 9 spread)
writeStereoWav("shimmer_end.wav", 2.2, (t) => {
  const attack = Math.min(1, t / 0.035);
  const env = attack * Math.exp(-t * 1.85);
  const freqs = [174.61, 261.63, 392.0, 523.25, 622.25, 783.99];
  let l = 0;
  let r = 0;
  for (let i = 0; i < freqs.length; i++) {
    const pan = (i % 2 === 0 ? 1 : -1) * 0.18;
    const val = Math.sin(2 * Math.PI * freqs[i] * t * (1 + 0.0015 * Math.sin(t * 2 + i)));
    l += val * (1 - pan) * (0.28 / (1 + i * 0.25));
    r += val * (1 + pan) * (0.28 / (1 + i * 0.25));
  }
  return [l * env * 0.75, r * env * 0.75];
});

// 6. FULL 30-SECOND EVOLVING ELECTRONIC SCORE (120 BPM @ 30fps = 15 frames/beat)
// Chord progression (Fm - DbMaj7 - AbMaj7 - Eb6/G - Fm9):
const CHORDS = [
  { root: 43.65, notes: [174.61, 207.65, 261.63, 392.0] }, // Fm9 (0-7s intro/world)
  { root: 34.65, notes: [138.59, 174.61, 207.65, 261.63] }, // DbMaj7 (7-12s reveal)
  { root: 51.91, notes: [207.65, 261.63, 311.13, 392.0] },  // AbMaj7 (12-15s features A/B)
  { root: 38.89, notes: [155.56, 196.0, 233.08, 311.13] },  // Eb6 (15-18s features C/D)
  { root: 34.65, notes: [138.59, 174.61, 220.0, 261.63] },  // DbMaj7#11 (18-23s engineering)
  { root: 43.65, notes: [174.61, 261.63, 311.13, 392.0] },  // Fm11 (23-27s climax)
  { root: 43.65, notes: [174.61, 261.63, 392.0, 523.25] },  // Fm9 resolve (27-30s end card)
];

function getChordAt(t) {
  if (t < 7.0) return CHORDS[0];
  if (t < 12.0) return CHORDS[1];
  if (t < 15.0) return CHORDS[2];
  if (t < 18.0) return CHORDS[3];
  if (t < 23.0) return CHORDS[4];
  if (t < 27.0) return CHORDS[5];
  return CHORDS[6];
}

writeStereoWav("showreel_30s.wav", 30.0, (t, dur) => {
  const beatDur = 0.5; // 120 BPM
  const beatNum = Math.floor(t / beatDur);
  const beatPos = (t % beatDur) / beatDur;
  const sixteenthNum = Math.floor(t / 0.125);
  const sixteenthPos = (t % 0.125) / 0.125;
  const chord = getChordAt(t);

  // Dynamic energy curve matching the 7 scenes:
  // 0-3s warm rumble | 3-7s groove in | 7-12s sleek swell | 12-18s peak explosion
  // 18-23s stripped precision | 23-27s huge climax | 27-30s serene chord tail
  const sidechain =
    t >= 3.0 && t < 27.0
      ? 0.28 + 0.72 * Math.min(1, Math.pow(beatPos * 1.55, 0.65))
      : 1.0;

  // Kick (tight punchy in World & Engineering, heavy EDM slam in Features & Hero)
  let kick = 0;
  if ((t >= 3.0 && t < 18.0) || (t >= 23.0 && t < 27.0)) {
    const kickPower = t >= 12.0 && (t < 18.0 || t >= 23.0) ? 0.52 : 0.34;
    const kf = 148 * Math.exp(-beatPos * 17) + 43.65;
    kick = Math.sin(2 * Math.PI * kf * (t % beatDur)) * Math.exp(-beatPos * 10.5) * kickPower;
  }

  // Snare / Clap on off-beats 2 & 4 during Feature Explosion & Hero Climax
  let snare = 0;
  if ((t >= 12.0 && t < 18.0) || (t >= 23.0 && t < 27.0)) {
    if (beatNum % 2 === 1) {
      const snEnv = Math.exp(-beatPos * 18);
      snare =
        (pseudoNoise(t, 11.3) * 0.22 +
          Math.sin(2 * Math.PI * 192 * (t % beatDur)) * Math.exp(-beatPos * 26) * 0.24) *
        snEnv;
    }
  }

  // Crisp hi-hat tick (engineering clockwork precision 18-23s + groove)
  let hat = 0;
  if (t >= 3.0 && t < 27.0) {
    const offPos = ((t + 0.25) % beatDur) / beatDur;
    const hatVol = t >= 18.0 && t < 23.0 ? 0.14 : 0.09;
    hat = pseudoNoise(t, 19.7) * Math.exp(-offPos * 32) * hatVol;
    if (t >= 12.0 && t < 23.0) {
      hat += pseudoNoise(t, 29.1) * Math.exp(-sixteenthPos * 38) * 0.055;
    }
  }

  // Analog sub-bass (present almost everywhere except last 1.2s tail)
  const subFade = t > 27.0 ? Math.max(0, 1 - (t - 27.0) / 2.8) : 1.0;
  const subEnv = t < 0.12 ? t / 0.12 : subFade;
  const bassRoot = chord.root;
  const bass =
    (Math.sin(2 * Math.PI * bassRoot * t) * 0.55 +
      Math.sin(2 * Math.PI * bassRoot * 2 * t) * 0.22) *
    sidechain *
    subEnv *
    (t >= 12.0 && t < 27.0 ? 0.45 : 0.3);

  // Stereo detuned wide pad / supersaw choir in Hero
  let padL = 0;
  let padR = 0;
  const heroBoost = t >= 23.0 && t < 27.0 ? 1.45 : t >= 18.0 && t < 23.0 ? 0.55 : 0.9;
  for (let i = 0; i < chord.notes.length; i++) {
    const f = chord.notes[i];
    const osc1 = Math.sin(2 * Math.PI * f * 0.9965 * t) + 0.22 * Math.sin(2 * Math.PI * f * 1.993 * t);
    const osc2 = Math.sin(2 * Math.PI * f * 1.0035 * t) + 0.22 * Math.sin(2 * Math.PI * f * 2.007 * t);
    const w = 0.075 / (1 + i * 0.15);
    padL += (osc1 * 0.7 + osc2 * 0.3) * w;
    padR += (osc2 * 0.7 + osc1 * 0.3) * w;
  }

  // Arpeggio / plucked motif (3-7s subtle, 12-18s bright driving, 18-23s crystal clockwork, 23-27s soaring)
  let arpL = 0;
  let arpR = 0;
  if (t >= 3.0 && t < 27.0) {
    const arpIdx = sixteenthNum % chord.notes.length;
    const oct = sixteenthNum % 8 >= 4 ? 2.0 : 1.0;
    const af = chord.notes[arpIdx] * oct;
    const arpEnv = Math.exp(-sixteenthPos * (t >= 12.0 ? 7.5 : 11.0));
    const arpAmp =
      t >= 12.0 && t < 18.0
        ? 0.21
        : t >= 18.0 && t < 23.0
        ? 0.16
        : t >= 23.0
        ? 0.24
        : 0.12;
    const tone =
      Math.sin(2 * Math.PI * af * t) * 0.65 +
      Math.sin(2 * Math.PI * af * 2 * t) * 0.25 +
      Math.sin(2 * Math.PI * af * 3 * t) * 0.1;
    const stereoBias = (sixteenthNum % 2 === 0 ? 1 : -1) * 0.22;
    arpL = tone * arpEnv * arpAmp * (1 - stereoBias);
    arpR = tone * arpEnv * arpAmp * (1 + stereoBias);
  }

  // Global intro & final fade (clean zero tail at 30.0s)
  const inFade = Math.min(1, t / 0.08);
  const outFade = t > 28.0 ? Math.max(0, 1 - (t - 28.0) / 1.95) : 1.0;

  const mixL =
    (kick + bass + padL * sidechain * heroBoost + arpL + snare * 0.8 + hat * 0.85) *
    inFade *
    outFade *
    0.72;
  const mixR =
    (kick + bass + padR * sidechain * heroBoost + arpR + snare * 1.1 - hat * 0.85) *
    inFade *
    outFade *
    0.72;

  return [mixL, mixR];
});

console.log("Generated 30s 120-BPM stereo score + precision SFX in public/sfx");
