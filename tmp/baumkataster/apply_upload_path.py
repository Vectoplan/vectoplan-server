"""Install the bounded Baumkataster upload-to-approval fix in Bigdata."""
from pathlib import Path
import shutil

staging = Path(__file__).resolve().parent
root = staging.parents[2] / "vectoplan-bigdata"
dashboard = root / "services/vectoplan-data-dashboard"
orchestrator = root / "services/vectoplan-geoserver-orchestrator"


def replace_once(path, before, after, marker):
    source = path.read_text(encoding="utf-8")
    if marker in source:
        return
    assert source.count(before) == 1, (str(path), source.count(before))
    path.write_text(source.replace(before, after), encoding="utf-8")


replace_once(orchestrator / "src/ingestion/service.py", '''      if (
        job.source_kind != "dataset_sync"
        and job.source_kind != "meta4"
        and f".{job.source_kind}" not in VECTOR_EXTENSIONS
      ):''', '''      # Tree GeoPackages remain source files until their release is approved;
      # approval builds the spatial tree index instead of a generic WFS layer.
      tree_point_upload = job.topic == "baumkataster" and job.source_kind == "gpkg"
      if tree_point_upload or (
        job.source_kind != "dataset_sync"
        and job.source_kind != "meta4"
        and f".{job.source_kind}" not in VECTOR_EXTENSIONS
      ):''', 'tree_point_upload =')

replace_once(orchestrator / "static/js/admin-dashboard.js",
    '    if (projects.some(project => project.id === selected)) select.value = selected;',
    '''    if (projects.some(project => project.id === selected)) select.value = selected;
    else if (projects.some(project => project.id === state.project)) select.value = state.project;''',
    'else if (projects.some(project => project.id === state.project))')
replace_once(orchestrator / "templates/admin/dashboard.html",
    '<section class="panel upload-panel">', '<section class="panel upload-panel" id="upload">',
    'class="panel upload-panel" id="upload"')

replace_once(dashboard / "templates/dashboard/detail.html",
    '<body class="detail-page" data-app-base="{{ request.script_root }}"',
    '<body class="detail-page" data-app-base="{{ request.script_root }}" data-geodata-base="{{ config.GEOSERVER_ORCHESTRATOR_PUBLIC_URL }}"',
    'data-geodata-base=')
replace_once(dashboard / "static/dashboard/js/detail.js",
    '''  const jobs = itemList(predefinedJobs);
  const cards = jobs.length ? jobs.map(job => {''',
    '''  const jobs = itemList(predefinedJobs);
  if (project.metadata?.manual_upload_available) {
    const geodataBase = (document.body.dataset.geodataBase || "/geodaten").replace(/\\/$/, "");
    const uploadUrl = `${geodataBase}/admin?project=${encodeURIComponent(project.id)}#upload`;
    const isTreeRegister = (project.metadata?.dataset_id || project.dataset_id) === "baumkataster";
    const description = isTreeRegister
      ? "GeoPackage mit Baumstandorten hochladen und anschließend den Release freigeben. Freigegebene Baumpunkte stehen im 3D-Editor bereit."
      : "Dateien in dieses Projekt hochladen und anschließend den Release prüfen und freigeben.";
    host.insertAdjacentHTML("beforeend", `<article class="panel wide" id="project-manual-upload"><div class="panel-head"><div><p class="eyebrow">EIGENE DATEN</p><h2>${isTreeRegister ? "Baumstandorte hochladen" : "Dateien hochladen"}</h2><p class="subtle">${description}</p></div><a class="button primary" href="${esc(uploadUrl)}" target="_top">${isTreeRegister ? "GeoPackage hochladen" : "Dateien hochladen"}</a></div></article>`);
  }
  const cards = jobs.length ? jobs.map(job => {''',
    'id="project-manual-upload"')
replace_once(dashboard / "static/dashboard/js/detail.js",
    '    const isTreeRegister = project.dataset_id === "baumkataster";',
    '    const isTreeRegister = (project.metadata?.dataset_id || project.dataset_id) === "baumkataster";',
    'const isTreeRegister = (project.metadata?.dataset_id || project.dataset_id)')
shutil.copyfile(staging / "test_tree_upload_pipeline.py", orchestrator / "tests/test_tree_upload_pipeline.py")
print("Installed Baumkataster upload ingestion, deep link, project preselection, and pipeline test.")
