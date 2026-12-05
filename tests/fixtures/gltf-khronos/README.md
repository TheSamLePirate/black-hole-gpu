# glTF sample models (Khronos glTF-Sample-Assets)

Real glTF 2.0 files the GIS viewer's reader and drawing are checked against (`tests/gis-gltf-real.test.ts`, `tests/e2e/gis-gltf.e2e.test.ts`, `tests/gis-alpha.test.ts`, `tests/e2e/gis-alpha.e2e.test.ts`, `tests/gis-animation.test.ts`, `tests/e2e/gis-anim.e2e.test.ts`; docs/PLAN-GIS-VIEWER-AAA.md G4-3D). Copied unchanged, binary variants (`.glb`), from
<https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models> on 5 December 2026.

| File | What it tests | Licence |
|---|---|---|
| `OrientationTest.glb` | node rotations by quaternions and by matrices: each arrow points at the target of its colour | © 2017, Unknown — [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/legalcode) |
| `NegativeScaleTest.glb` | nodes with a negative scale: the winding turned, the front faces shown, the normals turned | © 2023, Analytical Graphics, Inc. — [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/legalcode) |
| `TextureSettingsTest.glb` | samplers (wrap, filters), double-sided materials | © 2017, Analytical Graphics, Inc. — [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/legalcode) |
| `TextureCoordinateTest.glb` | where UV (0, 0) is: the picture's top left | © 2017, Analytical Graphics, Inc. — [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/legalcode) |
| `BoxVertexColors.glb` | vertex colours (`COLOR_0`): each vertex's colour its position in the unit cube | © 2023, Public — [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/legalcode) |
| `InterpolationTest.glb` | animations: STEP, LINEAR and CUBICSPLINE channels on translation, rotation and scale, one cube each (copied 6 Dec 2026) | © 2017, Public — [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/legalcode) |
| `BoxAnimated.glb` | an animation: two nodes moved by one clip (translation, rotation), no picture (copied 6 Dec 2026) | © 2017, Cesium — [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/legalcode) |
| `AlphaBlendModeTest.glb` | alpha modes: opaque (its alpha ignored), blend, masks at 0.25, 0.5 (default) and 0.75 — each bar cut at its level, green ticks beside | © 2018, Analytical Graphics, Inc. (Ed Mackey) — [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/legalcode) |

The Cesium samples (BoxTextured, CesiumMilkTruck) are left out: their pictures carry Cesium's logo, a trademark.
