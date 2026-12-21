"""Portable scene/job contract. Worker imports this module without Flask."""
import json
import math
import re
import struct
from uuid import uuid4

PROFILES = {
    "draft": (1280, 16, 3),
    "standard": (1920, 64, 6),
    "high": (3840, 256, 10),
    "ultra": (7680, 512, 12),
}
RATIOS = {"16:9": 16/9, "4:3": 4/3, "3:2": 1.5, "1:1": 1, "9:16": 9/16}
FINISHES = ["auto", "plaster", "wood", "concrete", "glass", "brick", "steel", "stone", "tile", "slate"]


def require(condition, label):
    if not condition:
        raise ValueError(f"Ungültig oder unvollständig – {label}")


def number(n, low, high, label):
    require(type(n) in (float, int) and low <= n <= high, label)
    return n


def vector(v, dims=3):
    require(isinstance(v, list) and len(v) == dims, "Koordinaten")
    return [number(x, -1e8, 1e8, "Koordinaten") for x in v]


def validate_glb(data):
    require(len(data) >= 28 and data[:4] == b"glTF", "GLB")
    version, length, size, kind = struct.unpack_from("<4I", data, 4)
    require(version == 2 and length == len(data) and kind == 0x4e4f534a
            and size <= 24*1024**2 and size + 28 <= length, "GLB-Kopf")
    doc = json.loads(data[20:20+size])
    require(isinstance(doc, dict) and doc.get("meshes") and len(doc.get("nodes", [])) <= 100000,
            "GLB-Geometrie")
    require(len(doc.get("buffers", [])) == 1 and not doc.get("animations"), "Statische Szene")
    for item in doc["buffers"] + doc.get("images", []):
        require(isinstance(item, dict) and "uri" not in item, "Nur eingebettete GLB-Daten")
    offset = 20 + size
    byte_count, marker = struct.unpack_from("<II", data, offset)
    require(marker == 0x004e4942 and byte_count == length-offset-8 and
            0 <= byte_count-doc["buffers"][0]["byteLength"] <= 3, "GLB-Binärdaten")
    for view in doc.get("bufferViews",[]):
        require(view.get("buffer") == 0 and view.get("byteOffset",0)>=0 and
                0 <= view["byteLength"] <= byte_count-view.get("byteOffset",0), "GLB-Datenbereich")
    require(sum(number(a["count"], 0, 30000000, "Geometrie") for a in doc["accessors"]) < 90000000,
            "Geometrieumfang")
    require(not doc.get("extensionsRequired") or set(doc["extensionsRequired"]) <=
            {"EXT_mesh_gpu_instancing", "KHR_materials_unlit", "KHR_mesh_quantization"}, "GLB-Erweiterungen")


def camera(c):
    require(c["type"] in ("orthographic", "perspective"), "Kameratyp")
    q = vector(c["quaternion"], 4)
    require(abs(sum(v*v for v in q) - 1) < .001, "Ausrichtung")
    return dict(type=c["type"], position=vector(c["position"]), quaternion=q,
                height=number(c["height"], .001, 1e6, "Bildhöhe"),
                fov=number(c["fov"], 1, 150, "Bildwinkel"),
                aspect=number(c["aspect"], .02, 50, "Seitenverhältnis"),
                shift=number(c.get("shift",0),-100,100,"Bildversatz"),
                focus=number(c.get("focus", 10), .001, 1e6, "Fokus"))


def expand_jobs(body):
    """Validate a whole selection before any of the photos enter the queue."""
    require(isinstance(body,dict), "Auftrag")
    if "series" not in body:
        return [normalize(body)]
    frames=body["series"]
    require(body.get("mode") in ("photo","pano") and isinstance(frames,list)
            and 1<=len(frames)<=16, "Bildserie")
    group=uuid4().hex
    jobs=[]
    for i,frame in enumerate(frames):
        require(isinstance(frame,dict), "Aufnahme")
        data=dict(body,shot=frame["shot"],cameras=[frame["camera"]])
        for key in ("azimuth","altitude","brightness"):
            if key in frame:
                data[key]=frame[key]
        jobs.append(dict(normalize(data),series=group,number=i+1,total=len(frames)))
    require(len({j["shot"] for j in jobs})==len(jobs), "Doppelte Kamera")
    return jobs


def normalize(d):
    require(isinstance(d, dict) and d.get("schema") == 1, "Auftragsversion")
    mode, quality = d["mode"], d["quality"]
    require(mode in ("photo", "film", "pano") and quality in PROFILES, "Ausgabe")
    width, samples, bounces = PROFILES[quality]
    cameras = d["cameras"]
    require(isinstance(cameras, list) and 1 <= len(cameras) <= 16, "Kameras")
    cameras = [camera(c) for c in cameras]
    require(mode != "film" or len(cameras) >= 2, "Film braucht mindestens zwei Kameras")
    require(mode != "film" or len({c["type"] for c in cameras}) == 1, "Einheitliche Filmprojektion")
    ratio = cameras[0]["aspect"] if d.get("ratio") == "view" else RATIOS[d.get("ratio", "16:9")]
    if mode == "pano":
        ratio = 2
    size = [max(2, round(width * min(1, ratio) / 2)*2), max(2, round(width / max(1, ratio) / 2)*2)]
    shot = d.get("shot", uuid4().hex)
    require(re.fullmatch(r"[a-zA-Z0-9_-]{1,80}", shot), "Aufnahme-ID")
    result = dict(schema=1, mode=mode, shot=shot, quality=quality, size=size, samples=samples,
                  bounces=bounces, cameras=cameras, origin=vector(d.get("origin", [0,0]), 2),
                  revision=str(d.get("revision", ""))[:80])
    for key, low, high, default in [
        ("shadowStrength", 0, 100, 72), ("reflection", 0, 100, 56), ("roomLight", 0, 200, 0),
        ("split", 0, 100, 50), ("stroke", 0, 100, 60),
        ("skyTurn", -180, 180, 0), ("skyLight", 0, 250, 100),
        ("grassHeight", 0, 40, 8), ("grassDensity", 0, 100, 65),
        ("grassBend", 0, 100, 40), ("grassWidth", 1, 12, 5), ("grassVariation", 0, 100, 36),
        ("azimuth", 0, 360, 40), ("altitude", -90, 90, 42), ("brightness", 0, 300, 100),
        ("groundY", -1e5, 1e5, 0), ("clouds", 0, 100, 15), ("fog", 0, 100, 0),
        ("exposure", -6, 6, 0), ("contrast", 0, 200, 100), ("saturation", 0, 200, 100),
        ("dof", 0, 100, 0), ("vignette", 0, 100, 5), ("softness", 0, 100, 10),
        ("duration", 1, 60, 5), ("warmth", -100, 100, 0), ("wetness", 0, 100, 0)]:
        result[key] = number(d.get(key, default), low, high, key)
    for key, choices in {"ground":["neutral","grass","sand","gravel","pavers","water","none"],
                         "roof":["auto","roof","slate","steel"], "sky":["clear","cloudy","overcast","dusk","dawn","twilight","night"], "fps":[24,30,60],
                         "transition":["smooth","linear","cut"], "finish":FINISHES,
                         "style":["natural","interior","mono","custom","realistic","day","dawn","twilight",
                                  "night","overcast","pencil","color","watercolor","hybrid"]}.items():
        result[key] = d.get(key, choices[0])
        require(result[key] in choices, key)
    rooms = d.get("rooms", [])
    require(isinstance(rooms, list) and len(rooms) <= 128, "Innenbeleuchtung")
    result["rooms"] = [vector(position) for position in rooms]
    lights = d.get("lights", [])
    require(isinstance(lights, list) and len(lights) <= 64, "Leuchten")
    result["lights"] = [dict(position=vector(l["position"]), watts=number(l["watts"], 1, 1e5, "Watt"),
                             kelvin=number(l["kelvin"], 1500, 10000, "Kelvin")) for l in lights]
    require(math.prod(size)*(round(result["duration"]*result["fps"]) if mode=="film" else 1)
            <= 12000000000, "Filmumfang reduzieren")
    return result
