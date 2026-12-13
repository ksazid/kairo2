"""faster-whisper captions: python3 -m kairo_oracle.whisper_captions --audio voiceover.wav --model small --out captions.srt"""
import argparse
import pathlib


def srt_time(seconds: float) -> str:
    ms = int(round(seconds * 1000))
    return f"{ms // 3600000:02d}:{(ms // 60000) % 60:02d}:{(ms // 1000) % 60:02d},{ms % 1000:03d}"


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--audio", required=True)
    parser.add_argument("--model", default="small")
    parser.add_argument("--out", required=True)
    args = parser.parse_args()

    from faster_whisper import WhisperModel

    # int8 on ARM CPU: the Always Free Ampere shape has no GPU.
    model = WhisperModel(args.model, device="cpu", compute_type="int8")
    segments, _info = model.transcribe(args.audio, vad_filter=True)
    cues = []
    for index, segment in enumerate(segments, start=1):
        text = segment.text.strip()
        if text:
            cues.append(f"{index}\n{srt_time(segment.start)} --> {srt_time(segment.end)}\n{text}\n")
    if not cues:
        return 1
    pathlib.Path(args.out).write_text("\n".join(cues), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
