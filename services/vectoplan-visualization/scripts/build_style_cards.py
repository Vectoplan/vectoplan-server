"""Run with the worker environment, Node and Blender to rebuild the CAD style cards."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile

from render_worker import finish

here=Path(__file__).resolve().parent
cad=here.parents[1]/"vectoplan-cad/static/cad"
with tempfile.TemporaryDirectory() as tmp:
    folder=Path(tmp)
    script='require(process.argv[1]); console.log(JSON.stringify(globalThis.CadRenderProfiles))'
    recipes=json.loads(subprocess.check_output(["node","-e",script,str(cad/"js/render_profiles.js")]))
    profiles={}
    for name,row in recipes["styles"].items():
        spec=dict(recipes["defaults"],style=name)
        if len(row)>2:
            _,_,sky,altitude,azimuth,brightness,patch=row
            spec.update(sky=sky,altitude=altitude,azimuth=azimuth,brightness=brightness)
            spec.update(patch)
        profiles[name]=spec
    (folder/"profiles.json").write_text(json.dumps(profiles),encoding="utf-8")
    subprocess.run([sys.argv[1] if len(sys.argv)>1 else "blender","-b","--factory-startup","--python-exit-code","1",
                    "--python",str(here/"style_study.py"),"--",tmp],check=True)
    for name,spec in profiles.items():
        source=folder/((name if "sky" in spec else "realistic")+".png")
        preview=finish(source,spec,None,None)
        preview.thumbnail((520,260))
        preview.save(cad/"landscape"/("style-"+name+".webp"),quality=89)
