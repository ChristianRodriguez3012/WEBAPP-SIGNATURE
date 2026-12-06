"""Install the default TAKENOTE model and check that the runtime can load it."""
from pathlib import Path

from faster_whisper import WhisperModel
from faster_whisper.utils import download_model


def main():
    model = Path(__file__).resolve().parents[1] / "models" / "faster-whisper-small"
    try:
        WhisperModel(str(model), device="cpu", compute_type="int8", local_files_only=True)
    except (RuntimeError, ValueError, OSError):
        print("Descargando Faster-Whisper Small multilingue...", flush=True)
        download_model("small", output_dir=str(model))
        WhisperModel(str(model), device="cpu", compute_type="int8", local_files_only=True)
    print("Modelo Small verificado en CPU INT8.")


if __name__ == "__main__":
    main()
