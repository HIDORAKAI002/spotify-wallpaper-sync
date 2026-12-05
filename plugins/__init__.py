"""Modular plugin registry and loader for Spotify Wallpaper Sync."""

import importlib.util
from pathlib import Path
import shutil
import sys
from typing import Any, Optional


def load_strip_sync_class(data_dir: Path, bundle_dir: Optional[Path] = None) -> tuple[Optional[Any], str, bool]:
    """
    Loads StripSyncPlugin cleanly, preferring an externally installed plugin in
    <data_dir>/plugins/rgb-strip-sync/strip_sync.py over the built-in module.
    Returns (plugin_cls, source_label, externally_installed).
    """
    ext_candidates = [
        data_dir / "plugins" / "rgb-strip-sync" / "strip_sync.py",
        data_dir / "plugins" / "strip_sync.py",
    ]
    manifest_installed = (data_dir / "plugins" / "rgb-strip-sync" / "plugin.json").exists()
    for cand in ext_candidates:
        if cand.exists():
            try:
                spec = importlib.util.spec_from_file_location("sws_external_strip_sync", str(cand))
                if spec and spec.loader:
                    mod = importlib.util.module_from_spec(spec)
                    sys.modules["sws_external_strip_sync"] = mod
                    spec.loader.exec_module(mod)
                    cls = getattr(mod, "StripSyncPlugin", None)
                    if cls is not None:
                        return cls, "installed", True
            except Exception:
                pass
    try:
        from plugins.strip_sync import StripSyncPlugin
        return StripSyncPlugin, "bundled", manifest_installed
    except Exception:
        return None, "unavailable", manifest_installed


def install_rgb_strip_plugin(data_dir: Path, bundle_dir: Path) -> dict:
    """Installs bundled RGB strip plugin files into <data_dir>/plugins/rgb-strip-sync cleanly offline."""
    target_dir = data_dir / "plugins" / "rgb-strip-sync"
    target_dir.mkdir(parents=True, exist_ok=True)
    copied = []
    for src_rel, dst_name in (
        ("plugins/strip_sync.py", "strip_sync.py"),
        ("plugins/rgb-strip-sync/plugin.json", "plugin.json"),
    ):
        for root in (bundle_dir, Path(__file__).resolve().parent.parent):
            src = root / src_rel
            if src.exists():
                dst = target_dir / dst_name
                if src.resolve() != dst.resolve():
                    shutil.copy2(src, dst)
                copied.append(str(dst))
                break
    return {"ok": bool(copied), "plugin_dir": str(target_dir), "files": copied}
