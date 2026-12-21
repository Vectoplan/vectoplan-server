"""Check the generated Filecloud definitions in a full server checkout."""
from pathlib import Path
import subprocess
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]


class ProjectFilesContract(unittest.TestCase):
    @unittest.skipUnless((ROOT / "services/vectoplan-filecloud/src/filecloud/systems.py").is_file(),
                         "Private service repositories have not been checked out")
    def test_project_files_are_in_sync(self):
        subprocess.run([sys.executable, "-B", "scripts/sync_project_files.py", "--check"], cwd=ROOT, check=True)
