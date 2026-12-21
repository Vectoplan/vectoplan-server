"""Trusted pull worker. Start one per GPU. Only the installed engine script is executed."""
import argparse
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
import tempfile
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from PIL import Image, ImageEnhance
import numpy as np
if __package__:
    from .illustration import illustrate
else:
    from illustration import illustrate

ROOT = Path(__file__).resolve().parents[1]


class LostJob(Exception):
    pass


class Gateway:
    def __init__(self, base, key):
        self.base = base.rstrip("/") + "/api/v1/worker/"
        self.key = key

    def send(self, route, body=None, lease=""):
        headers = {"X-Render-Key":self.key, "X-Render-Lease":lease}
        if isinstance(body, dict):
            headers["Content-Type"] = "application/json"
            body = json.dumps(body).encode()
        try:
            with urlopen(Request(self.base + route, data=body, headers=headers), timeout=45) as r:
                return r.read()
        except HTTPError as exc:
            if exc.code == 409:
                raise LostJob() from exc
            raise


def finish(file, spec, target, preview):
    with Image.open(file) as raw:
        image = raw.convert("RGB")
    if spec["warmth"] or spec["vignette"]:
        w,h = image.size
        x = np.linspace(-1,1,w,dtype=np.float32)**2
        y = np.linspace(-1,1,h,dtype=np.float32)**2
        t = spec["warmth"] * .0016
        tint = np.array([1+t,1,1-t], dtype=np.float32)
        pixels = np.asarray(image).copy()
        for i in range(0,h,128):
            gain = 1 - ((x + y[i:i+128,None]) * .5)**2 * (spec["vignette"]*.009)
            pixels[i:i+128] = np.clip(pixels[i:i+128]*gain[:,:,None]*tint,0,255)
        image = Image.fromarray(pixels)
    image = ImageEnhance.Contrast(image).enhance(spec["contrast"]/100)
    image = ImageEnhance.Color(image).enhance(0 if spec["style"]=="mono" else spec["saturation"]/100)
    image = illustrate(image,spec["style"],spec.get("stroke",60),spec.get("split",50))
    if target:
        image.save(target, compress_level=2)
    if preview:
        image.thumbnail((720,480))
        image.save(preview)
    return image


def run_job(gateway, task, args, folder):
    job, spec, lease = task["id"], task["spec"], task["lease"]
    def send(route, data=None):
        return gateway.send(job + "/" + route, data, lease)
    (folder/"scene.glb").write_bytes(send("scene"))
    (folder/"settings.json").write_text(json.dumps(spec), encoding="utf-8")
    film = spec["mode"] == "film"
    result = folder / ("output.mp4" if film else "output.png")
    script = ROOT / "src/rendering/blender/engine.py"
    cmd = [args.blender, "--background", "--factory-startup", "--disable-autoexec",
           "--python-exit-code","2","--python",str(script),"--",str(folder),args.device,str(args.gpu)]
    log = folder / "engine.log"
    progress = 3
    with log.open("wb") as stream:
        process = subprocess.Popen(cmd, cwd=folder, stdout=stream, stderr=subprocess.STDOUT)
        try:
            start = time.monotonic()
            last = 0
            previewed = False
            while process.poll() is None:
                now = time.monotonic()
                if now-start > args.timeout:
                    raise RuntimeError("Zeitlimit überschritten")
                if now-last >= 3:
                    p = folder/"progress"
                    if p.exists():
                        value = p.read_text().strip()
                        if value.isdigit():
                            progress = int(value)
                    send("heartbeat",dict(progress=progress))
                    last = now
                if not previewed and (folder/"draft.png").exists():
                    finish(folder/"draft.png",spec,None,folder/"preview.png")
                    send("preview",(folder/"preview.png").read_bytes())
                    previewed = True
                time.sleep(.4)
        finally:
            if process.poll() is None:
                process.kill()
                process.wait()
    if process.returncode:
        print(log.read_text(errors="replace")[-3500:], flush=True)
        raise RuntimeError("Blender konnte die Szene nicht rendern. GPU-Speicher und Worker-Protokoll prüfen.")
    send("heartbeat", dict(progress=90))
    preview = folder/"preview.png"
    if film:
        import imageio_ffmpeg
        video = imageio_ffmpeg.write_frames(str(result), tuple(spec["size"]), fps=spec["fps"],
                 codec="libx264", macro_block_size=1, output_params=["-movflags","+faststart"])
        video.send(None)
        try:
            total = round(spec["fps"]*spec["duration"])
            for index in range(total):
                if index % 8 == 0:
                    send("heartbeat",dict(progress=90+int(8*index/total)))
                frame = folder / f"{index:05}.png"
                image = finish(frame,spec,None,None)
                video.send(image.tobytes())
                frame.unlink()
                if index == 0:
                    image.thumbnail((720,480))
                    image.save(preview)
        finally:
            video.close()
    else:
        finish(folder/"00000.png",spec,result,preview)
    send("preview",preview.read_bytes())
    if result.stat().st_size > 256*1024**2:
        raise RuntimeError("Ausgabe über 256 MiB. Kürzere Dauer oder kleinere Auflösung wählen.")
    send("result",result.read_bytes())


def execute(gateway, task, args):
    try:
        with tempfile.TemporaryDirectory(prefix="vectoplan-render-") as tmp:
            run_job(gateway,task,args,Path(tmp))
    except LostJob:
        print("Auftrag abgebrochen oder neu vergeben.", flush=True)
    except Exception as exc:
        print("Renderfehler", repr(exc), flush=True)
        message = str(exc) if isinstance(exc, RuntimeError) else "Fehler im Render-Worker. Protokoll prüfen."
        gateway.send(task["id"]+"/failure",message.encode(),task["lease"])


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default=os.environ.get("VISUALIZATION_URL","http://127.0.0.1:8112"))
    parser.add_argument("--blender", default=os.getenv("BLENDER_BIN") or shutil.which("blender") or
                        "C:/Program Files/Blender Foundation/Blender 5.2/blender.exe")
    parser.add_argument("--gpu",type=int,default=0)
    parser.add_argument("--device",choices=("OPTIX","CUDA","HIP","METAL","ONEAPI","CPU"),default="OPTIX")
    parser.add_argument("--name",default=platform.node())
    parser.add_argument("--timeout",type=int,default=21600)
    parser.add_argument("--once",action="store_true")
    args = parser.parse_args()
    secret = os.getenv("VISUALIZATION_WORKER_SECRET","")
    if len(secret)<24 or not Path(args.blender).is_file():
        parser.error("VISUALIZATION_WORKER_SECRET oder Blender fehlt.")
    gateway = Gateway(args.url,secret)
    local = os.environ.get("VISUALIZATION_LOCAL_DIR")
    if local:
        import msvcrt
        lock = (Path(local)/"lock").open("a+b")
        lock.seek(0)
        msvcrt.locking(lock.fileno(),msvcrt.LK_NBLCK,1)
    cleanup_at = 0
    while not local or not (Path(local)/"stop").exists():
        try:
            if time.monotonic() > cleanup_at:
                gateway.send("cleanup",{})
                cleanup_at = time.monotonic()+3600
            payload = gateway.send("claim",{"worker":f"{args.name}-{args.device}-{args.gpu}"})
            if payload:
                task = json.loads(payload)
                print("Rendering",task["id"],task["spec"]["mode"],flush=True)
                execute(gateway,task,args)
            elif not args.once:
                time.sleep(2)
        except (OSError,URLError,LostJob) as exc:
            print("Verbindung zum Renderdienst:", exc, flush=True)
            if args.once:
                raise
            time.sleep(5)
        if args.once:
            return


if __name__ == "__main__":
    main()
