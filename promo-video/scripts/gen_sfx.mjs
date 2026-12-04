import fs from "node:fs";
import path from "node:path";

const outDir = path.join(process.cwd(), "public", "sfx");
fs.mkdirSync(outDir, { recursive: true });

function writeWav(filename, durationSec, sampleFn) {
  const sampleRate = 44100;
  const numSamples = Math.floor(sampleRate * durationSec);
  const buffer = Buffer.alloc(44 + numSamples * 2);
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + numSamples * 2, 4);
  buffer.write("WAVE", 8);
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(numSamples * 2, 40);

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const s = Math.max(-1, Math.min(1, sampleFn(t, durationSec)));
    buffer.writeInt16LE(Math.round(s * 32767), 44 + i * 2);
  }
  fs.writeFileSync(path.join(outDir, filename), buffer);
}

// 1. Sub-bass impact hit
writeWav("hit.wav", 0.45, (t) => {
  const env = Math.exp(-t * 11);
  const freq = 155 * Math.exp(-t * 18) + 42;
  return (Math.sin(2 * Math.PI * freq * t) + 0.25 * Math.sin(4 * Math.PI * freq * t)) * env * 0.8;
});

// 2. Crisp cinematic whoosh
writeWav("whoosh.wav", 0.45, (t, dur) => {
  const env = Math.sin((t / dur) * Math.PI);
  const sweep = 420 + 1800 * (t / dur);
  const n = (Math.sin(t * sweep * 6.28) * 0.35 + Math.sin(t * 7300) * 0.25 + Math.sin(t * 11400) * 0.2) * env;
  return n * 0.32;
});

// 3. Transition riser
writeWav("riser.wav", 0.65, (t, dur) => {
  const p = t / dur;
  const env = Math.pow(p, 1.8) * (1 - Math.max(0, (p - 0.92) / 0.08));
  const f = 140 + 680 * p * p;
  return (Math.sin(2 * Math.PI * f * t) * 0.45 + Math.sin(2 * Math.PI * f * 1.5 * t) * 0.25) * env * 0.4;
});

// 4. Shimmer chord chime
writeWav("chime.wav", 0.9, (t) => {
  const env = Math.exp(-t * 4.5);
  return (
    (Math.sin(2 * Math.PI * 523.25 * t) * 0.4 +
      Math.sin(2 * Math.PI * 659.25 * t) * 0.32 +
      Math.sin(2 * Math.PI * 783.99 * t) * 0.28 +
      Math.sin(2 * Math.PI * 1046.5 * t) * 0.2) *
    env *
    0.45
  );
});

// 5. Full 20s 120-BPM Cinematic Electronic Synth & Bass Bed
// Progression in F minor: Fm7 (0-5s) -> DbMaj7 (5-10s) -> AbMaj7 (10-15s) -> Eb6 (15-20s)
const CHORDS = [
  [87.31, 174.61, 207.65, 261.63, 311.13], // Fm7
  [69.3, 138.59, 174.61, 207.65, 261.63],  // DbMaj7
  [103.83, 207.65, 261.63, 311.13, 392.0], // AbMaj7
  [77.78, 155.56, 196.0, 233.08, 311.13],  // Eb6
];

writeWav("soundtrack.wav", 20.0, (t, dur) => {
  const beatDur = 0.5; // 120 BPM = 2 beats/sec
  const beatPos = (t % beatDur) / beatDur;
  const barIdx = Math.min(3, Math.floor(t / 5.0));
  const chord = CHORDS[barIdx];

  // Sidechain pump on quarter beats
  const sidechain = 0.35 + 0.65 * Math.min(1, Math.pow(beatPos * 1.45, 0.7));

  // Punchy synth kick every 0.5s
  const kickEnv = Math.exp(-beatPos * 11);
  const kickFreq = 125 * Math.exp(-beatPos * 16) + 44;
  const kick = Math.sin(2 * Math.PI * kickFreq * (t % beatDur)) * kickEnv * 0.38;

  // Offbeat soft hat pulse
  const offPos = ((t + 0.25) % beatDur) / beatDur;
  const hat = Math.sin(t * 24000) * Math.sin(t * 17300) * Math.exp(-offPos * 28) * 0.08;

  // Warm analog pad + pulsing bassline
  const bassF = chord[0];
  const bass =
    (Math.sin(2 * Math.PI * bassF * t) * 0.7 + Math.sin(2 * Math.PI * bassF * 2 * t) * 0.25) *
    sidechain *
    0.26;

  let pad = 0;
  for (let i = 1; i < chord.length; i++) {
    const f = chord[i];
    pad += Math.sin(2 * Math.PI * f * t) + 0.4 * Math.sin(2 * Math.PI * (f * 1.003) * t);
  }
  pad = (pad / (chord.length - 1)) * sidechain * 0.16;

  // Gentle 16th-note arpeggio shimmer in middle scenes (2.5s - 16.5s)
  const arpStep = Math.floor(t / 0.125);
  const arpNote = chord[1 + (arpStep % (chord.length - 1))] * 2;
  const arpPhase = (t % 0.125) / 0.125;
  const arpActive = t >= 2.5 && t <= 16.5 ? 1 : 0;
  const arp = Math.sin(2 * Math.PI * arpNote * t) * Math.exp(-arpPhase * 6) * 0.08 * arpActive;

  // Fade in first 0.3s, fade out last 1.0s
  const master = Math.min(1, t / 0.3) * Math.min(1, (dur - t) / 1.0);
  return (kick + hat + bass + pad + arp) * master;
});

console.log("Generated 120-BPM soundtrack + SFX kit in public/sfx");
