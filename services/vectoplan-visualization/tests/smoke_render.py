"""Local CAD fixture + temporary API + real GPU. No actual project, login or publication."""
from pathlib import Path
import hmac
import json
import os
import secrets
import subprocess
import sys
import tempfile
import time
from urllib.request import urlopen
from playwright.sync_api import sync_playwright

SERVICE=Path(__file__).resolve().parents[1]
CAD=SERVICE.parent/"vectoplan-cad"


def run(mode, target, model=None):
    with tempfile.TemporaryDirectory() as tmp:
        secret=secrets.token_hex(32)
        env=dict(os.environ,VISUALIZATION_CAD_SECRET=secrets.token_hex(32),
                 VISUALIZATION_WORKER_SECRET=secrets.token_hex(32),
                 VISUALIZATION_STORAGE=tmp,
                 VISUALIZATION_DATABASE_URL="sqlite:///"+Path(tmp,"app.db").as_posix(),
                 VECTOPLAN_CAD_CORE_SERVICE_API_KEY=secret,
                 VECTOPLAN_CAD_MOCK_MODE="true",VECTOPLAN_CAD_CONFIG="testing",
                 VISUALIZATION_INTERNAL_URL="http://127.0.0.1:18551",PYTHONDONTWRITEBYTECODE="1")
        children=[]
        def start(folder,*args):
            env["PYTHONPATH"]=os.pathsep.join(str(p) for p in sys.path if str(p).endswith("site-packages"))
            children.append(subprocess.Popen([sys._base_executable,*args],cwd=folder,env=env))
        try:
            for folder,port in [(SERVICE,18551),(CAD,18552)]:
                start(folder,"-c",f"from app import create_app; create_app().run(port={port},threaded=True)")
            for i in range(100):
                if any(c.poll() is not None for c in children):
                    raise RuntimeError("Server startup failed")
                try:
                    urlopen("http://127.0.0.1:18551/health/ready").close()
                    urlopen("http://127.0.0.1:18552/health/live").close()
                    break
                except OSError:
                    time.sleep(.25)
            expiry=int(time.time())+600
            mac=hmac.digest(secret.encode(),f"cad-model-v1:local-test:rw:{expiry}".encode(),"sha256").hex()
            with sync_playwright() as pw:
                browser=pw.chromium.launch(channel="chrome",headless=True,args=["--enable-unsafe-swiftshader"])
                page=browser.new_page(viewport={"width":1440,"height":920},accept_downloads=True)
                errors=[]
                page.on("pageerror",lambda e:(errors.append(str(e)),print("ERROR",e,flush=True)))
                page.on("console",lambda msg:print(msg.text[:240],flush=True) if msg.type in ("error","warning") else None)
                page.set_default_timeout(20000)
                if model is not None:
                    page.add_init_script('localStorage.setItem("vectoplan.cad.model.v1:local:design_sample_pavillon",'+json.dumps(json.dumps(model))+');')
                # The sample is offline. Supply a test project only to the render panel.
                def fixture(route):
                    r=route.fetch()
                    route.fulfill(response=r,body=r.text().replace("CadRender.mount({tools,viewer,project,",
                        'CadRender.mount({tools,viewer:window.testViewport=viewer,project:{...project,coreProjectId:"local-test"},'))
                page.route("**/studio_visual.js*",fixture)
                def fixtures(route):
                    files={"vp-"+f.stem:f for f in (CAD.parent/"vectoplan-library/render_assets").glob("*.glb")}
                    key=route.request.url.split("/")[-1]
                    if key=="models":
                        route.fulfill(json={"items":[{**json.loads(v.with_suffix(".json").read_text(encoding="utf-8")),
                                                      "builtin":True} for v in files.values()]})
                    else:
                        route.fulfill(path=files[key],content_type="model/gltf-binary")
                page.route("**/visualization/models",fixtures)
                page.route("**/visualization/models/*",fixtures)
                page.goto(f"http://127.0.0.1:18552/cad?sample=1&design=pavillon&view=split#cad_access=rw.{expiry}.{mac}")
                page.locator("#studio-webgl canvas:not(.mesh-overlay)").first.wait_for()
                if "--brush" in sys.argv:
                    page.locator("button[data-space=model]").click()
                    page.locator("#studio-daylight").click()
                    page.wait_for_timeout(700)
                    page.screenshot(path=str(target/"daylight.png"))
                    page.locator("#studio-daylight").click()
                page.locator("[data-space=preview]").click()
                page.locator("[data-visual=scene]").click()
                if mode!="photo" or model:
                    page.get_by_label("Kamera",exact=True).select_option("persp")
                if model is not None:
                    page.get_by_label("Brennweite (mm)").fill("35")
                    page.get_by_label("Brennweite (mm)").press("Tab")
                    page.locator("[data-visual=light]").click()
                    page.locator("[data-sky=Abend]").click()
                    page.locator("#studio-sun").fill("51" if "--eye" in sys.argv else "124")
                    page.get_by_label("Sonnenhöhe (°)").fill("34" if "--eye" in sys.argv else "25")
                    page.get_by_label("Sonnenhöhe (°)").press("Tab")
                    page.locator("[data-visual=land]").click()
                    page.get_by_label("Boden",exact=True).select_option("grass")
                    page.get_by_label("Himmel",exact=True).select_option("cloudy")
                    page.get_by_label("Dachdeckung").select_option("roof")
                    page.locator("[data-visual=effects]").click()
                    page.get_by_label("Wärme").fill("14")
                    page.get_by_label("Belichtung (EV)").fill("0.3")
                    page.get_by_label("Belichtung (EV)").press("Tab")
                    page.mouse.move(840,510)
                    page.mouse.down()
                    page.mouse.move(710,485,steps=9)
                    page.mouse.up()
                    page.mouse.wheel(0,-1380)
                    page.wait_for_timeout(700)
                if "--plant" in sys.argv:
                    page.locator("[data-visual=library]").click()
                    page.wait_for_timeout(500)
                    page.screenshot(path=str(target/"before-planting.png"))
                    finishes=page.evaluate("window.testViewport().visual.siteMeshes().map(o=>o.userData.finish)")
                    assert "grass" in finishes,finishes
                    print("SITE",finishes,flush=True)
                    page.locator("#visual-tools button").filter(has_text="Grünflächen bepflanzen").click(timeout=4000)
                    page.get_by_label("Objekt",exact=True).wait_for()
                    page.wait_for_timeout(600)
                    page.screenshot(path=str(target/"library.png"))
                    page.mouse.move(840,510)
                    page.mouse.wheel(0,-890 if "--eye" in sys.argv else -250)
                    page.wait_for_timeout(450)
                if mode=="pano" or "--eye" in sys.argv:
                    if model:
                        page.locator("[data-visual=scene]").click()
                    eye = page.get_by_label("Kamerahöhe (m)")
                    eye.fill("1.65")
                    eye.press("Tab")
                    page.mouse.move(770,465)
                    page.mouse.wheel(0,(-1150 if "--plant" in sys.argv else -2040) if model else -2200)
                    page.wait_for_timeout(600)
                if "--brush" in sys.argv:
                    page.locator("[data-visual=library]").click()
                    tools=page.locator("#visual-tools")
                    def button(name):
                        return tools.get_by_role("button",name=name,exact=True)
                    def place(name):
                        button(name).click()
                        page.locator("canvas[data-visual-tool=place]").wait_for()
                    before=page.evaluate("testViewport().visual.objects.length")
                    place("Eiche")
                    page.mouse.move(1170,650)
                    page.wait_for_timeout(450)
                    page.screenshot(path=str(target/"placing.png"))
                    page.mouse.click(1170,650)
                    page.keyboard.press("Escape")
                    assert page.evaluate("testViewport().visual.objects.length")==before+1
                    button("Linie").click(timeout=4000)
                    place("Strauch")
                    page.mouse.click(355,673)
                    page.mouse.move(790,673)
                    page.wait_for_timeout(400)
                    page.screenshot(path=str(target/"row.png"))
                    page.mouse.click(790,673)
                    page.keyboard.press("Escape")
                    assert page.evaluate("testViewport().visual.objects.length")==before+2
                    assert page.evaluate("testViewport().visual.objects.at(-1).children.length")>=2
                    button("Auswählen").click()
                    page.mouse.click(1170,621)
                    assert tools.get_by_label("Objekt",exact=True).locator(":checked").inner_text()=="Eiche"
                    tools.get_by_label("Drehung (°)").fill("24")
                    tools.get_by_label("Drehung (°)").press("Tab")
                    page.wait_for_timeout(350)
                    page.screenshot(path=str(target/"object.png"))
                    page.locator("[data-visual=finish]").click()
                    before_obj=page.evaluate("testViewport().exportObj().length")
                    page.mouse.click(630,401)
                    print("PICK",tools.locator(".surface-pick").inner_text(),flush=True)
                    assert "Wand" in tools.locator(".surface-pick").inner_text()
                    button("Holz").click()
                    button("Fläche zurücksetzen").click()
                    page.mouse.click(630,401)
                    button("Klinker").click()
                    page.wait_for_timeout(400)
                    page.screenshot(path=str(target/"finish.png"))
                    page.mouse.click(909,755)
                    print("PICK",tools.locator(".surface-pick").inner_text(),flush=True)
                    button("Rasen").click()
                    button("Wildgras").click()
                    page.wait_for_timeout(450)
                    page.screenshot(path=str(target/"grass.png"))
                    assert tools.get_by_role("slider",name="Grashöhe").input_value()=="22"
                    page.locator("#visual-close").click()
                    page.wait_for_timeout(400)
                    assert page.evaluate("testViewport().exportObj().length")==before_obj
                    page.locator("button[data-space=model]").click()
                    page.wait_for_timeout(450)
                    page.locator("button[data-space=preview]").click()
                    page.wait_for_timeout(700)
                    names=page.evaluate("""async () => {
                        const data=await testViewport().visual.freeze().data;
                        const len=new DataView(data).getUint32(12,true);
                        const gltf=JSON.parse(new TextDecoder().decode(new Uint8Array(data,20,len)));
                        return gltf.materials.map(m=>m.name||"");
                    }""")
                    assert any("|brick|1|paint|edit|" in name for name in names),names
                    assert any("|grass|1|ground|edit|" in name for name in names),names
                    page.screenshot(path=str(target/"editor.png"))
                if "--layers" in sys.argv:
                    # Synthetic north-up Earth grid, a local static model, and a point light.
                    # Test the real Three.js importer and exporter without touching a project.
                    info = page.evaluate("""async () => {
                        const v=window.testViewport().visual;
                        const {data,groundY}=v.freeze();
                        const file=new File([await data],"pavilion.glb");
                        const obj=await v.asset(file);
                        obj.position.x+=12;
                        obj.scale.setScalar(.6);
                        const edge=[-60,0,60];
                        const grid=v.terrain({axisWorldX:edge,axisWorldZ:edge,heights:[0,0,0,0,.1,0,1,1,1]},
                            {renderGrid:()=>({cellSizeMm:1000}),toPlan:([x,z])=>[x,-z]});
                        const lamp=v.light(100,3000);
                        lamp.position.y=groundY+2.25;
                        const snapshot=v.freeze();
                        return [grid.geometry.index.count,v.objects.length,snapshot.lights[0].watts,
                            (await snapshot.data).byteLength > file.size];
                    }""")
                    assert info==[24,3,100,True],info
                    page.locator("[data-visual=land]").click()
                    page.get_by_label("Boden", exact=True).select_option("none")
                    page.locator("[data-visual=effects]").click()
                    page.get_by_label("Stil", exact=True).select_option("interior")
                page.locator("[data-output="+mode+"]").click()
                if "--brush" in sys.argv:
                    page.locator("#render-back").click()
                    assert page.locator("#studio-volume > #studio-webgl").count()==1
                    page.locator("[data-output="+mode+"]").click()
                if model and mode!="pano":
                    page.get_by_label("Format",exact=True).select_option("16:9")
                if mode=="film" or "--series" in sys.argv:
                    page.mouse.move(840,510)
                    page.mouse.down()
                    page.mouse.move(815 if model else 925,510,steps=6)
                    page.mouse.up()
                    page.locator("#visual-add").click()
                if "--series" in sys.argv:
                    page.get_by_role("combobox",name="Ausgabe",exact=True).select_option("series")
                if mode=="film":
                    page.get_by_label("Dauer (s)").fill("2" if model else "1")
                    page.get_by_label("Dauer (s)").press("Tab")
                default_quality = "standard" if model and mode!="film" else "draft"
                page.get_by_label("Qualität").select_option(os.getenv("RENDER_TEST_QUALITY", default_quality))
                page.wait_for_timeout(650)
                page.wait_for_function("""() => {
                    const frames=[...document.querySelectorAll('.visual-frame img')];
                    return frames.length && frames.every(img=>img.complete && img.naturalWidth===240);
                }""")
                assert page.locator("#visual-tools [role=tab]:visible").count()==5
                page.screenshot(path=str(target/f"cad-{mode}.png"))
                if "--eye" in sys.argv:
                    page.get_by_role("tab",name="Kamera",exact=True).click()
                    page.get_by_label("Kamerahöhe (m)").wait_for()
                    page.get_by_role("button",name="Augenhöhe · 1,65 m").click()
                    page.get_by_role("tab",name="Himmel",exact=True).click()
                    page.get_by_role("combobox",name="Himmel",exact=True).wait_for()
                    page.wait_for_timeout(450)
                    page.screenshot(path=str(target/"sky.png"))
                    page.get_by_role("tab",name="Ausgabe",exact=True).click()
                if preset:=os.getenv("RENDER_TEST_STYLE"):
                    page.locator(".render-panel:visible .style-choose").click()
                    page.locator("dialog.style-picker").wait_for()
                    page.wait_for_function("""() => {
                        const cards=[...document.querySelectorAll('dialog.style-picker img')];
                        return cards.length===14 && cards.every(img=>img.complete && img.naturalWidth>0);
                    }""")
                    page.screenshot(path=str(target/"styles.png"))
                    page.locator(f'dialog.style-picker [data-style="{preset}"]').click()
                    page.get_by_role("tab",name="Effekte",exact=True).click()
                    assert page.get_by_label("Stil",exact=True).input_value()==preset
                    page.wait_for_timeout(650)
                    if model and preset in ("night","dawn","twilight","realistic"):
                        assert page.evaluate("testViewport().visual.freeze().rooms.length")>0
                    page.screenshot(path=str(target/"styled.png"))
                    page.get_by_role("tab",name="Ausgabe",exact=True).click()
                start(SERVICE,"scripts/render_worker.py","--url",env["VISUALIZATION_INTERNAL_URL"])
                page.locator(".render-start").click()
                status=page.locator("#visual-tools [role=status]")
                for i in range(210):
                    page.wait_for_timeout(1000)
                    message=status.inner_text()
                    if i%5==0:print("STATUS",message,flush=True)
                    if "Fertig" in message:break
                    if not any(x in message for x in ("Wartet","Berechnung","übertragen")) and i>6:
                        raise AssertionError(message)
                assert "Fertig" in message,message
                if "--series" in sys.argv:
                    page.get_by_text("Serie · 2 von 2 fertig").wait_for(timeout=120000)
                    with page.expect_download() as first:
                        page.locator(".render-actions button").first.click()
                    first.value.save_as(target/"first.png")
                    page.get_by_title("Bild 2", exact=True).click()
                    page.get_by_text("Serie · 2 von 2 fertig").wait_for()
                page.get_by_role("button", name={"pano":"360° ansehen","photo":"Foto ansehen","film":"Film ansehen"}[mode]).click()
                dialog = page.locator("dialog.render-result")
                element = dialog.locator({"pano":"canvas","photo":"img","film":"video"}[mode])
                element.wait_for()
                if mode=="film":
                    from playwright.sync_api import expect
                    expect(element).to_have_js_property("readyState",4,timeout=20000)
                if mode=="pano":
                    element.press("ArrowRight")
                    element.press("+")
                page.wait_for_timeout(450)
                page.screenshot(path=str(target/f"viewer-{mode}.png"))
                if mode=="pano":
                    page.keyboard.press("Escape")
                else:
                    dialog.get_by_role("button",name="Schließen").click()
                dialog.wait_for(state="detached")
                with page.expect_download() as downloaded:
                    page.locator(".render-actions button").first.click()
                file=target/("render-"+mode+(".mp4" if mode=="film" else ".png"))
                downloaded.value.save_as(file)
                assert file.stat().st_size>1000
                if "--series" in sys.argv:
                    assert file.read_bytes()!=(target/"first.png").read_bytes()
                assert not errors,errors
                page.screenshot(path=str(target/f"cad-{mode}-result.png"))
                print("OK",file,flush=True)
                browser.close()
        finally:
            for child in reversed(children):
                child.terminate()
                child.wait()


if __name__=="__main__":
    run(sys.argv[1],Path(sys.argv[2]).resolve(),json.load(sys.stdin) if "--model" in sys.argv else None)
