"""Deterministic, world-space tufts on planned lawns and near low cameras."""
import bpy
import numpy as np
from mathutils import Vector, Quaternion


def tint(name):
    parts=name.split("|")
    if len(parts)>=9 and parts[4]=="edit" and len(parts[5])==6:
        try:
            return tuple((int(parts[5][i:i+2],16)/255)**2.2 for i in (0,2,4))
        except ValueError:
            pass
    return (1,1,1)


def lawn_geometry(scene, general, level):
    """Use actual lawn triangles. Keep the optional background outside all design meshes."""
    triangles, bounds, paving, colours = [], [], [], []
    for ob in scene.objects:
        if ob.type != "MESH":
            continue
        names = [m.name for m in ob.data.materials if m and m.name.startswith("vp|")]
        if not names or any("|ground|" in n for n in names):
            continue
        world = ob.matrix_world
        site = any("|site|" in n for n in names)
        if general and not site:
            # Exclude buildings individually. The study batches each kind of
            # surface across all lots, so a single bounding box would hide entire streets.
            box = np.array([tuple(world @ Vector(p))[:2] for p in ob.bound_box])
            bounds.append((box.min(axis=0)-.025, box.max(axis=0)+.025))
        if site:
            grass = any(n.startswith("vp|grass|") for n in names)
            if not grass and not general:
                continue
            target = triangles if grass else paving
            mesh = ob.data
            mesh.calc_loop_triangles()
            for f in mesh.loop_triangles:
                face = [tuple(world @ mesh.vertices[i].co) for i in f.vertices]
                if grass or max(p[2] for p in face)>=level-.1:
                    target.append(face)
                    if grass:
                        colours.append(tint(names[0]))
    return (np.asarray(triangles,dtype=np.float32).reshape(-1,3,3), bounds,
            np.asarray(paving,dtype=np.float32).reshape(-1,3,3), np.asarray(colours,dtype=np.float32))


def foreground(tri, bounds, paving, candidates, ground, colours, base):
    """Increase density under a low camera without filling the whole fallback plane."""
    low, high = candidates.min(axis=0), candidates.max(axis=0)
    found = np.zeros(len(candidates),dtype=bool)
    surface = np.zeros((len(candidates),3),dtype=np.float32)
    tints = np.tile(np.array(base,dtype=np.float32),(len(candidates),1))
    if ground is not None:
        found[:] = True
        surface[:,:2] = candidates
        surface[:,2] = ground
        for start,end in bounds:
            if (start>high).any() or (end<low).any():
                continue
            found &= ~((candidates>=start)&(candidates<=end)).all(axis=1)
    # Restrict barycentric tests to overlapping triangles and points.
    def nearby(faces):
        return np.flatnonzero(((faces.min(axis=1)[:,:2]<=high)&(faces.max(axis=1)[:,:2]>=low)).all(axis=1))
    for face, lawn, index in [(tri[i],True,i) for i in nearby(tri)]+[(paving[i],False,i) for i in nearby(paving)]:
        a,b,c = face
        ab,ac = b-a,c-a
        det = ab[0]*ac[1]-ab[1]*ac[0]
        if abs(det)<.00001:
            continue
        ix = np.flatnonzero(((candidates>=face.min(axis=0)[:2])&(candidates<=face.max(axis=0)[:2])).all(axis=1))
        q = candidates[ix]-a[:2]
        u = (q[:,0]*ac[1]-q[:,1]*ac[0])/det
        v = (q[:,1]*ab[0]-q[:,0]*ab[1])/det
        mask = (u>=0)&(v>=0)&(u+v<=1)
        if lawn:
            tints[ix[mask]]=colours[index]
            surface[ix[mask]] = a+ab*u[mask,None]+ac*v[mask,None]
        found[ix[mask]] = lawn
    return surface[found],tints[found]


def grass(scene,s):
    if not s["grassHeight"] or not s["grassDensity"]:
        return
    rng = np.random.default_rng(413)
    near = []
    for camera in s["cameras"]:
        x,y,z = camera["position"]
        if abs(y-s["groundY"])>=10:
            continue
        if camera["type"]=="perspective" and s["mode"]!="pano":
            # Use the visible foreground. The grass immediately under the
            # camera is outside the frame of a horizontal architectural shot.
            a,b,c,w = camera["quaternion"]
            look = Quaternion((w,a,b,c)) @ Vector((0,0,-1))
            x += look.x*5
            z += look.z*5
        near.append((x,-z))
    ground=next((m.name for o in scene.objects if o.type=="MESH" for m in o.data.materials
                 if m and m.name.startswith("vp|") and "|ground|" in m.name), "")
    general = bool(near) and (ground.startswith("vp|grass|") if ground else s["ground"]=="grass")
    tri,bounds,paving,colours = lawn_geometry(scene,general,s["groundY"])
    if not len(tri) and not general:
        return
    density = s["grassDensity"]*.01
    limit = {"draft":50000,"standard":110000,"high":185000,"ultra":260000}[s["quality"]]
    points = np.empty((0,3),dtype=np.float32)
    hues = points.copy()
    areas = np.linalg.norm(np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]),axis=1)*.5
    total = areas.sum()
    if np.isfinite(total) and total>=.01:
        n = int(min(limit,total*380)*density)
        idx = rng.choice(len(tri),n,p=areas/total)
        chosen,hues = tri[idx],colours[idx]
        u,v = rng.random((2,n,1),dtype=np.float32)
        u = np.sqrt(u)
        points = (1-u)*chosen[:,0]+u*((1-v)*chosen[:,1]+v*chosen[:,2])
    # Scatter once across all keyframes. Do not regenerate blades for each video frame.
    for eye in near:
        budget = int(limit*density/len(near))
        if budget:
            candidates = rng.normal(eye,4.2,(budget,2)).astype(np.float32)
            extra,tones = foreground(tri,bounds,paving,candidates,s["groundY"] if general else None,colours,tint(ground))
            hues = np.vstack([hues,tones])
            points = np.vstack([points,extra])
    if not len(points):
        return
    roots=np.repeat(points,3,axis=0)
    count=len(roots)
    variation=s.get("grassVariation",36)*.01
    angle=rng.uniform(-np.pi,np.pi,count).astype(np.float32)
    height=(.98+(rng.random(count,dtype=np.float32)-.5)*(.35+variation))*s["grassHeight"]*.01
    width=np.minimum(height*.09,s.get("grassWidth",5)*.0005)
    side=np.column_stack([np.cos(angle),np.sin(angle),np.zeros(count,dtype=np.float32)])
    lean=height*(.55+.45*rng.random(count,dtype=np.float32))*s.get("grassBend",40)*.01
    bend=np.column_stack([(-np.sin(angle)+.31)*lean,np.cos(angle)*lean,height])
    roots[:,:2]+=rng.normal(0,.009,(count,2))
    mid=roots+bend*.22
    mid[:,2]+=height*.4
    rib=width[:,None]*side
    vertices=np.stack([roots-rib,roots+rib,mid-.65*rib,mid+.65*rib,roots+bend],axis=1)
    mesh=bpy.data.meshes.new("Rasenhalme")
    mesh.vertices.add(5*count)
    mesh.vertices.foreach_set("co",vertices.ravel())
    mesh.loops.add(9*count)
    indices=5*np.arange(count,dtype=np.int32)[:,None]+np.array([0,1,2,2,1,3,2,3,4],dtype=np.int32)
    mesh.loops.foreach_set("vertex_index",indices.ravel())
    mesh.polygons.add(3*count)
    mesh.polygons.foreach_set("loop_start",np.arange(0,9*count,3,dtype=np.int32))
    mesh.update(calc_edges=True)
    # Interpolate a darker root through a tapered blade to a sunlit tip.
    colours=np.repeat(hues,3,axis=0)*np.array([.112,.207,.035],dtype=np.float32)
    colours*=(.87+(rng.random((count,1),dtype=np.float32)-.35)*variation*1.65)
    rgba=np.ones((count,5,4),dtype=np.float32)
    rgba[:,:,:3]=colours[:,None,:]*np.array([.31,.31,.89,.89,1.58],dtype=np.float32)[None,:,None]
    attr=mesh.color_attributes.new(name="Halme",type="BYTE_COLOR",domain="POINT")
    attr.data.foreach_set("color",rgba.ravel())
    mat=bpy.data.materials.new("Grashalm")
    mat.use_nodes=True
    bsdf=next(node for node in mat.node_tree.nodes if node.type=="BSDF_PRINCIPLED")
    colour=mat.node_tree.nodes.new("ShaderNodeVertexColor")
    colour.layer_name="Halme"
    mat.node_tree.links.new(colour.outputs["Color"],bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value=.82
    mesh.materials.append(mat)
    scene.collection.objects.link(bpy.data.objects.new("Rasenhalme",mesh))
