"""
Regenerates scripts/ops/voice_clips/: 40 labeled grocery questions spoken by
macOS voices (Indian, US, UK and Australian English). macOS only (`say`, `afconvert`).

Usage: python scripts/ops/make_voice_clips.py
To add a real recording, drop an .m4a in voice_clips/ and add an entry to labels.json.
"""
import json
import os
import subprocess

D = os.path.join(os.path.dirname(os.path.abspath(__file__)), "voice_clips")
PHRASES = [
    ("cheapest toor dal near me", r"\b(toor|tur|tuvar|toer)(\s?dal)?\b"),
    ("where can I buy basmati rice", r"basmati"),
    ("paneer price today", r"paneer|panir"),
    ("is ghee on sale this week", r"\bghee\b|\bghi\b"),
    ("twenty pound bag of atta", r"\batta\b|\bata\b"),
    ("sona masoori rice deals", r"sona ?mas(oo|u)ri"),
    ("fresh methi leaves", r"methi"),
    ("curry leaves near me", r"curry leaves"),
    ("cheapest chana dal", r"chana|channa"),
    ("moong dal price", r"moong|mung"),
    ("alphonso mangoes on sale", r"al(ph|f)onso"),
    ("fresh okra", r"okra"),
    ("urad dal deals", r"urad|udad"),
    ("where can I find jaggery", r"jaggery"),
    ("coriander leaves", r"coriander"),
    ("green chillies price", r"chill?i(es|s)?"),
    ("add toor dal to my list", r"\b(toor|tur|tuvar|toer)(\s?dal)?\b"),
    ("which store has cheap onions", r"onions?"),
    ("masoor dal deals", r"mas(oo|u)r"),
    ("amul butter", r"amul"),
]
VOICES = ["Aman", "Rishi", "Tara", "Samantha", "Daniel", "Karen"]


def main():
    os.makedirs(D, exist_ok=True)
    labels = []
    for i, (text, rx) in enumerate(PHRASES):
        for j in range(2):
            v = VOICES[(i + j * 3) % len(VOICES)]
            name = f"{i + 1:02d}_{v.lower()}.m4a"
            subprocess.run(["say", "-v", v, "-o", "/tmp/lk_clip.aiff", text], check=True)
            subprocess.run(["afconvert", "-f", "m4af", "-d", "aac", "-b", "48000", "/tmp/lk_clip.aiff", os.path.join(D, name)], check=True)
            labels.append({"file": name, "text": text, "voice": v, "expect": rx})
    json.dump({"about": "Synthetic grocery questions spoken by macOS voices (Indian, US, UK and Australian English). "
               "Each clip must be transcribed with the product name matching `expect`. Regenerate with scripts/ops/make_voice_clips.py.",
               "clips": labels}, open(os.path.join(D, "labels.json"), "w"), indent=1)
    print(len(labels), "clips written to", D)


if __name__ == "__main__":
    main()
