"""Records what the judge says. Usage: node scripts/voice/list.mjs > list.json, then python record.py list.json MODELS.

MODELS is a folder with these three, unpacked from github.com/k2-fsa/sherpa-onnx/releases:
  tts-models/kokoro-multi-lang-v1_1 (Chinese), tts-models/kokoro-multi-lang-v1_0 (English)
  asr-models/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2024-07-17 (listens to each recording)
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
VOICES = {"zh": ("kokoro-multi-lang-v1_1", 71, (0.9, 0.84, 0.96)), "en": ("kokoro-multi-lang-v1_0", 26, (0.95, 0.88, 1.0))}
LISTENER = "sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2024-07-17"
# Said alone, a single number comes out unclear, so the countdown is recorded in one go and cut up.
COUNTDOWN = {"zh": (["五", "四", "三", "二", "一"], "五，四，三，二，一。", 0.65), "en": (["Five", "Four", "Three", "Two", "One"], "Five, four, three, two, one.", 0.7)}
EXTRA_WORDS = {
    "babies": "b ˈ A b i z", "candidates": "k ˈ æ n d ɪ d ə t s", "gets": "ɡ ˈ ɛ t s", "gravekeeper": "ɡ ɹ ˈ A v k ˌ i p ə",
    "withdraws": "w ɪ ð d ɹ ˈ ɔ z", "yesterday's": "j ˈ ɛ s t ə d A z",
}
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
    def dictionary(self, folder):
        """The British word list with what it lacks. The model skips words it does not know, so those stop the recording."""
        self.known = {}
        for name in ("us", "gb"):
            for line in Path(f"{folder}/lexicon-{name}-en.txt").read_text().splitlines():
                word, _, sounds = line.partition(" ")
                self.known[word.lower()] = sounds
        self.known |= EXTRA_WORDS
        self.file = tempfile.NamedTemporaryFile("w", suffix=".txt")
        self.file.writelines(f"{word} {sounds}\n" for word, sounds in self.known.items())
        self.file.flush()
        return self.file.name

    def __init__(self, models, lang):
        folder, self.sid, self.speeds = VOICES[lang]
        self.lang = lang
        d = f"{models}/{folder}"
        model = sherpa_onnx.OfflineTtsKokoroModelConfig(
            model=f"{d}/model.onnx", voices=f"{d}/voices.bin", tokens=f"{d}/tokens.txt", data_dir=f"{d}/espeak-ng-data",
            dict_dir=f"{d}/dict",
            lexicon=f"{d}/lexicon-us-en.txt,{d}/lexicon-zh.txt" if lang == "zh" else self.dictionary(d))
        self.tts = sherpa_onnx.OfflineTts(sherpa_onnx.OfflineTtsConfig(model=sherpa_onnx.OfflineTtsModelConfig(kokoro=model, num_threads=1), max_num_sentences=1))
        self.ear = sherpa_onnx.OfflineRecognizer.from_sense_voice(
            model=f"{models}/{LISTENER}/model.int8.onnx", tokens=f"{models}/{LISTENER}/tokens.txt", num_threads=1, language=lang)

    def say(self, text, speed):
        return np.array(self.tts.generate(text, sid=self.sid, speed=speed).samples, "float32")

    def hear(self, sound):
        quiet = np.zeros(RATE // 3, "float32")
        stream = self.ear.create_stream()
        stream.accept_waveform(RATE, np.concatenate([quiet, sound, quiet]))
        self.ear.decode_stream(stream)
        return stream.result.text

    def record(self, words):
        """The take that is understood best. One wrong letter is as often a mistake of the listener, so that is good enough."""
        text, best = spoken(words, self.lang), None
        if self.lang == "en":
            unknown = set(re.findall(r"[a-z]+(?:'[a-z]+)?", text.lower())) - self.known.keys()
            if unknown:
                raise ValueError(f"Add to EXTRA_WORDS how to say {', '.join(unknown)}")
        for speed in self.speeds:
            sound = trim(self.say(text, speed))
            heard = self.hear(sound)
            wrong = distance(letters(heard, self.lang), letters(text, self.lang))
            if best is None or wrong < best[0]:
                best = wrong, sound, heard
            if wrong <= 1:
                break
        return best


def save(path, sound, words):
    pause = 0.3 if words[-1] in "。？！.?!" else 0.06
    sound = np.concatenate([even(sound), np.zeros(int(pause * RATE), "float32")])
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
        wrong, sound, heard = studio.record(clip["words"])
        save(clip["path"], sound, clip["words"])
        if wrong > 1:
            unsure.append((wrong, clip["words"], heard))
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
