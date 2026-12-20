"""Package the exact launcher and its offline prerequisites as a ZIP64 overlay."""
import shutil
import sys
import zipfile
from pathlib import Path

work, target = map(Path, sys.argv[1:])
payload = ["ubuntu.tar.gz", "source.tar.gz", "images.tar.gz", "wsl-x64.msi"]

with (work / "launcher.exe").open("rb") as executable:
    if executable.read(2) != b"MZ":
        raise SystemExit("The launcher is not a Windows executable.")
    executable.seek(0)
    with target.open("xb") as bundled:
        shutil.copyfileobj(executable, bundled)

with zipfile.ZipFile(target, "a", compression=zipfile.ZIP_STORED, allowZip64=True) as bundle:
    for filename in payload:
        path = work / filename
        if not path.is_file() or path.stat().st_size == 0:
            raise SystemExit(f"Missing payload file: {filename}")
        bundle.write(path, arcname=filename)

with zipfile.ZipFile(target) as bundle:
    if set(bundle.namelist()) != set(payload):
        raise SystemExit("Unexpected files in offline bundle.")
    corrupt = bundle.testzip()
    if corrupt:
        raise SystemExit(f"Failed CRC check: {corrupt}")
