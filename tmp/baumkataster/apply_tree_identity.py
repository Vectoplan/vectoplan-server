"""Apply the validated, bounded tree identity/index migration implementation."""
from hashlib import sha256
from pathlib import Path
import shutil

staging = Path(__file__).resolve().parent
root = staging.parents[2] / "vectoplan-bigdata/services/vectoplan-geoserver-orchestrator"
target = root / "src/publications/tree_points.py"
previous = "c1bf52c0834d7b8973b0fcaec558090eabb87b930b8a64590d3478cd07583ae5"
# Source normalization above was unchanged since the initial Baumkataster work.
# Refuse to overwrite unrelated edits; identical reapplication is supported.
current_hash = sha256(target.read_bytes()).hexdigest()
assert current_hash in {previous, sha256((staging / "tree_points.py").read_bytes()).hexdigest()}, "Tree source changed outside this patch; review before applying"
shutil.copyfile(staging / "tree_points.py", target)
shutil.copyfile(staging / "test_tree_identity_repair.py", root / "tests/test_tree_identity_repair.py")
print("Installed unique tree feature identities, compatibility receipts, atomic index v2, and regression tests.")
