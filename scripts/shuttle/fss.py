"""Hubble's berth in the payload bay (docs/PLAN-NAVETTE-HELICOPTERES.md, N11): the « Flight Support System » of the servicing missions, from
NASA's own model (NASA 3D Resources, « Hubble SM4 Carriers / Shuttle Carrier - FSS », free of copyright): the 3DS file read, what its
exporter left out of place put aside, its platform turned over to carry the telescope, the whole thinned from 615 000 triangles."""
import struct

import numpy as np


def read_3ds(path):
    """→ [(name, vertices, triangles, material)], {material: rgb}"""
    b = open(path, "rb").read()
    meshes, mats = [], {}

    def cstr(p):
        e = b.index(b"\0", p)
        return b[p:e].decode("latin1"), e + 1

    def chunks(p, end):
        while p + 6 <= end:
            i, n = struct.unpack_from("<HI", b, p)
            if n < 6:
                return
            yield i, p + 6, p + n
            p += n

    def rgb(p, end):
        for i, q, _ in chunks(p, end):
            if i in (0x0011, 0x0012):
                return tuple(x / 255 for x in b[q : q + 3])
            if i in (0x0010, 0x0013):
                return struct.unpack_from("<3f", b, q)
        return (0.7, 0.7, 0.7)

    def mesh(name, p, end):
        V = F = None
        mat = ""
        for i, q, e in chunks(p, end):
            if i == 0x4110:
                V = np.frombuffer(b, "<f4", 3 * struct.unpack_from("<H", b, q)[0], q + 2).reshape(-1, 3).astype(float)
            if i == 0x4120:
                k = struct.unpack_from("<H", b, q)[0]
                F = np.frombuffer(b, "<u2", 4 * k, q + 2).reshape(-1, 4)[:, :3].astype(int)
                most = -1
                for j, r, _ in chunks(q + 2 + 8 * k, e):
                    if j == 0x4130:
                        s, r = cstr(r)
                        c = struct.unpack_from("<H", b, r)[0]
                        if c > most:
                            most, mat = c, s
        if V is not None and F is not None and len(F):
            meshes.append((name, V, F, mat))

    def walk(p, end):
        for i, q, e in chunks(p, end):
            if i in (0x4D4D, 0x3D3D):
                walk(q, e)
            elif i == 0xAFFF:
                name, c = "", (0.7, 0.7, 0.7)
                for j, r, f in chunks(q, e):
                    if j == 0xA000:
                        name = cstr(r)[0]
                    if j == 0xA020:
                        c = rgb(r, f)
                mats[name] = c
            elif i == 0x4000:
                name, r = cstr(q)
                for j, s, f in chunks(r, e):
                    if j == 0x4100:
                        mesh(name, s, f)

    walk(0, len(b))
    return meshes, mats


# (its colours as flown: the gold film dulled by the white cloth over it, the metals; the file's are its exporter's)
COLOURS = {"Kapton Master": (0.62, 0.5, 0.33), "Paint - Yello1": (0.85, 0.7, 0.12), "Paint - Yellow": (0.85, 0.7, 0.12)}
# (a piece a metre long: its triangles at most)
BUDGET = 300
HINGE = np.array([0.0, 0.1, 2.95])


def pieces(V, F):
    """The mesh's connected pieces, its vertices welded: [(vertices, triangles)]."""
    _, first, inv = np.unique(np.round(V / 5e-4).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    V, F = V[first], inv.reshape(-1)[F]
    F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]
    tag = np.arange(len(V))
    while len(F):
        low = tag[F].min(1)
        new = tag.copy()
        for k in range(3):
            np.minimum.at(new, F[:, k], low)
        new = new[new]
        if (new == tag).all():
            break
        tag = new
    out = []
    for t in np.unique(tag[F[:, 0]]) if len(F) else []:
        f = F[tag[F[:, 0]] == t]
        used, g = np.unique(f, return_inverse=True)
        out.append((V[used], g.reshape(-1, 3)))
    return out


def berth(path, bpy):
    """→ [(vertices, triangles, rgb)] in the model's frame [m]: x across the bay, y along it (the nose at −y), z up; one per colour."""
    meshes, mats = read_3ds(path)
    kept = []
    for name, V, F, m in meshes:
        rgb = COLOURS.get(m, mats.get(m, (0.7, 0.7, 0.7)))
        # (piece by piece: the exporter left some parts of a mesh metres away)
        for V, F in pieces(V / 1000, F):
            lo, hi = V.min(0), V.max(0)
            c = (lo + hi) / 2
            size = float((hi - lo).max())
            if abs(c[0]) > 2.7 or abs(c[1]) > 0.8 or lo[2] < -1.6 or hi[2] > 3.3 or size < 0.1:
                continue
            # (its platform, stowed upright for the launch: turned over to lie on the cradle's horns, its latches up)
            if lo[2] > 1.1 and max(-lo[0], hi[0]) < 1.25 and (c[2] > 1.6 or name == "-TRANSLATO"):
                d = V - HINGE
                V = np.stack([d[:, 0], -d[:, 2] - 0.8, -d[:, 1] - 0.35], 1) + HINGE
            kept.append((V, F, rgb, size))
    by = {}
    # (its flat faces made one, then each piece thinned to a budget of its own size: a beam keeps its shape, a bolt goes)
    for V, F, rgb, size in kept:
        me = bpy.data.meshes.new("f")
        me.from_pydata(V.tolist(), [], F.tolist())
        ob = bpy.data.objects.new("f", me)
        bpy.context.scene.collection.objects.link(ob)
        flat = ob.modifiers.new("p", "DECIMATE")
        flat.decimate_type, flat.angle_limit = "DISSOLVE", np.radians(6)
        ob.modifiers.new("t", "TRIANGULATE")
        r = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
        n = len(r.polygons)
        most = max(12, int(BUDGET * size**1.2))
        if n > most:
            md = ob.modifiers.new("d", "DECIMATE")
            md.ratio = most / n
            r = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
        r.calc_loop_triangles()
        if len(r.loop_triangles):
            by.setdefault(rgb, []).append((np.array([v.co[:] for v in r.vertices]), np.array([t.vertices[:] for t in r.loop_triangles])))
        bpy.data.objects.remove(ob)
    out = []
    for rgb, L in by.items():
        at = np.cumsum([0] + [len(v) for v, _ in L])
        out.append((np.concatenate([v for v, _ in L]), np.concatenate([f + a for (_, f), a in zip(L, at)]), rgb))
    return out
