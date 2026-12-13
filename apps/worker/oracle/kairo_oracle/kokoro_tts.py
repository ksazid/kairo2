"""Kokoro-82M voiceover: python3 -m kairo_oracle.kokoro_tts --script script.txt --voice af_heart --out voiceover.wav"""
import argparse
import pathlib
import sys


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--script", required=True)
    parser.add_argument("--voice", default="af_heart")
    parser.add_argument("--out", required=True)
    args = parser.parse_args()

    text = pathlib.Path(args.script).read_text(encoding="utf-8").strip()[:4000]
    if not text:
        print("empty script", file=sys.stderr)
        return 2
    lang_code = args.voice[0]  # af_heart -> 'a' (American), bf_* -> 'b', ...

    import soundfile as sf
    from kokoro import KPipeline

    pipeline = KPipeline(lang_code=lang_code, repo_id="hexgrad/Kokoro-82M")
    chunks = [audio for _, _, audio in pipeline(text, voice=args.voice)]
    if not chunks:
        print("kokoro produced no audio", file=sys.stderr)
        return 1
    import numpy as np

    sf.write(args.out, np.concatenate(chunks), 24000)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
