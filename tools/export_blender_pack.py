"""Run inside Blender with a trusted local scene; export data only, never scene code.
blender -b --disable-autoexec model.blend -P tools/export_blender_pack.py -- books.json observations.json output.json
"""
import bpy, json, math, sys
from pathlib import Path
from mathutils import Vector

def read(p):
    return json.loads(p.read_text(encoding="utf-8-sig"))

def pack(books, notes):
    data=read(books)
    if isinstance(data,dict): data=data["books"]
    rows=[{k:b.get(k,"") or "" for k in ("i","t","n","c")} for b in data]
    assert len(set(b["i"] for b in rows))==len(rows)
    meta=read(notes)
    scene=bpy.context.scene.objects
    cabinets=[]
    for prefix,limit,levels in [("A",40,6),("B",27,5)]:
        for i in range(1,limit+1):
            key=f"{prefix}{i:02}"
            item=scene[key]
            assert item["id"]==key and item["levels"]==levels
            pos=item.matrix_world.translation
            front=item.matrix_world.to_quaternion() @ Vector((0,-1,0))
            assert abs(front.z)<0.01 and all(abs(s-1)<0.001 for s in item.matrix_world.to_scale())
            spaces=[]
            for j in range(1,levels+1):
                layer=scene[f"{key}-L{j}"]
                assert layer.parent==item
                for slot in ("左","右","整"):
                    # Only measured individual clear spans with a date count; never infer from freeM.
                    width=layer.get(slot+"连续空宽_mm",0)
                    height=layer.get(slot+"净高_mm",0)
                    date=layer.get(slot+"复测日期","")
                    if not (width or height or date): continue
                    assert 0<width<=item["width"] and 0<height<item["height"] and date
                    spaces.append(dict(level=j,slot=slot,width=width,height=height,date=date))
            cabinets.append(dict(id=key,x=round(pos.x,3),z=round(-pos.y,3),
                rot=round(math.degrees(math.atan2(front.x,-front.y)))%360,levels=levels,
                content=item.get("content",""),freeM=item.get("freeM",0),spaces=spaces))
    desks=[]
    for name in ("T01","T02"):
        pos=scene[name].matrix_world.translation
        desks.append(dict(id=name,x=round(pos.x,2),z=round(-pos.y,2)))
    return dict(schema="library.field.v1",date=meta["date"],books=rows,shelves=cabinets,
                desks=desks,observations=[dict(place=r["place"],text=r["text"]) for r in meta["observations"]])

if __name__=="__main__":
    books,notes,out=map(Path,sys.argv[sys.argv.index("--")+1:])
    assert out.suffix==".json" and out.resolve() not in (books.resolve(),notes.resolve())
    package=pack(books,notes)
    with out.open("x",encoding="utf8") as fp:
        json.dump(package,fp,ensure_ascii=False,separators=(",",":"))
    print("Exported:",len(package["books"]),len(package["shelves"]))
