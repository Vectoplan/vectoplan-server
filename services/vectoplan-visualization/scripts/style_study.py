"""Blender background script for the style library's own sample scene.
Pass a temporary directory after --. The CAD library generator must have run.
"""
import json
from pathlib import Path
import sys
import bpy
from mathutils import Vector

folder=Path(sys.argv[sys.argv.index("--")+1])
root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root/"src/rendering/blender"))
from surfaces import environment, texture

bpy.ops.wm.read_factory_settings(use_empty=True)
s=bpy.context.scene
s.render.engine="CYCLES"
devices=bpy.context.preferences.addons["cycles"].preferences
try:
    devices.compute_device_type="OPTIX"
    devices.refresh_devices()
    for device in devices.devices:
        device.use=device.type=="OPTIX"
    if any(d.use for d in devices.devices):
        s.cycles.device="GPU"
except (RuntimeError,TypeError):
    pass
s.cycles.samples=24
s.cycles.max_bounces=8
s.cycles.use_denoising=True
s.render.resolution_x=720
s.render.resolution_y=342
s.render.resolution_percentage=100
s.render.image_settings.file_format="PNG"
s.render.image_settings.color_mode="RGB"
s.view_settings.view_transform="AgX"


def mat(name,rgb,kind=None):
    material=bpy.data.materials.new(name)
    material.use_nodes=True
    shader=next(n for n in material.node_tree.nodes if n.type=="BSDF_PRINCIPLED")
    shader.inputs["Base Color"].default_value=(*rgb,1)
    if kind:
        texture(material,kind,1,0,kind=="grass")
    return material


def box(x,y,z,w,d,h,m):
    bpy.ops.mesh.primitive_cube_add(size=1,location=(x,y,z))
    obj=bpy.context.object
    obj.dimensions=(w,d,h)
    obj.data.materials.append(m)
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    bevel=obj.modifiers.new("Kante","BEVEL")
    bevel.width=.012
    bevel.segments=2


def asset(name,x,y,z=0,scale=1,rot=0):
    file=root.parent/"vectoplan-library/render_assets"/(name+".glb")
    bpy.ops.import_scene.gltf(filepath=str(file))
    obj=bpy.context.selected_objects[0]
    obj.location=(x,y,z)
    obj.scale*=scale
    obj.rotation_euler.z=rot


chalk=mat("Kalk",(.83,.79,.69))
dark=mat("Rahmen",(.033,.039,.041))
oak=mat("Eiche",(.41,.19,.076))
glass=mat("Fenster",(.87,.94,.98),"glass")
stone=mat("Platte",(.54,.51,.44))
lawn=mat("Grün",(.15,.26,.061),"grass")
box(0,0,-.055,300,300,.1,lawn)
box(0,-1,.065,14,10,.13,stone)
box(0,-.4,3.04,13,7.9,.38,chalk)
box(.74,.06,6.01,11.52,6.96,.28,chalk)
for level in range(2):
    k=level*3
    x=-6.22+level*1.52
    front=-3+level*.38
    box(.5,2.77,k+1.6,11.6,.18,2.84,chalk)
    box(x,0,k+1.6,.23,6,2.85,chalk)
    box(6.31,0,k+1.6,.23,6.85,2.88,chalk)
    box(1,.15,k+1.57,.14,5.8,2.9,chalk)
    box(x+1.18,front,k+1.58,2.46,.2,2.86,dark)
    for i in range(22):
        box(x+.035+i*.11,front-.115,k+1.58,.092,.08,2.86,oak)
    left=x+2.42
    box((left+6.23)/2,front,k+1.56,6.23-left,.018,2.8,glass)
    for j in range(8):
        box(left+(6.22-left)*j/7,front,k+1.56,.058,.099,2.81,dark)
    for j in range(5):
        box(2.87,.2,k+.47+j*.4,2.3,.44,.066,oak)
    asset("sofa",-1,-1.2,k+.23,1.22)
    asset("table",4,-1.5,k+.23)
    asset("chair",3,-1.9,k+.23,1,-1.57)
    asset("planter",.43,-2.16,k+.23)
for j in range(2):
    box(-.6,-6.51-j*1.05,.048,8.35,.93,.096,stone)
asset("oak",-8,-4,0,1.13)
asset("birch",-10,-1)
asset("maple",9,-2,0,.98)
asset("beech",11,3,0,1.31)
asset("redmaple",-6,6)
# Trees behind the observer and at the edge of the terrace also appear in the glazing.
asset("oak",7.7,-13,0,1.31)
asset("birch",2,-24,0,1.21)
asset("lime",10.8,-20,0,1.46)
asset("plane",-12,-8,0,1.22)
for j in range(13):
    asset(("spruce","fir","birch")[j%3],-28+4.5*j,14+2*(j%2),0,1+j%4*.19,j*2.39)
asset("shrub",-5.91,-4,.12,1.44)
asset("bench",-3.49,-4.88,.13)
for i in range(11):
    asset("ornamental",5.45+i*.41,-5.7,0,1+i%3*.38,i*.76)
for i in range(4):
    asset("box",-8+i*.94,-6.24,0,.98,i*.7)
bpy.ops.object.camera_add(location=(-7,-23,2.23))
s.camera=bpy.context.object
s.camera.data.lens=37
s.camera.rotation_euler=(Vector((0,-1,3.25))-s.camera.location).to_track_quat("-Z","Y").to_euler()
presets=json.loads((folder/"profiles.json").read_text(encoding="utf-8-sig"))
for name,values in presets.items():
    if "sky" not in values:
        continue
    for ob in list(s.objects):
        if ob.type=="LIGHT":
            bpy.data.objects.remove(ob,do_unlink=True)
    values.update(ground="none",lights=[],rooms=[[x,z,-y] for x in (-1.9,3.2,5) for z in (2.56,5.61) for y in (-1,.9)])
    environment(s,values)
    s.view_settings.exposure=values["exposure"]+(1.3 if name=="interior" else 0)
    s.render.filepath=str(folder/(name+".png"))
    bpy.ops.render.render(write_still=True)
