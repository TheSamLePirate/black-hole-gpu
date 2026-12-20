# A monument's open model made into one textured mesh the game draws well (docs/MONUMENTS.md): run by Blender, headless —
#   Blender -b --factory-startup -P scripts/lib/monuments/bake.py -- <in.glb> <out.glb> '<options JSON>'
#   options: triangles, px (the picture's side), crop ([x0, x1, y0, y1, z0, z1] shares of the source's box, east/north/up: the
#   faces whose centre is outside left out — a capture's surroundings, a display base), smooth (the crease angle [deg])
# Its meshes joined (the high copy, its own materials and pictures), the crop applied, a low copy simplified to `triangles`
# (collapse), its normals smoothed below the crease angle, unwrapped again (smart projection, its islands packed) and its base
# colour baked from the high copy into one square picture (Cycles, diffuse colour only: no light, no shadow — the game lights
# it). The low copy written as a GLB with that picture (PNG beside it); textured.ts turns it, scales it, encodes the picture to
# KTX2 (basisu) and build-gis-monuments.ts places it.
import json
import math
import sys

import bpy
import bmesh
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1 :]
src, dst = argv[0], argv[1]
opt = json.loads(argv[2])
tris, px = int(opt["triangles"]), int(opt.get("px", 1024))
crop = opt.get("crop")
max_face = opt.get("maxFace")
smooth = float(opt.get("smooth", 40))

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)

# the meshes joined, their transforms applied
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH" and len(o.data.polygons)]
for o in bpy.context.scene.objects:
    o.select_set(False)
for o in meshes:
    o.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
if len(meshes) > 1:
    bpy.ops.object.join()
high = bpy.context.view_layer.objects.active
bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
for o in list(bpy.context.scene.objects):
    if o is not high:
        bpy.data.objects.remove(o, do_unlink=True)

# its surroundings left out
lo = [min(v.co[k] for v in high.data.vertices) for k in range(3)]
hi = [max(v.co[k] for v in high.data.vertices) for k in range(3)]
if crop or max_face:
    bm = bmesh.new()
    bm.from_mesh(high.data)
    box = [(lo[k] + crop[2 * k] * (hi[k] - lo[k]), lo[k] + crop[2 * k + 1] * (hi[k] - lo[k])) if crop else (-math.inf, math.inf) for k in range(3)]
    # (a display plane, a backdrop: faces larger than this share of the box's diagonal squared)
    big = max_face * sum((hi[k] - lo[k]) ** 2 for k in range(3)) if max_face else math.inf

    def inside(f):
        c = f.calc_center_median()
        return all(box[k][0] <= c[k] <= box[k][1] for k in range(3)) and f.calc_area() <= big

    gone = [f for f in bm.faces if not inside(f)]
    bmesh.ops.delete(bm, geom=gone, context="FACES")
    loose = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bm.to_mesh(high.data)
    bm.free()
zs = [v.co.z for v in high.data.vertices]
H = max(zs) - min(zs)

# the low copy: welded, simplified, unwrapped again
low = high.copy()
low.data = high.data.copy()
low.name = "low"
bpy.context.collection.objects.link(low)
for o in bpy.context.scene.objects:
    o.select_set(False)
low.select_set(True)
bpy.context.view_layer.objects.active = low
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.mesh.remove_doubles(threshold=H * 2e-5)
bpy.ops.object.mode_set(mode="OBJECT")
n = sum(len(p.vertices) - 2 for p in low.data.polygons)
if n > tris:
    d = low.modifiers.new("decimate", "DECIMATE")
    d.ratio = tris / n
    d.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=d.name)
bpy.ops.mesh.customdata_custom_splitnormals_clear()
bpy.ops.object.shade_smooth_by_angle(angle=math.radians(smooth))
low.data.materials.clear()
while low.data.uv_layers:
    low.data.uv_layers.remove(low.data.uv_layers[0])
low.data.uv_layers.new(name="baked")
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=math.radians(float(opt.get("unwrap", 80))), island_margin=0.0, area_weight=0.0, scale_to_bounds=False)
bpy.ops.uv.pack_islands(margin=0.003, margin_method="FRACTION", rotate=True, shape_method="AABB")
bpy.ops.object.mode_set(mode="OBJECT")

# its picture and material
img = bpy.data.images.new("baked", px, px, alpha=False)
# (its texels no face covers: a stone grey, not black — the coarse mip levels mix them in)
img.pixels.foreach_set([0.2, 0.19, 0.17, 1.0] * (px * px))
mat = bpy.data.materials.new("baked")
nt = mat.node_tree
bsdf = nt.nodes.get("Principled BSDF")
tex = nt.nodes.new("ShaderNodeTexImage")
tex.image = img
nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
bsdf.inputs["Roughness"].default_value = 0.85
bsdf.inputs["Metallic"].default_value = 0.0
low.data.materials.append(mat)
nt.nodes.active = tex

# the high copy's materials made to emit their base colour (lit, unlit — KHR_materials_unlit's emission —, a picture, vertex
# colours or a plain colour): the bake reads emission alone, no light
for m in high.data.materials:
    if m is None or not m.node_tree:
        continue
    t = m.node_tree
    out = next((n for n in t.nodes if n.type == "OUTPUT_MATERIAL"), None) or t.nodes.new("ShaderNodeOutputMaterial")
    feed, plain = None, (0.6, 0.6, 0.6, 1.0)
    for n in t.nodes:
        for name in ("Base Color", "Color", "Emission Color"):
            s = n.inputs.get(name) if n.type in ("BSDF_PRINCIPLED", "EMISSION", "BACKGROUND", "BSDF_DIFFUSE") else None
            if s is None:
                continue
            if s.is_linked and feed is None:
                feed = s.links[0].from_socket
            elif not s.is_linked and n.type == "BSDF_PRINCIPLED" and name == "Base Color":
                plain = tuple(s.default_value)
    if feed is None:
        img_node = next((n for n in t.nodes if n.type == "TEX_IMAGE" and n.image), None)
        feed = img_node.outputs["Color"] if img_node else None
    em = t.nodes.new("ShaderNodeEmission")
    em.inputs["Strength"].default_value = 1.0
    if feed is not None:
        t.links.new(feed, em.inputs["Color"])
    else:
        em.inputs["Color"].default_value = plain
    t.links.new(em.outputs["Emission"], out.inputs["Surface"])
    for n in t.nodes:
        if n.type == "OUTPUT_MATERIAL" and n is not out:
            n.is_active_output = False
    out.is_active_output = True

# baked: the high copy's base colour onto the low one (selected to active, a short ray each way)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 4
scene.render.bake.use_selected_to_active = True
scene.render.bake.cage_extrusion = H * 0.01
scene.render.bake.max_ray_distance = H * 0.04
scene.render.bake.margin = 8
scene.render.bake.use_clear = False

high.hide_render = False
for o in bpy.context.scene.objects:
    o.select_set(False)
high.select_set(True)
low.select_set(True)
bpy.context.view_layer.objects.active = low
bpy.ops.object.bake(type="EMIT")
img.filepath_raw = dst.replace(".glb", ".png")
img.file_format = "PNG"
img.save()

# the low copy written alone
bpy.data.objects.remove(high, do_unlink=True)
for o in bpy.context.scene.objects:
    o.select_set(o is low)
bpy.ops.export_scene.gltf(
    filepath=dst,
    export_format="GLB",
    use_selection=True,
    export_apply=True,
    export_texcoords=True,
    export_normals=True,
    export_materials="EXPORT",
    export_image_format="AUTO",
    export_vertex_color="NONE",
)
print(f"bake: {src} → {dst}: {sum(len(p.vertices) - 2 for p in low.data.polygons)} triangles, {px}² picture, height {H:.3f}")
