#!/usr/bin/env python3
# Usage: uv run --python 3.12 --with gradio_client tools/rig/gen_mesh.py <id> [hunyuan|trellis]
"""Front image -> raw textured mesh, on free public Hugging Face spaces.

Reads ../../artifacts/char-images/<id>_front.jpeg, writes ../../artifacts/models-raw/<id>.glb. One attempt, no retry:
the anonymous daily GPU allowance is small (hunyuan asks for 270 s, trellis for 120 s), so run one at a time and
stop when it refuses. Hunyuan gives the better mesh and a painted back; Trellis leaves the back dark (back_fix)."""
import os, shutil, sys, time
from pathlib import Path
from gradio_client import Client, handle_file

cid = sys.argv[1]; engine = sys.argv[2] if len(sys.argv) > 2 else 'hunyuan'
art = Path(__file__).resolve().parents[4] / 'artifacts'
img, out = art / 'char-images' / f'{cid}_front.jpeg', art / 'models-raw' / f'{cid}.glb'
if not img.exists(): sys.exit(f'no image {img}')
if out.exists(): sys.exit(f'{out} exists, move it away first')


def path(r):
    while isinstance(r, dict): r = r.get('value') or r.get('path')
    return r


t = time.time()
try:
    if engine == 'hunyuan':
        r = Client('tencent/Hunyuan3D-2.1', verbose=False).predict(
            image=handle_file(str(img)), steps=30, guidance_scale=5.0, seed=1234, octree_resolution=256,
            check_box_rembg=True, num_chunks=8000, randomize_seed=False, api_name='/generation_all')
    else:
        c = Client('trellis-community/TRELLIS', verbose=False)
        c.predict(api_name='/start_session')
        pre = c.predict(image=handle_file(str(img)), api_name='/preprocess_image')
        r = c.predict(image=handle_file(path(pre)), multiimages=[], seed=1, ss_guidance_strength=7.5, ss_sampling_steps=12,
                      slat_guidance_strength=3, slat_sampling_steps=12, multiimage_algo='stochastic', mesh_simplify=0.95,
                      texture_size=1024, api_name='/generate_and_extract_glb')
    shutil.copy(path(r[1]), out)
    print(f'wrote {out} ({os.path.getsize(out)} bytes) in {time.time() - t:.0f} s')
except Exception as e:
    sys.exit(f'FAILED {engine} {cid}: {type(e).__name__} {str(e)[:400]}')
