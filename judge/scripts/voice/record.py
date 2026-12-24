"""Records what the judge says. Usage: node scripts/voice/list.mjs > list.json, then python record.py list.json MODELS.

MODELS is a folder with these five, unpacked from github.com/k2-fsa/sherpa-onnx/releases:
  tts-models/kokoro-multi-lang-v1_1 (Chinese), tts-models/kokoro-multi-lang-v1_0 (English)
  asr-models/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2024-07-17 (listens to each recording)
  asr-models/sherpa-onnx-paraformer-zh-2024-03-09, sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8 (second listeners)
Needs ffmpeg and: pip install sherpa-onnx numpy pypinyin
"""
import json
import os
import re
import subprocess
import sys
import tempfile
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import sherpa_onnx
from pypinyin import lazy_pinyin

PUBLIC = Path(__file__).resolve().parents[2] / "public"
RATE = 24000
# zm_033 speaks Chinese and bm_george English.
VOICES = {"zh": ("kokoro-multi-lang-v1_1", 71), "en": ("kokoro-multi-lang-v1_0", 26)}
# This voice mumbles "号" and the British "seat" in some lines, so there are other ways to say them. Each take is a word list and a speed.
TAKES = {
    "zh": (("plain", 0.9), ("open", 1.0), ("breath", 1.0), ("plain", 1.0), ("open", 0.9), ("breath", 0.9),
           ("open", 1.08), ("breath", 1.08), ("plain", 0.95), ("open", 0.95), ("breath", 0.95), ("open", 0.85), ("breath", 0.85)),
    "en": (("short", 0.95), ("plain", 0.95), ("american", 0.95), ("short", 0.88), ("american", 1.0), ("short", 1.02),
           ("american", 0.88), ("plain", 1.02), ("short", 1.08), ("american", 1.08), ("short", 0.91), ("american", 0.91), ("plain", 0.88)),
}
HAO = {"open": "ㄏ ㄚ ㄠ 4", "breath": "ㄏ ㄏ ㄠ 4"}
SHORT_SEAT = {"seat": "s ˈ i t", "seats": "s ˈ i t s"}
LISTENER = "sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2024-07-17"
# Said alone, a single number comes out unclear, so the countdown is recorded in one go and cut up.
COUNTDOWN = {"zh": (["五", "四", "三", "二", "一"], "五，四，三，二，一。", 0.65), "en": (["Five", "Four", "Three", "Two", "One"], "Five, four, three, two, one.", 0.7)}
EXTRA_WORDS = {
    "babies": "b ˈ A b i z", "candidates": "k ˈ æ n d ɪ d ə t s", "gets": "ɡ ˈ ɛ t s", "seer": "s ˈ i ə ɹ", "gravekeeper": "ɡ ɹ ˈ A v k ˌ i p ə",
    "withdraws": "w ɪ ð d ɹ ˈ ɔ z", "yesterday's": "j ˈ ɛ s t ə d A z",
}
# Two players can have this role, so the number has to stand out: a pause on both sides, slower and louder.
NUMBERED = {"zh": r"^(.+?) (\d 号，)(.+)$", "en": r"^(.+? number \d,) (.+)$"}
# Heard in every game, so these sound eerie: slower, a little deeper and with an echo.
EERIE = {"天黑请闭眼。", "狼人请睁眼。", "狼人请闭眼。", "天亮了，请睁眼。"}
# Seconds after the voice, and how loud.
ECHOES = ((0.26, 0.28), (0.52, 0.15), (0.76, 0.08))
DIGITS = "零一二三四五六七八九"
WORDS = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen".split()


def number(text, lang):
    whole, _, half = text.partition(".")
    n = int(whole)
    if lang == "en":
        return WORDS[n] + (" and a half" if half and n else "") if n or not half else "half"
    said = ("" if n < 20 else DIGITS[n // 10]) + ("十" if n >= 10 else "") + (DIGITS[n % 10] if n % 10 or n == 0 else "")
    return said + ("点五" if half else "")


def spoken(words, lang):
    # The model skips a word next to a bracket.
    words = re.sub(r"\s*[（(](.+?)[）)]", ("" if lang == "zh" else ", ") + r"\1", words)
    if lang == "zh":
        words = re.sub(r"(\d)、$", r"\1 号，", words)
        words = re.sub(r"(?<![\d.])2 票", "两票", words)
        words = re.sub(r"\s*(\d+(?:\.\d+)?)\s*", lambda m: number(m[1], lang), words)
        return words.replace("PK", " pee kay ").replace("DQ", " dee cue ")
    return re.sub(r"\d+(?:\.\d+)?", lambda m: number(m[0], lang), words).replace("’", "'")


def trim(sound):
    step = RATE // 100
    level = np.array([np.sqrt((sound[i:i + step] ** 2).mean()) for i in range(0, len(sound), step)])
    loud = np.where(level > 0.006)[0]
    return sound[max(0, loud[0] - 10) * step:(loud[-1] + 6) * step]


def even(sound):
    """The same loudness for every recording."""
    power = (sound[:len(sound) // 480 * 480].reshape(-1, 480) ** 2).mean(1)
    sound = sound * 0.13 / np.sqrt(power[power > power.max() * 0.02].mean())
    return sound * min(1, 0.95 / np.abs(sound).max())


def eerie(sound, semitones=1, echoes=ECHOES, seconds=1.2, wet=0.18):
    """The voice a little deeper, repeated as in an empty valley. It fades out within a second after the last word."""
    factor = 2 ** (-semitones / 12)
    deeper = subprocess.run(["ffmpeg", "-v", "error", "-f", "f32le", "-ar", str(RATE), "-ac", "1", "-i", "-",
                             "-af", f"asetrate={int(RATE * factor)},aresample={RATE},atempo={1 / factor:.4f}", "-f", "f32le", "-ac", "1", "-ar", str(RATE), "-"],
                            input=sound.astype("<f4").tobytes(), capture_output=True, check=True).stdout
    voice = np.frombuffer(deeper, "<f4")
    # Dull echoes sound far away, and nobody takes them for more words.
    notes = np.fft.rfft(voice)
    dull = np.fft.irfft(notes / (1 + (np.fft.rfftfreq(len(voice), 1 / RATE) / 900) ** 4), len(voice))
    both = np.zeros(len(voice) + int(0.95 * RATE))
    both[:len(voice)] = voice
    for delay, loud in echoes:
        start = int(delay * RATE)
        both[start:start + len(voice)] += loud * dull[:len(both) - start]
    time = np.arange(int(seconds * 2.2 * RATE)) / RATE
    room = np.convolve(np.random.default_rng(7).standard_normal(len(time)) * np.exp(-6.9 * time / seconds), np.ones(5) / 5, "same")
    room = np.concatenate([np.zeros(int(0.03 * RATE)), room / np.sqrt((room ** 2).sum())])
    size, end = len(both) + len(room), int(0.55 * RATE)
    both += wet * np.fft.irfft(np.fft.rfft(both, size) * np.fft.rfft(room, size), size)[:len(both)]
    both[-end:] *= np.linspace(1, 0, end) ** 2
    return both * min(1.15, 0.93 / np.abs(both).max())


def five_parts(sound):
    step = RATE // 100
    level = np.array([np.sqrt((sound[i:i + step] ** 2).mean()) for i in range(0, len(sound), step)])
    for threshold in (0.03, 0.05, 0.08, 0.12, 0.18, 0.25):
        loud, parts, i = level > level.max() * threshold, [], 0
        while i < len(loud):
            j = i
            while j < len(loud) and loud[j:j + 5].any():
                j += 1
            if j - i >= 9:
                parts.append(sound[max(0, i - 3) * step:(j + 3) * step])
            i = max(j, i + 1)
        if len(parts) == 5:
            return parts
    raise RuntimeError("Could not cut the countdown into five")


def distance(a, b):
    row = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        new = [i]
        for j, y in enumerate(b, 1):
            new.append(min(row[j] + 1, new[-1] + 1, row[j - 1] + (x != y)))
        row = new
    return row[-1]


def letters(text, lang):
    text = re.sub(r"\d+", lambda m: number(m[0], lang) if int(m[0]) < len(WORDS) else m[0], text.lower().replace("pee kay", "pk").replace("dee cue", "dq"))
    return re.sub(r"[^a-z]", "", "".join(lazy_pinyin(text)))


class Studio:
    """The voice in one language, with every way to say its words, and two listeners."""

    def __init__(self, models, lang):
        folder, self.sid = VOICES[lang]
        self.lang, self.files = lang, []
        d = f"{models}/{folder}"
        words = self.chinese(d) if lang == "zh" else self.english(d)
        self.voices = {name: self.voice(d, lexicon) for name, lexicon in words.items()}
        ear = f"{models}/{LISTENER}"
        self.ears = [sherpa_onnx.OfflineRecognizer.from_sense_voice(model=f"{ear}/model.int8.onnx", tokens=f"{ear}/tokens.txt", num_threads=1, language=lang)]
        if lang == "zh":
            ear = f"{models}/sherpa-onnx-paraformer-zh-2024-03-09"
            self.ears.append(sherpa_onnx.OfflineRecognizer.from_paraformer(paraformer=f"{ear}/model.int8.onnx", tokens=f"{ear}/tokens.txt", num_threads=1))
        else:
            ear = f"{models}/sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8"
            self.ears.append(sherpa_onnx.OfflineRecognizer.from_transducer(
                encoder=f"{ear}/encoder.int8.onnx", decoder=f"{ear}/decoder.int8.onnx", joiner=f"{ear}/joiner.int8.onnx", tokens=f"{ear}/tokens.txt", num_threads=1, model_type="nemo_transducer"))

    def voice(self, d, lexicon):
        model = sherpa_onnx.OfflineTtsKokoroModelConfig(
            model=f"{d}/model.onnx", voices=f"{d}/voices.bin", tokens=f"{d}/tokens.txt", data_dir=f"{d}/espeak-ng-data", dict_dir=f"{d}/dict", lexicon=lexicon)
        return sherpa_onnx.OfflineTts(sherpa_onnx.OfflineTtsConfig(model=sherpa_onnx.OfflineTtsModelConfig(kokoro=model, num_threads=1), max_num_sentences=1))

    def write(self, lines):
        file = tempfile.NamedTemporaryFile("w", suffix=".txt")
        file.writelines(lines)
        file.flush()
        self.files.append(file)
        return file.name

    def chinese(self, d):
        us, zh = f"{d}/lexicon-us-en.txt", f"{d}/lexicon-zh.txt"
        lines = Path(zh).read_text().splitlines(keepends=True)
        other = {name: self.write(x.replace("ㄏ ㄠ 4", hao) if x.partition(" ")[0].endswith("号") else x for x in lines) for name, hao in HAO.items()}
        return {name: f"{us},{path}" for name, path in {"plain": zh, **other}.items()}

    def english(self, d):
        """The British word list with what it lacks. The model skips words it does not know, so those stop the recording."""
        lists = {}
        for name in ("us", "gb"):
            lists[name] = {}
            for line in Path(f"{d}/lexicon-{name}-en.txt").read_text().splitlines():
                word, _, sounds = line.partition(" ")
                lists[name][word.lower()] = sounds
        british = lists["us"] | lists["gb"] | EXTRA_WORDS
        self.known = british.keys()
        words = {"plain": british, "short": british | SHORT_SEAT, "american": lists["gb"] | lists["us"] | EXTRA_WORDS}
        return {name: self.write(f"{word} {sounds}\n" for word, sounds in known.items()) for name, known in words.items()}

    def say(self, text, speed, way="plain"):
        return np.array(self.voices[way].generate(text, sid=self.sid, speed=speed).samples, "float32")

    def hear(self, sound):
        quiet = np.zeros(RATE // 3, "float32")
        heard = []
        for ear in self.ears:
            stream = ear.create_stream()
            stream.accept_waveform(RATE, np.concatenate([quiet, sound, quiet]))
            ear.decode_stream(stream)
            heard.append(stream.result.text)
        return heard

    def record(self, words, slower=1.0):
        """The take that is understood best, with how many letters each listener got wrong."""
        text, best = spoken(words, self.lang), None
        if self.lang == "en":
            unknown = set(re.findall(r"[a-z]+(?:'[a-z]+)?", text.lower())) - self.known
            if unknown:
                raise ValueError(f"Add to EXTRA_WORDS how to say {', '.join(unknown)}")
        for way, speed in TAKES[self.lang]:
            sound = trim(self.say(text, speed * slower, way))
            heard = self.hear(sound)
            wrong = sorted(distance(letters(h, self.lang), letters(text, self.lang)) for h in heard)
            if best is None or sum(wrong) < sum(best[0]):
                best = wrong, sound, heard
            if sum(wrong) <= 1:
                break
        return best

    def numbered(self, *parts):
        """Recorded in parts, so that the number, which comes before the last part, stands between two pauses."""
        parts = [p if p[-1] in "，,。." else p + "，" for p in parts]
        pause, sounds = np.zeros(int(0.2 * RATE), "float32"), []
        for i, part in enumerate(parts):
            number = i == len(parts) - 2
            sounds += [even(self.record(part, 0.85 if number else 1)[1]) * (1.3 if number else 1), pause]
        sound = np.concatenate(sounds[:-1])
        heard = self.hear(sound)
        whole = letters(spoken(" ".join(parts), self.lang), self.lang)
        return sorted(distance(letters(h, self.lang), whole) for h in heard), sound, heard


def save(path, sound, words):
    pause = 0.3 if words[-1] in "。？！.?!" else 0.06
    # The echo is the pause after an eerie line.
    sound = eerie(even(sound)) if words in EERIE else np.concatenate([even(sound), np.zeros(int(pause * RATE), "float32")])
    file = PUBLIC / path.lstrip("/")
    file.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "f32le", "-ar", str(RATE), "-ac", "1", "-i", "-", "-map_metadata", "-1", "-b:a", "40k", str(file)],
                   input=sound.astype("<f4").tobytes(), check=True)


def work(job):
    models, lang, clips = job
    studio, unsure = Studio(models, lang), []
    numbers, line, speed = COUNTDOWN[lang]
    count = [c for c in clips if c["words"] in numbers]
    if count:
        parts = five_parts(studio.say(line, speed))
        for clip in count:
            save(clip["path"], parts[numbers.index(clip["words"])], clip["words"])
    for clip in clips:
        if clip in count:
            continue
        numbered = re.match(NUMBERED[lang], clip["words"])
        wrong, sound, heard = studio.numbered(*numbered.groups()) if numbered else studio.record(clip["words"], 0.91 if clip["words"] in EERIE else 1)
        save(clip["path"], sound, clip["words"])
        # One listener is enough: both make mistakes of their own.
        if wrong[0] > 1:
            unsure.append((wrong[0], clip["words"], " / ".join(heard)))
    return unsure


if __name__ == "__main__":
    wanted, models = json.loads(Path(sys.argv[1]).read_text()), sys.argv[2]
    jobs, cores = [], os.cpu_count() or 1
    for lang in VOICES:
        clips = [c for c in wanted if c["lang"] == lang]
        jobs += [(models, lang, clips[i::cores]) for i in range(cores) if clips[i::cores]]
    with ProcessPoolExecutor(cores) as pool:
        unsure = [u for result in pool.map(work, jobs) for u in result]
    print(f"Recorded {len(wanted)}. Listen to these, they may be unclear:")
    for wrong, words, heard in sorted(unsure, reverse=True):
        print(f"  {wrong}  {words}  ->  {heard}")
