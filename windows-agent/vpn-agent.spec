from pathlib import Path
from PyInstaller.utils.hooks import collect_all

source = Path(SPECPATH) / "src"
datas = []
binaries = []
hiddenimports = ["soundcard.mediafoundation"]
for package in ("faster_whisper", "ctranslate2", "av", "soundcard", "huggingface_hub"):
    package_datas, package_binaries, package_hiddenimports = collect_all(package)
    datas += package_datas
    binaries += package_binaries
    hiddenimports += package_hiddenimports

desktop = Analysis(
    [str(source / "vpn_agent_desktop.py")],
    pathex=[str(source)],
    binaries=binaries,
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[],
    noarchive=False,
    optimize=0,
)

capture = Analysis(
    [str(source / "vpn_agent.py")],
    pathex=[str(source)],
    binaries=binaries,
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[],
    noarchive=False,
    optimize=0,
)

whisper = Analysis(
    [str(source / "vpn_agent_whisper.py")],
    pathex=[str(source)],
    binaries=binaries,
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[],
    noarchive=False,
    optimize=0,
)

MERGE(
    (desktop, "vpn_agent_desktop", "vpn-agent-ui"),
    (capture, "vpn_agent", "vpn-agent-capture"),
    (whisper, "vpn_agent_whisper", "vpn-agent-whisper"),
)

desktop_pyz = PYZ(desktop.pure)
desktop_exe = EXE(
    desktop_pyz,
    desktop.dependencies,
    desktop.scripts,
    [],
    exclude_binaries=True,
    name="vpn-agent-ui",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    console=False,
)

capture_pyz = PYZ(capture.pure)
capture_exe = EXE(
    capture_pyz,
    capture.dependencies,
    capture.scripts,
    [],
    exclude_binaries=True,
    name="vpn-agent-capture",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    console=True,
)

whisper_pyz = PYZ(whisper.pure)
whisper_exe = EXE(
    whisper_pyz,
    whisper.dependencies,
    whisper.scripts,
    [],
    exclude_binaries=True,
    name="vpn-agent-whisper",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    console=True,
)

bundle = COLLECT(
    desktop_exe,
    capture_exe,
    whisper_exe,
    desktop.binaries,
    desktop.datas,
    capture.binaries,
    capture.datas,
    whisper.binaries,
    whisper.datas,
    strip=False,
    upx=True,
    name="vpn-agent",
)
