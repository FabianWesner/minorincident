"""Run all the figure scripts, or pass their stems after -- to rebuild a subset."""
from pathlib import Path
import runpy
import sys

here = Path(__file__).resolve().parents[3] / 'assets'
selected = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
scripts = sorted(here.glob('skin.*/build.py'))
unknown = set(selected) - {path.parent.name.removeprefix('skin.') for path in scripts}
if not scripts or unknown:
    raise ValueError(f'No matching figure scripts for {unknown or here}')
for path in scripts:
    if not selected or path.parent.name.removeprefix('skin.') in selected:
        runpy.run_path(str(path), run_name='__main__')
