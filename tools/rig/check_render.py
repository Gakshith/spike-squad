# Usage: blender -b --factory-startup -P tools/rig/check_render.py -- --glb models/ember.glb --out <dir>/ember
"""Re-import an exported character GLB into a fresh scene, verify bones / clips / frame ranges, and render
contact sheets: rest (front, back, side), stress pose, clip mid-frames, hit beats, and a game-camera view."""
import bpy, sys, os, math, json, argparse
import numpy as np
from mathutils import Vector, Quaternion, Matrix

EXPECT_BONES = 22
EXPECT_CLIPS = {'idle', 'run', 'hit', 'cheer', 'sad', 'ready', 'dig', 'set', 'spike', 'serve', 'serveHold', 'block', 'dive', 'call', 'miss'}
VOLLEY = {  # clip -> frames, view yaw
    'ready': ([0, 9, 18, 27], 60), 'serveHold': ([0, 12, 24, 36], 40),
    'dig': ([0, 2, 4, 6, 8, 11, 15, 20], 65), 'set': ([0, 2, 4, 6, 8, 11, 15, 20], 65),
    'spike': ([0, 4, 7, 10, 11, 12, 14, 16, 21, 26], 65), 'serve': ([0, 3, 6, 8, 10, 12, 14, 16, 20, 26], 65),
    'block': ([0, 4, 7, 10, 12, 15, 18, 22, 26], 65), 'dive': ([0, 2, 4, 6, 8, 10, 12, 16, 21, 25, 30], 65),
    'call': ([0, 7, 15, 22], 40), 'miss': ([0, 3, 6, 9, 14, 19, 24, 30], 30)}
TW, TH = 340, 440


def R(axis, deg):
    return Quaternion(Vector({'X': (1, 0, 0), 'Y': (0, 1, 0), 'Z': (0, 0, 1)}[axis]), math.radians(deg))


def mirror_q(q):
    return Quaternion((q.w, q.x, -q.y, -q.z))


def setup(glb):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = 30; bpy.context.scene.render.fps_base = 1.0
    bpy.ops.import_scene.gltf(filepath=glb)
    sc = bpy.context.scene
    arm = next(o for o in sc.objects if o.type == 'ARMATURE')
    body = next(o for o in sc.objects if o.type == 'MESH')
    return sc, arm, body


def verify(arm, body):
    info = {'bones': len(arm.data.bones), 'bone_names': [b.name for b in arm.data.bones],
            'tris': sum(len(p.vertices) - 2 for p in body.data.polygons),
            'vgroups': len(body.vertex_groups), 'clips': {}}
    for act in bpy.data.actions:
        fr = act.frame_range
        info['clips'][act.name] = [round(fr[0], 2), round(fr[1], 2)]
    names = {n.split('|')[-1] for n in info['clips']}
    info['ok'] = info['bones'] == EXPECT_BONES and EXPECT_CLIPS <= names
    # unweighted vertices
    unw = sum(1 for v in body.data.vertices if not any(g.weight > 0 for g in v.groups))
    info['unweighted_verts'] = unw
    co = [body.matrix_world @ v.co for v in body.data.vertices]
    info['bbox_min'] = [round(min(c[i] for c in co), 3) for i in range(3)]
    info['bbox_max'] = [round(max(c[i] for c in co), 3) for i in range(3)]
    return info


def stage(sc, body):
    sc.render.engine = 'BLENDER_WORKBENCH'
    sh = sc.display.shading
    sh.light = 'STUDIO'; sh.color_type = 'TEXTURE'; sh.show_cavity = False
    sh.show_object_outline = False; sh.background_type = 'WORLD' if False else 'VIEWPORT'
    sh.background_color = (0.80, 0.82, 0.86)
    sc.render.resolution_x = TW; sc.render.resolution_y = TH; sc.render.film_transparent = False
    w = bpy.data.worlds.new('w'); w.color = (0.80, 0.82, 0.86); sc.world = w
    for m in body.data.materials:
        if m and m.node_tree:
            tex = [n for n in m.node_tree.nodes if n.type == 'TEX_IMAGE']
            if tex: m.node_tree.nodes.active = tex[0]
    sc.view_settings.view_transform = 'Standard'
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    # ground disc for contact reading
    H = max((body.matrix_world @ v.co).z for v in body.data.vertices)
    bpy.ops.mesh.primitive_circle_add(vertices=48, radius=0.3 * H, fill_type='NGON', location=(0, 0, 0))
    g = bpy.context.active_object; g.name = 'ground'
    mat = bpy.data.materials.new('g'); mat.diffuse_color = (0.55, 0.57, 0.6, 1); g.data.materials.append(mat)
    txt = bpy.data.curves.new('lbl', 'FONT'); t = bpy.data.objects.new('lbl', txt); sc.collection.objects.link(t)
    txt.size = 0.09; t.parent = cam
    tm = bpy.data.materials.new('t'); tm.diffuse_color = (0.1, 0.1, 0.12, 1); txt.materials.append(tm)
    return cam, t


def aim(cam, yaw_deg, elev_deg, H, ortho=True, dist=6.0, center_z=None):
    cz = H * 0.5 if center_z is None else center_z
    a = math.radians(yaw_deg); e = math.radians(elev_deg)
    d = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
    cam.location = Vector((0, 0, cz)) + d * dist
    cam.rotation_euler = (Vector((0, 0, cz)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
    cam.data.type = 'ORTHO' if ortho else 'PERSP'
    cam.data.ortho_scale = H * 1.45
    cam.data.clip_end = 100


def label(t, cam, text):
    t.data.body = text
    s = cam.data.ortho_scale
    t.location = (-s * 0.5 * TW / TH + 0.03 * s, s * 0.5 - 0.09 * s, -1.0)
    t.data.size = 0.055 * s


def render(sc, path):
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(path)
    a = np.empty(img.size[0] * img.size[1] * 4, dtype=np.float32); img.pixels.foreach_get(a)
    a = a.reshape(img.size[1], img.size[0], 4); bpy.data.images.remove(img); os.remove(path)
    return a


def sheet(tiles, cols, path):
    rows = (len(tiles) + cols - 1) // cols
    h, w = tiles[0].shape[:2]
    out = np.ones((rows * h, cols * w, 4), dtype=np.float32)
    for i, t in enumerate(tiles):
        r, c = divmod(i, cols)
        out[(rows - 1 - r) * h:(rows - r) * h, c * w:(c + 1) * w] = t  # blender pixels are bottom-up
    img = bpy.data.images.new(os.path.basename(path), cols * w, rows * h)
    img.pixels.foreach_set(out.ravel()); img.filepath_raw = path; img.file_format = 'PNG'; img.save()
    bpy.data.images.remove(img)


def clear_anim(arm):
    ad = arm.animation_data
    if ad:
        for tr in ad.nla_tracks: tr.mute = True
        ad.action = None
    for pb in arm.pose.bones:
        pb.rotation_mode = 'QUATERNION'; pb.rotation_quaternion = Quaternion(); pb.location = Vector(); pb.scale = Vector((1, 1, 1))


def set_action(arm, act):
    ad = arm.animation_data or arm.animation_data_create()
    for tr in ad.nla_tracks: tr.mute = True
    ad.action = act
    try:
        if act.slots and ad.action_slot is None: ad.action_slot = act.slots[0]
    except AttributeError:
        pass


def pose_delta(arm, glob):
    """glob: bone -> armature-space delta (same convention as rig_character.Poser)."""
    for pb in arm.pose.bones:
        Q = glob.get(pb.name)
        if Q is None: continue
        r = pb.bone.matrix_local.to_quaternion()
        pb.rotation_mode = 'QUATERNION'; pb.rotation_quaternion = r.inverted() @ Q @ r


def main():
    argv = sys.argv[sys.argv.index('--') + 1:]
    ap = argparse.ArgumentParser(); ap.add_argument('--glb', required=True); ap.add_argument('--out', required=True)
    a = ap.parse_args(argv)
    sc, arm, body = setup(a.glb)
    info = verify(arm, body)
    print('[check] ' + json.dumps({k: v for k, v in info.items() if k != 'bone_names'}), flush=True)
    os.makedirs(os.path.dirname(a.out), exist_ok=True)
    with open(a.out + '_check.json', 'w') as fh: json.dump(info, fh, indent=1)
    H = info['bbox_max'][2] - info['bbox_min'][2]
    cam, lbl = stage(sc, body)
    tmp = a.out + '_tmp.png'
    acts = {act.name.split('|')[-1]: act for act in bpy.data.actions}

    # 1. rest pose sheet
    clear_anim(arm); sc.frame_set(0)
    tiles = []
    for name, yaw, el in (('rest front', 0, 4), ('rest back', 180, 4), ('rest side', 90, 4), ('rest 3/4', 35, 12)):
        aim(cam, yaw, el, H); label(lbl, cam, name); tiles.append(render(sc, tmp))
    sheet(tiles, 4, a.out + '_rest.png')

    # 2. stress pose: arms overhead, elbows 90, one knee up 90, other knee back 90
    g = {}
    for sg, s in ((1, 'Left'), (-1, 'Right')):
        q = R('Y', -80); g[s + 'Arm'] = q if sg > 0 else mirror_q(q)
        q = R('Z', -90); g[s + 'ForeArm'] = q if sg > 0 else mirror_q(q)
    g['LeftUpLeg'] = R('X', -90); g['LeftLeg'] = R('X', 90)
    g['RightLeg'] = R('X', 90)
    g2 = {}
    for sg, s in ((1, 'Left'), (-1, 'Right')):
        q = R('X', -90) @ R('Y', 80); g2[s + 'Arm'] = q if sg > 0 else mirror_q(q)
        q = R('Y', -90); g2[s + 'ForeArm'] = q if sg > 0 else mirror_q(q)
    g2['Spine1'] = R('Z', 25); g2['Head'] = R('X', 25)
    tiles = []
    for gi, (gg, nm) in enumerate(((g, 'stress A'), (g2, 'stress B'))):
        clear_anim(arm); pose_delta(arm, gg); bpy.context.view_layer.update()
        for yaw, el, v in ((0, 4, 'front'), (90, 4, 'side'), (35, 25, '3/4')):
            aim(cam, yaw, el, H * 1.1, center_z=H * 0.55); label(lbl, cam, nm + ' ' + v); tiles.append(render(sc, tmp))
    sheet(tiles, 3, a.out + '_stress.png')

    # 3. clips: middle frame of each, 3/4 view, plus side for run/hit
    tiles = []
    for nm in ('idle', 'run', 'hit', 'cheer', 'sad'):
        act = acts.get(nm)
        if not act: continue
        clear_anim(arm); set_action(arm, act)
        f0, f1 = act.frame_range; mid = round((f0 + f1) / 2)
        sc.frame_set(int(mid))
        aim(cam, 30, 10, H * 1.25, center_z=H * 0.6); label(lbl, cam, '%s f%d' % (nm, mid)); tiles.append(render(sc, tmp))
    sheet(tiles, 5, a.out + '_clips.png')

    # 4. beats: hit 0,3,6,7,8,10,12 side view; run 0..14 step 2 side view
    for nm, frames, yaw in (('hit', [0, 3, 5, 7, 8, 10, 12], 70), ('run', [0, 2, 4, 6, 8, 10, 12, 14], 90),
                            ('idle', [0, 12, 24, 36], 30), ('cheer', [0, 5, 10, 13, 18, 22], 30), ('sad', [0, 15, 30, 45], 30)):
        act = acts.get(nm)
        if not act: continue
        clear_anim(arm); set_action(arm, act); tiles = []
        for f in frames:
            sc.frame_set(f); aim(cam, yaw, 8, H * 1.35, center_z=H * 0.62); label(lbl, cam, '%s f%d' % (nm, f))
            tiles.append(render(sc, tmp))
        sheet(tiles, len(frames), a.out + '_beats_%s.png' % nm)

    # 4b. volleyball clips: one strip per clip, the contact frames from front and 3/4 front, and numbers
    def measure():
        dg = bpy.context.evaluated_depsgraph_get(); ev = body.evaluated_get(dg); me = ev.to_mesh()
        a = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', a); a = a.reshape(-1, 3)
        M = np.array(body.matrix_world); z = (a @ M[:3, :3].T + M[:3, 3])[:, 2]; ev.to_mesh_clear()
        hz = [0.5 * ((arm.matrix_world @ arm.pose.bones[n].head).z + (arm.matrix_world @ arm.pose.bones[n].tail).z) for n in ('LeftHand', 'RightHand')]
        return float(z.min()), hz
    nums = {}; contact = []
    for nm, (frames, yaw) in VOLLEY.items():
        act = acts.get(nm)
        if not act: continue
        clear_anim(arm); set_action(arm, act); tiles = []
        n = int(round(act.frame_range[1])); fc = int(round(0.4 * n)); low = 9
        for f in range(n + 1):
            sc.frame_set(f); m = measure(); low = min(low, m[0])
            if f == fc: hz = m[1]
        nums[nm] = dict(frames=n, lowest=round(low * 2 / H, 3), hands_at_40=[round(v * 2 / H, 2) for v in hz])
        for f in frames:
            sc.frame_set(f); aim(cam, yaw, 8, H * 1.5, center_z=H * 0.68); label(lbl, cam, '%s f%d' % (nm, f)); tiles.append(render(sc, tmp))
        sheet(tiles, min(6, len(frames)), a.out + '_beats_%s.png' % nm)
        sc.frame_set(fc)
        for y, e in ((0, 4), (200, 10)):
            aim(cam, y, e, H * 1.5, center_z=H * 0.68); label(lbl, cam, '%s f%d' % (nm, fc)); contact.append(render(sc, tmp))
    if contact: sheet(contact, 8, a.out + '_contact.png')
    info['volley'] = nums
    with open(a.out + '_check.json', 'w') as fh: json.dump(info, fh, indent=1)
    print('[check] {volley at 2.0 tall} ' + json.dumps(nums), flush=True)

    # 5. game camera: ~62 deg from above, perspective, small (as on a phone) then upscaled 3x nearest
    sc.render.resolution_x = 110; sc.render.resolution_y = 110
    tiles = []
    for nm, fr in (('idle', 0), ('run', 4), ('hit', 7), ('cheer', 13), ('sad', 30),
                   ('ready', 0), ('dig', 8), ('set', 8), ('spike', 12), ('serve', 12), ('block', 12), ('dive', 12), ('call', 7), ('miss', 10)):
        act = acts.get(nm)
        if not act: continue
        clear_anim(arm); set_action(arm, act); sc.frame_set(fr)
        aim(cam, 0, 62, H, ortho=False, dist=H * 2.3, center_z=H * 0.45); cam.data.lens = 50; lbl.data.body = ''
        t = render(sc, tmp)
        tiles.append(np.repeat(np.repeat(t, 3, 0), 3, 1))
    sc.render.resolution_x = TW; sc.render.resolution_y = TH
    if tiles: sheet(tiles, 6, a.out + '_gamecam.png')
    print('[check] sheets written to ' + a.out + '_*.png', flush=True)


if __name__ == '__main__':
    main()
