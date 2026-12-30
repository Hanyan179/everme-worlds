"""Install the optional offline transcriber outside the repo, never in a watched folder."""

import argparse
import hashlib
import os
import shutil
import subprocess
import sys
import tarfile
import tempfile
import urllib.request
from pathlib import Path

BASE = "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/"
NAME = "sherpa-onnx-paraformer-zh-small-2024-03-09"
ARCHIVE = NAME + ".tar.bz2"
VAD = "silero_vad.onnx"
CHECKSUMS = {
    ARCHIVE: "da92b3db5218c5be53aad53e57d1b6e63e7fc98a0e054fbdd6dbe18e9c6b1450",
    VAD: "9e2449e1087496d8d4caba907f23e0bd3f78d91fa552479bb9c23ac09cbb1fd6",
    "model.int8.onnx": "3ef6c19369b912f7caf3cef8e545c5ccd1a33d9d7ec792a46668dc41c4b229ec",
    "tokens.txt": "4b2d964e18b9cf139b473003b6698fb2ed9a2a5ec55b93daa677b28f578897aa",
}


def checked(path):
    with path.open("rb") as src:
        if hashlib.file_digest(src, hashlib.sha256).hexdigest() != CHECKSUMS[path.name]:
            raise ValueError("Model checksum mismatch: " + path.name)
    return path


def install(folder, assets):
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=folder) as staging:
        stage = Path(staging)
        for name in (ARCHIVE, VAD):
            if assets:
                src = checked(assets / name)
                shutil.copyfile(src, stage / name)
            else:
                with (
                    urllib.request.urlopen(BASE + name, timeout=120) as response,
                    (stage / name).open("xb") as dst,
                ):
                    if not response.geturl().startswith("https://"):
                        raise ValueError("Expected a secure model download")
                    shutil.copyfileobj(response, dst)
            checked(stage / name)
        with tarfile.open(stage / ARCHIVE, "r:bz2") as archive:
            for name in ("model.int8.onnx", "tokens.txt"):
                member = archive.getmember(NAME + "/" + name)
                if not member.isfile():
                    raise ValueError("Unexpected model archive")
                with (
                    archive.extractfile(member) as source,
                    (stage / name).open("xb") as dst,
                ):
                    shutil.copyfileobj(source, dst)
                checked(stage / name)
        for name in (VAD, "model.int8.onnx", "tokens.txt"):
            (stage / name).replace(folder / name)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--assets", type=Path, help="Local folder containing both verified downloads"
    )
    args = parser.parse_args()
    if not hasattr(hashlib, "file_digest"):
        raise SystemExit("Python 3.11+ is required, 3.12 recommended")
    os.umask(0o077)
    root = (
        Path(
            os.environ.get(
                "EVERME_ASR_HOME", Path.home() / ".local" / "share" / "everme" / "voice"
            )
        )
        .expanduser()
        .resolve()
    )
    install(root / "models", args.assets)
    env = root / "runtime"
    python = env / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    req = Path(__file__).with_name("requirements.txt")
    if shutil.which("uv"):
        if not python.is_file():
            subprocess.run(
                ["uv", "venv", "--no-project", "--python", sys.executable, str(env)],
                check=True,
            )
        subprocess.run(
            ["uv", "pip", "install", "--python", str(python), "-r", str(req)],
            check=True,
        )
    else:
        if not python.is_file():
            subprocess.run([sys.executable, "-m", "venv", str(env)], check=True)
        subprocess.run(
            [
                str(python),
                "-m",
                "pip",
                "install",
                "--only-binary=:all:",
                "-r",
                str(req),
            ],
            check=True,
        )
    subprocess.run(
        [
            str(python),
            "-I",
            "-B",
            str(Path(__file__).with_name("recognize.py")),
            "--check",
        ],
        check=True,
        env={**os.environ, "EVERME_ASR_HOME": str(root)},
    )


if __name__ == "__main__":
    main()
