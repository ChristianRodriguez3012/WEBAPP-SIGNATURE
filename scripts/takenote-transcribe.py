"""Offline Faster-Whisper adapter. Its stdout is the provider result."""
import argparse
import json
import sys

import ctranslate2
from faster_whisper import WhisperModel


def recognize(args, device, compute_type):
    model = WhisperModel(args.model, device=device, compute_type=compute_type, local_files_only=True)
    segments, info = model.transcribe(
        args.audio, language=None if args.language == "auto" else args.language,
        task="transcribe", word_timestamps=True, vad_filter=False,
    )
    lines = []
    for segment in segments:
        line_id = f"{args.track}:{segment.id}"
        words = [
            dict(id=f"{line_id}:{index}", lineId=line_id, trackId=args.track,
                 text=word.word.strip(), start=word.start, end=word.end,
                 confidence=word.probability, validation="unreviewed")
            for index, word in enumerate(segment.words or [])
            if word.word.strip()
        ]
        if words:
            lines.append(dict(id=line_id, words=words))
    return dict(language=info.language, device=device, lines=lines)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("audio")
    parser.add_argument("language", choices=("auto", "es", "en"))
    parser.add_argument("model")
    parser.add_argument("--track", default="lead")
    args = parser.parse_args()
    result = None
    try:
        if ctranslate2.get_cuda_device_count():
            types = ctranslate2.get_supported_compute_types("cuda")
            for compute_type in ("int8_float16", "float16", "int8_float32"):
                if compute_type in types:
                    result = recognize(args, "cuda", compute_type)
                    break
    except (RuntimeError, OSError, ValueError) as error:
        print(f"CUDA fallback: {error}", file=sys.stderr)
    if result is None:
        result = recognize(args, "cpu", "int8")
    print(json.dumps(result, ensure_ascii=True, allow_nan=False))


if __name__ == "__main__":
    main()
