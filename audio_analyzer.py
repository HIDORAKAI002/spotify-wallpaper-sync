import threading
import time
from typing import Optional
import numpy as np

try:
    import pyaudiowpatch as pyaudio
    HAS_AUDIO = True
except Exception:
    pyaudio = None
    HAS_AUDIO = False


class AudioToneAnalyzer:
    """
    Captures Windows WASAPI Loopback audio (Spotify / System output — ZERO microphone)
    and computes real-time Bass, Mids, Highs, Overall Energy, Tone (Spectral Centroid 0..1),
    and Beat impulses for the live wallpaper canvas.
    """

    def __init__(self):
        self.running = False
        self._thread: Optional[threading.Thread] = None
        self.device_name: str = "Windows System Audio"
        self.last_error: Optional[str] = None

        self.bass: float = 0.0
        self.mids: float = 0.0
        self.highs: float = 0.0
        self.energy: float = 0.0
        self.tone: float = 0.5   # 0.0 = deep warm bassy | 1.0 = bright crisp highs
        self.beat: bool = False
        self.beat_strength: float = 0.0
        self._gate_open: bool = True

        self._history = np.zeros(26, dtype=np.float32)
        self._hidx = 0
        self._last_beat_ts = 0.0

    def set_audio_gate(self, open_: bool) -> None:
        self._gate_open = bool(open_)
        if not self._gate_open:
            self.beat = False

    def decay_muted_step(self) -> None:
        self.bass = 0.0 if self.bass < 0.005 else self.bass * 0.65
        self.mids = 0.0 if self.mids < 0.005 else self.mids * 0.65
        self.highs = 0.0 if self.highs < 0.005 else self.highs * 0.65
        self.energy = 0.0 if self.energy < 0.005 else self.energy * 0.65
        self.beat = False
        self.beat_strength = 0.0 if self.beat_strength < 0.005 else self.beat_strength * 0.65

    def start(self):
        if not HAS_AUDIO or self.running:
            return
        self.last_error = None
        self.running = True
        self._thread = threading.Thread(target=self._loop, daemon=True)
        self._thread.start()

    def stop(self):
        self.running = False
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=1.5)

    def _loop(self):
        while self.running:
            p = None
            stream = None
            try:
                p = pyaudio.PyAudio()
                wasapi = p.get_host_api_info_by_type(pyaudio.paWASAPI)
                default_out = p.get_device_info_by_index(wasapi["defaultOutputDevice"])
                target = None
                if default_out.get("isLoopbackDevice", False):
                    target = default_out
                else:
                    for dev in p.get_loopback_device_info_generator():
                        if default_out["name"] in dev["name"]:
                            target = dev
                            break
                if target is None:
                    self.last_error = "No WASAPI loopback device found."
                    time.sleep(2.0)
                    continue

                self.device_name = target["name"]
                channels = max(1, int(target["maxInputChannels"]))
                rate = int(target["defaultSampleRate"])
                chunk = 1024

                stream = p.open(
                    format=pyaudio.paInt16,
                    channels=channels,
                    rate=rate,
                    input=True,
                    input_device_index=target["index"],
                    frames_per_buffer=chunk,
                )

                window = np.hanning(chunk).astype(np.float32)
                freqs = np.fft.rfftfreq(chunk, d=1.0 / rate)
                bass_m = (freqs >= 25) & (freqs < 250)
                mid_m = (freqs >= 250) & (freqs < 2200)
                high_m = (freqs >= 2200) & (freqs < 12000)

                smooth_tone = 0.5
                err_streak = 0
                while self.running:
                    try:
                        raw = stream.read(chunk, exception_on_overflow=False)
                        err_streak = 0
                    except Exception as e:
                        err_streak += 1
                        self.bass *= 0.75
                        self.mids *= 0.75
                        self.highs *= 0.75
                        self.energy *= 0.75
                        self.beat = False
                        self.beat_strength *= 0.75
                        if err_streak > 40:
                            self.last_error = str(e)
                            break  # Break inner loop -> reconnect to new default output device
                        time.sleep(0.025)
                        continue

                    if not self._gate_open:
                        self.decay_muted_step()
                        continue

                    samples = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
                    if channels > 1:
                        samples = samples.reshape(-1, channels).mean(axis=1)
                    if len(samples) != chunk:
                        continue

                    spec = np.abs(np.fft.rfft(samples * window)) / (chunk / 2.0)
                    b = float(np.clip(np.sqrt(np.mean(spec[bass_m] ** 2)) * 22.0, 0.0, 1.0)) if np.any(bass_m) else 0.0
                    m = float(np.clip(np.sqrt(np.mean(spec[mid_m] ** 2)) * 28.0, 0.0, 1.0)) if np.any(mid_m) else 0.0
                    h = float(np.clip(np.sqrt(np.mean(spec[high_m] ** 2)) * 42.0, 0.0, 1.0)) if np.any(high_m) else 0.0

                    self.bass = self.bass * 0.45 + b * 0.55
                    self.mids = self.mids * 0.50 + m * 0.50
                    self.highs = self.highs * 0.50 + h * 0.50
                    self.energy = float(np.clip(self.bass * 0.5 + self.mids * 0.3 + self.highs * 0.2, 0.0, 1.0))

                    # Spectral centroid -> tone warmth (hold during silence)
                    total_mag = float(np.sum(spec))
                    if total_mag > 1e-4:
                        centroid = float(np.sum(freqs * spec) / total_mag)
                        norm_tone = float(np.clip((centroid - 250.0) / 3200.0, 0.0, 1.0))
                        smooth_tone = smooth_tone * 0.92 + norm_tone * 0.08
                        self.tone = smooth_tone

                    avg_b = float(np.mean(self._history)) + 0.03
                    self._history[self._hidx] = b
                    self._hidx = (self._hidx + 1) % len(self._history)

                    now = time.monotonic()
                    if b > avg_b * 1.38 and b > 0.18 and (now - self._last_beat_ts) > 0.18:
                        self.beat = True
                        self.beat_strength = min(1.0, b)
                        self._last_beat_ts = now
                    elif (now - self._last_beat_ts) > 0.09:
                        self.beat = False
                        self.beat_strength *= 0.85

            except Exception as e:
                self.last_error = str(e)
            finally:
                if stream is not None:
                    try:
                        stream.stop_stream()
                        stream.close()
                    except Exception:
                        pass
                if p is not None:
                    try:
                        p.terminate()
                    except Exception:
                        pass
            if self.running:
                time.sleep(1.5)
        self.running = False

    def snapshot(self) -> dict:
        return {
            "running": self.running,
            "bass": round(self.bass, 3),
            "mids": round(self.mids, 3),
            "highs": round(self.highs, 3),
            "energy": round(self.energy, 3),
            "tone": round(self.tone, 3),
            "beat": self.beat,
            "beat_strength": round(self.beat_strength, 3),
        }
