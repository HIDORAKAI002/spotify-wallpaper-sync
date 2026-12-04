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

writeWav("hit.wav", 0.35, (t, dur) => {
  const env = Math.exp(-t * 14);
  const freq = 140 * Math.exp(-t * 18) + 46;
  return Math.sin(2 * Math.PI * freq * t) * env * 0.7;
});

writeWav("whoosh.wav", 0.42, (t, dur) => {
  const env = Math.sin((t / dur) * Math.PI);
  const n = (Math.sin(t * 9200) * 0.5 + Math.sin(t * 4300) * 0.5) * env;
  return n * 0.25;
});

writeWav("chime.wav", 0.55, (t, dur) => {
  const env = Math.exp(-t * 7);
  return (Math.sin(2 * Math.PI * 660 * t) * 0.5 + Math.sin(2 * Math.PI * 990 * t) * 0.35) * env * 0.45;
});

console.log("Generated SFX WAV files in public/sfx");
