import { describe, expect, test } from "bun:test";
import { CAMERA_POSE_DRIVERS, cameraGraphToMermaid, verifyCameraGraph } from "../src/camera/graph/verify";
import { canDriverOverrideFov, clampExposureEv, clampFovForOptics, focalMmToFov, fovToFocalMm } from "../src/camera/optics";

describe("Camera Optics (CAM-1)", () => {
  test("fovToFocalMm <-> focalMmToFov bijection across normal and telescope ranges", () => {
    for (const fov of [0.02, 0.1, 1, 10, 35, 60, 120, 150]) {
      expect(focalMmToFov(fovToFocalMm(fov))).toBeCloseTo(fov, 6);
    }
  });

  test("optical lock forbids driver FOV overrides while telescope is active", () => {
    expect(canDriverOverrideFov(true)).toBe(false);
    expect(canDriverOverrideFov(false)).toBe(true);
    expect(clampFovForOptics(0.005, true)).toBe(0.02);
    expect(clampFovForOptics(45, true)).toBe(20);
    expect(clampFovForOptics(0.2, false)).toBe(1);
    expect(clampExposureEv(-12)).toBe(-6);
    expect(clampExposureEv(12)).toBe(6);
  });
});

describe("Camera Formal Graph (Pilier 9 — CAM-1..CAM-8)", () => {
  test("negative witness: real Camera graph passes all 8 invariants with 0 violations", () => {
    const rep = verifyCameraGraph();
    expect(rep.violations).toEqual([]);
    // (CAM-6: its proofs on the real code named and real — the BFS model retired, V10 lot 12)
    expect(rep.proofs.length).toBeGreaterThanOrEqual(4);
    expect(rep.proofs.flatMap((p) => p.issues)).toEqual([]);
    expect(cameraGraphToMermaid()).toContain("flowchart LR");
  });

  test("positive witness (règle 3): detects duplicate driver and non-reversible driver", () => {
    const mutated = [...CAMERA_POSE_DRIVERS, { ...CAMERA_POSE_DRIVERS[0]!, reversibleToNominal: false }];
    const rep = verifyCameraGraph({ drivers: mutated, skipFileGrounding: true });
    const ids = rep.violations.map((v) => v.id);
    expect(ids.some((id) => id.startsWith("cam1:dup-driver:"))).toBe(true);
    expect(ids.some((id) => id.startsWith("cam1:non-reversible:"))).toBe(true);
  });

  test("positive witness (règle 3): CAM-6 naming a proof nobody writes is caught", () => {
    const rep = verifyCameraGraph({
      returnProofs: [{ claim: "nowhere", proof: { test: "tests/verify/mount-explore.test.ts", invariant: "MNT-99:NOWHERE" } }],
    });
    expect(rep.violations.some((v) => v.id === "cam6:proof:MNT-99:NOWHERE")).toBe(true);
  });
});
