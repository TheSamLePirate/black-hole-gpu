"""
A coarse hull's triangles made smooth (docs/PLAN-NAVETTE-HELICOPTERES.md, N1): each edge a cubic (Hermite) curve that leaves its two
ends in their tangent planes, split in halves while it strays from the straight line by more than `tol` — the original vertices kept
where they are, the UVs split linearly, so a texture made for the coarse mesh still fits. Pure Python + numpy.

 - the faces are welded by position over all the parts given together (a seam between two parts that share their vertices stays shut);
 - an edge is a FEATURE where its two faces turn by more than `crease`, or where it has one face (a rim) or more than two: it follows
   the feature line it belongs to (Catmull–Rom through its neighbours, straight at a corner sharper than `corner`), the same curve seen
   from either side; every other edge follows its ends' normals;
 - a triangle is cut by the edges of its own that split, whatever its neighbours do: an edge's halves are kept by its two ends, so both
   its faces meet the same points — no crack.
"""
import math

import numpy as np


def smooth_hull(pos, uv, tag, crease=38.0, corner=40.0, tol=0.004, depth=5, wide=False):
    """pos (n, 3, 3), uv (n, 3, 2), tag (n,) any integer kept → pos, nrm (m, 3, 3), uv, tag. `wide`: a corner's normal leans to its
    widest faces (a made thing's: a tube beside its flange), not by their angles alone (a hull's)."""
    n = len(pos)
    key = np.round(pos.reshape(-1, 3) / 5e-4).astype(np.int64)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    inv = inv.reshape(-1, 3)
    V = [np.array(p) for p in pos.reshape(-1, 3)[first]]
    fn = np.cross(pos[:, 1] - pos[:, 0], pos[:, 2] - pos[:, 0])
    ar = np.linalg.norm(fn, axis=1)
    ok = (ar > 1e-9) & (inv[:, 0] != inv[:, 1]) & (inv[:, 1] != inv[:, 2]) & (inv[:, 0] != inv[:, 2])
    fu = fn / np.maximum(ar, 1e-30)[:, None]
    faces = [f for f in range(n) if ok[f]]
    ek = lambda a, b: (a, b) if a < b else (b, a)
    edges = {}
    for f in faces:
        for k in range(3):
            edges.setdefault(ek(inv[f, k], inv[f, (k + 1) % 3]), []).append(f)
    cosc = math.cos(math.radians(crease))
    feature = {e for e, fs in edges.items() if len(fs) != 2 or fu[fs[0]] @ fu[fs[1]] < cosc}
    # the corners' normals: the faces about a vertex reached without crossing a feature, weighted by their angle there
    at = {}
    for f in faces:
        for k in range(3):
            at.setdefault(inv[f, k], []).append(f)
    nrm = {}
    for v, fs in at.items():
        left = set(fs)
        while left:
            fan, todo = [], [left.pop()]
            while todo:
                f = todo.pop()
                fan.append(f)
                for w in inv[f]:
                    if w == v or ek(v, w) in feature:
                        continue
                    for g in edges[ek(v, w)]:
                        if g in left:
                            left.discard(g)
                            todo.append(g)
            s = np.zeros(3)
            for f in fan:
                a, b = [V[w] - V[v] for w in inv[f] if w != v]
                c = a @ b / (np.linalg.norm(a) * np.linalg.norm(b) or 1)
                s += fu[f] * math.acos(min(1.0, max(-1.0, c))) * (ar[f] if wide else 1.0)
            l = np.linalg.norm(s)
            for f in fan:
                nrm[f, v] = s / l if l > 1e-9 else fu[f]
    # the feature lines' tangents: at each end, towards the neighbour that best goes on
    lines = {}
    for a, b in feature:
        lines.setdefault(a, []).append(b)
        lines.setdefault(b, []).append(a)
    cosk = math.cos(math.radians(corner))

    def along(v, w):
        """The unit tangent at v of the feature edge v → w (its own direction at a corner)."""
        d = V[w] - V[v]
        L = np.linalg.norm(d)
        d = d / L
        best, bc = None, cosk
        for u in lines[v]:
            if u == w:
                continue
            e = V[v] - V[u]
            l = np.linalg.norm(e)
            c = e @ d / l
            if c > bc:
                best, bc = e / l, c
        if best is None:
            return d
        t = best + d
        return t / np.linalg.norm(t)

    def flat(d, m):
        t = d - m * (d @ m)
        l = np.linalg.norm(t)
        return t / l if l > 1e-9 else d

    def held(u, L, na, nb, height):
        """The tangents at the ends of an edge along u, in its ends' planes — but never a bow wider than its thinner face allows: a
        five-metre tube's sides, their ends' normals tilted by a flange, would swell like cloth (well-made triangles bow by a twelfth
        of their height)."""
        ta, tb = flat(u, na), flat(u, nb)
        bow = np.linalg.norm(ta - tb) * L / 8
        k = min(1.0, 0.15 * height / bow) if bow > 0 else 1.0
        return u + (ta - u) * k, u + (tb - u) * k

    curve = {}  # (edge → (tangents at its two ends, from a to b, scaled to its length; a feature's))
    for e, fs in edges.items():
        a, b = e
        d = V[b] - V[a]
        L = np.linalg.norm(d)
        if e in feature:
            ta, tb = along(a, b), -along(b, a)
        else:
            f = fs[0]
            ta, tb = held(d / L, L, nrm[f, a], nrm[f, b], min(ar[g] for g in fs) / L)
        curve[e] = (ta * L, tb * L)
    mids = {}

    def split(a, b):
        """The edge's middle vertex (None: straight enough), its halves' curves made with it."""
        e = ek(a, b)
        if e in mids:
            return mids[e]
        ta, tb = curve[e]
        h = (ta - tb) / 8
        if h @ h <= tol * tol:
            mids[e] = None
            return None
        p, q = V[e[0]], V[e[1]]
        m = len(V)
        V.append((p + q) / 2 + h)
        tm = (1.5 * (q - p) - (ta + tb) / 4) / 2
        curve[ek(e[0], m)] = (ta / 2, tm)  # (m the larger index: the curve runs e[0] → m)
        curve[ek(e[1], m)] = (-tb / 2, -tm)
        mids[e] = (m, tm / (np.linalg.norm(tm) or 1))
        return mids[e]

    out_p, out_n, out_t, out_g = [], [], [], []

    def emit(T):
        for v, m, t in T:
            out_p.append(V[v])
            out_n.append(m)
            out_t.append(t)

    def cut(T, d, g):
        S = [split(T[k][0], T[(k + 1) % 3][0]) if d else None for k in range(3)]
        if not any(S):
            emit(T)
            out_g.append(g)
            return
        M = [None] * 3
        for k in range(3):
            if S[k]:
                (_, na, ta), (_, nb, tb) = T[k], T[(k + 1) % 3]
                s = na + nb
                M[k] = (S[k][0], flat(s / (np.linalg.norm(s) or 1), S[k][1]), (ta + tb) / 2)

        wide = np.linalg.norm(np.cross(V[T[1][0]] - V[T[0][0]], V[T[2][0]] - V[T[0][0]]))

        def inner(x, y):
            e = ek(x[0], y[0])
            if e not in curve:
                o, w = (x, y) if x[0] < y[0] else (y, x)
                D = V[w[0]] - V[o[0]]
                L = np.linalg.norm(D) or 1
                ta, tb = held(D / L, L, o[1], w[1], wide / 2 / L)
                curve[e] = (ta * L, tb * L)

        c = sum(1 for s in S if s)
        if c == 3:
            for x, y in ((0, 1), (1, 2), (2, 0)):
                inner(M[x], M[y])
            tris = [(T[0], M[0], M[2]), (M[0], T[1], M[1]), (M[2], M[1], T[2]), (M[0], M[1], M[2])]
        elif c == 2:
            k = next(k for k in range(3) if not S[k])  # (the whole edge: T[k] → T[k+1])
            a, b, o, mb, mo = T[k], T[(k + 1) % 3], T[(k + 2) % 3], M[(k + 1) % 3], M[(k + 2) % 3]
            inner(mb, mo)
            inner(a, mb)
            tris = [(a, b, mb), (a, mb, mo), (mo, mb, o)]
        else:
            k = next(k for k in range(3) if S[k])
            a, b, o, m = T[k], T[(k + 1) % 3], T[(k + 2) % 3], M[k]
            inner(m, o)
            tris = [(a, m, o), (m, b, o)]
        for t in tris:
            cut(t, d - 1, g)

    for f in faces:
        cut([(inv[f, k], nrm[f, inv[f, k]], uv[f, k]) for k in range(3)], depth, tag[f])
    P = np.array(out_p).reshape(-1, 3, 3)
    N = np.array(out_n).reshape(-1, 3, 3)
    return P, N, np.array(out_t).reshape(-1, 3, 2), np.array(out_g)
