"""Metric shader layers on imported glTF materials and procedural daylight."""
import bpy
import math
from pathlib import Path
from mathutils import Vector

ASSETS=Path(__file__).resolve().parents[3]/"assets"

COLORS = {
    "roof": (.46,.115,.049), "grass": (.175,.245,.068), "sand": (.52,.40,.245), "gravel": (.21,.19,.16),
    "neutral": (.38,.38,.35), "pavers": (.32,.31,.29), "water": (.02,.1,.14),
    "wood": (.38,.18,.075), "plaster": (.76,.74,.68), "brick": (.44,.10,.045),
    "stone": (.38,.32,.28), "concrete": (.39,.38,.355), "slate": (.07,.08,.105),
    "tile": (.54,.48,.43), "steel": (.35,.39,.42), "glass": (.75,.89,.97)
}


def node(tree, kind):
    return tree.nodes.new("ShaderNode"+kind)


SCALES={"grass":2.5,"asphalt":2.5,"pavers":2.8,"gravel":2.6,"plaster":3.5,"roof":2.2,"concrete":3}


def pbr(tree,inputs,kind,vector,replace,edited=False):
    def layer(key):
        tex=node(tree,"TexImage")
        tex.image=bpy.data.images.load(str(ASSETS/f"{kind}_{key}.jpg"),check_existing=True)
        if key!="diff":
            tex.image.colorspace_settings.name="Non-Color"
        if not edited and kind in ("concrete","plaster"):
            tex.projection="BOX"
            tex.projection_blend=.12
        tree.links.new(vector,tex.inputs["Vector"])
        return tex.outputs["Color"]

    base=inputs["Base Color"]
    colour=layer("diff")
    if edited:
        mix=node(tree,"MixRGB")
        mix.blend_type="MULTIPLY"
        mix.inputs[0].default_value=1
        mix.inputs[1].default_value=base.default_value
        tree.links.new(colour,mix.inputs[2])
        tree.links.new(mix.outputs[0],base)
        normal=node(tree,"NormalMap")
        tree.links.new(layer("nor_gl"),normal.inputs["Color"])
        tree.links.new(normal.outputs[0],inputs["Normal"])
        return
    if replace:
        if kind=="grass":
            mix=node(tree,"MixRGB")
            mix.blend_type="MULTIPLY"
            mix.inputs[0].default_value=1
            mix.inputs[2].default_value=(1.68,1.52,1.14,1)
            tree.links.new(colour,mix.inputs[1])
            colour=mix.outputs[0]
        tree.links.new(colour,base)
    else:
        multiply=node(tree,"MixRGB")
        multiply.blend_type="MULTIPLY"
        multiply.inputs[0].default_value=.28 if kind=="plaster" else .48
        if base.links:
            tree.links.new(base.links[0].from_socket,multiply.inputs[1])
        else:
            multiply.inputs[1].default_value=base.default_value
        tree.links.new(colour,multiply.inputs[2])
        tree.links.new(multiply.outputs[0],base)
    rough=node(tree,"Math")
    rough.operation="MAXIMUM"
    rough.inputs[1].default_value=.79 if kind=="grass" else .45
    tree.links.new(layer("rough"),rough.inputs[0])
    tree.links.new(rough.outputs[0],inputs["Roughness"])
    # The CAD planes have no UV tangent basis. Perturb their world normals in
    # the projection plane instead of interpreting the RGB texture as colour.
    delta=node(tree,"VectorMath")
    delta.operation="SUBTRACT"
    delta.inputs[1].default_value=(.5,.5,1)
    tree.links.new(layer("nor_gl"),delta.inputs[0])
    strength=node(tree,"VectorMath")
    strength.operation="SCALE"
    strength.inputs["Scale"].default_value=.32 if kind=="plaster" else 1.15
    tree.links.new(delta.outputs[0],strength.inputs[0])
    normal=node(tree,"VectorMath")
    normal.operation="ADD"
    tree.links.new(node(tree,"NewGeometry").outputs["Normal"],normal.inputs[0])
    tree.links.new(strength.outputs[0],normal.inputs[1])
    tree.links.new(normal.outputs[0],inputs["Normal"])


def texture(mat, kind, scale, wet=0, override=False, edit=None, reflection=56):
    tree=mat.node_tree
    shader=next((n for n in tree.nodes if n.type=="BSDF_PRINCIPLED"),None)
    if not shader:
        return
    inputs=shader.inputs
    base=inputs["Base Color"]
    if override and kind in COLORS:
        for link in list(base.links):
            tree.links.remove(link)
        base.default_value=(*COLORS[kind],1)
    if kind in ("glass","water"):
        inputs["Transmission Weight"].default_value=.97 if kind=="glass" else .45
        inputs["IOR"].default_value=1.5 if kind=="glass" else 1.333
        inputs["Roughness"].default_value=.009 if kind=="glass" else .09
        for key in ("Alpha","Base Color"):
            for link in list(inputs[key].links):
                tree.links.remove(link)
        inputs["Alpha"].default_value=1
        if not edit:
            base.default_value=(*COLORS[kind],1)
        if kind=="glass":
            # The editor uses a metallic preview. Use an actual dielectric in Cycles.
            # A second low-roughness coat represents the outer reflecting pane.
            inputs["Metallic"].default_value=0
            inputs["Transmission Weight"].default_value=1
            inputs["Specular IOR Level"].default_value=.22+.006*reflection
            inputs["Coat Weight"].default_value=reflection*.01
            inputs["Coat IOR"].default_value=1.78
            inputs["Coat Roughness"].default_value=edit[0]/100 if edit else .016
            # Keep visibility through thin architectural panes and transmit sunlight.
            output=next(n for n in tree.nodes if n.type=="OUTPUT_MATERIAL")
            mix=node(tree,"MixShader")
            rays=node(tree,"LightPath")
            transparent=node(tree,"BsdfTransparent")
            tree.links.new(rays.outputs["Is Shadow Ray"],mix.inputs[0])
            tree.links.new(shader.outputs[0],mix.inputs[1])
            tree.links.new(transparent.outputs[0],mix.inputs[2])
            tree.links.new(mix.outputs[0],output.inputs[0])
            return
    if kind in ("grass","sand","gravel","pavers","plaster","brick","concrete","roof"):
        inputs["Roughness"].default_value=.94 if kind=="grass" else .79
        inputs["Specular IOR Level"].default_value=.04 if kind=="grass" else .27
    if not edit and kind=="steel" and "|site|" in mat.name:
        # Fine horizontal folds in the coated steel of the garage doors.
        inputs["Metallic"].default_value=.55
        inputs["Roughness"].default_value=.35
        seams=node(tree,"TexWave")
        seams.bands_direction="Z"
        seams.inputs["Scale"].default_value=2*math.pi/(.125*20)
        tree.links.new(node(tree,"NewGeometry").outputs["Position"],seams.inputs["Vector"])
        profile=node(tree,"Math")
        profile.operation="POWER"
        profile.inputs[1].default_value=8
        tree.links.new(seams.outputs["Fac"],profile.inputs[0])
        bump=node(tree,"Bump")
        bump.inputs["Distance"].default_value=.003
        tree.links.new(profile.outputs[0],bump.inputs["Height"])
        tree.links.new(bump.outputs[0],inputs["Normal"])
        return
    if kind=="steel":
        inputs["Metallic"].default_value=.92
        inputs["Roughness"].default_value=.26
    if wet and kind in ("asphalt","pavers","concrete","gravel","stone","tile","wood","slate","brick"):
        inputs["Coat Weight"].default_value=wet/175
        inputs["Coat Roughness"].default_value=.14
    if kind in ("neutral","steel","plain","paint"):
        return
    tex=node(tree,"TexCoord")
    mapping=node(tree,"Mapping")
    if edit:
        # The editor supplies projected UVs in metres. Blender flips V on glTF import.
        uv=node(tree,"VectorMath")
        uv.operation="MULTIPLY_ADD"
        uv.inputs[1].default_value=(1,-1,1)
        uv.inputs[2].default_value=(0,1,0)
        tree.links.new(tex.outputs["UV"],uv.inputs[0])
        mapping.inputs["Rotation"].default_value[2]=-math.radians(edit[1])
        tree.links.new(uv.outputs[0],mapping.inputs[0])
    else:
        tree.links.new(tex.outputs["Object"],mapping.inputs[0])
    mapping.inputs["Scale"].default_value=tuple(k/max(.03,scale) for k in ((2,30,4) if kind=="wood" else (1,1,1)))
    noise=node(tree,"TexNoise")
    noise.inputs["Scale"].default_value={"grass":13,"gravel":24,"water":2,"plaster":110}.get(kind,4)
    noise.inputs["Detail"].default_value=5
    tree.links.new(mapping.outputs[0],noise.inputs["Vector"])
    tone=node(tree,"ValToRGB")
    tint=.48 if kind in ("grass","gravel","wood") else .83
    tone.color_ramp.elements[0].color=(tint,tint,tint,1)
    tone.color_ramp.elements[1].color=(1.1,1.1,1.1,1)
    tree.links.new(noise.outputs["Fac"],tone.inputs[0])
    pattern=tone.outputs[0]
    height=noise.outputs["Fac"]
    if kind=="grass":
        for frequency,contrast in ((.09,.46),(.83,.45),(4,.32)):
            patch=node(tree,"TexNoise")
            patch.inputs["Scale"].default_value=frequency
            patch.inputs["Detail"].default_value=3
            patch.inputs["Roughness"].default_value=.65
            tree.links.new(mapping.outputs[0],patch.inputs[0])
            layer=node(tree,"MixRGB")
            layer.blend_type="MULTIPLY"
            layer.inputs[0].default_value=1
            variation=node(tree,"ValToRGB")
            ramp=variation.color_ramp
            ramp.elements[0].position=.28
            ramp.elements[1].position=.72
            ramp.elements[0].color=(1-contrast,1-contrast*.82,1-contrast*.97,1)
            ramp.elements[1].color=(1+contrast,1+contrast*.45,1+contrast*.25,1)
            tree.links.new(patch.outputs["Fac"],variation.inputs[0])
            tree.links.new(pattern,layer.inputs[1])
            tree.links.new(variation.outputs[0],layer.inputs[2])
            pattern=layer.outputs[0]
    if kind=="roof":
        # Rows follow the slope. Along-ridge spacing is measured in metres.
        geom=node(tree,"NewGeometry")
        cross=node(tree,"VectorMath")
        cross.operation="CROSS_PRODUCT"
        cross.inputs[1].default_value=(0,0,1)
        tree.links.new(geom.outputs["True Normal"],cross.inputs[0])
        unit=node(tree,"VectorMath")
        unit.operation="NORMALIZE"
        tree.links.new(cross.outputs[0],unit.inputs[0])
        gradient=node(tree,"VectorMath")
        gradient.operation="CROSS_PRODUCT"
        tree.links.new(unit.outputs[0],gradient.inputs[0])
        tree.links.new(geom.outputs["True Normal"],gradient.inputs[1])
        vec=node(tree,"CombineXYZ")
        for i,axis in enumerate([unit,gradient]):
            dot=node(tree,"VectorMath")
            dot.operation="DOT_PRODUCT"
            tree.links.new(axis.outputs[0],dot.inputs[0])
            tree.links.new(geom.outputs["Position"],dot.inputs[1])
            tree.links.new(dot.outputs["Value"],vec.inputs[i])
        roof_coords=mapping.outputs[0] if edit else vec.outputs[0]
        rows=node(tree,"TexBrick")
        rows.inputs["Scale"].default_value=1
        rows.inputs["Brick Width"].default_value=.23
        rows.inputs["Row Height"].default_value=.335
        rows.inputs["Mortar Size"].default_value=.006
        rows.inputs["Color1"].default_value=(.82,.77,.71,1)
        rows.inputs["Color2"].default_value=(1.15,1.08,1.05,1)
        rows.inputs["Mortar"].default_value=(.26,.22,.21,1)
        rows.offset=0
        tree.links.new(roof_coords,rows.inputs[0])
        wave=node(tree,"TexWave")
        wave.inputs["Scale"].default_value=2*math.pi/(.23*20)
        tree.links.new(roof_coords,wave.inputs["Vector"])
        ridge=node(tree,"MixRGB")
        ridge.inputs[0].default_value=.4
        tree.links.new(rows.outputs[0],ridge.inputs[1])
        tree.links.new(wave.outputs[0],ridge.inputs[2])
        pattern=rows.outputs[0]
        height=ridge.outputs[0]
    if kind in SCALES:
        metres=node(tree,"VectorMath")
        metres.operation="SCALE"
        metres.inputs["Scale"].default_value=1/SCALES[kind]
        coords=vec.outputs[0] if kind=="roof" else node(tree,"NewGeometry").outputs["Position"]
        tree.links.new(mapping.outputs[0] if edit else coords,metres.inputs[0])
        pbr(tree,inputs,kind,metres.outputs[0],override or kind in ("asphalt","grass","pavers","gravel"),bool(edit))
        if kind not in ("grass","roof"):
            return
    if kind in ("tile","brick","slate"):
        brick=node(tree,"TexBrick")
        brick.inputs["Scale"].default_value=1
        brick.inputs["Brick Width"].default_value=.26 if kind=="brick" else .5
        brick.inputs["Row Height"].default_value=.075 if kind=="brick" else .25
        brick.inputs["Mortar Size"].default_value=.004
        brick.inputs["Mortar"].default_value=(.24,.24,.24,1)
        brick.inputs["Color2"].default_value=(.85,.85,.85,1)
        tree.links.new(pattern,brick.inputs["Color1"])
        if kind=="brick" and not edit:
            # Project on the dominant wall axes, without relying on CAD UVs.
            sep=node(tree,"SeparateXYZ")
            tree.links.new(mapping.outputs[0],sep.inputs[0])
            add=node(tree,"Math")
            add.operation="ADD"
            tree.links.new(sep.outputs[0],add.inputs[0])
            tree.links.new(sep.outputs[1],add.inputs[1])
            combine=node(tree,"CombineXYZ")
            tree.links.new(add.outputs[0],combine.inputs[0])
            tree.links.new(sep.outputs[2],combine.inputs[1])
            tree.links.new(combine.outputs[0],brick.inputs[0])
        else:
            tree.links.new(mapping.outputs[0],brick.inputs[0])
        pattern=brick.outputs["Color"]
        height=pattern
    multiply=node(tree,"MixRGB")
    multiply.blend_type="MULTIPLY"
    multiply.inputs[0].default_value=1
    if base.links:
        tree.links.new(base.links[0].from_socket,multiply.inputs[1])
    else:
        multiply.inputs[1].default_value=base.default_value
    tree.links.new(pattern,multiply.inputs[2])
    tree.links.new(multiply.outputs[0],base)
    bump=node(tree,"Bump")
    bump.inputs["Strength"].default_value=.36
    bump.inputs["Distance"].default_value={"roof":.085,"water":.14,"grass":.056,"gravel":.055,"plaster":.001}.get(kind,.009)
    tree.links.new(height,bump.inputs["Height"])
    if inputs["Normal"].links:
        tree.links.new(inputs["Normal"].links[0].from_socket,bump.inputs["Normal"])
    tree.links.new(bump.outputs[0],inputs["Normal"])


def prepare(scene,s):
    seen=set()
    for obj in scene.objects:
        if obj.type!="MESH":
            continue
        if any(m and "|roof|" in m.name and "|edit|" not in m.name for m in obj.data.materials):
            # The CAD roof body also contains gables, soffits and narrow end faces.
            normals=obj.matrix_world.to_3x3().inverted_safe().transposed()
            sides=[p for p in obj.data.polygons if abs((normals @ p.normal).normalized().z)<.28]
            if sides:
                gable=bpy.data.materials.new("Giebel")
                gable.use_nodes=True
                texture(gable,"plaster",1,0,True)
                obj.data.materials.append(gable)
                for p in sides:
                    p.material_index=len(obj.data.materials)-1
        for mat in obj.data.materials:
            if not mat or mat in seen or not mat.name.startswith("vp|"):
                continue
            seen.add(mat)
            pieces=mat.name.split("|")
            if len(pieces)<4:
                continue
            _,kind,scale,*_=pieces
            try:
                scale=float(scale)
            except ValueError:
                continue
            if not math.isfinite(scale):
                continue
            if len(pieces)>=9 and pieces[4]=="edit":
                # Colour and metallic response travel as ordinary glTF PBR values.
                try:
                    rough,turn=map(float,pieces[6:8])
                except ValueError:
                    continue
                if not (0<=rough<=100 and -180<=turn<=180 and .25<=scale<=5):
                    continue
                texture(mat,kind,scale,s["wetness"],edit=(rough,turn),reflection=s.get("reflection",56))
                for shader in mat.node_tree.nodes:
                    if shader.type=="BSDF_PRINCIPLED":
                        sock=shader.inputs["Roughness"]
                        for link in list(sock.links):
                            mat.node_tree.links.remove(link)
                        sock.default_value=rough/100
                continue
            override=pieces[3] not in ("site","ground") and s["finish"]!="auto" and kind not in ("glass","steel","water","grass")
            finish=s["finish"] if override else kind
            if pieces[3]=="roof" and s["roof"]!="auto":
                finish=s["roof"]
                override=True
            elif pieces[3]=="roof" and not override and kind not in ("slate","steel","metal","glass","concrete"):
                finish="roof"
            if pieces[3]=="ground":
                override=True
            texture(mat,finish,scale,s["wetness"],override,reflection=s.get("reflection",56))


def light(scene,name,kind,position,energy,color):
    data=bpy.data.lights.new(name,kind)
    data.energy=energy
    data.color=color
    obj=bpy.data.objects.new(name,data)
    scene.collection.objects.link(obj)
    obj.location=position
    return obj


def environment(scene,s):
    az,el=map(math.radians,(s["azimuth"],s["altitude"]))
    direction=Vector((math.cos(az)*math.cos(el),-math.sin(az)*math.cos(el),math.sin(el)))
    clouds=max(s["clouds"]/100,{"clear":0,"cloudy":.48,"overcast":.94,"dusk":.32,"dawn":.21,"twilight":.42,"night":.1}[s["sky"]])
    power=s["brightness"]/100
    low=max(0,1-max(0,el)*2)
    contrast=s.get("shadowStrength",72)/100
    night=s["sky"]=="night"
    solar=(6.3-6.02*clouds)*min(1,max(0,el)*9)
    if night:
        direction=Vector((math.cos(az),-math.sin(az),.488)).normalized()
    sun=light(scene,"Mond" if night else "Sonne","SUN",direction*100,
              (.32 if night else solar)*power*contrast*1.52,
              (.36,.56,1) if night else (1,.94-.41*low,.86-.62*low))
    sun.rotation_euler=(-direction).to_track_quat("-Z","Y").to_euler()
    sun.data.angle=math.radians(.53+s["softness"]*.022+clouds**3*4.5)
    world=bpy.data.worlds.new("Himmel")
    world.use_nodes=True
    scene.world=world
    tree=world.node_tree
    # Rotate the panorama with the sun. The view and illumination use the same HDR.
    coords=node(tree,"TexCoord")
    mapped=node(tree,"Mapping")
    # Three maps longitude with atan2(z,x). Blender uses -atan2(y,x) after
    # (x,y,z) -> (x,-z,y). Generated points outwards on a world shader.
    mapped.inputs["Rotation"].default_value[2]=-az-math.radians(s["skyTurn"])
    tree.links.new(coords.outputs["Generated"],mapped.inputs["Vector"])
    sky=node(tree,"TexEnvironment")
    sky.image=bpy.data.images.load(str(ASSETS/(s["sky"]+".hdr")),check_existing=True)
    tree.links.new(mapped.outputs[0],sky.inputs[0])
    mix=node(tree,"MixRGB")
    mix.inputs[0].default_value=s["clouds"]*.0038
    mix.inputs[2].default_value=(.034,.051,.097,1) if night else (.65,.71,.83,1)
    # Avoid adding a second hard shadow from the sun recorded in the HDR.
    # Preserve the unclipped sky in the camera and reflections.
    peaks=node(tree,"VectorMath")
    peaks.operation="MINIMUM"
    peaks.inputs[1].default_value=(2,2,2)
    tree.links.new(sky.outputs[0],peaks.inputs[0])
    radiance=node(tree,"MixRGB")
    rays=node(tree,"LightPath")
    tree.links.new(rays.outputs["Is Diffuse Ray"],radiance.inputs[0])
    background=sky.outputs[0]
    if night:
        # Sample angular stars per camera ray instead of magnifying panorama texels.
        cells=node(tree,"TexVoronoi")
        cells.inputs["Scale"].default_value=247
        tree.links.new(mapped.outputs[0],cells.inputs[0])
        stars=node(tree,"MapRange")
        stars.inputs["From Max"].default_value=.058
        stars.inputs["To Min"].default_value=2.3
        stars.inputs["To Max"].default_value=0
        tree.links.new(cells.outputs["Distance"],stars.inputs[0])
        add=node(tree,"MixRGB")
        add.blend_type="ADD"
        tree.links.new(stars.outputs[0],add.inputs[0])
        tree.links.new(background,add.inputs[1])
        luminance=node(tree,"RGBToBW")
        tree.links.new(cells.outputs["Color"],luminance.inputs[0])
        tree.links.new(luminance.outputs[0],add.inputs[2])
        background=add.outputs[0]
    tree.links.new(background,radiance.inputs[1])
    diffuse=node(tree,"VectorMath")
    diffuse.operation="SCALE"
    diffuse.inputs["Scale"].default_value=1.18-.74*contrast*(1-clouds**4)
    tree.links.new(peaks.outputs[0],diffuse.inputs[0])
    tree.links.new(diffuse.outputs[0],radiance.inputs[2])
    tree.links.new(radiance.outputs[0],mix.inputs[1])
    bg=next(n for n in tree.nodes if n.type=="BACKGROUND")
    tree.links.new(mix.outputs[0],bg.inputs[0])
    bg.inputs[1].default_value=power*(.92+.45*clouds)*s["skyLight"]/100*(.08 if el<0 and s["sky"] not in ("night","twilight") else 1)
    if s["fog"]:
        volume=node(tree,"VolumeScatter")
        volume.inputs["Density"].default_value=s["fog"]*.00004
        output=next(n for n in tree.nodes if n.type=="OUTPUT_WORLD")
        tree.links.new(volume.outputs[0],output.inputs["Volume"])
    # Soft ceiling lights immediately behind CAD windows, independent of user lamps.
    if s.get("roomLight"):
        for i,(x,y,z) in enumerate(s.get("rooms",[])):
            watts=s["roomLight"]*(.09+.59*((i*17)%13)/12)
            lamp=light(scene,"Innenlicht","AREA",(x,-z,y+.22),watts,(1,.52+.025*(i%4),.236))
            lamp.data.size=.65
            lamp.visible_transmission=False
            lamp.visible_glossy=False
    for item in s["lights"]:
        x,y,z=item["position"]
        t=min(1,max(0,(item["kelvin"]-1800)/4800))
        lamp=light(scene,"Leuchte","POINT",(x,-z,y),item["watts"],(1,.38+.62*t,.12+.88*t))
        lamp.data.shadow_soft_size=.16
    kind=s["ground"]
    if kind!="none" and not any("|ground|" in m.name for m in bpy.data.materials):
        bpy.ops.mesh.primitive_plane_add(size=10000,location=(0,0,s["groundY"]))
        ground=bpy.context.object
        mat=bpy.data.materials.new("Boden")
        mat.use_nodes=True
        ground.data.materials.append(mat)
        texture(mat,kind,1,s["wetness"],True)
