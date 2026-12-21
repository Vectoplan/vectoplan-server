"""Run with Blender 5.2 in background mode. Input is data, never a project script."""
import json
import math
from pathlib import Path
import sys
import bpy
from mathutils import Matrix, Vector, Quaternion

sys.path.insert(0,str(Path(__file__).parent))
from surfaces import prepare, environment
from meadow import grass

folder, backend, index = sys.argv[sys.argv.index("--")+1:]
folder = Path(folder)
spec = json.loads((folder/"settings.json").read_text())
scene = bpy.context.scene
bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete()
scene.render.engine = "CYCLES"
if backend != "CPU":
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = backend
    prefs.refresh_devices()
    devices = [d for d in prefs.devices if d.type == backend]
    active = devices[int(index)]
    for d in prefs.devices:
        d.use = d.id == active.id
    print("Rendering on",backend,active.name,flush=True)
    scene.cycles.device = "GPU"
scene.cycles.use_denoising = True
scene.cycles.denoiser = "OPTIX" if backend=="OPTIX" else "OPENIMAGEDENOISE"
scene.cycles.use_adaptive_sampling = True
scene.cycles.adaptive_threshold = {"draft":.12,"standard":.045,"high":.02,"ultra":.009}[spec["quality"]]
# Allow a camera ray to cross both faces of the glazing and still light the room.
scene.cycles.max_bounces = max(8 if spec["style"]=="interior" else 5,spec["bounces"])
scene.cycles.transmission_bounces = scene.cycles.max_bounces
scene.cycles.transparent_max_bounces = 16
scene.cycles.sample_clamp_indirect = 8
scene.render.use_persistent_data = True
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGB"
scene.render.image_settings.compression = 12
scene.render.resolution_percentage = 100
scene.view_settings.view_transform = "AgX"
scene.view_settings.exposure = spec["exposure"] + (1.3 if spec["style"]=="interior" else 0)
bpy.ops.import_scene.gltf(filepath=str(folder/"scene.glb"), import_pack_images=True)
for obj in list(scene.objects):
    if obj.type in ("CAMERA","LIGHT"):
        bpy.data.objects.remove(obj,do_unlink=True)
if not any(o.type == "MESH" for o in scene.objects):
    raise ValueError("Keine sichtbaren Flächen")
for key,value in dict(skyTurn=0,skyLight=100,grassHeight=8,grassDensity=65).items():
    spec.setdefault(key,value)
prepare(scene, spec)
environment(scene,spec)
if spec["style"]!="pencil":
    grass(scene,spec)
cam = bpy.data.cameras.new("VECTOPLAN")
eye = bpy.data.objects.new("Kamera",cam)
scene.collection.objects.link(eye)
scene.camera = eye
eye.rotation_mode = "QUATERNION"
cam.clip_start = .01
cam.clip_end = 100000
cam.sensor_fit = "VERTICAL"
cam.sensor_height = 24
cam.dof.use_dof = bool(spec["dof"]) and spec["mode"]!="pano"
cam.dof.aperture_fstop = 16 - spec["dof"]*.148
convert = Matrix.Rotation(math.pi/2,4,"X").to_quaternion()


def position(t):
    shots=spec["cameras"]
    # Allocate the same share of the film to every shot, including the last.
    f=min(len(shots)-1,int(t*len(shots))) if spec["transition"]=="cut" else t*(len(shots)-1)
    i=int(f)
    a,b=shots[i],shots[min(i+1,len(shots)-1)]
    u=f-i
    if spec["transition"]=="smooth":
        u=u*u*(3-2*u)

    def q(s):
        x,y,z,w=s["quaternion"]
        return Quaternion((w,x,y,z))
    def blend(key):
        return a[key]*(1-u)+b[key]*u
    eye.location=convert @ Vector(a["position"]).lerp(Vector(b["position"]),u)
    eye.rotation_quaternion=convert @ q(a).slerp(q(b),u)
    cam.dof.focus_distance=blend("focus")
    if spec["mode"]=="pano":
        # A spherical tour needs a level horizon even if the source CAD camera tilts.
        forward=eye.rotation_quaternion @ Vector((0,0,-1))
        forward.z=0
        if forward.length<.00001:
            forward=Vector((0,1,0))
        eye.rotation_quaternion=forward.to_track_quat("-Z","Y")
        cam.type="PANO"
        cam.panorama_type="EQUIRECTANGULAR"
    elif a["type"]=="orthographic":
        cam.type="ORTHO"
        cam.ortho_scale=blend("height")
    else:
        cam.type="PERSP"
        cam.shift_y=blend("shift")
        cam.lens=cam.sensor_height/(2*math.tan(math.radians(blend("fov"))/2))


def render(target, size, samples):
    scene.render.resolution_x,scene.render.resolution_y=size
    scene.cycles.samples=samples
    scene.render.filepath=str(target)
    bpy.ops.render.render(write_still=True)


position(0)
w,h=spec["size"]
scale=min(1,640/max(w,h))
render(folder/"first.png",(max(4,int(w*scale)),max(4,int(h*scale))),3)
(folder/"first.png").replace(folder/"draft.png")
total=round(spec["duration"]*spec["fps"]) if spec["mode"]=="film" else 1
for frame in range(total):
    (folder/"progress").write_text(str(12+int(77*frame/total)))
    position(frame/max(1,total-1))
    render(folder/f"{frame:05}.png",(w,h),spec["samples"])
