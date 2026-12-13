# Usage: blender -b --factory-startup -P tools/rig/rig_character.py -- --id ember --src <raw.glb> --out models/ember.glb [--report r.json] [--blend x.blend]
"""Turn one raw image-to-3D character mesh (T-pose, Z up, front -Y in Blender) into a phone-ready,
rigged, animated GLB: clean + decimate, 1024 px JPEG texture, auto-fitted Mixamo-named skeleton,
geometric skinning, five hand-keyed clips (idle, run, hit, cheer, sad).

Everything is measured from the mesh. Per-character knobs live in PARAMS (only where a mesh needs them).
"""
import bpy, bmesh, sys, os, math, json, argparse
import numpy as np
from mathutils import Vector, Matrix, Quaternion

# ───────────────────────────────────────────── per-character knobs (defaults first)
DEFAULTS = dict(
    tris=12000,          # decimation target
    arm_down=74,         # degrees the arms hang from T-pose in relaxed poses
    arm_fwd=14,          # forward flexion of hanging arms
    neck_band=0.022,     # half width (fraction of H) of the neck->head weight blend
    back_hair_to='head', # 'head' or 'spine': what hair/cloth hanging below the neck at the back follows
    drape=[],            # boxes [xmin,xmax,ymin,ymax,zmin,zmax] in H units: geometry forced onto the spine chain
    crotch_front_only=False,  # crotch gap search uses only the front half (ignores tails hanging behind)
    shoulder_in=0.30,    # shoulder joint sits this many arm-thicknesses inside the torso edge
    pads=[],             # rigid add-ons pinned to bones: dict(box=[xmin,xmax,ymin,ymax,zmin,zmax] in H units
                         # (signed x, +x = character's left), bones={name: weight}); the arm core is excluded
    tex_lift=None,       # (gamma, gain) applied to the sRGB base colour, e.g. (0.9, 1.06) to brighten a dull bake
)
PARAMS = {
    'ember':   dict(),
    # Glace (TRELLIS mesh, 1 unit tall): ice shoulder piece over the left shoulder follows clavicle + chest
    'glace':   dict(pads=[dict(box=[0.05, 0.25, -0.16, 0.08, 0.62, 0.81],
                               bones={'LeftShoulder': 0.75, 'Spine2': 0.25})],
                    tex_lift=(0.88, 1.06)),
    'mirage':  dict(back_hair_to='spine', crotch_front_only=True),
    'boulder': dict(arm_down=62, arm_fwd=18, tris=13000),
    'wisp':    dict(back_hair_to='spine', crotch_front_only=True),
}

FPS = 30
BONES = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head',
         'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand',
         'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand',
         'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase',
         'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase']


def log(*a):
    print('[rig]', *a, flush=True)


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3 - 2 * t)


# ───────────────────────────────────────────── 1. import + clean + normalise
def import_clean(src):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src, merge_vertices=True)
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    assert meshes, 'no mesh in ' + src
    for o in meshes:
        mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
    for o in list(bpy.context.scene.objects):
        if o.type != 'MESH':
            bpy.data.objects.remove(o)
    if len(meshes) > 1:
        bpy.ops.object.select_all(action='DESELECT')
        for o in meshes: o.select_set(True)
        bpy.context.view_layer.objects.active = meshes[0]
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active or meshes[0]
    ob.data.transform(ob.matrix_world); ob.matrix_world = Matrix.Identity(4)
    ob.name = 'Body'; ob.data.name = 'Body'

    bm = bmesh.new(); bm.from_mesh(ob.data)
    n0 = len(bm.verts)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    # loose bits: islands that are both tiny in vertex count and in extent
    zs = [v.co.z for v in bm.verts]; H = max(zs) - min(zs)
    bm.verts.ensure_lookup_table()
    seen = set(); islands = []
    for v in bm.verts:
        if v.index in seen: continue
        st = [v]; seen.add(v.index); isl = []
        while st:
            x = st.pop(); isl.append(x)
            for e in x.link_edges:
                y = e.other_vert(x)
                if y.index not in seen: seen.add(y.index); st.append(y)
        islands.append(isl)
    kill = []
    for isl in islands:
        if len(isl) >= 0.004 * n0: continue
        co = np.array([v.co[:] for v in isl])
        if np.linalg.norm(co.max(0) - co.min(0)) < 0.04 * H:
            kill += isl
    bmesh.ops.delete(bm, geom=kill, context='VERTS')
    loose = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=loose, context='VERTS')
    bm.to_mesh(ob.data); bm.free()
    log('clean: verts %d -> %d, islands %d, removed %d loose-bit verts' % (n0, len(ob.data.vertices), len(islands), len(kill)))

    # feet at z=0, origin between the feet
    V = verts_np(ob)
    zmin = V[:, 2].min(); H = V[:, 2].max() - zmin
    low = V[V[:, 2] < zmin + 0.05 * H]
    cx = 0.5 * (V[:, 0].min() + V[:, 0].max())
    L = low[low[:, 0] >= cx]; R = low[low[:, 0] < cx]
    mid = 0.5 * (L.mean(0) + R.mean(0)) if len(L) and len(R) else low.mean(0)
    ob.data.transform(Matrix.Translation((-mid[0], -mid[1], -zmin)))
    ob.data.update()
    return ob


def verts_np(ob):
    me = ob.data
    a = np.empty(len(me.vertices) * 3, dtype=np.float64)
    me.vertices.foreach_get('co', a)
    return a.reshape(-1, 3)


# ───────────────────────────────────────────── 2. landmarks from geometry
def find_landmarks(V, P):
    H = V[:, 2].max()
    x, y, z = V[:, 0], V[:, 1], V[:, 2]
    lm = {'H': H}

    # arms (T-pose along X): tip, thickness, torso edge, shoulder, wrist, elbow
    def arm_side(sgn):
        ax = sgn * x
        tip = ax.max()
        far = V[ax > tip - 0.12 * (tip)]
        armZ = np.median(far[:, 2])
        win = (np.abs(z - armZ) < 0.2 * H) & (z > 0.3 * H)
        step = 0.01 * H
        xs = np.arange(0.0, tip, step)
        ext = np.full(len(xs), np.nan); zc = np.full(len(xs), np.nan); yc = np.full(len(xs), np.nan)
        yext = np.full(len(xs), np.nan)
        for i, x0 in enumerate(xs):
            m = win & (ax >= x0) & (ax < x0 + step)
            if m.sum() < 6: continue
            zz = z[m]; yy = y[m]
            ext[i] = np.percentile(zz, 97) - np.percentile(zz, 3)
            yext[i] = np.percentile(yy, 97) - np.percentile(yy, 3)
            zc[i] = 0.5 * (np.percentile(zz, 97) + np.percentile(zz, 3))
            yc[i] = 0.5 * (np.percentile(yy, 97) + np.percentile(yy, 3))
        mid = (xs > 0.5 * tip) & (xs < 0.75 * tip) & ~np.isnan(ext)
        thick = float(np.median(ext[mid]))
        # walk inward from the tip until the vertical extent jumps (torso)
        edge = None
        for i in range(len(xs) - 1, -1, -1):
            if np.isnan(ext[i]): continue
            if xs[i] < 0.75 * tip and ext[i] > max(2.2 * thick, thick + 0.07 * H):
                edge = xs[i] + step; break
        if edge is None: edge = 0.3 * tip
        sh_x = edge - P['shoulder_in'] * thick
        L = tip - sh_x
        # wrist = smallest cross-section in the outer part of the arm
        cand = [(ext[i] * yext[i], xs[i]) for i in range(len(xs))
                if not np.isnan(ext[i]) and sh_x + 0.52 * L < xs[i] < sh_x + 0.86 * L]
        wr_x = min(cand)[1] if cand else sh_x + 0.72 * L
        el_x = sh_x + 0.5 * (wr_x - sh_x) + 0.02 * L

        def at(xq):
            i = int(np.clip(round(xq / step), 0, len(xs) - 1))
            j = [k for k in range(max(0, i - 3), min(len(xs), i + 4)) if not np.isnan(zc[k])]
            return np.array([sgn * xq, np.mean(yc[j]), np.mean(zc[j])])
        sh = at(sh_x + 0.4 * thick); sh[0] = sgn * sh_x
        return dict(tip=tip, z=armZ, thick=thick, edge=edge, sh=sh, el=at(el_x), wr=at(wr_x),
                    end=at(tip - 0.02 * L) * np.array([1, 1, 1]) + np.array([sgn * 0.02 * L, 0, 0]))
    lm['L'] = arm_side(1); lm['R'] = arm_side(-1)
    shZ = 0.5 * (lm['L']['sh'][2] + lm['R']['sh'][2])
    torsoX = 0.5 * (lm['L']['edge'] + lm['R']['edge'])
    lm['shZ'] = shZ; lm['torsoX'] = torsoX
    body = np.abs(x) < torsoX

    # neck = narrowest slice (front half x-extent) above the shoulders
    best = None
    for z0 in np.arange(shZ + 0.02 * H, min(shZ + 0.30 * H, 0.95 * H), 0.005 * H):
        m = body & (np.abs(z - z0) < 0.006 * H)
        if m.sum() < 10: continue
        yy = y[m]; front = m.copy(); front[m] = yy < np.median(yy)
        w = np.percentile(x[front], 98) - np.percentile(x[front], 2)
        if best is None or w < best[0]: best = (w, z0)
    neckZ = best[1]; lm['neckZ'] = neckZ; lm['neckW'] = best[0]
    nm = body & (np.abs(z - neckZ) < 0.01 * H)
    lm['neckY'] = 0.5 * (np.percentile(y[nm], 5) + np.percentile(y[nm], 95))

    # crotch = top of the run of slices whose centre column is empty
    crotch = None; prev_gap = False
    for z0 in np.arange(0.06 * H, shZ - 0.1 * H, 0.004 * H):
        m = body & (np.abs(z - z0) < 0.004 * H)
        if m.sum() < 10: continue
        if P['crotch_front_only']:
            mm = m.copy(); mm[m] = y[m] < np.median(y[m]); m = mm
        xx = x[m]
        gap = not np.any(np.abs(xx) < 0.012 * H) and (xx > 0).any() and (xx < 0).any()
        if gap: crotch = z0
        elif crotch is not None and z0 > crotch + 0.02 * H:
            break
    if crotch is None: crotch = 0.38 * H
    lm['crotchZ'] = crotch

    # legs: per side centroids, ankle, foot length, toe
    for sgn, key in ((1, 'LL'), (-1, 'RL')):
        side = (sgn * x > 0.004 * H)
        def cen(z0, half=0.012 * H):
            m = side & body & (np.abs(z - z0) < half)
            if m.sum() < 5: m = side & (np.abs(z - z0) < 2 * half)
            p = V[m]
            return np.array([0.5 * (np.percentile(p[:, 0], 5) + np.percentile(p[:, 0], 95)),
                             0.5 * (np.percentile(p[:, 1], 5) + np.percentile(p[:, 1], 95)), z0])
        foot = V[side & (z < 0.04 * H)]
        flen = np.percentile(foot[:, 1], 98) - np.percentile(foot[:, 1], 2)
        toeY = np.percentile(foot[:, 1], 1); heelY = np.percentile(foot[:, 1], 99)
        ankZ = None
        for z0 in np.arange(0.03 * H, 0.25 * H, 0.004 * H):
            m = side & (np.abs(z - z0) < 0.004 * H)
            if m.sum() < 5: continue
            if np.percentile(y[m], 97) - np.percentile(y[m], 3) < 0.62 * flen:
                ankZ = z0; break
        if ankZ is None: ankZ = 0.08 * H
        ankZ = 0.75 * ankZ + 0.01 * H
        hipZ = crotch + 0.035 * H
        hip = cen(crotch - 0.03 * H); hip[2] = hipZ
        ank = cen(ankZ + 0.02 * H); ank[2] = ankZ
        knee = cen(ankZ + 0.5 * (hipZ - ankZ)); knee[2] = ankZ + 0.5 * (hipZ - ankZ)
        # keep hip-knee-ankle nearly straight in side view (knee a hair forward)
        knee[1] = 0.5 * (hip[1] + ank[1]) - 0.004 * H
        ball = np.array([ank[0], toeY + 0.38 * (heelY - toeY), 0.025 * H])
        toe = np.array([ank[0], toeY, 0.02 * H])
        lm[key] = dict(hip=hip, knee=knee, ank=ank, ball=ball, toe=toe, flen=flen)
    return lm


# ───────────────────────────────────────────── 3. armature
def build_armature(lm):
    H = lm['H']
    arm = bpy.data.armatures.new('Armature'); arm.display_type = 'STICK'
    ob = bpy.data.objects.new('Armature', arm)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm.edit_bones
    V3 = lambda a: Vector((float(a[0]), float(a[1]), float(a[2])))

    hipZ = lm['LL']['hip'][2]
    neckZ = lm['neckZ']; shZ = lm['shZ']
    neckBase = neckZ - 0.55 * (neckZ - shZ)
    headZ = neckZ + 0.012 * H
    yS = lm['neckY']
    pelvisY = 0.5 * (lm['LL']['hip'][1] + lm['RL']['hip'][1])
    def sp(t):  # spine point at fraction t from hips to neck base
        return Vector((0, pelvisY + (yS - pelvisY) * t, hipZ + (neckBase - hipZ) * t))
    J = {}
    J['Hips'] = (sp(0), sp(0.16))
    J['Spine'] = (sp(0.16), sp(0.42))
    J['Spine1'] = (sp(0.42), sp(0.70))
    J['Spine2'] = (sp(0.70), sp(1.0))
    J['Neck'] = (sp(1.0), Vector((0, yS, headZ)))
    J['Head'] = (Vector((0, yS, headZ)), Vector((0, yS, H)))
    for side, k in (('Left', 'L'), ('Right', 'R')):
        a = lm[k]; sg = 1 if k == 'L' else -1
        sh = V3(a['sh']); el = V3(a['el']); wr = V3(a['wr']); end = V3(a['end'])
        J[side + 'Shoulder'] = (Vector((sg * 0.22 * abs(sh.x), yS, sh.z + 0.01 * H)), sh)
        J[side + 'Arm'] = (sh, el)
        J[side + 'ForeArm'] = (el, wr)
        J[side + 'Hand'] = (wr, end)
        g = lm[k + 'L']
        J[side + 'UpLeg'] = (V3(g['hip']), V3(g['knee']))
        J[side + 'Leg'] = (V3(g['knee']), V3(g['ank']))
        J[side + 'Foot'] = (V3(g['ank']), V3(g['ball']))
        J[side + 'ToeBase'] = (V3(g['ball']), V3(g['toe']))
    parent = {'Spine': 'Hips', 'Spine1': 'Spine', 'Spine2': 'Spine1', 'Neck': 'Spine2', 'Head': 'Neck'}
    for s in ('Left', 'Right'):
        parent.update({s + 'Shoulder': 'Spine2', s + 'Arm': s + 'Shoulder', s + 'ForeArm': s + 'Arm',
                       s + 'Hand': s + 'ForeArm', s + 'UpLeg': 'Hips', s + 'Leg': s + 'UpLeg',
                       s + 'Foot': s + 'Leg', s + 'ToeBase': s + 'Foot'})
    for n in BONES:
        b = eb.new(n); b.head, b.tail = J[n]
        if (b.tail - b.head).length < 1e-4: b.tail = b.head + Vector((0, 0, 0.02 * H))
    for n in BONES:
        b = eb[n]
        if n in parent:
            b.parent = eb[parent[n]]
            b.use_connect = (b.head - eb[parent[n]].tail).length < 1e-5
        # roll: spine/legs face forward (-Y), arms keep Z up
        if 'Arm' in n or 'Hand' in n or 'Shoulder' in n:
            b.align_roll(Vector((0, 0, 1)))
        elif 'Foot' in n or 'Toe' in n:
            b.align_roll(Vector((0, 0, 1)))
        else:
            b.align_roll(Vector((0, -1, 0)))
    bpy.ops.object.mode_set(mode='OBJECT')
    return ob


# ───────────────────────────────────────────── 4. geometric skinning
def seg_param(P0, P1, V):
    d = P1 - P0; L2 = float(d @ d)
    return np.clip(((V - P0) @ d) / L2, 0, 1)


def seg_dist(P0, P1, V):
    t = seg_param(P0, P1, V)
    return np.linalg.norm(V - (P0 + t[:, None] * (P1 - P0)), axis=1)


def compute_weights(ob, arm, lm, P):
    V = verts_np(ob); N = len(V); H = lm['H']
    x, y, z = V[:, 0], V[:, 1], V[:, 2]
    bones = {b.name: (np.array(b.head_local), np.array(b.tail_local)) for b in arm.data.bones}
    W = {n: np.zeros(N) for n in BONES}
    side = np.where(x >= 0, 'Left', 'Right')
    isL = x >= 0

    # head: everything above the neck plane, blended over a narrow band
    neckZ = lm['neckZ']; nb = P['neck_band'] * H
    headness = smoothstep(neckZ - nb, neckZ + nb, z)

    # arms: capsule around the T-pose arm line, ramped in along the arm
    armness = np.zeros(N); armw = {}
    for k, s in (('L', 'Left'), ('R', 'Right')):
        a = lm[k]; sg = 1 if k == 'L' else -1
        sh, el, wr, end = (np.array(a[q]) for q in ('sh', 'el', 'wr', 'end'))
        r = 0.5 * a['thick']
        d = np.minimum(np.minimum(seg_dist(sh, el, V), seg_dist(el, wr, V)), seg_dist(wr, end, V))
        cap = 1 - smoothstep(1.5 * r, 2.4 * r, d)
        u = sg * x  # T-pose: the arm runs along X
        shx, elx, wrx = abs(sh[0]), abs(el[0]), abs(wr[0])
        along = smoothstep(shx - 1.3 * r, shx + 0.2 * r, u)
        # anything clearly outside the torso silhouette above the hips is arm too (gloves, sleeves, pads)
        lateral = smoothstep(a['edge'], a['edge'] + 0.6 * r, u) * (z > lm['crotchZ'] + 0.15 * H)
        m = np.maximum(cap, lateral) * along * ((x >= 0) == (k == 'L'))
        armness = np.maximum(armness, m)
        be = 0.55 * r; bw = 0.25 * r
        up = smoothstep(shx - 0.6 * r, shx + 0.5 * r, u)
        fo = smoothstep(elx - be, elx + be, u)
        ha = smoothstep(wrx - bw, wrx + bw, u)
        armw[k] = dict(m=m, sh=1 - up, up=up * (1 - fo), fo=fo * (1 - ha), ha=ha)
    armness = np.minimum(armness, 1 - headness)

    # legs: below the crotch, ramped into the hips
    cz = lm['crotchZ']
    legness = 1 - smoothstep(cz - 0.025 * H, cz + 0.07 * H, z)
    legw = {}
    for k in ('LL', 'RL'):
        g = lm[k]
        kz = g['knee'][2]; az = g['ank'][2]; by = g['ball'][1]
        bk = 0.05 * H
        upl = smoothstep(kz - bk, kz + bk, z)
        foot = 1 - smoothstep(az - 0.02 * H, az + 0.025 * H, z)
        toe = foot * smoothstep(by + 0.025 * H, by - 0.02 * H, y)
        legw[k] = dict(up=upl, lo=(1 - upl) * (1 - foot), ft=foot - toe, toe=toe)

    # drape boxes (scarves, tails): force onto the spine chain
    drape = np.zeros(N, bool)
    for bx in P['drape']:
        x0, x1, y0, y1, z0, z1 = (v * H for v in bx)
        drape |= (x >= x0) & (x <= x1) & (y >= y0) & (y <= y1) & (z >= z0) & (z <= z1)
    # hair/cloth that hangs below the neck at the back of the head
    back = (y > lm['neckY'] + 0.6 * lm['neckW']) & (z > lm['shZ'] - 0.25 * H) & (z < neckZ) & (np.abs(x) < lm['torsoX'])
    if P['back_hair_to'] == 'head':
        headness = np.maximum(headness, back * smoothstep(lm['shZ'] - 0.05 * H, neckZ - 0.02 * H, z))
    legness[drape] = 0; armness[drape] = 0

    # spine chain: tents by height between the bone heads
    names = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck']
    hz = [bones[n][0][2] for n in names] + [bones['Head'][0][2]]
    tent = {n: np.zeros(N) for n in names}
    for i, n in enumerate(names):
        z0 = hz[i - 1] if i > 0 else -1e9; z1 = hz[i]; z2 = hz[i + 1]
        if i == 0:
            w = np.where(z <= z1, 1.0, np.clip((z2 - z) / (z2 - z1), 0, 1))
        elif i == len(names) - 1:
            w = np.where(z >= z1, 1.0, np.clip((z - z0) / (z1 - z0), 0, 1))
        else:
            w = np.where(z < z1, np.clip((z - z0) / (z1 - z0), 0, 1), np.clip((z2 - z) / (z2 - z1), 0, 1))
        tent[n] = w
    s = sum(tent.values()); s[s == 0] = 1
    for n in names: tent[n] /= s
    # clavicle cap: upper outer chest follows the shoulder bone a little
    shZ = lm['shZ']
    clav = 0.6 * smoothstep(0.30 * lm['torsoX'], 0.85 * lm['torsoX'], np.abs(x)) * smoothstep(shZ - 0.12 * H, shZ - 0.01 * H, z) * (1 - smoothstep(shZ + 0.02 * H, shZ + 0.08 * H, z))

    rest = 1 - headness
    W['Head'] += headness
    for k, s_ in (('L', 'Left'), ('R', 'Right')):
        aw = armw[k]; m = np.where((x >= 0) == (k == 'L'), armness, 0) * rest
        W[s_ + 'Shoulder'] += m * aw['sh']; W[s_ + 'Arm'] += m * aw['up']
        W[s_ + 'ForeArm'] += m * aw['fo']; W[s_ + 'Hand'] += m * aw['ha']
    rest2 = rest * (1 - armness)
    for k, s_ in (('LL', 'Left'), ('RL', 'Right')):
        lw = legw[k]; m = np.where((x >= 0) == (k == 'LL'), legness, 0) * rest2
        W[s_ + 'UpLeg'] += m * lw['up']; W[s_ + 'Leg'] += m * lw['lo']
        W[s_ + 'Foot'] += m * lw['ft']; W[s_ + 'ToeBase'] += m * lw['toe']
    rest3 = rest2 * (1 - legness)
    W['LeftShoulder'] += rest3 * clav * isL; W['RightShoulder'] += rest3 * clav * ~isL
    for n in names: W[n] += rest3 * (1 - clav) * tent[n]

    # rigid pads (shoulder armour, add-ons): blend fully onto the given bones inside the box,
    # except the arm's own core so the sleeve under the pad still follows the arm
    for pad in P['pads']:
        x0, x1, y0, y1, z0, z1 = (v * H for v in pad['box']); fe = 0.015 * H
        inbox = (smoothstep(x0 - fe, x0 + fe, x) * (1 - smoothstep(x1 - fe, x1 + fe, x)) *
                 smoothstep(y0 - fe, y0 + fe, y) * (1 - smoothstep(y1 - fe, y1 + fe, y)) *
                 smoothstep(z0 - fe, z0 + fe, z) * (1 - smoothstep(z1 - fe, z1 + fe, z)))
        k = 'L' if pad['box'][0] + pad['box'][1] > 0 else 'R'; a = lm[k]; r = 0.5 * a['thick']
        sh, el = np.array(a['sh']), np.array(a['el'])
        core = np.where(np.abs(x) > abs(sh[0]), 1 - smoothstep(0.95 * r, 1.25 * r, seg_dist(sh, el, V)), 0)
        f = inbox * (1 - core)
        for n in BONES: W[n] *= (1 - f)
        for n, w in pad['bones'].items(): W[n] += f * w
        log('pad -> %s: %d verts' % (','.join(pad['bones']), int((f > 0.5).sum())))

    # mesh-graph smoothing (2 passes) inside each limb, then renormalise
    me = ob.data
    ev = np.empty(len(me.edges) * 2, dtype=np.int64); me.edges.foreach_get('vertices', ev); ev = ev.reshape(-1, 2)
    deg = np.bincount(ev.ravel(), minlength=N).astype(float); deg[deg == 0] = 1
    lock = {'Head'}  # head stays rigid
    M = np.stack([W[n] for n in BONES], 1)
    allowed = M > 1e-4
    for _ in range(2):
        acc = np.zeros_like(M)
        np.add.at(acc, ev[:, 0], M[ev[:, 1]]); np.add.at(acc, ev[:, 1], M[ev[:, 0]])
        Ms = 0.5 * M + 0.5 * acc / deg[:, None]
        Ms[~allowed] = 0
        hi = BONES.index('Head'); Ms[headness > 0.999, :] = 0; Ms[headness > 0.999, hi] = 1
        M = Ms
    M[M < 0.01] = 0
    tot = M.sum(1); bad = tot < 1e-6
    M[bad, BONES.index('Spine1')] = 1; tot[bad] = 1
    M /= tot[:, None]
    # max 4 influences
    if M.shape[1] > 4:
        idx = np.argsort(-M, 1)[:, 4:]
        np.put_along_axis(M, idx, 0, 1); M /= M.sum(1, keepdims=True)

    ob.vertex_groups.clear()
    for j, n in enumerate(BONES):
        vg = ob.vertex_groups.new(name=n)
        col = M[:, j]; nz = np.nonzero(col)[0]
        for vi in nz: vg.add([int(vi)], float(col[vi]), 'REPLACE')
    mod = ob.modifiers.new('Armature', 'ARMATURE'); mod.object = arm
    ob.parent = arm
    log('weights: %d verts, %d unweighted fallback' % (N, int(bad.sum())))
    return M


# ───────────────────────────────────────────── 5. decimate + texture
def decimate(ob, target):
    f0 = len(ob.data.polygons)
    bpy.context.view_layer.objects.active = ob
    for it in range(3):
        cur = sum(len(p.vertices) - 2 for p in ob.data.polygons)
        if cur <= target * 1.03: break
        mod = ob.modifiers.new('Dec', 'DECIMATE'); mod.decimate_type = 'COLLAPSE'
        mod.ratio = target / cur; mod.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=mod.name)
    bm = bmesh.new(); bm.from_mesh(ob.data)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.to_mesh(ob.data); bm.free()
    for p in ob.data.polygons: p.use_smooth = True
    log('decimate: %d -> %d tris' % (f0, len(ob.data.polygons)))


def fix_material(ob, size=1024, lift=None):
    for mat in ob.data.materials:
        nt = mat.node_tree
        bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
        base = None
        lk = bsdf.inputs['Base Color'].links
        if lk and lk[0].from_node.type == 'TEX_IMAGE': base = lk[0].from_node
        for n in list(nt.nodes):
            if n.type in ('TEX_IMAGE', 'SEPARATE_COLOR', 'NORMAL_MAP') and (base is None or n.name != base.name):
                nt.nodes.remove(n)
        bsdf.inputs['Metallic'].default_value = 0.0
        bsdf.inputs['Roughness'].default_value = 0.62
        if base and base.image:
            img = base.image
            if img.size[0] > size: img.scale(size, size)
            if lift:
                g, k = lift
                px = np.empty(img.size[0] * img.size[1] * 4, dtype=np.float32); img.pixels.foreach_get(px)
                px = px.reshape(-1, 4); px[:, :3] = np.clip(np.power(px[:, :3], g) * k, 0, 1)
                img.pixels.foreach_set(px.ravel()); img.update()
            img.file_format = 'JPEG'
            img.pack()
    for img in list(bpy.data.images):
        if img.users == 0: bpy.data.images.remove(img)


# ───────────────────────────────────────────── 6. animation
def R(axis, deg):
    return Quaternion(Vector({'X': (1, 0, 0), 'Y': (0, 1, 0), 'Z': (0, 0, 1)}[axis]), math.radians(deg))


def mirror_q(q):
    return Quaternion((q.w, q.x, -q.y, -q.z))


class Poser:
    """Rotations are given in armature axes as deltas from the T-pose rest; a child's delta is applied
    before its parent's (so global = parent chain * child). Converted to local: rest^-1 * Q * rest."""
    def __init__(self, arm, lm):
        self.arm = arm; self.lm = lm; self.H = lm['H']
        self.rest = {b.name: b.matrix_local.to_quaternion() for b in arm.data.bones}
        self.restm = {b.name: b.matrix_local.copy() for b in arm.data.bones}
        b = arm.data.bones
        self.len = {n: b[n].length for n in BONES}
        self.hipsHead = Vector(b['Hips'].head_local)

    def local(self, name, Q):
        r = self.rest[name]
        return r.inverted() @ Q @ r

    # arm: down (abduction toward the body), flex (forward), twist; elbow bend (forearm forward)
    @staticmethod
    def arm_q(down, flex, twist=0, sgn=1):
        q = R('X', -flex) @ R('Y', down) @ R('X', twist)
        return q if sgn > 0 else mirror_q(q)

    @staticmethod
    def elbow_q(bend, sgn=1):
        q = R('Z', -bend)
        return q if sgn > 0 else mirror_q(q)

    def leg_ik(self, side, P, hips_pos, ankle_target, foot_pitch=0.0, toe_bend=0.0):
        """Two-bone IK with the knee pointing forward. Returns local quats for UpLeg, Leg, Foot, ToeBase."""
        b = self.arm.data.bones
        up, lo = b[side + 'UpLeg'], b[side + 'Leg']
        hip0 = Vector(up.head_local); knee0 = Vector(lo.head_local); ank0 = Vector(lo.tail_local)
        a = (knee0 - hip0).length; c = (ank0 - knee0).length
        hip = hips_pos + P @ (hip0 - self.hipsHead) + self.hipsHead
        T = Vector(ankle_target)
        d = (T - hip); dl = min(d.length, (a + c) * 0.9995); u = d.normalized()
        pole = Vector((0.18 if side == 'Left' else -0.18, -1, 0)); n = pole - u * (pole @ u)
        n = n.normalized() if n.length > 1e-6 else Vector((0, -1, 0))
        cosA = max(-1, min(1, (a * a + dl * dl - c * c) / (2 * a * dl)))
        phi = math.acos(cosA)
        knee = hip + u * (a * math.cos(phi)) + n * (a * math.sin(phi))
        ank = hip + u * dl
        q_th = (knee0 - hip0).rotation_difference(knee - hip)       # global thigh rotation
        q_sh = (ank0 - knee0).rotation_difference(ank - knee)       # global shin rotation
        foot_g = R('X', foot_pitch)
        th_l = P.inverted() @ q_th
        sh_l = q_th.inverted() @ q_sh
        ft_l = q_sh.inverted() @ foot_g
        toe_l = R('X', -toe_bend)
        return {side + 'UpLeg': th_l, side + 'Leg': sh_l, side + 'Foot': ft_l, side + 'ToeBase': toe_l}

    def apply(self, frame, glob, hips_pos):
        pb = self.arm.pose.bones
        for n in BONES:
            Q = glob.get(n, Quaternion())
            p = pb[n]; p.rotation_mode = 'QUATERNION'
            p.rotation_quaternion = self.local(n, Q)
            p.keyframe_insert('rotation_quaternion', frame=frame)
        hp = pb['Hips']
        r = self.restm['Hips'].to_3x3()
        hp.location = r.inverted() @ Vector(hips_pos)
        hp.keyframe_insert('location', frame=frame)


def ease_curve(keys, t, loop=None):
    """keys: list of (t, value[, 'hold']). Cubic Hermite through the keys with Catmull-Rom tangents
    (so it overshoots a little between keys); 'hold' zeroes a key's tangent for an eased stop.
    Periodic when loop=period."""
    ks = sorted(keys, key=lambda k: k[0])
    if loop: ks = [k for k in ks if k[0] < loop - 1e-9]
    T = [float(k[0]) for k in ks]; Vv = [np.array(k[1], dtype=float) for k in ks]
    Hd = [len(k) > 2 and k[2] == 'hold' for k in ks]
    if loop:
        t = t % loop
        T = [T[-2] - loop, T[-1] - loop] + T + [T[0] + loop, T[1] + loop]
        Vv = [Vv[-2], Vv[-1]] + Vv + [Vv[0], Vv[1]]
        Hd = [Hd[-2], Hd[-1]] + Hd + [Hd[0], Hd[1]]
    else:
        t = min(max(t, T[0]), T[-1])
        T = [T[0] - 1] + T + [T[-1] + 1]; Vv = [Vv[0]] + Vv + [Vv[-1]]; Hd = [True] + Hd + [True]
    j = max(i for i in range(1, len(T) - 1) if T[i] <= t)
    j = min(j, len(T) - 3) if t >= T[-2] and not loop else j
    t0, t1 = T[j], T[j + 1]; p0, p1 = Vv[j], Vv[j + 1]
    def tan(i):
        if Hd[i] or i == 0 or i == len(T) - 1: return np.zeros_like(p0)
        return (Vv[i + 1] - Vv[i - 1]) / (T[i + 1] - T[i - 1])
    d = t1 - t0; s = 0.0 if d == 0 else (t - t0) / d
    m0, m1 = tan(j) * d, tan(j + 1) * d
    h00 = 2 * s ** 3 - 3 * s ** 2 + 1; h10 = s ** 3 - 2 * s ** 2 + s; h01 = -2 * s ** 3 + 3 * s ** 2; h11 = s ** 3 - s ** 2
    return h00 * p0 + h10 * m0 + h01 * p1 + h11 * m1


def EQ(v):
    """(fwd, side, twist) for spine-like bones -> quaternion (armature axes)."""
    f, s, tw = v
    return R('Z', tw) @ R('Y', s) @ R('X', f)


def make_clips(arm, lm, P):
    po = Poser(arm, lm); H = lm['H']
    ad, af = P['arm_down'], P['arm_fwd']
    feet = {s: Vector(arm.data.bones[s + 'Leg'].tail_local) for s in ('Left', 'Right')}
    ad_ = arm.animation_data_create()
    clips = {}

    def bake(name, nframes, fn, loop):
        act = bpy.data.actions.new(name); act.use_fake_user = True
        ad_.action = act
        for f in range(nframes + 1):
            t = f / FPS
            glob, hips_pos = fn(t, (f % nframes) / nframes if loop else f / nframes)
            po.apply(f, glob, hips_pos)
        # stash in NLA so the exporter keeps it
        tr = ad_.nla_tracks.new(); tr.name = name
        st = tr.strips.new(name, 0, act); st.name = name
        ad_.action = None
        clips[name] = (0, nframes)

    def legs(glob, P_, hips, lf, rf, lp=0, rp=0, lt=0, rt=0):
        glob.update(po.leg_ik('Left', P_, hips, lf, lp, lt))
        glob.update(po.leg_ik('Right', P_, hips, rf, rp, rt))

    def arms(glob, l, r):
        # l/r: (down, flex, twist, elbow, hand_flex)
        for sg, v, s in ((1, l, 'Left'), (-1, r, 'Right')):
            down, flex, tw, el, hf = v
            glob[s + 'Arm'] = po.arm_q(down, flex, tw, sg)
            glob[s + 'ForeArm'] = po.elbow_q(el, sg)
            q = R('Y', hf); glob[s + 'Hand'] = q if sg > 0 else mirror_q(q)

    def shoulders(glob, l, r):
        # (down, fwd) of the clavicle
        for sg, v, s in ((1, l, 'Left'), (-1, r, 'Right')):
            q = R('Z', -v[1]) @ R('Y', v[0])
            glob[s + 'Shoulder'] = q if sg > 0 else mirror_q(q)

    def hipq(f, s, tw):
        return EQ((f, s, tw))

    # ── idle: 1.6 s loop
    def idle(t, ph):
        c = math.cos(2 * math.pi * ph); s = math.sin(2 * math.pi * ph)
        b2 = math.sin(4 * math.pi * ph - 0.6)       # breathing, two per loop
        g = {}
        P_ = hipq(7, 1.5 * s, 3 * s)
        hips = Vector((0.012 * H * s, 0.012 * H, -0.062 * H - 0.007 * H * (0.5 + 0.5 * b2)))
        g['Hips'] = P_
        g['Spine'] = EQ((5, -1.0 * s, -1.5 * s)); g['Spine1'] = EQ((4 - 1.2 * b2, -0.8 * s, -1 * s))
        g['Spine2'] = EQ((2 - 1.5 * b2, -0.5 * s, 0))
        g['Neck'] = EQ((-2, 0, 0)); g['Head'] = EQ((-5 + 1.5 * b2, 1.5 * math.sin(2 * math.pi * ph - 0.8), -2 * math.sin(2 * math.pi * ph - 0.8)))
        shoulders(g, (4 + 2 * b2, 4), (4 + 2 * b2, 4))
        arms(g, (ad - 4 - 2 * b2, af + 16 + 2 * s, -10, 52 + 4 * b2, 10), (ad - 4 - 2 * b2, af + 16 - 2 * s, -10, 52 + 4 * b2, 10))
        legs(g, P_, hips, feet['Left'] + Vector((0.03 * H, -0.012 * H, 0)), feet['Right'] + Vector((-0.03 * H, 0.016 * H, 0)))
        return g, hips
    bake('idle', 48, idle, True)

    # ── run: 0.5 s loop, two steps, run in place
    foot_path = [  # phase, (dy, dz) in H; contact at 0
        (0.00, (-0.12, 0.00)), (0.17, (0.00, 0.00)), (0.34, (0.13, 0.02)),
        (0.52, (0.13, 0.19)), (0.72, (-0.07, 0.20)), (0.88, (-0.15, 0.07))]
    pitch_path = [(0.0, -12), (0.17, 0), (0.34, 28), (0.52, 35), (0.72, -5), (0.88, -15)]
    def run(t, ph):
        g = {}
        st = math.sin(4 * math.pi * ph)   # two bobs per loop
        sw = math.sin(2 * math.pi * ph)   # left-right swing
        bob = ease_curve([(0, -0.055), (0.09, -0.068), (0.30, -0.025), (0.5, -0.055), (0.59, -0.068), (0.80, -0.025)], ph, loop=1.0)
        hips = Vector((0, 0.02 * H, float(bob) * H))
        P_ = hipq(14, 0, 9 * sw)
        g['Hips'] = P_
        g['Spine'] = EQ((5, 0, -6 * sw)); g['Spine1'] = EQ((4, 0, -6 * sw)); g['Spine2'] = EQ((2, 0, -5 * sw))
        g['Neck'] = EQ((-6, 0, 4 * sw)); g['Head'] = EQ((-8, 0, 4 * sw))
        shoulders(g, (6, 6 + 6 * sw), (6, 6 - 6 * sw))
        # arm swings opposite to the same-side leg; left leg forward at ph=0
        cs = math.cos(2 * math.pi * ph - 0.25)
        arms(g, (ad - 6, 10 - 52 * cs, -10, 92 + 14 * cs, 0),
                (ad - 6, 10 + 52 * cs, -10, 92 - 14 * cs, 0))
        tgt = {}; pit = {}
        for s, off in (('Left', 0.0), ('Right', 0.5)):
            p = (ph + off) % 1.0
            dy, dz = ease_curve(foot_path, p, loop=1.0)
            tgt[s] = feet[s] + Vector((0, dy * H, dz * H))
            pit[s] = float(ease_curve(pitch_path, p, loop=1.0))
        legs(g, P_, hips, tgt['Left'], tgt['Right'], pit['Left'], pit['Right'],
             max(0, pit['Left'] - 10), max(0, pit['Right'] - 10))
        return g, hips
    bake('run', 15, run, True)

    # ── hit: 0.4 s one shot. crouch (anticipation) -> jump -> right arm overhead swing -> land
    hk = 12
    def hit(t, ph):
        f = ph * hk
        g = {}
        hz = ease_curve([(0, -0.06), (3, -0.15, 'hold'), (5.5, 0.09), (7.3, 0.17, 'hold'), (9.8, 0.04), (11, -0.11, 'hold'), (12, -0.07)], f)
        hips = Vector((0, 0.0, float(hz) * H))
        lean = float(ease_curve([(0, 6), (3, 26, 'hold'), (5.5, -6), (7, -12, 'hold'), (8.5, 22), (11, 18), (12, 10)], f))
        twist = float(ease_curve([(0, 0), (3, -6), (6.8, -26, 'hold'), (8.4, 24), (10, 14), (12, 4)], f))
        P_ = hipq(lean * 0.35, 0, twist * 0.3)
        g['Hips'] = P_
        g['Spine'] = EQ((lean * 0.25, 0, twist * 0.25)); g['Spine1'] = EQ((lean * 0.25, -3, twist * 0.3))
        g['Spine2'] = EQ((lean * 0.2, -4, twist * 0.3))
        g['Neck'] = EQ((-lean * 0.35, 0, -twist * 0.3)); g['Head'] = EQ((-lean * 0.45 - 6, 0, -twist * 0.35))
        # right (hitting) arm: back -> cock overhead -> whip forward/down
        r_flex = float(ease_curve([(0, 20), (3, -50, 'hold'), (5.5, 165), (7, 205, 'hold'), (8.3, 55), (10, 12), (12, 22)], f))
        r_el = float(ease_curve([(0, 50), (3, 15), (5.5, 70), (7, 125, 'hold'), (8.3, 0), (10, 25), (12, 45)], f))
        r_down = float(ease_curve([(0, ad - 4), (3, ad + 4), (7, ad - 18), (8.3, ad - 8), (12, ad - 4)], f))
        l_flex = float(ease_curve([(0, 20), (3, -45, 'hold'), (5.5, 145), (7, 155, 'hold'), (8.5, 30), (10, 20), (12, 22)], f))
        l_el = float(ease_curve([(0, 50), (3, 15), (6.5, 10), (8.5, 100), (12, 50)], f))
        l_down = float(ease_curve([(0, ad - 4), (3, ad + 4), (7, ad - 12), (9, ad - 4), (12, ad - 4)], f))
        arms(g, (l_down, l_flex, 0, l_el, 0), (r_down, r_flex, 0, r_el, 15))
        shoulders(g, (float(ease_curve([(0, 3), (3, 8), (6.5, -14), (9, 2), (12, 3)], f)), 0),
                     (float(ease_curve([(0, 3), (3, 8), (6.5, -18), (8.5, 4), (12, 3)], f)), float(ease_curve([(0, 0), (6.5, -8), (8.5, 14), (12, 2)], f))))
        # feet: planted in the crouch, airborne from ~5 to ~10.5
        air = float(ease_curve([(0, 0), (4.6, 0), (6.2, 0.11), (7.6, 0.14, 'hold'), (9.6, 0.04), (10.6, 0), (12, 0)], f))
        tuck = float(ease_curve([(0, 0), (4.6, 0), (6.5, 0.07), (8.5, 0.04), (10.6, 0), (12, 0)], f))
        fp = float(ease_curve([(0, 0), (4.0, 8), (5.2, 40), (7, 30), (9.6, 15), (10.6, 0), (12, 0)], f))
        lf = feet['Left'] + Vector((0, 0.01 * H + tuck * H * 0.6, air * H))
        rf = feet['Right'] + Vector((0, 0.02 * H + tuck * H, (air + 0.01 * (air > 0)) * H))
        legs(g, P_, hips, lf, rf, fp, fp, max(0, fp - 15), max(0, fp - 15))
        return g, hips
    bake('hit', hk, hit, False)

    # ── cheer: 1.0 s loop, arms up in a V, one hop with two arm pumps
    def cheer(t, ph):
        f = ph * 30
        g = {}
        hz = ease_curve([(0, -0.06), (5, -0.10, 'hold'), (9, 0.02), (13, 0.07, 'hold'), (18, 0.0), (21, -0.10, 'hold'), (26, -0.05), (30, -0.06)], f, loop=30)
        air = float(ease_curve([(0, 0), (8.5, 0), (13, 0.06, 'hold'), (17.5, 0.0), (30, 0)], f, loop=30))
        hips = Vector((0, 0, float(hz) * H))
        pump = math.sin(4 * math.pi * ph)
        P_ = hipq(-3 + 3 * pump, 0, 0)
        g['Hips'] = P_
        g['Spine'] = EQ((-2, 0, 0)); g['Spine1'] = EQ((-4 - 2 * pump, 0, 0)); g['Spine2'] = EQ((-4, 0, 0))
        g['Neck'] = EQ((-6, 0, 0)); g['Head'] = EQ((-12 - 3 * pump, 4 * math.sin(2 * math.pi * ph), 0))
        shoulders(g, (-14 - 4 * pump, 0), (-14 - 4 * pump, 0))
        up = -62 - 10 * pump
        arms(g, (up, 18, 0, 25 - 20 * pump, 0), (up, 18, 0, 25 - 20 * pump, 0))
        lf = feet['Left'] + Vector((0.01 * H, 0, air * H)); rf = feet['Right'] + Vector((-0.01 * H, 0.0, air * H))
        fp = 25 * air / 0.06
        legs(g, P_, hips, lf, rf, fp, fp, fp * 0.5, fp * 0.5)
        return g, hips
    bake('cheer', 30, cheer, True)

    # ── sad: 2.0 s loop, slumped, head down, slow sway and a sigh
    def sad(t, ph):
        s = math.sin(2 * math.pi * ph); c = math.cos(2 * math.pi * ph)
        sigh = float(ease_curve([(0, 0), (12, 1, 'hold'), (30, 0), (60, 0)], ph * 60, loop=60))
        g = {}
        hips = Vector((0.012 * H * s, 0.01 * H, -0.03 * H + 0.004 * H * sigh))
        P_ = hipq(6, 2 * s, 2 * s)
        g['Hips'] = P_
        g['Spine'] = EQ((8, -1.5 * s, 0)); g['Spine1'] = EQ((10 - 4 * sigh, -1.5 * s, 0)); g['Spine2'] = EQ((10 - 3 * sigh, -1 * s, 0))
        g['Neck'] = EQ((12, 0, 0)); g['Head'] = EQ((22 - 6 * sigh, 3 * math.sin(2 * math.pi * ph - 0.9), -5 * math.sin(2 * math.pi * ph - 0.9)))
        shoulders(g, (14 - 6 * sigh, 10), (14 - 6 * sigh, 10))
        arms(g, (min(84, ad + 8), 6 + 3 * math.sin(2 * math.pi * ph - 1.2), 25, 12, 8),
                (min(84, ad + 8), 6 - 3 * math.sin(2 * math.pi * ph - 1.2), 25, 12, 8))
        legs(g, P_, hips, feet['Left'] + Vector((0, -0.005 * H, 0)), feet['Right'] + Vector((0, 0.01 * H, 0)))
        return g, hips
    bake('sad', 60, sad, True)
    return clips


# ───────────────────────────────────────────── 7. export
def export(path, arm, body):
    bpy.ops.object.select_all(action='DESELECT')
    arm.select_set(True); body.select_set(True)
    bpy.context.view_layer.objects.active = arm
    for pb in arm.pose.bones:
        pb.rotation_quaternion = Quaternion(); pb.location = Vector()
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=True, export_yup=True,
        export_texcoords=True, export_normals=True, export_tangents=False,
        export_image_format='JPEG', export_jpeg_quality=82, export_image_quality=82,
        export_skins=True, export_animations=True, export_animation_mode='NLA_TRACKS',
        export_force_sampling=True, export_frame_step=1, export_optimize_animation_size=True,
        export_def_bones=False, export_leaf_bone=False, export_morph=False,
        export_reset_pose_bones=True, export_rest_position_armature=True, export_materials='EXPORT')


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument('--id', required=True); ap.add_argument('--src', required=True); ap.add_argument('--out', required=True)
    ap.add_argument('--report'); ap.add_argument('--blend'); ap.add_argument('--tris', type=int)
    a = ap.parse_args(argv)
    P = dict(DEFAULTS); P.update(PARAMS.get(a.id, {}))
    if a.tris: P['tris'] = a.tris
    bpy.context.scene.render.fps = FPS

    body = import_clean(a.src)
    bpy.context.scene.render.fps = FPS; bpy.context.scene.render.fps_base = 1.0
    V = verts_np(body)
    lm = find_landmarks(V, P)
    log('landmarks: H=%.3f shZ=%.3f neckZ=%.3f crotchZ=%.3f torsoX=%.3f armThick L%.3f R%.3f' % (
        lm['H'], lm['shZ'], lm['neckZ'], lm['crotchZ'], lm['torsoX'], lm['L']['thick'], lm['R']['thick']))
    decimate(body, P['tris'])
    fix_material(body, lift=P['tex_lift'])
    arm = build_armature(lm)
    compute_weights(body, arm, lm, P)
    clips = make_clips(arm, lm, P)
    export(a.out, arm, body)
    if a.blend: bpy.ops.wm.save_as_mainfile(filepath=a.blend)
    rep = dict(id=a.id, tris=len(body.data.polygons), verts=len(body.data.vertices), bones=len(arm.data.bones),
               bytes=os.path.getsize(a.out), clips={k: (v[1] - v[0]) / FPS for k, v in clips.items()},
               landmarks={k: (v if isinstance(v, float) else None) for k, v in lm.items() if isinstance(v, float)})
    log('REPORT ' + json.dumps(rep))
    if a.report:
        with open(a.report, 'w') as fh: json.dump(rep, fh, indent=1)


if __name__ == '__main__':
    main()
