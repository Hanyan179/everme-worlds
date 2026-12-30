"""Install verified, public ONNX weights. No audio or account data is read."""

import argparse
import hashlib
import os
import shutil
import sys
import tarfile
import tempfile
import urllib.request
from pathlib import Path

ASR = Path(__file__).resolve().parent.parent
BASE = "https://github.com/k2-fsa/sherpa-onnx/releases/download/"
BGE = "https://huggingface.co/Xenova/bge-small-zh-v1.5/resolve/75c43b069aac4d136ba6bc1122f995fedcfd2781/"
SEG = "sherpa-onnx-pyannote-segmentation-3-0"
FILES = {
    "diar.tar.bz2": (
        BASE + "speaker-segmentation-models/" + SEG + ".tar.bz2",
        "24615ee884c897d9d2ba09bb4d30da6bb1b15e685065962db5b02e76e4996488",
    ),
    "cam.onnx": (
        BASE
        + "speaker-recongition-models/3dspeaker_speech_campplus_sv_zh_en_16k-common_advanced.onnx",
        "53cab20ba8f2eb2f6e2d89ecc18e88ef3222169b61b4419cbc13666744a4574b",
    ),
    "semantic.onnx": (
        BGE + "onnx/model_quantized.onnx",
        "15b717c382bcb518ba457b93ea6850ede7f4f1cd8937454aa06972366cd19bcc",
    ),
    "tokenizer.json": (
        BGE + "tokenizer.json",
        "48cea5d44424912a6fd1ea647bf4fe50b55ab8b1e5879c3275f80e339e8fae26",
    ),
}
DIAR_HASH = "220ad67ca923bef2fa91f2390c786097bf305bceb5e261d4af67b38e938e1079"


def matches(path, digest):
    if not path.is_file():
        return False
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest() == digest


def main():
    p = argparse.ArgumentParser()
    p.add_argument(
        "--assets", type=Path, help="Optional cache of the four original downloads"
    )
    args = p.parse_args()
    sys.path.insert(0, str(ASR))
    import setup as base

    os.umask(0o077)
    folder = Path(
        os.environ.get(
            "EVERME_VOICE_MODELS",
            Path.home() / ".local" / "share" / "everme" / "voice" / "models",
        )
    ).expanduser()
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    if not all(
        matches(folder / name, base.CHECKSUMS[name])
        for name in (base.VAD, "model.int8.onnx", "tokens.txt")
    ):
        base.install(folder, None)
    with tempfile.TemporaryDirectory(dir=folder) as tmp:
        stage = Path(tmp)
        for name, (url, digest) in FILES.items():
            if (
                name == "diar.tar.bz2" and matches(folder / "segments.onnx", DIAR_HASH)
            ) or matches(folder / name, digest):
                continue
            dest = stage / name
            if args.assets:
                shutil.copyfile(args.assets / name, dest)
            else:
                with (
                    urllib.request.urlopen(url, timeout=180) as response,
                    dest.open("xb") as f,
                ):
                    if not response.geturl().startswith("https://"):
                        raise ValueError("Insecure model download")
                    shutil.copyfileobj(response, f)
            if not matches(dest, digest):
                raise ValueError("Checksum mismatch: " + name)
            if name == "diar.tar.bz2":
                with tarfile.open(dest, "r:bz2") as archive:
                    for member, output in [
                        ("model.onnx", "segments.onnx"),
                        ("LICENSE", "segmentation-LICENSE"),
                    ]:
                        item = archive.getmember(SEG + "/" + member)
                        if not item.isfile():
                            raise ValueError("Bad archive")
                        with (
                            archive.extractfile(item) as source,
                            (stage / output).open("xb") as f,
                        ):
                            shutil.copyfileobj(source, f)
                if not matches(stage / "segments.onnx", DIAR_HASH):
                    raise ValueError("Bad segmentation model")
                (stage / "segments.onnx").replace(folder / "segments.onnx")
                (stage / "segmentation-LICENSE").replace(
                    folder / "segmentation-LICENSE"
                )
            else:
                dest.replace(folder / name)
    print("Verified local transcription, speaker and semantic models.")


if __name__ == "__main__":
    main()
