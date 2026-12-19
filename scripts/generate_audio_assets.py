#!/usr/bin/env python3
"""
Studio-Grade Local Audio Asset Pipeline for Cartoon Wars: Ancient Realms.
Generates layered, physically modeled SFX and seamlessly looping Aztec/Ancient African
heroic game music using NumPy + SciPy DSP, masters loudness (-14 LUFS music / -6 dBFS SFX),
and exports compact MP3s via lameenc into public/audio/sfx/ and public/audio/music/.
"""

import math
from pathlib import Path
import numpy as np
from scipy import signal
import lameenc

SR = 44100
ROOT = Path(__file__).resolve().parent.parent
SFX_DIR = ROOT / "public" / "audio" / "sfx"
MUSIC_DIR = ROOT / "public" / "audio" / "music"
SFX_DIR.mkdir(parents=True, exist_ok=True)
MUSIC_DIR.mkdir(parents=True, exist_ok=True)

RNG = np.random.default_rng(2026)


# =============================================================================
# DSP & MASTERING PRIMITIVES
# =============================================================================

def butter_filter(x: np.ndarray, cutoff, btype="low", order=3):
    nyq = SR * 0.5
    if isinstance(cutoff, (tuple, list)):
        wn = [max(0.001, min(0.99, c / nyq)) for c in cutoff]
    else:
        wn = max(0.001, min(0.99, cutoff / nyq))
    sos = signal.butter(order, wn, btype=btype, output="sos")
    return signal.sosfilt(sos, x)


def simple_reverb(x: np.ndarray, decay=0.35, wet=0.22, taps_ms=(29, 43, 61, 89, 127)):
    out = x.copy()
    wet_sig = np.zeros_like(x)
    for i, ms in enumerate(taps_ms):
        d = int(SR * ms / 1000.0)
        if d < len(x):
            g = (decay ** (i + 1)) * 0.55
            wet_sig[d:] += x[:-d] * g
    wet_sig = butter_filter(wet_sig, 4200, "low", 2)
    return out * (1.0 - wet * 0.35) + wet_sig * wet


def soft_limit(x: np.ndarray, drive=1.15):
    return np.tanh(x * drive) / np.tanh(drive)


def normalize_peak_dbfs(x: np.ndarray, target_dbfs=-6.0):
    peak = float(np.max(np.abs(x)) + 1e-9)
    target = 10.0 ** (target_dbfs / 20.0)
    return x * (target / peak)


def normalize_lufs_approx(x: np.ndarray, target_lufs=-14.0, ceiling_dbfs=-1.5):
    """K-weighted approximate integrated loudness normalization + true-peak ceiling."""
    # Gentle high-shelf + high-pass approximation of ITU-R BS.1770 K-weighting
    mono = x.mean(axis=1) if x.ndim == 2 else x
    kw = butter_filter(mono, 100, "high", 2)
    rms = float(np.sqrt(np.mean(kw ** 2) + 1e-12))
    cur_lufs = 20.0 * math.log10(rms + 1e-12) - 0.691
    gain_db = target_lufs - cur_lufs
    y = x * (10.0 ** (gain_db / 20.0))
    # Prevent any clipping above ceiling
    peak = float(np.max(np.abs(y)) + 1e-9)
    ceil = 10.0 ** (ceiling_dbfs / 20.0)
    if peak > ceil:
        y = soft_limit(y * (ceil / peak) * 1.05, drive=1.1) * (ceil / 1.02)
    return np.clip(y, -0.99, 0.99)


def fade_edges(x: np.ndarray, fade_in_ms=4.0, fade_out_ms=12.0):
    n = len(x)
    fi = min(n // 4, int(SR * fade_in_ms / 1000.0))
    fo = min(n // 3, int(SR * fade_out_ms / 1000.0))
    y = x.copy()
    if fi > 1:
        ramp = np.linspace(0.0, 1.0, fi)
        y[:fi] *= ramp[:, None] if y.ndim == 2 else ramp
    if fo > 1:
        ramp = np.linspace(1.0, 0.0, fo)
        y[-fo:] *= ramp[:, None] if y.ndim == 2 else ramp
    return y


def export_mp3(path: Path, samples: np.ndarray, bitrate_kbps=96):
    channels = 2 if samples.ndim == 2 else 1
    pcm = np.clip(samples, -1.0, 1.0)
    int16 = (pcm * 32767.0).astype(np.int16)
    enc = lameenc.Encoder()
    enc.set_bit_rate(bitrate_kbps)
    enc.set_in_sample_rate(SR)
    enc.set_channels(channels)
    enc.set_quality(3)
    mp3_data = enc.encode(int16.tobytes()) + enc.flush()
    path.write_bytes(mp3_data)
    dur = len(samples) / float(SR)
    peak_db = 20.0 * math.log10(float(np.max(np.abs(samples)) + 1e-9))
    kb = len(mp3_data) / 1024.0
    print(f"  [MP3] {path.relative_to(ROOT)} | {dur:.2f}s | {kb:.1f} KB | peak {peak_db:.1f} dBFS")
    return len(mp3_data)


def make_env(n: int, attack_s: float, decay_s: float):
    t = np.arange(n, dtype=np.float64) / SR
    att = np.clip(t / max(1e-4, attack_s), 0.0, 1.0)
    dec = np.exp(-np.maximum(0.0, t - attack_s) / max(1e-4, decay_s))
    return att * dec


def place_mix(buf: np.ndarray, sig: np.ndarray, start_idx: int, gain=1.0, pan=0.0):
    """Mix mono sig into stereo or mono buf with circular wrap if wrap-ready, or clamp."""
    if start_idx >= len(buf) or start_idx < 0:
        return
    end_idx = min(len(buf), start_idx + len(sig))
    chunk = sig[: end_idx - start_idx] * gain
    if buf.ndim == 2:
        l_gain = math.cos((pan + 1.0) * math.pi * 0.25)
        r_gain = math.sin((pan + 1.0) * math.pi * 0.25)
        buf[start_idx:end_idx, 0] += chunk * l_gain
        buf[start_idx:end_idx, 1] += chunk * r_gain
    else:
        buf[start_idx:end_idx] += chunk


def place_mix_loop(buf: np.ndarray, sig: np.ndarray, start_idx: int, gain=1.0, pan=0.0):
    """Circular wrap-around mix so reverb & drum tails cross loop boundary with ZERO click/pop!"""
    n = len(buf)
    l_gain = math.cos((pan + 1.0) * math.pi * 0.25)
    r_gain = math.sin((pan + 1.0) * math.pi * 0.25)
    idx = start_idx % n
    remain = len(sig)
    pos = 0
    while remain > 0:
        take = min(remain, n - idx)
        chunk = sig[pos : pos + take] * gain
        buf[idx : idx + take, 0] += chunk * l_gain
        buf[idx : idx + take, 1] += chunk * r_gain
        idx = (idx + take) % n
        pos += take
        remain -= take


# =============================================================================
# INSTRUMENT SYNTHS (AZTEC & ANCIENT AFRICAN PALETTE)
# =============================================================================

def synth_djembe(pitch_hz=135.0, dur=0.28, slap=False):
    n = int(SR * dur)
    t = np.arange(n) / SR
    # Pitch bend downward like real stretched drum head
    f_t = pitch_hz * (1.0 + (1.35 if slap else 0.75) * np.exp(-t / 0.022))
    phase = 2.0 * np.pi * np.cumsum(f_t) / SR
    body = np.sin(phase) * np.exp(-t / (0.065 if slap else 0.12))
    body += 0.35 * np.sin(phase * 1.58) * np.exp(-t / 0.045)
    # Palm/skin transient
    noise = RNG.standard_normal(n)
    skin = butter_filter(noise, (900, 4600) if slap else (400, 2200), "band", 2)
    skin *= np.exp(-t / (0.018 if slap else 0.012)) * (0.95 if slap else 0.38)
    return soft_limit(body + skin, 1.3)


def synth_dunun_bass(pitch_hz=58.0, dur=0.48):
    """Deep resonant West African Dunun (dundun) double-headed bass drum + subtle iron bell."""
    n = int(SR * dur)
    t = np.arange(n) / SR
    f_t = pitch_hz * (1.0 + 0.65 * np.exp(-t / 0.028))
    phase = 2.0 * np.pi * np.cumsum(f_t) / SR
    body = np.sin(phase) * np.exp(-t / 0.25) + 0.32 * np.sin(phase * 1.92) * np.exp(-t / 0.09)
    stick = butter_filter(RNG.standard_normal(n), (350, 1800), "band", 2) * np.exp(-t / 0.012) * 0.45
    return soft_limit(body + stick, 1.35)


def synth_talking_drum(start_hz=155.0, end_hz=245.0, dur=0.26):
    """Pitch-bent West African Talking Drum (Dundun/Tama) expressive fill."""
    n = int(SR * dur)
    t = np.arange(n) / SR
    bend = start_hz + (end_hz - start_hz) * (1.0 - np.exp(-t / 0.075))
    phase = 2.0 * np.pi * np.cumsum(bend) / SR
    tone = (np.sin(phase) + 0.38 * np.sin(2.0 * phase) + 0.14 * np.sin(3.0 * phase)) * np.exp(-t / 0.14)
    hit = butter_filter(RNG.standard_normal(n), (600, 2600), "band", 2) * np.exp(-t / 0.01) * 0.35
    return soft_limit(tone + hit, 1.25)


def synth_teponaztli(freq_hz=310.0, dur=0.22):
    """Hollow wooden Aztec Teponaztli two-tone carved slit-drum."""
    n = int(SR * dur)
    t = np.arange(n) / SR
    wood = (
        1.0 * np.sin(2 * np.pi * freq_hz * t) * np.exp(-t / 0.085)
        + 0.42 * np.sin(2 * np.pi * freq_hz * 2.42 * t) * np.exp(-t / 0.028)
        + 0.18 * np.sin(2 * np.pi * freq_hz * 4.1 * t) * np.exp(-t / 0.014)
    )
    mallet = butter_filter(RNG.standard_normal(n), (700, 2900), "band", 2) * np.exp(-t / 0.006) * 0.32
    return soft_limit((wood + mallet) * np.clip(t / 0.002, 0, 1), 1.2)


def synth_conch_shell(freq_hz=110.0, dur=1.25):
    """Deep ceremonial Aztec Conch Shell (Atecocolli) swell on phrase transitions."""
    n = int(SR * dur)
    t = np.arange(n) / SR
    vib = 1.0 + 0.014 * np.sin(2 * np.pi * 4.6 * t) * np.clip(t / 0.25, 0, 1)
    glide = 1.0 - 0.12 * np.exp(-t / 0.14)
    ph = 2 * np.pi * np.cumsum(freq_hz * glide * vib) / SR
    sig = (
        1.0 * np.sin(ph)
        + 0.68 * np.sin(2 * ph)
        + 0.42 * np.sin(3 * ph)
        + 0.22 * np.sin(4 * ph)
        + 0.12 * np.sin(5 * ph)
    )
    sig = butter_filter(sig, 1450, "low", 2)
    breath = butter_filter(RNG.standard_normal(n), (260, 1400), "band", 2) * 0.22
    env = np.clip(t / 0.22, 0, 1) * np.clip((dur - t) / 0.28, 0, 1)
    return soft_limit((sig + breath) * env, 1.25)


def synth_huehuetl_bass(pitch_hz=68.0, dur=0.45):
    """Deep Aztec standing war drum."""
    n = int(SR * dur)
    t = np.arange(n) / SR
    f_t = pitch_hz * (1.0 + 0.9 * np.exp(-t / 0.03))
    phase = 2.0 * np.pi * np.cumsum(f_t) / SR
    sub = np.sin(phase) * np.exp(-t / 0.22)
    overtone = 0.28 * np.sin(phase * 1.98) * np.exp(-t / 0.08)
    thump = butter_filter(RNG.standard_normal(n), 320, "low", 2) * np.exp(-t / 0.018) * 0.7
    return soft_limit(sub + overtone + thump, 1.4)


def synth_shaker(dur=0.07):
    n = int(SR * dur)
    t = np.arange(n) / SR
    noise = butter_filter(RNG.standard_normal(n), (5200, 12500), "band", 2)
    env = make_env(n, 0.008, 0.02)
    return noise * env * 0.55


def synth_balafon(freq: float, dur=0.42):
    """Warm West African wooden balafon / marimba bar with gourd resonator."""
    n = int(SR * dur)
    t = np.arange(n) / SR
    # Fundamental + 4th harmonic (classic rosewood bar overtone) + subtle woody mallet tap
    sig = (
        1.0 * np.sin(2 * np.pi * freq * t) * np.exp(-t / 0.18)
        + 0.28 * np.sin(2 * np.pi * freq * 3.96 * t) * np.exp(-t / 0.032)
        + 0.14 * np.sin(2 * np.pi * freq * 2.0 * t) * np.exp(-t / 0.09)
    )
    mallet = butter_filter(RNG.standard_normal(n), (800, 3200), "band", 2) * np.exp(-t / 0.005) * 0.28
    env = np.clip(t / 0.003, 0.0, 1.0)
    return (sig + mallet) * env


def synth_clay_flute(freq: float, dur=0.55):
    """Breathy Aztec clay ocarina/flute with gentle vibrato."""
    n = int(SR * dur)
    t = np.arange(n) / SR
    vib = 1.0 + 0.012 * np.sin(2 * np.pi * 5.2 * t) * np.clip(t / 0.15, 0, 1)
    phase = 2 * np.pi * np.cumsum(freq * vib) / SR
    tone = 0.85 * np.sin(phase) + 0.22 * np.sin(2 * phase) + 0.07 * np.sin(3 * phase)
    breath = butter_filter(RNG.standard_normal(n), (freq * 1.4, min(9000, freq * 4.5)), "band", 2) * 0.14
    env = np.clip(t / 0.045, 0, 1) * np.clip((dur - t) / 0.09, 0, 1)
    return (tone + breath) * env


def synth_heroic_brass(freq: float, dur=0.5, bright=1.0):
    """Warm layered brass/horn stab using sawtooth-like additive harmonics + lowpass swell."""
    n = int(SR * dur)
    t = np.arange(n) / SR
    vib = 1.0 + 0.006 * np.sin(2 * np.pi * 5.5 * t)
    phase = 2 * np.pi * np.cumsum(freq * vib) / SR
    sig = np.zeros(n)
    for k in range(1, 9):
        amp = (1.0 / (k ** 1.05)) * (1.0 if k <= 4 else bright * 0.75)
        sig += amp * np.sin(phase * k)
    sig = butter_filter(sig, min(6500, freq * (4.5 + 3.0 * bright)), "low", 2)
    env = np.clip(t / 0.025, 0, 1) * np.clip((dur - t) / 0.08, 0, 1)
    return soft_limit(sig * env, 1.25)


def synth_bass_pulse(freq: float, dur=0.28):
    n = int(SR * dur)
    t = np.arange(n) / SR
    phase = 2 * np.pi * freq * t
    sig = 0.9 * np.sin(phase) + 0.4 * np.sin(2 * phase) + 0.18 * np.sin(3 * phase)
    sig = butter_filter(sig, 420, "low", 2)
    env = make_env(n, 0.008, dur * 0.65)
    return soft_limit(sig * env, 1.3)


def midi_to_hz(m: int) -> float:
    return 440.0 * (2.0 ** ((m - 69) / 12.0))


# =============================================================================
# 1. GENERATE ALL 23 COMBAT & UI SOUND EFFECTS
# =============================================================================

def generate_all_sfx():
    total_bytes = 0
    print("Generating 23 Combat & UI SFX...")

    # 1. bow_release.mp3 — tight string twang + air whoosh
    n = int(SR * 0.26)
    t = np.arange(n) / SR
    f = 290 * np.exp(-t / 0.09) + 125
    twang = (np.sin(2 * np.pi * np.cumsum(f) / SR) + 0.45 * np.sin(4 * np.pi * np.cumsum(f) / SR)) * np.exp(-t / 0.055)
    whoosh = butter_filter(RNG.standard_normal(n), (1200, 5200), "band", 2) * make_env(n, 0.012, 0.06) * 0.55
    s = fade_edges(normalize_peak_dbfs(soft_limit(twang * 0.8 + whoosh), -6.0))
    total_bytes += export_mp3(SFX_DIR / "bow_release.mp3", s, 96)

    # 2. arrow_hit.mp3 — crisp wood thwack + body impact
    n = int(SR * 0.16)
    t = np.arange(n) / SR
    thud = np.sin(2 * np.pi * np.cumsum(220 * np.exp(-t / 0.025) + 75) / SR) * np.exp(-t / 0.032)
    snap = butter_filter(RNG.standard_normal(n), (1500, 6200), "band", 2) * np.exp(-t / 0.012) * 0.75
    s = fade_edges(normalize_peak_dbfs(soft_limit(thud + snap), -6.0))
    total_bytes += export_mp3(SFX_DIR / "arrow_hit.mp3", s, 96)

    # 3. bow_fire.mp3 — twang + flame burst & crackle
    n = int(SR * 0.36)
    t = np.arange(n) / SR
    tw = np.sin(2 * np.pi * np.cumsum(260 * np.exp(-t / 0.08) + 110) / SR) * np.exp(-t / 0.05) * 0.6
    flame = butter_filter(RNG.standard_normal(n), (350, 2600), "band", 2) * make_env(n, 0.015, 0.11)
    crackle = (RNG.random(n) > 0.985).astype(float) * RNG.uniform(-1, 1, n)
    crackle = butter_filter(crackle, (2200, 7500), "band", 2) * np.exp(-t / 0.14) * 1.4
    s = fade_edges(normalize_peak_dbfs(simple_reverb(soft_limit(tw + flame + crackle), 0.25, 0.16), -6.0))
    total_bytes += export_mp3(SFX_DIR / "bow_fire.mp3", s, 96)

    # 4. bow_frost.mp3 — crystalline ice shimmer + shatter
    n = int(SR * 0.34)
    t = np.arange(n) / SR
    ice = sum(np.sin(2 * np.pi * f * t) * np.exp(-t / (0.14 / (i + 1))) * (0.45 / (i + 1)) for i, f in enumerate([1760, 2637, 3520, 4978, 6271]))
    shatter = butter_filter(RNG.standard_normal(n), (3500, 11000), "band", 2) * make_env(n, 0.006, 0.065) * 0.65
    s = fade_edges(normalize_peak_dbfs(simple_reverb(ice + shatter, 0.32, 0.22), -6.0))
    total_bytes += export_mp3(SFX_DIR / "bow_frost.mp3", s, 96)

    # 5. bow_missile.mp3 — deep obsidian-solar explosion
    n = int(SR * 0.62)
    t = np.arange(n) / SR
    sub = np.sin(2 * np.pi * np.cumsum(155 * np.exp(-t / 0.07) + 34) / SR) * np.exp(-t / 0.24)
    boom = butter_filter(RNG.standard_normal(n), (80, 1400), "band", 2) * make_env(n, 0.008, 0.22) * 1.15
    crack = butter_filter(RNG.standard_normal(n), (2200, 6800), "band", 2) * np.exp(-t / 0.03) * 0.65
    s = fade_edges(normalize_peak_dbfs(simple_reverb(soft_limit(sub * 1.1 + boom + crack, 1.5), 0.35, 0.22), -6.0))
    total_bytes += export_mp3(SFX_DIR / "bow_missile.mp3", s, 96)

    # 6. sword_clash.mp3 — metallic blade clash with natural steel partials
    n = int(SR * 0.24)
    t = np.arange(n) / SR
    partials = [1480, 2310, 3490, 4820, 6150]
    ring = sum(np.sin(2 * np.pi * f * t) * np.exp(-t / (0.075 - i * 0.01)) * (0.45 / (i + 1)) for i, f in enumerate(partials))
    hit = butter_filter(RNG.standard_normal(n), (2000, 9500), "band", 2) * np.exp(-t / 0.012) * 0.85
    s = fade_edges(normalize_peak_dbfs(simple_reverb(soft_limit(ring + hit), 0.22, 0.16), -6.0))
    total_bytes += export_mp3(SFX_DIR / "sword_clash.mp3", s, 96)

    # 7. spear_thrust.mp3 — fast whoosh + sharp jab
    n = int(SR * 0.2)
    t = np.arange(n) / SR
    whoosh = butter_filter(RNG.standard_normal(n), (900, 4400), "band", 2) * make_env(n, 0.025, 0.05) * 0.9
    poke = np.sin(2 * np.pi * np.cumsum(380 * np.exp(-t / 0.025) + 120) / SR) * np.exp(-t / 0.028) * 0.55
    s = fade_edges(normalize_peak_dbfs(soft_limit(whoosh + poke), -6.0))
    total_bytes += export_mp3(SFX_DIR / "spear_thrust.mp3", s, 96)

    # 8. heavy_slam.mp3 — Golem / War-Rhino / Juggernaut earth slam
    n = int(SR * 0.48)
    t = np.arange(n) / SR
    sub = np.sin(2 * np.pi * np.cumsum(115 * np.exp(-t / 0.055) + 32) / SR) * np.exp(-t / 0.19)
    crunch = butter_filter(RNG.standard_normal(n), (100, 1200), "band", 2) * make_env(n, 0.005, 0.13) * 0.95
    s = fade_edges(normalize_peak_dbfs(simple_reverb(soft_limit(sub * 1.2 + crunch, 1.5), 0.35, 0.22), -6.0))
    total_bytes += export_mp3(SFX_DIR / "heavy_slam.mp3", s, 96)

    # 9. poison_dart.mp3 — hollow blowgun puff + venom hiss
    n = int(SR * 0.24)
    t = np.arange(n) / SR
    puff = butter_filter(RNG.standard_normal(n), (1100, 2600), "band", 3) * make_env(n, 0.006, 0.032) * 1.1
    hiss = butter_filter(RNG.standard_normal(n), (4200, 9800), "band", 2) * make_env(n, 0.03, 0.075) * 0.55
    s = fade_edges(normalize_peak_dbfs(soft_limit(puff + hiss), -6.0))
    total_bytes += export_mp3(SFX_DIR / "poison_dart.mp3", s, 96)

    # 10. lightning_zap.mp3 — electric crackle + thunder snap
    n = int(SR * 0.38)
    t = np.arange(n) / SR
    zap = np.sin(2 * np.pi * np.cumsum(1600 * np.exp(-t / 0.04) + 180 + 400 * np.sin(2 * np.pi * 65 * t)) / SR) * np.exp(-t / 0.08) * 0.5
    arc = butter_filter(RNG.standard_normal(n), (1800, 8800), "band", 2) * (0.4 + 0.6 * np.abs(np.sin(2 * np.pi * 42 * t))) * np.exp(-t / 0.11)
    rumble = butter_filter(RNG.standard_normal(n), 380, "low", 2) * make_env(n, 0.02, 0.14) * 0.75
    s = fade_edges(normalize_peak_dbfs(simple_reverb(soft_limit(zap + arc + rumble, 1.3), 0.3, 0.2), -6.0))
    total_bytes += export_mp3(SFX_DIR / "lightning_zap.mp3", s, 96)

    # 11. dragon_breath.mp3 — sweeping Quetzal Sun-Dragon solar flame roar
    n = int(SR * 0.65)
    t = np.arange(n) / SR
    roar = butter_filter(RNG.standard_normal(n), (220, 2400), "band", 2) * make_env(n, 0.05, 0.24)
    growl = np.sin(2 * np.pi * np.cumsum(120 * np.exp(-t / 0.25) + 58) / SR) * make_env(n, 0.04, 0.26) * 0.6
    sizzle = butter_filter(RNG.standard_normal(n), (2800, 7500), "band", 2) * make_env(n, 0.08, 0.2) * 0.45
    s = fade_edges(normalize_peak_dbfs(simple_reverb(soft_limit(roar + growl + sizzle, 1.4), 0.35, 0.22), -6.0))
    total_bytes += export_mp3(SFX_DIR / "dragon_breath.mp3", s, 96)

    # 12. unit_death.mp3 — classic punchy Cartoon Wars KO thud + pop
    n = int(SR * 0.24)
    t = np.arange(n) / SR
    ko = np.sin(2 * np.pi * np.cumsum(310 * np.exp(-t / 0.055) + 55) / SR) * np.exp(-t / 0.068)
    pop = butter_filter(RNG.standard_normal(n), (500, 2600), "band", 2) * np.exp(-t / 0.015) * 0.5
    s = fade_edges(normalize_peak_dbfs(soft_limit(ko + pop), -6.0))
    total_bytes += export_mp3(SFX_DIR / "unit_death.mp3", s, 96)

    # 13. unit_spawn_drum.mp3 — crisp Aztec/African war-drum tap
    d1 = synth_djembe(150.0, 0.22, slap=False)
    d2 = synth_djembe(225.0, 0.16, slap=True)
    buf = np.zeros(int(SR * 0.26))
    place_mix(buf, d1, 0, 0.9)
    place_mix(buf, d2, int(SR * 0.055), 0.65)
    s = fade_edges(normalize_peak_dbfs(simple_reverb(buf, 0.24, 0.14), -6.0))
    total_bytes += export_mp3(SFX_DIR / "unit_spawn_drum.mp3", s, 96)

    # 14. mana_upgrade.mp3 — ascending mystical chime
    buf = np.zeros(int(SR * 0.65))
    for i, m in enumerate([62, 69, 74, 81]):  # D4 A4 D5 A5
        note = synth_balafon(midi_to_hz(m), 0.36) + 0.35 * synth_clay_flute(midi_to_hz(m + 12), 0.36)
        place_mix(buf, note, int(SR * i * 0.065), 0.7)
    s = fade_edges(normalize_peak_dbfs(simple_reverb(buf, 0.42, 0.32), -6.0))
    total_bytes += export_mp3(SFX_DIR / "mana_upgrade.mp3", s, 96)

    # 15. gold_coin.mp3 — bright metallic clink
    buf = np.zeros(int(SR * 0.32))
    for i, freq in enumerate([2349.0, 3136.0]):  # D7 -> G7
        n_c = int(SR * 0.22)
        tc = np.arange(n_c) / SR
        clink = (np.sin(2 * np.pi * freq * tc) + 0.4 * np.sin(2 * np.pi * freq * 2.02 * tc)) * np.exp(-tc / 0.065)
        place_mix(buf, clink, int(SR * i * 0.055), 0.85)
    s = fade_edges(normalize_peak_dbfs(simple_reverb(buf, 0.28, 0.18), -6.0))
    total_bytes += export_mp3(SFX_DIR / "gold_coin.mp3", s, 96)

    # 16. upgrade_buy.mp3 — forge anvil ring + warm chord
    buf = np.zeros(int(SR * 0.58))
    n_a = int(SR * 0.36)
    ta = np.arange(n_a) / SR
    anvil = sum(np.sin(2 * np.pi * f * ta) * np.exp(-ta / (0.14 - i * 0.02)) * (0.45 / (i + 1)) for i, f in enumerate([1175, 2380, 3690, 5210]))
    place_mix(buf, anvil, 0, 0.85)
    for i, m in enumerate([62, 66, 69, 74]):
        place_mix(buf, synth_balafon(midi_to_hz(m), 0.32), int(SR * (0.04 + i * 0.035)), 0.55)
    s = fade_edges(normalize_peak_dbfs(simple_reverb(buf, 0.36, 0.25), -6.0))
    total_bytes += export_mp3(SFX_DIR / "upgrade_buy.mp3", s, 96)

    # 17. ui_tap.mp3 — crisp carved-wood teponaztli tap
    s = synth_balafon(680.0, 0.085)
    s = fade_edges(normalize_peak_dbfs(s, -8.0), 1.5, 10.0)
    total_bytes += export_mp3(SFX_DIR / "ui_tap.mp3", s, 96)

    # 18. castle_hit.mp3 — heavy stone siege thud
    n = int(SR * 0.42)
    t = np.arange(n) / SR
    stone = np.sin(2 * np.pi * np.cumsum(92 * np.exp(-t / 0.06) + 34) / SR) * np.exp(-t / 0.16)
    debris = butter_filter(RNG.standard_normal(n), (160, 1800), "band", 2) * make_env(n, 0.008, 0.14) * 0.85
    s = fade_edges(normalize_peak_dbfs(simple_reverb(soft_limit(stone * 1.15 + debris, 1.4), 0.32, 0.22), -6.0))
    total_bytes += export_mp3(SFX_DIR / "castle_hit.mp3", s, 96)

    # 19. castle_collapse.mp3 — epic fortress destruction boom
    n = int(SR * 1.25)
    t = np.arange(n) / SR
    sub = np.sin(2 * np.pi * np.cumsum(135 * np.exp(-t / 0.16) + 26) / SR) * np.exp(-t / 0.48)
    rumble = butter_filter(RNG.standard_normal(n), (50, 950), "band", 2) * make_env(n, 0.015, 0.45) * 1.25
    crumble = butter_filter(RNG.standard_normal(n), (600, 3800), "band", 2) * make_env(n, 0.12, 0.35) * 0.65
    s = fade_edges(normalize_peak_dbfs(simple_reverb(soft_limit(sub * 1.2 + rumble + crumble, 1.55), 0.42, 0.28), -5.0))
    total_bytes += export_mp3(SFX_DIR / "castle_collapse.mp3", s, 96)

    # 20. skill_meteor.mp3 — whistling descent into earth-shattering meteor impact
    n = int(SR * 0.95)
    t = np.arange(n) / SR
    whistle_n = int(SR * 0.32)
    tw = np.arange(whistle_n) / SR
    whistle = butter_filter(RNG.standard_normal(whistle_n), (900, 3200), "band", 3) * np.linspace(0.2, 1.0, whistle_n) * 0.55
    whistle += np.sin(2 * np.pi * np.cumsum(1400 * np.exp(-tw / 0.24) + 320) / SR) * np.linspace(0.1, 0.6, whistle_n) * 0.35
    buf = np.zeros(n)
    place_mix(buf, whistle, 0, 0.8)
    imp_n = int(SR * 0.66)
    ti = np.arange(imp_n) / SR
    imp = (
        np.sin(2 * np.pi * np.cumsum(145 * np.exp(-ti / 0.08) + 30) / SR) * np.exp(-ti / 0.28)
        + butter_filter(RNG.standard_normal(imp_n), (70, 1600), "band", 2) * make_env(imp_n, 0.01, 0.25) * 1.15
    )
    place_mix(buf, imp, int(SR * 0.26), 1.0)
    s = fade_edges(normalize_peak_dbfs(simple_reverb(soft_limit(buf, 1.45), 0.38, 0.24), -6.0))
    total_bytes += export_mp3(SFX_DIR / "skill_meteor.mp3", s, 96)

    # 21. hero_summon.mp3 — heroic horn swell + double war drum
    buf = np.zeros(int(SR * 0.95))
    place_mix(buf, synth_huehuetl_bass(73.4, 0.35), 0, 0.9)
    place_mix(buf, synth_huehuetl_bass(73.4, 0.4), int(SR * 0.14), 1.0)
    place_mix(buf, synth_heroic_brass(midi_to_hz(50), 0.72, 1.0), int(SR * 0.06), 0.65)
    place_mix(buf, synth_heroic_brass(midi_to_hz(57), 0.72, 1.1), int(SR * 0.14), 0.65)
    place_mix(buf, synth_heroic_brass(midi_to_hz(62), 0.68, 1.2), int(SR * 0.22), 0.7)
    s = fade_edges(normalize_peak_dbfs(simple_reverb(buf, 0.42, 0.28), -6.0))
    total_bytes += export_mp3(SFX_DIR / "hero_summon.mp3", s, 96)

    # 22. boss_horn.mp3 — deep resonant Aztec conch-shell / war-horn blast
    n = int(SR * 1.45)
    t = np.arange(n) / SR
    f_curve = 98.0 * (1.0 - 0.18 * np.exp(-t / 0.14)) * (1.0 + 0.014 * np.sin(2 * np.pi * 4.5 * t))
    ph = 2 * np.pi * np.cumsum(f_curve) / SR
    horn = (
        1.0 * np.sin(ph)
        + 0.72 * np.sin(2 * ph)
        + 0.48 * np.sin(3 * ph)
        + 0.28 * np.sin(4 * ph)
        + 0.16 * np.sin(5 * ph)
    )
    horn = butter_filter(horn, 1350, "low", 2)
    breath = butter_filter(RNG.standard_normal(n), (250, 1200), "band", 2) * 0.25
    env = np.clip(t / 0.14, 0, 1) * np.clip((1.45 - t) / 0.32, 0, 1)
    drum = synth_huehuetl_bass(55.0, 0.55)
    buf = (horn + breath) * env
    place_mix(buf, drum, 0, 0.9)
    s = fade_edges(normalize_peak_dbfs(simple_reverb(soft_limit(buf, 1.35), 0.52, 0.35), -5.5))
    total_bytes += export_mp3(SFX_DIR / "boss_horn.mp3", s, 96)

    # 23. sudden_death.mp3 — urgent double war-drum roll + fierce brass sting
    buf = np.zeros(int(SR * 1.05))
    for i in range(6):
        place_mix(buf, synth_djembe(120 + i * 16, 0.18, slap=(i % 2 == 1)), int(SR * i * 0.075), 0.7 + i * 0.05)
    place_mix(buf, synth_huehuetl_bass(65.0, 0.5), int(SR * 0.45), 1.1)
    place_mix(buf, synth_heroic_brass(midi_to_hz(50), 0.52, 1.3), int(SR * 0.45), 0.7)
    place_mix(buf, synth_heroic_brass(midi_to_hz(56), 0.52, 1.3), int(SR * 0.45), 0.65)
    place_mix(buf, synth_heroic_brass(midi_to_hz(62), 0.52, 1.3), int(SR * 0.45), 0.7)
    s = fade_edges(normalize_peak_dbfs(simple_reverb(buf, 0.38, 0.25), -6.0))
    total_bytes += export_mp3(SFX_DIR / "sudden_death.mp3", s, 96)

    return total_bytes


# =============================================================================
# 2. GENERATE 3 SEAMLESS LOOPING BGM TRACKS + 2 VICTORY/DEFEAT STINGERS
# =============================================================================

def generate_all_music():
    total_bytes = 0
    print("Generating 5 Seamless Music & Triumph Stinger Tracks...")

    # -------------------------------------------------------------------------
    # 1. bgm_lobby_map.mp3 (106 BPM, 8 bars = 18.11s, Warm Balafon + 6/8 Djembe + Aztec Clay Flute)
    # -------------------------------------------------------------------------
    bpm = 106.0
    step_s = 60.0 / bpm / 4.0  # 16th grid with 3-against-4 polyrhythmic African accents!
    total_steps = 8 * 16
    n_samples = int(round(total_steps * step_s * SR))
    buf = np.zeros((n_samples, 2), dtype=np.float64)

    roots = [50, 50, 48, 48, 46, 46, 45, 45]  # D Dorian / Pentatonic ceremonial progression
    balafon_melody = [
        62, 0, 65, 69, 0, 74, 72, 69, 65, 0, 62, 65, 69, 0, 67, 0,
        62, 0, 65, 69, 72, 0, 74, 0, 77, 74, 72, 69, 65, 0, 67, 69,
        60, 0, 64, 67, 0, 72, 69, 67, 64, 0, 60, 64, 67, 0, 65, 0,
        60, 0, 67, 64, 69, 0, 72, 0, 74, 72, 69, 67, 64, 0, 62, 0,
        58, 0, 62, 65, 0, 70, 69, 65, 62, 0, 58, 62, 65, 0, 67, 0,
        65, 0, 69, 70, 74, 0, 70, 69, 65, 0, 62, 65, 69, 0, 65, 0,
        57, 0, 61, 64, 0, 69, 67, 64, 61, 0, 64, 67, 69, 0, 72, 0,
        69, 0, 67, 64, 62, 0, 64, 0, 65, 64, 62, 61, 62, 0, 0, 0,
    ]
    flute_calls = {
        4: (74, 0.78), 12: (77, 0.62), 18: (76, 0.58),
        36: (72, 0.8), 44: (74, 0.68), 52: (79, 0.55),
        68: (70, 0.82), 76: (74, 0.68), 86: (72, 0.52),
        100: (76, 0.72), 108: (79, 0.65), 114: (77, 0.85),
    }

    for st in range(total_steps):
        idx = int(round(st * step_s * SR))
        bar = st // 16
        beat_sub = st % 16
        root = roots[bar]

        # Dunun warm bass + interlocking West African Djembe polyrhythm
        if beat_sub in (0, 6, 10):
            place_mix_loop(buf, synth_dunun_bass(midi_to_hz(root - 12), 0.38), idx, 0.44, pan=-0.14)
        if beat_sub in (3, 7, 12, 14):
            place_mix_loop(buf, synth_djembe(180 if beat_sub in (7, 14) else 148, 0.2, slap=(beat_sub == 12)), idx, 0.34, pan=0.26)
        # Talking drum pitch-bent fills at end of every 2nd bar
        if bar % 2 == 1 and beat_sub == 13:
            place_mix_loop(buf, synth_talking_drum(150, 235, 0.24), idx, 0.36, pan=-0.28)
        if bar % 2 == 1 and beat_sub == 15:
            place_mix_loop(buf, synth_talking_drum(225, 165, 0.22), idx, 0.32, pan=0.22)
        # Hollow wooden Aztec Teponaztli slit-drum two-tone pulse
        if beat_sub in (2, 10):
            place_mix_loop(buf, synth_teponaztli(293.66 if beat_sub == 2 else 349.23, 0.2), idx, 0.26, pan=-0.34)
        # Ayacachtli rattle shaker
        if beat_sub % 2 == 0:
            place_mix_loop(buf, synth_shaker(0.055), idx, 0.17 if beat_sub % 4 == 0 else 0.11, pan=-0.38 if beat_sub % 4 == 0 else 0.38)

        # Warm Balafon melody + fifth resonance
        m = balafon_melody[st]
        if m > 0:
            place_mix_loop(buf, synth_balafon(midi_to_hz(m), 0.4), idx, 0.36, pan=-0.22 if st % 2 == 0 else 0.22)

        # Haunting breathy Aztec Clay Flute / Ocarina motifs
        if st in flute_calls:
            fm, fdur = flute_calls[st]
            place_mix_loop(buf, synth_clay_flute(midi_to_hz(fm), fdur), idx, 0.34, pan=0.16)

        # Subtle ceremonial Conch Shell swell on Bar 1 and Bar 5 phrase boundaries
        if st in (0, 64):
            place_mix_loop(buf, synth_conch_shell(midi_to_hz(root - 12) * 2.0, 1.35), idx, 0.22, pan=0.0)

    buf[:, 0] = simple_reverb(buf[:, 0], 0.32, 0.18)
    buf[:, 1] = simple_reverb(buf[:, 1], 0.34, 0.18)
    buf = normalize_lufs_approx(buf, -14.0)
    total_bytes += export_mp3(MUSIC_DIR / "bgm_lobby_map.mp3", buf, 112)

    # -------------------------------------------------------------------------
    # 2. bgm_battle_standard.mp3 (128 BPM, 8 bars = 15.00s, Interlocking Djembe + Huehuetl + Teponaztli + Aztec Flute/Brass)
    # -------------------------------------------------------------------------
    bpm = 128.0
    step_s = 60.0 / bpm / 4.0
    total_steps = 8 * 16
    n_samples = int(round(total_steps * step_s * SR))
    buf = np.zeros((n_samples, 2), dtype=np.float64)

    roots = [50, 50, 46, 48, 50, 50, 48, 45]
    brass_hits = {
        0: (62, 0.36), 6: (65, 0.28), 10: (69, 0.34),
        16: (62, 0.34), 22: (67, 0.28), 26: (65, 0.32),
        32: (58, 0.38), 38: (62, 0.28), 42: (65, 0.34),
        48: (60, 0.38), 54: (64, 0.28), 58: (67, 0.34),
        64: (62, 0.36), 70: (69, 0.28), 74: (74, 0.42),
        80: (72, 0.32), 84: (69, 0.28), 88: (65, 0.36),
        96: (60, 0.36), 102: (67, 0.3), 106: (72, 0.36),
        112: (69, 0.36), 118: (64, 0.28), 122: (61, 0.32),
    }

    for st in range(total_steps):
        idx = int(round(st * step_s * SR))
        bar = st // 16
        beat_sub = st % 16
        root = roots[bar]

        # Driving Dunun + Huehuetl war drum foundation
        if beat_sub in (0, 6, 8):
            place_mix_loop(buf, synth_dunun_bass(58.0 if beat_sub == 0 else 73.4, 0.34), idx, 0.58, pan=-0.12)
        if beat_sub in (3, 10, 14):
            place_mix_loop(buf, synth_huehuetl_bass(76.0, 0.28), idx, 0.46, pan=0.12)
        # Polyrhythmic interlocking Djembe slaps & tones
        if beat_sub in (2, 4, 7, 11, 12, 15):
            is_slap = beat_sub in (4, 12)
            place_mix_loop(buf, synth_djembe(170 if is_slap else 215, 0.16, slap=is_slap), idx, 0.42 if is_slap else 0.28, pan=0.28 if beat_sub % 2 == 0 else -0.26)
        # Talking drum pitch-bent transitional fills
        if beat_sub == 13 and bar % 2 == 1:
            place_mix_loop(buf, synth_talking_drum(165, 270, 0.22), idx, 0.38, pan=-0.3)
        # Aztec Teponaztli wooden slit-drum rhythmic counter-pattern (3+3+2 clave feel!)
        if beat_sub in (0, 3, 6, 9, 12):
            tp_hz = 293.66 if beat_sub in (0, 6, 12) else 392.0
            place_mix_loop(buf, synth_teponaztli(tp_hz, 0.17), idx, 0.28, pan=-0.35 if beat_sub < 8 else 0.35)
        # Ayacachtli shaker rattle
        if beat_sub % 2 == 0:
            place_mix_loop(buf, synth_shaker(0.05), idx, 0.22 if beat_sub % 4 == 2 else 0.14, pan=-0.36 if beat_sub % 4 == 0 else 0.36)

        # Driving Balafon ostinato
        if beat_sub in (0, 3, 6, 8, 11, 14):
            arp_off = [0, 3, 7, 12, 7, 3][[0, 3, 6, 8, 11, 14].index(beat_sub)]
            place_mix_loop(buf, synth_balafon(midi_to_hz(root + 12 + arp_off), 0.24), idx, 0.26, pan=-0.32 if beat_sub < 8 else 0.32)

        # Heroic Aztec Clay Flute + Ceremonial Brass Hooks
        if st in brass_hits:
            bm, bdur = brass_hits[st]
            place_mix_loop(buf, synth_heroic_brass(midi_to_hz(bm), bdur, 1.05), idx, 0.32, pan=0.14)
            place_mix_loop(buf, synth_clay_flute(midi_to_hz(bm + 12), bdur * 0.95), idx, 0.24, pan=-0.18)

        # Conch shell ceremonial accent on Bar 5 turnaround
        if st == 64:
            place_mix_loop(buf, synth_conch_shell(110.0, 1.15), idx, 0.32, pan=0.0)

    buf[:, 0] = simple_reverb(buf[:, 0], 0.26, 0.15)
    buf[:, 1] = simple_reverb(buf[:, 1], 0.28, 0.15)
    buf = normalize_lufs_approx(buf, -14.0)
    total_bytes += export_mp3(MUSIC_DIR / "bgm_battle_standard.mp3", buf, 112)

    # -------------------------------------------------------------------------
    # 3. bgm_battle_intense.mp3 (146 BPM, 8 bars = 13.15s, Double-Time African War Drums + Conch Shell Blasts!)
    # -------------------------------------------------------------------------
    bpm = 146.0
    step_s = 60.0 / bpm / 4.0
    total_steps = 8 * 16
    n_samples = int(round(total_steps * step_s * SR))
    buf = np.zeros((n_samples, 2), dtype=np.float64)

    roots = [50, 51, 50, 48, 50, 51, 53, 45]
    for st in range(total_steps):
        idx = int(round(st * step_s * SR))
        bar = st // 16
        beat_sub = st % 16
        root = roots[bar]

        # Relentless double-time Dunun + Huehuetl war drums
        if beat_sub % 2 == 0:
            heavy = beat_sub in (0, 6, 8, 12)
            place_mix_loop(buf, synth_dunun_bass(55.0 if heavy else 78.0, 0.24), idx, 0.66 if heavy else 0.36, pan=-0.12 if heavy else 0.14)
        # Rapid-fire Djembe + Talking Drum war rolls
        if beat_sub in (3, 4, 7, 10, 11, 12, 14, 15):
            place_mix_loop(buf, synth_djembe(225, 0.14, slap=(beat_sub in (4, 12, 15))), idx, 0.38, pan=-0.3 if beat_sub % 2 == 0 else 0.3)
        if beat_sub in (13, 15):
            place_mix_loop(buf, synth_talking_drum(155, 290, 0.18), idx, 0.35, pan=0.25 if beat_sub == 13 else -0.25)
        # Urgent Teponaztli double-time slit drum
        if beat_sub in (0, 2, 5, 8, 10, 13):
            place_mix_loop(buf, synth_teponaztli(311.13 if beat_sub % 4 == 0 else 415.3, 0.14), idx, 0.28, pan=-0.36 if beat_sub < 8 else 0.36)
        place_mix_loop(buf, synth_shaker(0.04), idx, 0.22 if beat_sub % 2 == 0 else 0.12, pan=0.38 if beat_sub % 2 == 0 else -0.38)

        # Driving sub bass
        if beat_sub % 2 == 0:
            place_mix_loop(buf, synth_bass_pulse(midi_to_hz(root - 12), 0.18), idx, 0.48, pan=0.0)

        # Dramatic Aztec Conch-Shell Blasts on phrase openings (Bar 1 & Bar 5)!
        if st in (0, 64):
            place_mix_loop(buf, synth_conch_shell(98.0 if st == 0 else 110.0, 1.3), idx, 0.44, pan=0.0)

        # Fierce Ceremonial Brass & High Aztec Flute cries
        if beat_sub in (0, 6, 12):
            m_lead = root + (12 if beat_sub == 0 else 15 if beat_sub == 6 else 19)
            place_mix_loop(buf, synth_heroic_brass(midi_to_hz(m_lead), 0.28, 1.35), idx, 0.35, pan=-0.2)
            place_mix_loop(buf, synth_clay_flute(midi_to_hz(m_lead + 12), 0.26), idx, 0.24, pan=0.24)

    buf[:, 0] = simple_reverb(buf[:, 0], 0.28, 0.16)
    buf[:, 1] = simple_reverb(buf[:, 1], 0.3, 0.16)
    buf = normalize_lufs_approx(buf, -14.0)
    total_bytes += export_mp3(MUSIC_DIR / "bgm_battle_intense.mp3", buf, 112)

    # -------------------------------------------------------------------------
    # 4. stinger_victory_triumph.mp3 (4.8s soaring heroic victory fanfare!)
    # -------------------------------------------------------------------------
    dur_v = 4.8
    buf = np.zeros((int(SR * dur_v), 2), dtype=np.float64)

    # Opening drum roll flourish
    for i in range(6):
        place_mix(buf, synth_djembe(135 + i * 18, 0.16, slap=(i % 2 == 1)), int(SR * i * 0.065), 0.55 + i * 0.05, pan=-0.2 + i * 0.08)

    # Classic gaming triumph chord progression: D -> Bb -> C -> D Major!
    # (start_s, dur_s, chord_midi_notes)
    chords = [
        (0.38, 0.52, [50, 62, 66, 69]),          # D Maj
        (0.92, 0.52, [46, 58, 62, 65, 70]),      # Bb Maj
        (1.46, 0.56, [48, 60, 64, 67, 72]),      # C Maj
        (2.05, 2.35, [50, 62, 66, 69, 74, 78]),  # Soaring D Major!
    ]
    for st_s, cdur, notes in chords:
        idx = int(SR * st_s)
        place_mix(buf, synth_huehuetl_bass(midi_to_hz(notes[0] - 12), 0.5), idx, 0.85, pan=0.0)
        for j, m in enumerate(notes):
            pan = -0.35 + (j / max(1, len(notes) - 1)) * 0.7
            place_mix(buf, synth_heroic_brass(midi_to_hz(m), cdur, 1.2), idx, 0.36, pan=pan)
            if m >= 62:
                place_mix(buf, synth_balafon(midi_to_hz(m + 12), 0.55), idx + int(SR * j * 0.025), 0.25, pan=-pan)

    # Victory sparkle chimes over the final chord
    for k, m in enumerate([74, 78, 81, 86]):
        place_mix(buf, synth_balafon(midi_to_hz(m), 0.9), int(SR * (2.15 + k * 0.11)), 0.32, pan=-0.3 + k * 0.2)

    buf[:, 0] = simple_reverb(buf[:, 0], 0.45, 0.28)
    buf[:, 1] = simple_reverb(buf[:, 1], 0.47, 0.28)
    buf = fade_edges(normalize_lufs_approx(buf, -13.5), 5.0, 220.0)
    total_bytes += export_mp3(MUSIC_DIR / "stinger_victory_triumph.mp3", buf, 128)

    # -------------------------------------------------------------------------
    # 5. stinger_defeat.mp3 (3.2s dramatic descending horn + low war drum)
    # -------------------------------------------------------------------------
    dur_d = 3.2
    buf = np.zeros((int(SR * dur_d), 2), dtype=np.float64)
    defeat_steps = [
        (0.05, 0.55, [50, 62, 65]),   # Dm
        (0.62, 0.55, [48, 60, 64]),   # C
        (1.18, 0.55, [46, 58, 62]),   # Bb
        (1.75, 1.25, [45, 57, 61]),   # A (dark cadence)
    ]
    for st_s, cdur, notes in defeat_steps:
        idx = int(SR * st_s)
        place_mix(buf, synth_huehuetl_bass(56.0, 0.48), idx, 0.72, pan=0.0)
        for j, m in enumerate(notes):
            place_mix(buf, synth_heroic_brass(midi_to_hz(m), cdur, 0.65), idx, 0.38, pan=-0.2 + j * 0.2)
    buf[:, 0] = simple_reverb(buf[:, 0], 0.48, 0.3)
    buf[:, 1] = simple_reverb(buf[:, 1], 0.5, 0.3)
    buf = fade_edges(normalize_lufs_approx(buf, -14.5), 5.0, 260.0)
    total_bytes += export_mp3(MUSIC_DIR / "stinger_defeat.mp3", buf, 112)

    return total_bytes


def main():
    sfx_bytes = generate_all_sfx()
    mus_bytes = generate_all_music()
    total_mb = (sfx_bytes + mus_bytes) / (1024.0 * 1024.0)
    print(f"\nAudio mastering complete! SFX: {sfx_bytes/1024:.1f} KB, Music: {mus_bytes/1024:.1f} KB, Total: {total_mb:.2f} MB")


if __name__ == "__main__":
    main()
