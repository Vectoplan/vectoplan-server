"""Offline research adapter. No model or training corpus in the Flask image."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import time
from shapely import Polygon,unary_union
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from src.schema import parse
from src.planner import plan

WEIGHTS="4468a9540b3b7fa927d6db0ea0d78c6dd422e8a4da6ec28d7cd357dcdafd5b7c"

def infer(poly,o):
    import torch
    from transformers import AutoModelForCausalLM
    from floora.tokenizer.floora_tokenizer import FLOORATokenizer,TOKENIZER_FILES_DIR
    loc=Path(os.environ["FLOORA_PATH"])
    with (loc/"model.safetensors").open("rb") as stream:
        if hashlib.file_digest(stream,"sha256").hexdigest()!=WEIGHTS:
            raise ValueError("Unexpected checkpoint")
    torch.set_num_threads(5)
    tok=FLOORATokenizer.from_pretrained(TOKENIZER_FILES_DIR,local_files_only=True)
    tok.add_eos_token=False
    model=AutoModelForCausalLM.from_pretrained(loc,local_files_only=True,dtype=torch.float32,use_safetensors=True).eval()
    x,z,_,_=poly.bounds
    height=round(o["rise"]/100)
    points=" ".join(f"{round((a-x)*10)},{round((b-z)*10)}" for a,b in list(poly.exterior.coords)[:-1])
    prompt=f"""<context>
<building>
building {{ occupancy_type multifamily_residential storeys {o['count']} level 1 elevation {height} }}
</building>
<structure>
structure {{ material wood_frame }}
</structure>
<massing>
massing {{ height {height} polygon {points} }}
</massing>
</context>
<generate>
<space>
</generate>
<completion>
"""
    inputs=tok(prompt,return_tensors="pt")
    with torch.inference_mode():
        out=model.generate(**inputs,max_new_tokens=1024,do_sample=False,eos_token_id=tok.eos_token_id)
    return tok.decode(out[0][inputs.input_ids.shape[1]:])

def compare(poly,text):
    if "</space>" not in text or len(text)>64000:
        raise ValueError("Incomplete floor suggestion")
    x,z,_,_=poly.bounds
    regions=[]
    for part in text.split("polygon ")[1:]:
        kind,coords=part.split(maxsplit=1)
        if kind not in {"core","corridor","living_unit"}:
            raise ValueError("Unknown use")
        g=Polygon([(x+int(a)/10,z+int(b)/10) for a,b in re.findall(r"(-?\d+)\s*,\s*(-?\d+)",coords)])
        if not g.is_valid or g.is_empty:
            raise ValueError("Invalid suggestion")
        regions.append((kind,g))
    cover=unary_union([g for _,g in regions])
    if not regions or sum(g.area for _,g in regions)-cover.area>.01 or cover.symmetric_difference(poly).area>poly.length*.075:
        raise ValueError("Suggestion does not cover this footprint or has overlaps")
    return dict(cores=sum(k=="core" for k,_ in regions),units=sum(k=="living_unit" for k,_ in regions),
                hall=round(sum(g.area for k,g in regions if k=="corridor"),2),
                polygons=[dict(kind=k,points=[[round(1000*a),round(1000*b)] for a,b in list(g.exterior.coords)[:-1]]) for k,g in regions])

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("request",type=Path)
    parser.add_argument("--replay",type=Path)
    args=parser.parse_args()
    data=json.loads(args.request.read_text(encoding="utf-8-sig"))
    data=data.get("input",data)
    poly,_,o=parse(data)
    if o["kind"]!="housing" or poly.interiors or o["count"]<2:
        parser.error("Use a multi-storey housing outline without holes")
    start=time.monotonic()
    text=args.replay.read_text() if args.replay else infer(poly,o)
    comparison=compare(poly,text)
    elapsed=time.monotonic()-start
    rule=plan(data)[0]
    print(json.dumps(dict(schema="vp-comparison/1",ring=data["ring"],replay=bool(args.replay),
                    seconds=round(elapsed,2),floora=comparison,rule=rule["metrics"]),indent=2))
