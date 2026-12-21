"""Deployment contract owned by the coordinator, without private submodule access."""
from pathlib import Path
import re
import unittest


class EditorDeploymentContract(unittest.TestCase):
    def test_compose_preserves_reviewed_editor_streaming_defaults(self):
        compose = (Path(__file__).resolve().parents[1] / "docker-compose.yml").read_text(encoding="utf-8")
        for variable, expected in {
            "VECTOPLAN_EDITOR_CHUNKS_VIEW_DISTANCE": 28,
            "VECTOPLAN_EDITOR_CHUNKS_MAX_LOADED_CHUNKS": 8192,
        }.items():
            with self.subTest(variable=variable):
                match = re.search(r"\$\{" + variable + r":-([0-9]+)\}", compose)
                self.assertIsNotNone(match, f"Missing explicit deployment default for {variable}")
                self.assertEqual(int(match.group(1)), expected)


if __name__ == "__main__":
    unittest.main()
