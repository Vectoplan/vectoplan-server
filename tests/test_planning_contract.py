"""Shared App/CAD bundle must contain exactly the current module sources."""
from pathlib import Path
import subprocess
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]


class PlanningContract(unittest.TestCase):
    @unittest.skipUnless((ROOT / "services/vectoplan-cad/static/cad/js/studio.js").is_file(),
                         "Private CAD service has not been checked out")
    def test_planning_artifacts_are_current(self):
        subprocess.run([sys.executable, "-B", "scripts/sync_planning.py", "--check"], cwd=ROOT, check=True)
