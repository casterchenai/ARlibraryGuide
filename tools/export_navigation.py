"""Blender -b --disable-autoexec scene.blend --python-exit-code 1 -P tools/export_navigation.py
Convert the trusted cuboid model to millimetre instances. Never export textures or metadata.
"""
import bpy, json, math
from pathlib import Path
from mathutils import Vector

root = Path(__file__).resolve().parents[1]/"app/assets/www"
scene = bpy.context.scene.objects
layout = json.loads((root/"shelves.json").read_text(encoding="utf8"))
parts, pillars = [], []
def rgb(mat):
    return sum(round(max(0,min(1,v))**(1/2.2)*255) << (16-8*i)
               for i,v in enumerate(mat.diffuse_color[:3]))
def point(v):
    return (v.x,v.z,-v.y)
def boxes(obj, cabinet="", level=0):
    mesh = obj.data
    assert len(mesh.vertices)%8 == 0 and len(mesh.polygons)*8 == len(mesh.vertices)*6
    for i in range(0,len(mesh.vertices),8):
        vs=[point(obj.matrix_world @ mesh.vertices[k].co) for k in range(i,i+8)]
        lo=list(map(min,zip(*vs)))
        hi=list(map(max,zip(*vs)))
        assert all(min(abs(v[j]-lo[j]),abs(v[j]-hi[j]))<1e-5 for v in vs for j in range(3))
        center=[round((a+b)*500) for a,b in zip(lo,hi)]
        size=[round((b-a)*1000) for a,b in zip(lo,hi)]
        assert min(size)>0
        face=mesh.polygons[i//8*6]
        parts.append([cabinet,level,*center,*size,rgb(mesh.materials[face.material_index])])

for s in layout["shelves"]:
    key=s["id"]
    parent=scene[key]
    x,y,z=point(parent.matrix_world.translation)
    assert abs(y)<.001 and abs(x-s["x"])<.001 and abs(z-s["z"])<.001
    front=parent.matrix_world.to_quaternion() @ Vector((0,-1,0))
    assert round(math.degrees(math.atan2(front.x,-front.y)))%360 == s["rot"]
    assert list(parent["levelBays"])==s["levelBays"]
    assert all(parent[k]==s[k] for k in ("width","height","depth","levels"))
    boxes(scene[key+" 框"],key)
    for i in range(1,s["levels"]+1):
        boxes(scene[f"{key}-L{i}"],key,i)
for o in scene:
    if o.type!="MESH":continue
    if o.name.startswith("柱位假设 "):
        pillars.append([*point(o.matrix_world.translation),o.dimensions.x/2,o.dimensions.z])
    elif o.name.startswith(("地坪 ·","窗侧和后墙 ·","自助设备 ·")) or (o.parent and o.parent.name in ("T01","T02")):
        boxes(o)
assert len(pillars)==4 and len({tuple(p[:2]) for p in parts if p[1]})==375
(root/"navigation.json").write_text(json.dumps(dict(parts=parts,pillars=pillars),separators=(",",":")),encoding="utf8")
print("Model instances",len(parts))
