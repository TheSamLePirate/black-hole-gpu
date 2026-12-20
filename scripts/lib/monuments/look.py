# A textured monument's look at the build (docs/MONUMENTS.md): its GLB drawn by Blender (Workbench, its picture, a studio light)
# from four sides and above, one PNG a view — to judge the baked picture without the game. Not the game's light.
#   Blender -b --factory-startup -P scripts/lib/monuments/look.py -- <model.glb> <out prefix> [px]
import math
import sys

import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1 :]
src, out = argv[0], argv[1]
px = int(argv[2]) if len(argv) > 2 else 480

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
objs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
lo = Vector((math.inf,) * 3)
hi = Vector((-math.inf,) * 3)
for o in objs:
    for c in o.bound_box:
        w = o.matrix_world @ Vector(c)
        lo = Vector(map(min, lo, w))
        hi = Vector(map(max, hi, w))
mid = (lo + hi) / 2
ext = (hi - lo).length / 2

scene = bpy.context.scene
scene.render.engine = "BLENDER_WORKBENCH"
scene.display.shading.light = "STUDIO"
scene.display.shading.color_type = "TEXTURE"
scene.display.shading.show_cavity = False
scene.render.resolution_x = px
scene.render.resolution_y = px
scene.render.film_transparent = False
scene.world = bpy.data.worlds.new("w")
scene.world.color = (0.62, 0.70, 0.80)
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
scene.collection.objects.link(cam)
scene.camera = cam
cam.data.lens = 50
cam.data.clip_start = ext * 0.01
cam.data.clip_end = ext * 20
for k, (az, el) in enumerate([(225, 18), (135, 18), (45, 18), (315, 18), (200, 60)]):
    a, e = math.radians(az), math.radians(el)
    d = ext * 3.0
    cam.location = mid + Vector((math.sin(a) * math.cos(e), math.cos(a) * math.cos(e), math.sin(e))) * d
    cam.rotation_euler = (mid - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = f"{out}-{k}.png"
    bpy.ops.render.render(write_still=True)
