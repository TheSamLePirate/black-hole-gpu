// The spacecraft (vessels.ts: Interstellar's Ranger, its Lander, the Endurance): the one the camera is
// mounted on, at one of several attach points — rigid in the camera's rest frame —, and the others near it,
// where they are seen from the camera; all drawn in one pass (their depths shared: docked, they hide each
// other), with the tracer's own pinhole projection, and composited over the traced image (before bloom:
// the disk's glare spills over their silhouettes). They are lit by a light probe traced around the camera
// (lensed disk, Gargantua, sky) — see ship.wgsl.
import { inflated } from "./util/inflate";
import { CanvasBoard, type CanvasPart, type CanvasWay, canvasWay, copyCanvas } from "./canvas-copy";
import rangerUrl from "../assets/ranger/ranger.bin";
import landerUrl from "../assets/lander/lander.bin";
import landerAlbedoUrl from "../assets/lander/lander-albedo.webp";
import landerNormalUrl from "../assets/lander/lander-normal.webp";
import landerLightsUrl from "../assets/lander/lander-lights.webp";
import enduranceUrl from "../assets/endurance/endurance.bin";
import cockpitUrl from "../assets/ranger/cockpit.bin";
import f35Url from "../assets/f35/f35.bin";
import f35Albedo0 from "../assets/f35/f35-albedo-0.ktx2";
import f35Albedo1 from "../assets/f35/f35-albedo-1.ktx2";
import f35Normal0 from "../assets/f35/f35-normal-0.ktx2";
import f35Normal1 from "../assets/f35/f35-normal-1.ktx2";
import f35Mr0 from "../assets/f35/f35-mr-0.ktx2";
import f35Mr1 from "../assets/f35/f35-mr-1.ktx2";
import { thinGlass } from "./f35/glass-shell";
import { nozzleExit, parseF35, partMatrices, restPose, type F35Mesh, type F35Pose } from "./f35/model";
import a320Bin from "../assets/a320/a320.bin";
import a320Albedo1 from "../assets/a320/a320-albedo-1.ktx2";
import a320Albedo2 from "../assets/a320/a320-albedo-2.ktx2";
import a320Normal0 from "../assets/a320/a320-normal-0.ktx2";
import a320Normal1 from "../assets/a320/a320-normal-1.ktx2";
import a320Normal2 from "../assets/a320/a320-normal-2.ktx2";
import liveryKerr from "../assets/a320/a320-livery-kerr.ktx2";
import liveryKerrEng from "../assets/a320/a320-livery-kerr-engine.ktx2";
import liveryWhite from "../assets/a320/a320-livery-white.ktx2";
import liveryWhiteEng from "../assets/a320/a320-livery-white-engine.ktx2";
import liverySwr from "../assets/a320/a320-livery-SWR.ktx2";
import liverySwrEng from "../assets/a320/a320-livery-SWR-engine.ktx2";
import liveryAua from "../assets/a320/a320-livery-AUA.ktx2";
import liveryAuaEng from "../assets/a320/a320-livery-AUA-engine.ktx2";
import liveryDal from "../assets/a320/a320-livery-DAL.ktx2";
import liveryDalEng from "../assets/a320/a320-livery-DAL-engine.ktx2";
import liveryAal from "../assets/a320/a320-livery-AAL.ktx2";
import liveryAalEng from "../assets/a320/a320-livery-AAL-engine.ktx2";
import { parseA320, partCount, rigMatrices, type A320Mesh, type Props } from "./a320/rig";
import a320DeckBin from "../assets/a320/a320-cockpit.bin";
import a320Deck0 from "../assets/a320/a320-cockpit-0.ktx2";
import a320Deck1 from "../assets/a320/a320-cockpit-1.ktx2";
import a320Deck2 from "../assets/a320/a320-cockpit-2.ktx2";
import a320Deck3 from "../assets/a320/a320-cockpit-3.ktx2";
import { parseDeck, type DeckMesh } from "./a320/deck";
import { restA320 } from "./a320/pose";
import shuttleBin from "../assets/shuttle/orbiter.bin";
import hubbleBin from "../assets/shuttle/hubble.bin";
import shuttleStackBin from "../assets/shuttle/stack.bin";
import lc39Base from "../assets/launch/lc39-base.bin";
import lc39Field from "../assets/launch/lc39-field.bin";
import lc39Mlp from "../assets/launch/lc39-mlp.bin";
import lc39Fss from "../assets/launch/lc39-fss.bin";
import lc39Rss from "../assets/launch/lc39-rss.bin";
import lc39Oaa from "../assets/launch/lc39-oaa.bin";
import lc39Gox from "../assets/launch/lc39-gox.bin";
import lc39Hood from "../assets/launch/lc39-hood.bin";
import lc39Vent from "../assets/launch/lc39-vent.bin";
import lc39Line from "../assets/launch/lc39-line.bin";
import lc36Base from "../assets/launch/lc36-base.bin";
import lc36Boom from "../assets/launch/lc36-boom.bin";
import lc36Damper from "../assets/launch/lc36-damper.bin";
import lc36Duct from "../assets/launch/lc36-duct.bin";
import lc36Field from "../assets/launch/lc36-field.bin";
import lc36Mst from "../assets/launch/lc36-mst.bin";
import lc36Tower from "../assets/launch/lc36-tower.bin";
import { type LaunchMeshId, leaned, type StackMeshId } from "./launch/parts";
import { PAYLOAD_MESHES, type PayloadMeshId } from "./shuttle/payload";
import { DECK_LIGHTS, deckLights } from "./shuttle/decklights";
import shuttleAlbedo0 from "../assets/shuttle/shuttle-albedo-0.ktx2";
import shuttleAlbedo1 from "../assets/shuttle/shuttle-albedo-1.ktx2";
import shuttleAlbedo2 from "../assets/shuttle/shuttle-albedo-2.ktx2";
import shuttleNormal0 from "../assets/shuttle/shuttle-normal-0.ktx2";
import shuttleNormal1 from "../assets/shuttle/shuttle-normal-1.ktx2";
import shuttleNormal2 from "../assets/shuttle/shuttle-normal-2.ktx2";
import shuttleChuteUrl from "../assets/shuttle/chute.bin";
import shuttleDeckBin from "../assets/shuttle/shuttle-cockpit.bin";
import shuttleDeck0 from "../assets/shuttle/shuttle-cockpit-0.ktx2";
import shuttleDeck1 from "../assets/shuttle/shuttle-cockpit-1.ktx2";
import { bayDark, CHUTE_AT, restShuttle, type ShuttlePose } from "./shuttle/pose";
import h145DeckBin from "../assets/h145/h145-cockpit.bin";
import h145Deck0 from "../assets/h145/h145-cockpit-0.ktx2";
import h145Bin from "../assets/h145/h145.bin";
import h145Albedo0 from "../assets/h145/h145-albedo-0.ktx2";
import h145Albedo1 from "../assets/h145/h145-albedo-1.ktx2";
import h145Albedo2 from "../assets/h145/h145-albedo-2.ktx2";
import h145Normal0 from "../assets/h145/h145-normal-0.ktx2";
import h145Normal1 from "../assets/h145/h145-normal-1.ktx2";
import h145Normal2 from "../assets/h145/h145-normal-2.ktx2";
import ec130Bin from "../assets/ec130/ec130.bin";
import ec130Albedo0 from "../assets/ec130/ec130-albedo-0.ktx2";
import ec130Albedo1 from "../assets/ec130/ec130-albedo-1.ktx2";
import ec130DeckBin from "../assets/ec130/ec130-cockpit.bin";
import ec130Deck0 from "../assets/ec130/ec130-cockpit-0.ktx2";
import ec130Normal0 from "../assets/ec130/ec130-normal-0.ktx2";
import ec130Normal1 from "../assets/ec130/ec130-normal-1.ktx2";
import type { HeliId } from "./heli/machine";
import { MACHINES } from "./heli/machines";
import { type HeliPose, restHeli } from "./heli/pose";

/** the A320 at rest (gear down, everything neutral): the others' without their own pose */
const A320_REST = restA320();
/** The helicopters' files (scripts/build-h145.py, build-ec130.py): their mesh, their maps' layers, their cockpit's sheet; their families */
const HELIS: Record<HeliId, { bin: string; albedo: string[]; normal: string[]; deck: string; family: Family; rest: HeliPose }> = {
  h145: {
    bin: h145Bin,
    albedo: [h145Albedo0, h145Albedo1, h145Albedo2],
    normal: [h145Normal0, h145Normal1, h145Normal2],
    deck: h145Deck0,
    family: "heli",
    rest: restHeli(),
  },
  ec130: {
    bin: ec130Bin,
    albedo: [ec130Albedo0, ec130Albedo1],
    normal: [ec130Normal0, ec130Normal1],
    deck: ec130Deck0,
    family: "ec130",
    rest: restHeli(MACHINES.ec130),
  },
};
const heliOf = (v: string): HeliId | null => (v === "h145" || v === "ec130" ? v : null);
/** the Shuttle at rest in orbit: its gear up, its bay shut */
const SHUTTLE_REST = restShuttle(0);
import { PCD_H, PCD_W } from "./f35/pcd-size";
import type { PcdRect } from "./f35/pcd";
import { MipGen } from "./mipgen";
import { ktxFormat, ktxLevels, ktxLevelsOf, ktxTarget, writeLevels } from "./system/ktx2";
import { isGisMaterial, KTX_LAYER_BASE, KTX_LAYERS } from "./gis/model-mesh";

import { shipToCamera, type M3, type Mount, type MountPose } from "./mounts";
import { controlMesh, MAX_CONTROLS, POSE_VEC4, poseData } from "./cockpit/controls";
import { placardLevels } from "./cockpit/placards";
import { cabinUniform, screenLights, type ScreenLight } from "./cockpit/lights";
import {
  F35_LAMPS,
  type Glare,
  lampLevels,
  lampUniform,
  MAX_GLARES,
  MAX_LAMPS,
  placeLamps,
  RANGER_LAMPS,
  type PlacedLamp,
} from "./ship-lights";
import { GEAR_HINGES, gearMesh } from "./gear-mesh";
import type { GpuProfiler } from "./gpuprof";
import { cockpitHull, samplePoints, vesselHulls } from "./system/collide";
import { buildBVH, imageMipsOff, meshLodsOff } from "./system/cpu-client";
import { ShipCull } from "./ship-cull";
import { pickLod } from "./ship-lod";
import { cabinHitOf } from "./cockpit/pick";
import { MAX_SEGMENTS, SEG_FLOATS } from "./contrails";
import { VESSELS, type JetDef, type VesselId } from "./vessels";
import { droneMesh } from "./drone/model";
import type { Airframe } from "./drone/airframe";
import { FPV5_FREESTYLE } from "./drone/presets";
import a320Url from "../assets/traffic/a320.bin";
import a320MapUrl from "../assets/traffic/a320.jpg";
import { trafficMatrices, TRAFFIC_PARTS, type TrafficPose } from "./traffic/rig";
import { BOEING } from "./traffic/boeing";
import b738Url from "../assets/traffic/boeing/b738.bin";
import b772Url from "../assets/traffic/boeing/b772.bin";
import b77wUrl from "../assets/traffic/boeing/b77w.bin";
import b744Url from "../assets/traffic/boeing/b744.bin";
import b738Map from "../assets/traffic/boeing/737-800.jpg";
import b777Map from "../assets/traffic/boeing/777.jpg";
import b744Map from "../assets/traffic/boeing/747-400.jpg";
import crj900Url from "../assets/traffic/crj-fg/crj900.bin";
import crj900MapUrl from "../assets/traffic/crj-fg/crj900.jpg";
import cargoUrl from "../assets/traffic/cargo.bin";
import tankerUrl from "../assets/traffic/tanker.bin";
import ferryUrl from "../assets/traffic/ferry.bin";
import trawlerUrl from "../assets/traffic/trawler.bin";
import sailboatUrl from "../assets/traffic/sailboat.bin";
import yachtUrl from "../assets/traffic/yacht.bin";
import motorboatUrl from "../assets/traffic/motorboat.bin";
import frigateUrl from "../assets/traffic/frigate.bin";
import mrttUrl from "../assets/traffic/mrtt.bin";
import drogueUrl from "../assets/traffic/drogue.bin";
import probeUrl from "../assets/traffic/probe.bin";
import aarPodUrl from "../assets/traffic/aar-pod.bin";
import lampRedUrl from "../assets/traffic/lamp-red.bin";
import gsTugUrl from "../assets/traffic/gs-tug.bin";
import gsStairsUrl from "../assets/traffic/gs-stairs.bin";
import gsGpuUrl from "../assets/traffic/gs-gpu.bin";
import gsFuelUrl from "../assets/traffic/gs-fuel.bin";
import gsCateringUrl from "../assets/traffic/gs-catering.bin";
import gsCateringBoxUrl from "../assets/traffic/gs-catering-box.bin";
import gsChockNoseUrl from "../assets/traffic/gs-chock-nose.bin";
import gsChockLeftUrl from "../assets/traffic/gs-chock-left.bin";
import gsChockRightUrl from "../assets/traffic/gs-chock-right.bin";
import gsDeiceUrl from "../assets/traffic/gs-deice.bin";
import gsBeltUrl from "../assets/traffic/gs-belt.bin";
import lampAmberUrl from "../assets/traffic/lamp-amber.bin";
import lampGreenUrl from "../assets/traffic/lamp-green.bin";
import mslAim120Url from "../assets/traffic/msl-aim120.bin";
import mslAim9xUrl from "../assets/traffic/msl-aim9x.bin";
import mslSamUrl from "../assets/traffic/msl-sam.bin";
import mslJsmUrl from "../assets/traffic/msl-jsm.bin";
import mslGbu32Url from "../assets/traffic/msl-gbu32.bin";
import ejSeatUrl from "../assets/traffic/ej-seat.bin";
import ejSeat0Url from "../assets/traffic/ej-seat0.bin";
import ejChuteUrl from "../assets/traffic/ej-chute.bin";
import ejGroundUrl from "../assets/traffic/ej-ground.bin";
import ejWaterUrl from "../assets/traffic/ej-water.bin";
import heliHoistUrl from "../assets/h145/heli-hoist.bin";
import heliCableUrl from "../assets/h145/heli-cable.bin";
import heliHookUrl from "../assets/h145/heli-hook.bin";
import heliCrateUrl from "../assets/h145/heli-crate.bin";
import heliBucketUrl from "../assets/h145/heli-bucket.bin";
import heliRescuerUrl from "../assets/h145/heli-rescuer.bin";
import heliSurvivorUrl from "../assets/h145/heli-survivor.bin";
import heliFloatUrl from "../assets/h145/heli-float.bin";
import heliVictimUrl from "../assets/h145/heli-victim.bin";
import heliCastawayUrl from "../assets/h145/heli-castaway.bin";
import heliRaftUrl from "../assets/h145/heli-raft.bin";
import heliPadUrl from "../assets/h145/heli-pad.bin";
import boFallUrl from "../assets/traffic/bo-fall.bin";
import boChuteUrl from "../assets/traffic/bo-chute.bin";
import boGroundUrl from "../assets/traffic/bo-ground.bin";
import boWaterUrl from "../assets/traffic/bo-water.bin";
import boPoleUrl from "../assets/traffic/bo-pole.bin";
import boHatchUrl from "../assets/traffic/bo-hatch.bin";
import guTelUrl from "../assets/traffic/gu-tel.bin";
import guTankUrl from "../assets/traffic/gu-tank.bin";
import guTruckUrl from "../assets/traffic/gu-truck.bin";
import guBunkerUrl from "../assets/traffic/gu-bunker.bin";
import guHasUrl from "../assets/traffic/gu-has.bin";
import guTowerUrl from "../assets/traffic/gu-tower.bin";
import guFuelUrl from "../assets/traffic/gu-fuel.bin";
import guCraterUrl from "../assets/traffic/gu-crater.bin";
import guAaaUrl from "../assets/traffic/gu-aaa.bin";
import { GROUND_UNITS, type GroundUnitId } from "./game/ground-units";
import { MESH as AIRLINER_MESH } from "./game/airtypes";
import { gearUniform } from "./traffic/airliner-gear";
import { type Livery, liveryRecord, TRAFFIC_PAINT_GEO } from "./traffic/livery";
import { shadowGroup } from "./ship-casters";
import { MISSILE_SHAPES, type MissileMeshId } from "./game/missile-models";
import type { EjectMeshId } from "./game/eject";
import type { HeliGearId } from "./heli/hung";
import { type CraftBeam, REACH, SEARCH_CONE } from "./craft-beams";
import cargoHullUrl from "../assets/traffic/cargo-hull.jpg";
import cargoBridgeUrl from "../assets/traffic/cargo-bridge.jpg";
import cargoBoxesUrl from "../assets/traffic/cargo-boxes.jpg";
import fordUrl from "../assets/carriers/ford.bin";
import cdgUrl from "../assets/carriers/cdg.bin";
import cdg0Url from "../assets/carriers/cdg-0.jpg";
import kievUrl from "../assets/carriers/kiev.bin";
import implacableUrl from "../assets/carriers/implacable.bin";
import ford0Url from "../assets/carriers/ford-0.jpg";
import ford1Url from "../assets/carriers/ford-1.jpg";
import ford2Url from "../assets/carriers/ford-2.jpg";
import kiev0Url from "../assets/carriers/kiev-0.jpg";
import kiev1Url from "../assets/carriers/kiev-1.jpg";
import implacable0Url from "../assets/carriers/implacable-0.jpg";
import implacable1Url from "../assets/carriers/implacable-1.jpg";

/** The real traffic's airliners (scripts/build-airliners.ts, docs/PLAN-AVIATION-AAA.md T2) and ships
 *  (scripts/build-ships.ts, T3): drawn as the craft are. */
export type AirlinerId = import("./game/airtypes").AirlinerMesh;
export type ShipTypeId = import("./game/shiptypes").ShipMesh;
/** The carriers (scripts/build-carriers.ts, docs/PLAN-AVIATION-AAA.md M2). */
export type CarrierId = "ford" | "kiev" | "implacable" | "cdg";
/** The air refuelling's (scripts/build-tanker.ts, game/aar.ts): the tanker, its hose and drogue, the F-35's probe, the
 *  pods' lights. */
export type AarMeshId = "mrtt" | "drogue" | "probe" | "lamp-red" | "lamp-amber" | "lamp-green" | "aar-pod";
/** The A320's ground vehicles (scripts/build-a320-services.py — FlightGear's Models/Services): the pushback tug, the
 *  stairs, the external power box, the fuel truck, the catering loader and its box, the chocks, the de-icing
 *  truck, the baggage belt — coloured per vertex (material 90, as the carriers' flat parts). */
export type GroundMeshId =
  | "gs-tug"
  | "gs-stairs"
  | "gs-gpu"
  | "gs-fuel"
  | "gs-catering"
  | "gs-catering-box"
  | "gs-chock-nose"
  | "gs-chock-left"
  | "gs-chock-right"
  | "gs-deice"
  | "gs-belt";
export type TrafficMeshId =
  | AirlinerId
  | ShipTypeId
  | CarrierId
  | AarMeshId
  | GroundMeshId
  | MissileMeshId
  | GroundUnitId
  | EjectMeshId
  | HeliGearId
  | "shuttle-chute"
  | LaunchMeshId;
/** A mesh the craft's pass draws: a craft's, an airliner's, a ship's. */
export type ShipMeshId = VesselId | TrafficMeshId | StackMeshId | PayloadMeshId;
const TRAFFIC_MESHES: Record<TrafficMeshId, string> = {
  a320t: a320Url,
  crj900: crj900Url,
  b738: b738Url,
  b772: b772Url,
  b77w: b77wUrl,
  b744: b744Url,

  cargo: cargoUrl,
  tanker: tankerUrl,
  ferry: ferryUrl,
  trawler: trawlerUrl,
  sailboat: sailboatUrl,
  yacht: yachtUrl,
  motorboat: motorboatUrl,
  frigate: frigateUrl,
  ford: fordUrl,
  cdg: cdgUrl,
  kiev: kievUrl,
  implacable: implacableUrl,
  mrtt: mrttUrl,
  drogue: drogueUrl,
  probe: probeUrl,
  "aar-pod": aarPodUrl,
  "lamp-red": lampRedUrl,
  "lamp-amber": lampAmberUrl,
  "lamp-green": lampGreenUrl,
  "gs-tug": gsTugUrl,
  "gs-stairs": gsStairsUrl,
  "gs-gpu": gsGpuUrl,
  "gs-fuel": gsFuelUrl,
  "gs-catering": gsCateringUrl,
  "gs-catering-box": gsCateringBoxUrl,
  "gs-chock-nose": gsChockNoseUrl,
  "gs-chock-left": gsChockLeftUrl,
  "gs-chock-right": gsChockRightUrl,
  "gs-deice": gsDeiceUrl,
  "gs-belt": gsBeltUrl,
  "msl-aim120": mslAim120Url,
  "msl-aim9x": mslAim9xUrl,
  "msl-sam": mslSamUrl,
  "msl-jsm": mslJsmUrl,
  "msl-gbu32": mslGbu32Url,
  // (the ejection's — PLAN-GUERRE-AAA W5, scripts/build-eject.ts)
  "ej-seat": ejSeatUrl,
  "ej-seat0": ejSeat0Url,
  "ej-chute": ejChuteUrl,
  "ej-ground": ejGroundUrl,
  "ej-water": ejWaterUrl,
  // (what hangs under a helicopter — PLAN-NAVETTE H5, scripts/build-heli-gear.ts)
  "heli-hoist": heliHoistUrl,
  "heli-cable": heliCableUrl,
  "heli-hook": heliHookUrl,
  "heli-crate": heliCrateUrl,
  "heli-bucket": heliBucketUrl,
  "heli-rescuer": heliRescuerUrl,
  "heli-survivor": heliSurvivorUrl,
  "heli-float": heliFloatUrl,
  "heli-victim": heliVictimUrl,
  "heli-castaway": heliCastawayUrl,
  "heli-raft": heliRaftUrl,
  "heli-pad": heliPadUrl,
  // (the Space Shuttle's crew bailing out: the same builder's)
  "bo-fall": boFallUrl,
  "bo-chute": boChuteUrl,
  "bo-ground": boGroundUrl,
  "bo-water": boWaterUrl,
  "bo-pole": boPoleUrl,
  "bo-hatch": boHatchUrl,
  // (the Space Shuttle's drag chute — scripts/build-shuttle-chute.ts)
  "shuttle-chute": shuttleChuteUrl,
  // (Launch Complex 39 — PLAN-NAVETTE N5, scripts/build-launch-pad.ts)
  "lc39-base": lc39Base,
  "lc39-field": lc39Field,
  "lc39-mlp": lc39Mlp,
  "lc39-fss": lc39Fss,
  "lc39-rss": lc39Rss,
  "lc39-oaa": lc39Oaa,
  "lc39-gox": lc39Gox,
  "lc39-hood": lc39Hood,
  "lc39-vent": lc39Vent,
  "lc39-line": lc39Line,
  "lc36-base": lc36Base,
  "lc36-field": lc36Field,
  "lc36-tower": lc36Tower,
  "lc36-boom": lc36Boom,
  "lc36-damper": lc36Damper,
  "lc36-duct": lc36Duct,
  "lc36-mst": lc36Mst,
  "gu-tel": guTelUrl,
  "gu-tank": guTankUrl,
  "gu-truck": guTruckUrl,
  "gu-bunker": guBunkerUrl,
  "gu-has": guHasUrl,
  "gu-tower": guTowerUrl,
  "gu-fuel": guFuelUrl,
  "gu-crater": guCraterUrl,
  "gu-aaa": guAaaUrl,
};
/** The traffic's colour maps, a layer each (ship.wgsl: the materials 40, 41, 44–46); the carriers' after them
 *  (80–86), added with the first carrier drawn. */
const TRAFFIC_MAPS = [a320MapUrl, crj900MapUrl, cargoHullUrl, cargoBridgeUrl, cargoBoxesUrl];
const BOEING_MAPS = [b738Map, b777Map, b744Map];
// (their layers in this order: material 80 + the index — the Charles de Gaulle's 87, PLAN-GUERRE-AAA W7)
const CARRIER_MAPS = [ford0Url, ford1Url, ford2Url, kiev0Url, kiev1Url, implacable0Url, implacable1Url, cdg0Url];
/** The A320's liveries (assets/a320/liveries.json — scripts/build-a320-maps.py): its fuselage's paint (layer 0) and its
 *  engines' (layer 2's first cell). */
export const A320_LIVERIES: Record<string, [string, string]> = {
  kerr: [liveryKerr, liveryKerrEng],
  white: [liveryWhite, liveryWhiteEng],
  SWR: [liverySwr, liverySwrEng],
  AUA: [liveryAua, liveryAuaEng],
  DAL: [liveryDal, liveryDalEng],
  AAL: [liveryAal, liveryAalEng],
};
const isCarrier = (id: ShipMeshId): id is CarrierId => id === "ford" || id === "kiev" || id === "implacable" || id === "cdg";
const isTraffic = (id: ShipMeshId): id is TrafficMeshId => id in TRAFFIC_MESHES;
const isPad = (id: ShipMeshId): id is LaunchMeshId => id.startsWith("lc3");
const STACK_MESHES = ["shuttle-tank", "shuttle-srb"] as const;
const isPayload = (id: ShipMeshId): id is PayloadMeshId => (PAYLOAD_MESHES as readonly string[]).includes(id);
/** drawn by the Shuttle's pipeline, apart from its rig: its tank and boosters, what its payload bay carries */
const isStack = (id: ShipMeshId): id is StackMeshId | PayloadMeshId => (STACK_MESHES as readonly string[]).includes(id) || isPayload(id);
import { jetLevel } from "./jets";
import { cross, dot, sub } from "./math/vec3";

type V3 = [number, number, number];

/** Another craft in view: its axes' images in the camera frame (rows: the camera's axes on the craft's,
 *  as shipToCamera's S) and its origin there [m]; whether it is in the shadow map (near the flown one). */
export interface ShipInstance {
  id: ShipMeshId;
  S: M3;
  t: V3;
  shadow: boolean;
  /** an F-35's own pose (its gear, its surfaces — an aggressor's: docs/PLAN-F35.md F10); none: at rest */
  jet?: F35Pose;
  /** an A320's rig's properties and spins (src/a320/pose.ts — another player's); none: at rest */
  a320?: { props: Props; spins: Props };
  /** a Space Shuttle's (src/shuttle/pose.ts); none: at rest, its gear up */
  shuttle?: ShuttlePose;
  /** a helicopter's (src/heli/pose.ts); none: on the ground, stopped */
  heli?: HeliPose;
  /** hidden where the traced image holds something nearer (default: yes) */
  far?: boolean;
  /** a carrier (docs/PLAN-AVIATION-AAA.md M2): the nearest one has the shadow map's second half — its shadow on
   *  its deck, on the craft there, on the sea —, the craft's shadows falling on it */
  big?: boolean;
  /** a launch pad's part, or what stands on it (PLAN-NAVETTE N5): the pad's number, the sphere about its towers in the camera's frame
   *  [m] — the nearest pad has the shadow map's second half, all its parts in it, when no carrier does */
  pad?: { id: number; c: V3; r: number };
  /** mirrored in the sea (a ship: always; else the view's sea.flown) */
  mirror?: boolean;
  /** another's engines (docs/PLAN-RESEAU.md R1): its main jets drawn as the flown craft's are — throttle 0–1,
   *  the afterburner's factor (1: dry), the air about it 0–1; `levels`: each jet's own (a Space Shuttle's: its orbital engines are not
   *  its climb's) */
  thrust?: { throttle: number; boost: number; air: number; levels?: number[] };
  /** a missile (src/game/missile-models.ts): its four control fins' deflections [rad] — ship.wgsl finPos —, and its motor
   *  burning: the plume's level 0–1 and the air about it 0–1 (thinner, longer high up) */
  fins?: number[];
  motor?: { level: number; air: number };
  /** a ground unit (src/game/ground-units.ts): its turret's yaw and its arm's pitch [rad], its rails' missiles left, burnt 0–1 */
  ground?: { yaw: number; pitch: number; left: number; burnt: number };
  /** a caster on or near the ground — a traffic airliner on it or low over it, a ship (ship-casters.ts): in the shadow map's second half
   *  when the view looks at it, no carrier near */
  cast?: boolean;
  /** a traffic airliner (controller/traffic.ts): its gear 0 (up) … 1 (down) — a plain mesh's, folded by ship.wgsl trafficGearPos —, its
   *  airline's livery (traffic/livery.ts; null: the mesh's own) */
  traffic?: { gear: number; livery: Livery | null; pose?: TrafficPose };
  /** (PLAN-GIS-VIEWER-AAA G4-3D, animations) a GIS object's pose groups' maps now (gis/animation.ts instanceMaps: 12 numbers each, row-major
   *  3 × 4 in the instance's frame) — its vertices' groups in their AO float's eighths (ship.wgsl gisGroup) */
  nodes?: Float32Array;
}

/** PLAN-J1 J1-5 — the scene the craft goes into before the history (ShipRenderer.encodeShip's last argument): the frame's number
 *  (the poses' continuity), the scene's motion target (rgba16float, the image's size; null: none) and identity target (r32uint;
 *  null), the stars splatted this frame (3 × u32 a pixel: removed under the hull) */
export interface ShipCompose {
  frame: number;
  motion: GPUTexture | null;
  identity: GPUTexture | null;
  stars: GPUBuffer;
}

/**
 * The craft's box as an enlarging display may read it: a pixel in from its own edges, but where they are the image's. Its image is kept
 * from frame to frame and written in its box alone: the pixels beside it are an older view's — the cockpit's, dark and opaque —, and the
 * display's filter took a share of them along the box, a dark line about the craft (29 Dec 2026). The box has two pixels of margin or
 * more round the craft: nothing of it is left out.
 */
export function innerBox([x, y, w, h]: readonly number[], W: number, H: number): [number, number, number, number] {
  const x0 = x! > 0 ? x! + 1 : 0,
    y0 = y! > 0 ? y! + 1 : 0;
  const x1 = x! + w! < W ? x! + w! - 1 : x! + w!,
    y1 = y! + h! < H ? y! + h! - 1 : y! + h!;
  return [x0, y0, Math.max(x1 - x0, 0), Math.max(y1 - y0, 0)];
}

/** Whether a craft has its image in the sea: a ship always, an aircraft low over it — seen from over the water alone. From under it the image,
 *  drawn below the surface, stood upside down on the seabed (a sail off Porquerolles — Sam, 30 Dec 2026). Nor where the near sea mirrors what stands
 *  before it itself, wave by wave (`sea.near`): this image, a calm sheet's, did not follow the water (Sam, 30 Dec 2026). `away`: how far it is [m]. */
export const imagedInSea = (sea: ShipView["sea"], always?: boolean, away = Number.POSITIVE_INFINITY): boolean =>
  !!sea && !sea.under && away >= (sea.near ?? 0) && (always ?? sea.flown);

interface SeaCast {
  pipe: GPURenderPipeline | null;
  tex: GPUTexture | null;
  bind: GPUBindGroup | null;
  of: GPUBuffer | null;
}
export interface ShipView {
  /** Camera translation near a walking observer needs a fresh map each frame. */
  forceShadow?: boolean;
  /** the sea about the camera, the craft mirrored in it: its plane (camera axes: n·p = d, n up — the ellipsoid's
   *  h = 0 —), its significant height [m], a clock [s], the flown craft (and the aircraft near it) over the sea, the eye under it; how far
   *  the near sea's own water reaches, 0 none [m] */
  sea?: { n: V3; d: number; hs: number; t: number; flown: boolean; under: boolean; near?: number } | null;
  /** (decision 42) the key light's direction in the camera's axes (the near world's star), null none: the craft's shadow map kept
   *  while it turns by under 0.3° against the craft */
  keyDir?: V3 | null;
  /** (PLAN-J3 J3-2) the tracer's aerial table written this frame: the craft seen through the air of its distance (ship.wgsl shipAir) */
  airOn?: boolean;
  /** (R4b) the air's lift of what is seen afar: (x + y d) d² [m], z the fade's angle, w 1 on — along sea.n; none without a sea */
  lift?: Float32Array | null;
  /** the craft flown (its mesh, its thrusters) */
  vessel?: VesselId;
  /** the other craft in view */
  others?: ShipInstance[];
  /** metres per M (the traced image's depths: the other craft hidden behind what it holds) */
  mPerM?: number;
  /** the camera in the Ranger's cabin: the cockpit drawn instead of its hull */
  inside?: boolean;
  /** seen from inside, under the canvas's size: its surfaces read at another point of the pixel each frame, for the temporal upsampling
   *  (ship.wgsl fineIn) — the sequence's index (1…16), the render's scale; null: at its centre */
  fine?: { i: number; k: number } | null;
  /** the flown craft's own opaque parts drawn alone too, for the next frame's cockpit mask (renderer encodeCockpitMask) */
  ownMask?: boolean;
  /** the cockpit's dashboard: the local up and the motion in the ship's frame, the speed [km/s], the
   *  height [km], the clock [s] */
  dash?: { up: V3; fwd: V3; speed: number; alt: number; time: number };
  /** the Ranger's landing gear: out (0…1; 0: not drawn), each leg's oleo compression [m] (nose, left, right) */
  gear?: { ext: number; comp: number[] };
  /** the cockpit's controls: their moving parts' poses (cockpit/controls.ts poseData) */
  controls?: Float32Array<ArrayBuffer>;
  /** the cabin's light (PLAN-COCKPIT K6): the ceiling lamps' level and red, the displays' mean colours
   *  (cockpit/lights.ts) */
  cabin?: { level: number; red: number; colours: Float32Array | null };
  /** the Ranger's lamps switched on (the cockpit's switches — ship-lights.ts), a clock for the strobes [s] */
  /** a helicopter's searchlight: its way, on the craft's axes (none: off) */
  search?: [number, number, number] | null;
  lamps?: { navLights: boolean; strobeLights: boolean; landingLights: boolean; t: number };
  /** glares out in the scene, drawn as the lamps' (a fight's flares — PLAN-RADAR-AAA RD8a): on the camera's axes */
  glares?: Glare[];
  /** a launch pad's floodlights (ship.wgsl S.flood): how lit, 0 … 1; their clusters in the camera's frame [m], at most FLOODS_MAX */
  flood?: {
    level: number;
    at: V3[];
    /** (a docking's lamps — shuttle/baylights.ts) each one's share; the distance [m] it falls by half at; how many, first, are in the
     *  payload bay, whose walls hold their light */
    w?: number[];
    reach?: number;
    bay?: number;
  } | null;
  mount: Mount | MountPose;
  /** the flown ship placed in the view directly (a spectator's): its axes in the camera's, its origin
   *  there [m] — instead of the mount's */
  place?: { S: M3; t: V3 };
  /** the flown craft drawn turned about its feet by so much [rad]: the Shuttle's stack bent by its engines on the pad (launch/parts.ts) */
  lean?: number;
  look: [number, number]; // free look on the mount: yaw, pitch [deg]
  fov: number; // vertical, degrees
  aspect: number;
  albedo: number;
  metal: number;
  rough: number;
  light: number;
  coat: number;
  /** the canopy's scratches' strength (ship.wgsl canopyScratchLight — Q6 I6 A2, decision 40): 0 none */
  scratches?: number;
  /** pre-exposure of the HDR target (renderer.ts: preExposure) */
  pre?: number;
  /** re-entry glow: the air's flow direction (camera frame), level 0…1 */
  plasma?: [number, number, number, number];
  /** the re-entry's plasma and heat (the flown craft): see Reentry */
  reentry?: Reentry | null;
  /** the condensation trails: segments in the ship's frame (contrails.ts) */
  contrails?: { data: Float32Array<ArrayBuffer>; n: number } | null;
  /** the camera's axes (x right, y up, z forward) in the light probe's axes (default: the same) */
  probeAxes?: [V3, V3, V3];
  /** the thrusters: see Thrust */
  thrust?: Thrust | null;
  /** the flown F-35's moving parts (src/f35/model.ts) */
  jet?: F35Pose | null;
  /** the flown A320's: its rig's properties and spins (src/a320/pose.ts) */
  a320?: { props: Props; spins: Props } | null;
  /** the flown Space Shuttle's (src/shuttle/pose.ts) */
  shuttle?: ShuttlePose | null;
  /** the flown helicopter's (src/heli/pose.ts) */
  heli?: HeliPose | null;
  /** its flight deck's rig's properties (src/a320/deck.ts — drawn from inside) */
  a320Deck?: Props | null;
  /** the Shuttle's (src/shuttle/deck.ts), the same */
  shuttleDeck?: Props | null;
  /** the helicopter's (src/heli/deck.ts), the same */
  heliDeck?: Props | null;
  /** the F-35's panoramic display's look (ship.wgsl pcdLight): its brightness (0…1), its style (0 realistic, 1
   *  cinematic), the last touch (u, v on the display; its age [s]), the last page changed (its part, u0 v0 u1 v1;
   *  its age [s]) */
  pcd?: PcdLook | null;
  /** the A320's windshield seen from its flight deck (src/a320/glass.ts): the rain on it, a clock [s], the airspeed
   *  [m/s], the frost 0…1, each wiper's place on its sweep and rate [travel / s]; none: dry, the wipers at rest */
  a320Glass?: { rain: number; clock: number; airspeed: number; frost: number; wipers: [number, number]; rates: [number, number] } | null;
  /** display-referred emission scale: pre-exposure / 2^EV (a flame as bright whatever the exposure) */
  glow?: number;
}

/**
 * What the thrusters do (ship frame: x left, y up, z nose): the main engine's throttle, the RCS
 * translation command (a push, |f| ≤ 1) and the attitude effort (angular acceleration per axis,
 * −1…1), the air's density relative to sea level, a clock [s].
 */
export interface Thrust {
  throttle: number;
  force: V3;
  torque: V3;
  air: number;
  time: number;
  /** the afterburner's thrust factor (1 or none: dry) — the main flame longer and brighter */
  boost?: number;
  /** each jet's own level, reckoned by its craft (jets.ts) */
  levels?: ArrayLike<number> | null;
}

/**
 * The flown craft in the air, for the re-entry's look (ship frame: x left, y up, z nose): its motion
 * through the air (unit), the stagnation heat flux [W/m²], the shield's and hull's temperatures [K],
 * Mach, the air's density [kg/m³], the gas's glow (linear rgb), a clock [s].
 */
export interface Reentry {
  u: V3;
  heat: number;
  shield: number;
  hull: number;
  mach: number;
  rho: number;
  glow: V3;
  time: number;
}

/** The F-35's panoramic display's look (ShipView.pcd). */
export interface PcdLook {
  level: number;
  style: number;
  touch: { u: number; v: number; age: number } | null;
  change: { rect: [number, number, number, number]; age: number } | null;
}

const MAX_JETS = 64;
/** the craft drawn at once, at most */
const MAX_INST = 40;
/** the GIS objects' pictures (gisPicture): their size [px] and how many (ship.wgsl material 200 + layer, < 264) */
export const GIS_PICTURE_PX = 512;
export const GIS_PICTURE_LAYERS = 64;
/** (PLAN-DRONE-AAA D4) the GIS objects' GPU-compressed pictures (gisKtxPicture: a drone scan's KTX2): their size [px], at most
 *  model-mesh KTX_LAYERS of them, their bytes on the GPU at most (the plan's §8: 64 MiB a scan — this two and a half) */
export const GIS_KTX_PX = 1024;
export const GIS_KTX_BUDGET = 160 * 2 ** 20;
/** ship.wgsl's Ship: up to the gear's hinges 512 bytes, then the cabin's light (S.cab, S.scr: 1 + 8 × 3 vec4s) */
/** where the lamps start in it (S.lampN) */
const LAMPS_AT = 512 + 16 + 8 * 3 * 16;
/** after them: the carrier's shadow sphere, the sea's plane and state (S.bound2, S.sea, S.seaK) */
const SEA_AT = LAMPS_AT + 16 + (MAX_LAMPS + MAX_GLARES) * 3 * 16;
/** then the F-35's panoramic display's look (S.pcd0–2) */
const PCD_AT = SEA_AT + 3 * 16;
/** then the A320's windshield (S.wg0, S.wg1 — src/a320/glass.ts) */
const GLASS_AT = PCD_AT + 3 * 16;
/** then the flown craft's two axes for the shadow map's frame (S.shRefA, S.shRefB — decision 42), then the air's lift of the
 *  craft afar (S.lift — R4b) */
const SHREF_AT = GLASS_AT + 2 * 16;
const LIFT_AT = SHREF_AT + 2 * 16;
/** (PLAN-J3 J3-2) the craft's air: z 1 when the tracer's aerial table is written this frame */
const AIR_AT = LIFT_AT + 16;
/** (24 Nov 2026) then the traffic's plain airliners' gear legs (S.tgear: 12 vec4s) and their liveries' places (S.tpaint: 18) — written
 *  once (traffic/airliner-gear.ts gearUniform, traffic/livery.ts TRAFFIC_PAINT_GEO) */
const TGEAR_AT = AIR_AT + 16;
const TPAINT_AT = TGEAR_AT + 12 * 16;
/** (PLAN-GIS-VIEWER-AAA G4-3D, 7th lot) then the scene's Sun for the GIS objects: the Earth's axes on C (S.sunAx: 3 vec4s), the
 *  renderer's TABLE_SUN rows (S.sunT: 8) — setSceneSun */
const SUN_AT = TPAINT_AT + TRAFFIC_PAINT_GEO.byteLength;
/** (PLAN-NAVETTE N5) then a launch pad's floodlights (S.flood) */
const FLOOD_AT = SUN_AT + 11 * 16;
const FLOODS_MAX = 7;
/** (N32) then the Shuttle's flight deck's own lights (S.deckL: src/shuttle/decklights.ts) */
const DECKL_AT = FLOOD_AT + (1 + FLOODS_MAX) * 16;
const SHIP_UNIFORM_BYTES = DECKL_AT + (DECK_LIGHTS + 4) * 4;
const INST_FLOATS = 20;
/**
 * The craft's pass's samples (its shading's pipelines, its box's colour and depth): 4, its MSAA; 1 (a measure, read once at the
 * construction: globalThis.__shipMsaa = 1 before the page loads — tests/e2e/perf-ab.e2e.test.ts SHIP_MSAA) drawn straight into its
 * resolved image. PROBLEMES « Le dessin de l'appareil coûte 2 à 5 ms »: its cost follows its pixels, not its shading — the MSAA's share.
 */
const SHIP_MSAA = (globalThis as { __shipMsaa?: number }).__shipMsaa === 1 ? 1 : 4;
/** the posed aircraft's parts at most (the F-35's 119 — src/f35/model.ts —, the A320's 172 — src/a320/rig.ts), and how
 *  many aircraft drawn with their parts posed */
const MAX_PARTS = 192;
/** a flight deck's parts at most (the A320's rig's 1 194 nodes, the Shuttle's 1 545 — src/a320/deck.ts —): their records after the
 *  aircraft's slots */
const DECK_PARTS = 1600;
const JET_SLOTS = 8;
const JET_FLOATS = 16;
/** the missiles' records (their fins' deflections, their hinge — ship.wgsl finAxis): one an instance, after the decks' — a ground
 *  unit's pose, a plain traffic airliner's gear and livery (traffic/livery.ts liveryRecord) the same */
const MSL_AT = MAX_INST + JET_SLOTS * MAX_PARTS + DECK_PARTS;
/** an A320's slot's last record (ship.wgsl A320_LIVERY_REC): a traffic airliner's livery drawn on the game's A320 (zeros: its own) */
const TRAFFIC_POSE_AT = MSL_AT + MAX_INST;
/** (PLAN-GIS-VIEWER-AAA G4-3D, animations) the GIS objects' moving parts' maps (ShipInstance.nodes): GIS_NODES records shared by the
 *  instances drawn, then as many for the frame before's (ship.wgsl GIS_NODES, gisNodeMap) */
const GIS_NODE_AT = TRAFFIC_POSE_AT + MAX_INST * TRAFFIC_PARTS;
export const GIS_NODES = 192;
const A320_LIVERY_REC = MAX_PARTS - 1;

const norm = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

export const ENV_W = 256;
export const ENV_H = 128;
const RAW_MIPS = 9; // box-filtered probe 256×128 … 1×1: the source of the GGX filtering
const SPEC_MIPS = 6; // GGX pre-filtered, roughness = level / 5
const GGX_SAMPLES = [0, 48, 64, 96, 128, 128];
const SHADOW = 2048;
/** (the lightening lightCraftShadow — PLAN-REGLAGES-MACHINES M2, Sam's decision of 9 Dec 2026 —) the shadow maps' side on a small
 *  machine: 2048×1024 for the two, 8 MiB of depth instead of 32 */
const SHADOW_LIGHT = 1024;
const STRIDE = 10 * 4; // position, normal, material, ambient occlusion, UV

/** whether the cockpit's t-th triangle (in idx) is glass */
const isGlassTri = (idx: Uint32Array, verts: Float32Array, t: number) => Math.round(verts[10 * idx[3 * t]! + 6]!) === 71;

/** the A320's flight deck and its outside (the traffic's too): each its own shading pipeline (ship.wgsl DECK, HULL_A320) — the common
 *  one holds every craft's materials, paid at each pixel */
type Family = "deck" | "a320" | "heli" | "heli-deck" | "ec130" | "ec130-deck" | "shuttle" | "shuttle-deck" | "pad";
/** the families drawn with another's pipeline — the same code — over maps of their own */
const SAME: Partial<Record<Family, Family>> = { ec130: "heli", "ec130-deck": "heli-deck" };

/** the craft with a whole flight deck of their own (src/a320/deck.ts: their mesh, their rig, their controls), loaded with their first look
 *  from inside */
export type DeckCraft = "a320" | "shuttle" | "h145" | "ec130";
const DECKS: Record<DeckCraft, { bin: string; family: Family }> = {
  a320: { bin: a320DeckBin, family: "deck" },
  shuttle: { bin: shuttleDeckBin, family: "shuttle-deck" },
  h145: { bin: h145DeckBin, family: "heli-deck" },
  ec130: { bin: ec130DeckBin, family: "ec130-deck" },
};
export const isDeckCraft = (v: string): v is DeckCraft => v in DECKS;
interface DeckState {
  deck: DeckMesh;
  mesh: Mesh;
  /** each object's runs of triangles as drawn — the pointer's highlight draws them again (deckHover) */
  runs: Map<number, [number, number][]>;
}
interface FamilyPipe {
  pipe: GPURenderPipeline | null;
  bind?: { gen: number; hdr: GPUTexture; mb: GPUBuffer; g: GPUBindGroup };
  occ?: { tex: GPUTexture; g: GPUBindGroup };
}
/** the materials their part's map alone poses (ship.wgsl isJet, jetPos: the F-35's, the A320's, its flight deck's, the Shuttle's) */
const posedByPart = (mat: number) => (mat > 29.5 && mat < 39.5) || (mat > 99.5 && mat < 149.5);
/** a mesh's runs drawn (ship-cull.ts visible: first index, indices — by twos) */
const drawRuns = (rp: GPURenderPassEncoder, runs: number[], inst: number) => {
  for (let i = 0; i < runs.length; i += 2) rp.drawIndexed(runs[i + 1]!, 1, runs[i]!, 0, inst);
};

interface Mesh {
  vbuf: GPUBuffer;
  ibuf: GPUBuffer;
  count: number;
  /** the opaque triangles' indices, first; the glass's after them (the F-35's canopy) — none: all opaque */
  solid?: number;
  /** its box's centre and half-diagonal, its box (ship frame) [m] */
  bound: { c: V3; r: number; lo: V3; hi: V3 };
  /** its levels of detail, coarser and coarser (ship-lod.ts — the traffic's meshes): each its triangles over the same vertices, its
   *  error [m]; made off the page's thread once the mesh is in */
  lods?: { mesh: Mesh; error: number }[];
  /** its own shading pipeline's name (ShipRenderer.families), its levels of detail's too — none: the hulls' common one */
  family?: Family;
  /** its runs and their spheres, for the craft one sits in: what the view does not hold is not sent (ship-cull.ts) */
  cull?: ShipCull;
  /** (G4-3D, transparency) a GIS object holding a cut or faded material (its vertices' alpha word — gis/model-mesh.ts alphaWord): its
   *  depth pre-pass, shadow and motion drawn by the cut pipelines (cutPipes), once compiled — opaque until then */
  cut?: boolean;
}

interface ShipTargetRes {
  w: number;
  h: number;
  /** the ship over the whole image (premultiplied), only its box written: the display reads that box */
  resolved: GPUTexture;
  /** the MSAA targets and their resolve, the size of the ship's box (rounded up by 128 px); its motion pass's target and depth
   *  (PLAN-J1 J1-5: single-sampled — the motion, the instance, the distance) */
  box: {
    w: number;
    h: number;
    color: GPUTexture;
    depth: GPUTexture;
    small: GPUTexture;
    mot: GPUTexture;
    motDepth: GPUTexture;
    /** the composition's bind groups (their scene targets) */
    compose?: { key: string; color: GPUBindGroup; surface: GPUBindGroup };
  } | null;
  /** (PLAN-J1 J1-5) where the craft went into the scene this frame (r 1), over the whole image — only its box written; the display
   *  and the bloom composite the rest of its image (its edges, its glass); cleared once when the composition stops */
  scene: GPUTexture;
  sceneDirty: boolean;
  /** where the box was drawn in the image [x, y, w, h] */
  rect: [number, number, number, number];
  /** the thrusters' flames over the whole image at half resolution (the display adds them); something drawn in it */
  plume: GPUTexture;
  plumeDepth: GPUTexture;
  plumeDirty: boolean;
  /** the hull's distance at the plumes' resolution (where the plasma's march ends), its bind group */
  hullDist: GPUTexture;
  sheathBind?: GPUBindGroup;
  /** the trails' bind group, with this target's traced depths */
  trailBind?: GPUBindGroup;
  trailGen?: number;
  trailMoments?: GPUBuffer;
  /** the lamps' glare's bind group, with this target's traced depths */
  lampBind?: GPUBindGroup;
  lampGen?: number;
  lampOwn?: GPUTexture;
  lampMoments?: GPUBuffer;
  /** the shading's bind group, with this target's traced image and depths (and the bindings' generation) */
  bind?: GPUBindGroup;
  bindGen?: number;
  bindMoments?: GPUBuffer;
  /** the F-35's glass pass's bind group (with this target's traced image) */
  jetGlassBind?: GPUBindGroup;
  jetGlassGen?: number;
  jetGlassHdr?: GPUTexture;
  jetGlassPipe?: GPURenderPipeline;
  jetGlassMoments?: GPUBuffer;
  /** (25 Nov 2026) the flames' bind groups with this target's occlusion depth (ship.wgsl plumeFs: their march ends at the scene) */
  plumeBind?: { gen: number; mb: GPUBuffer; out: GPUBindGroup; in: GPUBindGroup };
  /** the station's depth bound (group 1), and which texture it holds */
  occBind?: { tex: GPUTexture; g: GPUBindGroup };
  /** the F-35's own shading pipeline's bind groups (pipes.shipJet), as the shading's */
  jetBind?: GPUBindGroup;
  jetBindGen?: number;
  jetBindMoments?: GPUBuffer;
  jetBindHdr?: GPUTexture;
  jetOcc?: { tex: GPUTexture; g: GPUBindGroup };
  /** the images in the sea's (pipes.mirror's own layouts): its bind groups, as the shading's */
  mirrorBind?: GPUBindGroup;
  mirrorGen?: number;
  mirrorMoments?: GPUBuffer;
  mirrorHdr?: GPUTexture;
  mirrorOcc?: { tex: GPUTexture; g: GPUBindGroup };
  /** the flown craft's own opaque parts alone (r8: 1 covered), its box in the image, the head and the lens then;
   *  valid: drawn the last frame */
  own?: { tex: GPUTexture; w: number; h: number; rect: [number, number, number, number]; pose: number[]; valid: boolean };
}

/**
 * The head's pose an own mask was drawn for (encodeShip's ownMask; renderer encodeCockpitMask compares the next
 * frame's): the free look's yaw and pitch, the lens, and the mount's eye, line of sight and up on the craft — a
 * named mount none (zeros): its pose the camera's own then.
 */
/** ship.wgsl without the GIS objects' two maps — the pictures' array (binding 44) and the scene's map from the Sun (45, sceneSun) —:
 *  a device of 16 sampled textures a stage (ShipRenderer.gisPicturesOn). Their declarations out, the pictures' sampling a white albedo
 *  (no vertex has a picture's material then: gisPicture hands out none), the Sun's map read as clear (its objects lit as before the
 *  7th lot). Throws when the shader no longer has those lines (a change there must change this too). */
export function shipWithoutGisPictures(src: string): string {
  const decl = /^@group\(0\) @binding\(44\) var gisAlbedo: texture_2d_array<f32>;.*$/m;
  const use = /textureSampleGrad\(gisAlbedo, [^;]*\)/;
  const ktxDecl = /^@group\(0\) @binding\(46\) var gisKtx: texture_2d_array<f32>;.*$/m;
  const ktxUse = /textureSampleGrad\(gisKtx, [^;]*\)/;
  if (!ktxDecl.test(src) || !ktxUse.test(src)) throw new Error("ship.wgsl: the GIS compressed pictures' binding or sampling not found");
  src = src.replace(ktxDecl, "").replace(ktxUse, "vec4f(1.0)");
  if (src.includes("gisKtx")) throw new Error("ship.wgsl: gisKtx read elsewhere");
  const sunDecl = /^@group\(0\) @binding\(45\) var sunMap: texture_depth_2d;.*$/m;
  const sunDims = /textureDimensions\(sunMap\)/;
  const sunUse = /textureLoad\(sunMap, [^;]*\), 0\)/;
  for (const [re, what] of [
    [decl, "the GIS pictures' binding"],
    [use, "its sampling"],
    [sunDecl, "the Sun's map's binding"],
    [sunDims, "its size"],
    [sunUse, "its reading"],
  ] as const)
    if (!re.test(src)) throw new Error(`ship.wgsl: ${what} not found`);
  const out = src.replace(decl, "").replace(use, "vec4f(1.0)").replace(sunDecl, "").replace(sunDims, "vec2u(1u)").replace(sunUse, "1.0");
  if (out.includes("gisAlbedo")) throw new Error("ship.wgsl: gisAlbedo read elsewhere");
  if (out.includes("sunMap")) throw new Error("ship.wgsl: sunMap read elsewhere");
  return out;
}

export function ownPose(look: [number, number], fov: number, mount: Mount | MountPose): number[] {
  if (typeof mount === "string") return [look[0], look[1], fov, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const d = [mount.aim[0] - mount.eye[0], mount.aim[1] - mount.eye[1], mount.aim[2] - mount.eye[2]];
  const dl = Math.hypot(d[0]!, d[1]!, d[2]!) || 1;
  const u = mount.up ?? [0, 1, 0];
  const ul = Math.hypot(u[0], u[1], u[2]) || 1;
  return [look[0], look[1], fov, ...mount.eye, d[0]! / dl, d[1]! / dl, d[2]! / dl, u[0] / ul, u[1] / ul, u[2] / ul];
}

export class ShipRenderer {
  ready = false;
  /** the ship's module (read back at start-up for its compilation messages) */
  readonly module: GPUShaderModule;
  /** Light probe written by the tracer's `env` kernel (camera rest frame, equirectangular). */
  readonly envBuf: GPUBuffer;
  private envRaw: GPUTexture;
  private envSpec: GPUTexture;
  private ggxBufs: GPUBuffer[] = [];
  /** spherical harmonics of the probe (9 × rgb, then the dominant direction), camera axes */
  readonly shBuf: GPUBuffer;
  private uniform: GPUBuffer;
  private jetBuf: GPUBuffer;
  private jetData = new Float32Array(MAX_JETS * JET_FLOATS);
  /** the condensation trails' segments (contrails.ts), how many this frame */
  private trailBuf!: GPUBuffer;
  private trailCount = 0;
  private jetCount = 0;
  private plumeBinds: {
    hullDepth: GPUBindGroup;
    glow: GPUBindGroup;
    dist: GPUBindGroup;
  } | null = null;
  /** this frame's re-entry: the hull glowing, the plasma (or the vapour) drawn */
  private reOn = { glow: false, sheath: false };
  /** a re-entry's plasma, or a vapour cone, in the flames' image (display.wgsl plasmaAt) */
  get plasmaOn() {
    return this.reOn.sheath;
  }
  /** which jets have the camera inside their plume (drawn by their back faces) */
  private jetInside: boolean[] = [];
  /** the camera in the ship's frame */
  private camShip: V3 = [0, 0, 0];
  /** the last frame's camera: its axes in the ship's frame (rows) and the projection's half-extents */
  private lastCam: { R: M3; tanX: number; tanY: number } | null = null;
  /** the craft's meshes (loaded when first seen) */
  private meshes: Partial<Record<ShipMeshId, Mesh>> = {};
  private loadingMesh = new Set<ShipMeshId>();
  /** the traffic's colour maps (a layer each — TRAFFIC_MAPS), loaded with the first of its meshes */
  private trafficMaps: GPUTexture | null = null;
  private trafficMapsLayers = 0;
  /** the GIS objects' pictures (PLAN-GIS-VIEWER-AAA G4-3D): a layer each of GIS_PICTURE_PX², mipmapped, sRGB — ship.wgsl material
   *  200 + layer; made at the first, grown by doubling to GIS_PICTURE_LAYERS; their layers by the picture's key */
  private gisMaps: GPUTexture | null = null;
  /** the GIS pictures' arrays bound (ship.wgsl bindings 44 and 46 — the compressed one since PLAN-DRONE-AAA D4): the hull's fragment
   *  stage reads 18 textures with them — a device of fewer a stage (16, the WebGPU minimum: the CI's software adapter, 5 Dec 2026 —
   *  its pipeline refused, the page stopped) has them left out */
  get gisPicturesOn() {
    return this.device.limits.maxSampledTexturesPerShaderStage >= 18;
  }
  /** (D4) the GPU-compressed GIS pictures' array (BC7 or ASTC by the device, sRGB, GIS_KTX_PX², mipmapped): made at the first,
   *  grown by doubling to KTX_LAYERS; its pictures by key, its next layer, its bytes */
  private gisKtxMaps: GPUTexture | null = null;
  private gisKtxPictures = new Map<string, Promise<number | null>>();
  private gisKtxNext = 0;
  private gisKtxBytes = 0;
  /** each picture's key → its layer (null: unreadable — its object drawn in its material's colour), as a promise: a second ask
   *  of the key waits on the first */
  private gisPictures = new Map<string, Promise<number | null>>();
  /** the next layer handed out (a picture that could not be read gives its layer back to none: the next one is the next) */
  private gisNextLayer = 0;
  /** the instances' transforms and flags (the flown craft first) */
  private instBuf: GPUBuffer;
  private instData = new Float32Array((GIS_NODE_AT + 2 * GIS_NODES) * INST_FLOATS);
  /** (G4-3D, animations) the instances' moving parts' records this frame (their first, their count — writeUniform) and the frame
   *  before's by the instance's key (writePrevPoses) */
  private gisNodesNow: { i: number; base: number; n: number }[] = [];
  private prevNodes = new Map<string, Float32Array>();
  /** the F-35's mesh as built (its parts, their tracks), its maps (two layers each; 1 × 1 until loaded) */
  private jetMesh: F35Mesh | null = null;
  private jetMaps: { albedo: GPUTexture; normal: GPUTexture; mr: GPUTexture } | null = null;
  private jetMapsLoading = false;
  /** (the lightening lightCraftMaps — PLAN-REGLAGES-MACHINES M2, 9 Dec 2026 —: the traffic's atlas at 1024² a layer, not 2048², and
   *  the F-35's maps without their finest level — a quarter of their memory: on the iPad the atlas was 107–171 MiB of rgba8) */
  private lightMaps = false;
  private makeShadow(side: number) {
    return this.device.createTexture({
      size: [2 * side, side],
      format: "depth32float",
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      label: "ship: shadow maps",
    });
  }
  /** The craft's shadow maps at the small machine's side or not (settings.lightCraftShadow through quality-policy lightOn): made
   *  again and bound here; true when they changed — the renderer binds `shadowView` again (the tracer's ground shadow, the walker's).
   *  The map's texel is read from its size (ship.wgsl textureDimensions): a coarser shadow, the same light. */
  setLightShadow(on: boolean): boolean {
    const side = on ? SHADOW_LIGHT : SHADOW;
    if (this.shadowTex.height === side) return false;
    const old = this.shadowTex;
    this.shadowTex = this.makeShadow(side);
    this.bind();
    this.device.queue.onSubmittedWorkDone().then(() => old.destroy());
    return true;
  }
  /** The aircraft's textures halved or not (settings.lightCraftMaps through quality-policy lightOn): those loaded made again. */
  setLightMaps(on: boolean) {
    if (on === this.lightMaps) return;
    this.lightMaps = on;
    if (this.trafficMaps) void this.loadTrafficMaps(this.trafficMapsLayers);
    if (this.a320Maps) {
      // (the A320's made again at the size asked: its livery, the traffic's white one and the deck's layers with them)
      const old = this.a320Maps;
      this.a320MapsLoading = false;
      this.a320Livery = "";
      this.trafficWhite = "";
      this.deckLayers = false;
      void this.loadA320Maps().then(() => {
        if (this.a320Maps !== old) {
          const gone = [old.albedo, old.normal];
          this.device.queue.onSubmittedWorkDone().then(() => gone.forEach((t) => t.destroy()));
        }
      });
    }
    if (this.jetMaps) {
      const old = this.jetMaps;
      this.jetMapsLoading = false;
      void this.loadJetMaps().then(() => {
        if (this.jetMaps !== old) for (const t of [old.albedo, old.normal, old.mr]) t.destroy();
      });
    }
  }
  /** the A320's mesh as built (its rig), its maps (three layers each: the livery's fuselage, the static elements,
   *  the atlas — scripts/build-a320-maps.py; the colours' a fourth once a traffic airliner asks it: the plain white livery, under the
   *  airlines' colours — loadTrafficWhite), the livery painted on them and the one asked */
  private a320Mesh: A320Mesh | null = null;
  private a320Maps: { albedo: GPUTexture; normal: GPUTexture } | null = null;
  private a320MapsLoading = false;
  /** (lightCraftMaps) the A320's maps' finest levels left out — 1 on a small machine: 2048² a layer, not 4096², a quarter of their
   *  memory (on the iPad its two arrays were 128 MiB) —, as its arrays were made; every write into them skips as many */
  private a320Skip = 0;
  /** a KTX2 image written into one of the A320's arrays (its layer, its cell's origin), less the levels the arrays left out */
  private putA320(
    tex: GPUTexture,
    im: { levels: Uint8Array[]; width: number; height: number },
    layer: number,
    origin: [number, number] = [0, 0],
  ) {
    const k = Math.min(this.a320Skip, im.levels.length - 1);
    writeLevels(this.device, tex, im.levels.slice(k), im.width >> k, im.height >> k, ktxTarget(this.device), layer, [
      origin[0] >> k,
      origin[1] >> k,
    ]);
  }
  private a320Livery = "";
  private a320LiveryWant = "kerr";
  /** the flown A320's rig maps and properties this frame (its lamps ride its parts) */
  private a320Now: { mats: Float32Array; props: Props } | null = null;
  /** the flight decks (DECKS): loaded with their first look from inside; the A320's maps' layers added then */
  private decks: Partial<Record<DeckCraft, DeckState>> = {};
  private deckLoading = new Set<DeckCraft>();
  private deckLayers = false;
  /** the flown craft's deck, once in */
  private get deckState(): DeckState | null {
    return (isDeckCraft(this.vessel) && this.decks[this.vessel]) || null;
  }
  private get deckMesh(): Mesh | null {
    return this.deckState?.mesh ?? null;
  }
  /** the objects of the deck under the pointer (their indices: DeckMesh.objects) — lit over (main.ts) */
  deckHover: number[] | null = null;
  private hoverBind: { g: GPUBindGroup; gen: number; hdr: GPUTexture; mb: GPUBuffer } | null = null;
  /** the deck drawn this frame (the hull's glass then left out), its parts' maps (the pointer's picks: deckpick.ts) */
  private deckDrawn = false;
  private deckMatsNow: Float32Array<ArrayBuffer> | null = null;
  /** The flight deck drawn last frame: its parts' maps (rows of 3 × 4); null: not drawn. */
  get deckMats(): Float32Array | null {
    return this.deckDrawn ? this.deckMatsNow : null;
  }
  /** What a pixel (ndc) of the F-35's cockpit view meets on its mesh (as built — the parts at rest): the
   *  distance, the material, the part, on its panoramic display the point (u, v). Null: nothing. */
  jetPick(
    nx: number,
    ny: number,
  ): { t: number; mat: number; part: number; p: V3; uv: [number, number]; screen?: { u: number; v: number } } | null {
    const ray = this.cabinRay(nx, ny);
    const bvh = vesselHulls.f35.bvh,
      verts = this.jetMesh?.verts;
    if (!ray || !bvh || !verts) return null;
    const h = cabinHitOf(ray.o, ray.d, bvh, verts, 4);
    if (!h) return null;
    const ia = bvh.tri[3 * (bvh.segment(ray.o, [ray.o[0] + ray.d[0] * 4, ray.o[1] + ray.d[1] * 4, ray.o[2] + ray.d[2] * 4])?.tri ?? 0)]!;
    return {
      t: h.t,
      mat: h.mat,
      part: Math.floor(verts[10 * ia + 7]!),
      p: h.p,
      uv: [verts[10 * ia + 8]!, verts[10 * ia + 9]!],
      screen: h.screen && h.mat === 36 ? { u: h.screen.u, v: h.screen.v } : undefined,
    };
  }

  /** The F-35's vertices as built (10 floats each: ship.wgsl's layout) — its cockpit's picking. */
  get jetVerts(): Float32Array | null {
    return this.jetMesh?.verts ?? null;
  }
  /** the flown F-35's exhaust now (ship frame): its exit, its way, its radius [m], how strongly it shimmers — the
   *  A320's two CFM56s' (A13) */
  private haze: { p: V3; d: V3; r: number; k: number }[] = [];

  /**
   * The heat haze behind the F-35's nozzle in the last frame's view (display.wgsl haze): the exhaust's
   * column from its exit to some 18 m downstream, in the image's uv, its radii there [uv of the height], its
   * strength (0: none). The hot gas bends the light behind it: the background seen through it shimmers.
   */
  hazeView(k = 0): [number, number, number, number, number, number, number] | null {
    const H = this.haze[k],
      C = this.lastCam;
    if (!H || !C || H.k <= 0.01) return null;
    const len = 18;
    const view = (p: V3) => {
      const k = this.cabinOffset;
      const q: V3 = [p[0] + k[0] - this.camShip[0], p[1] + k[1] - this.camShip[1], p[2] + k[2] - this.camShip[2]];
      return C.R.map((r) => r[0]! * q[0] + r[1]! * q[1] + r[2]! * q[2]) as V3;
    };
    let a = view(H.p),
      b = view([H.p[0] + H.d[0] * len, H.p[1] + H.d[1] * len, H.p[2] + H.d[2] * len]);
    // (the column clipped at the near plane: the camera beside or inside it)
    const near = 0.3;
    if (a[2] < near && b[2] < near) return null;
    if (a[2] < near || b[2] < near) {
      const t = (near - a[2]) / (b[2] - a[2]);
      const m: V3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, near];
      if (a[2] < near) a = m;
      else b = m;
    }
    const uv = (c: V3) => [0.5 + (0.5 * c[0]) / (c[2] * C.tanX), 0.5 - (0.5 * c[1]) / (c[2] * C.tanY)];
    const r = (c: V3, k: number) => Math.min((H.r * k) / (c[2] * C.tanY * 2), 0.5);
    return [...uv(a), ...uv(b), r(a, 1.1), r(b, 3.2), H.k] as [number, number, number, number, number, number, number];
  }

  /** the flown F-35's nozzle exit now (ship frame): where its plume starts, which way */
  private jetExit: { p: V3; d: V3 } | null = null;
  /** this frame's draws: mesh, and whether in the shadow map */
  private draws: { mesh: Mesh; shadow: boolean; cabin?: boolean; inst: number; mirror?: boolean; runs?: number[]; sea?: number }[] = [];
  /** the runs' arrays kept from an image to the next (the hull's, the flight deck's) */
  private runsKept: [number[], number[]] = [[], []];
  /** the craft's own shading pipelines: each asked once its mesh is in (off the page's thread), the hulls' common one — the same
   *  image — until then; their bind groups, made for their layouts */
  readonly families = new Map<Family, FamilyPipe>();
  private askFamily(f: Family) {
    if (this.families.has(f) || !this.shipVertex || !this.module) return;
    const same = SAME[f];
    if (same) {
      this.askFamily(same);
      const base = this.families.get(same)!;
      this.families.set(f, {
        get pipe() {
          return base.pipe;
        },
      });
      return;
    }
    const F: FamilyPipe = { pipe: null };
    this.families.set(f, F);
    const deck = f === "deck" || f === "shuttle-deck" || f === "heli-deck";
    const own: Partial<Record<Family, { label: string; constants: Record<string, number> }>> = {
      deck: { label: "ship: A320 flight deck", constants: { HULL_JET: 1, DECK: 1 } },
      a320: { label: "ship: A320", constants: { HULL_A320: 1 } },
      // (the A320's materials over its own maps: scripts/build-h145.py)
      heli: { label: "ship: helicopter", constants: { HULL_A320: 1 } },
      "heli-deck": { label: "ship: helicopter cockpit", constants: { HULL_JET: 1, DECK: 1, DECK_HELI: 1 } },
      shuttle: { label: "ship: Space Shuttle", constants: { HULL_SHUTTLE: 1 } },
      pad: { label: "ship: launch pad", constants: { HULL_PAD: 1 } },
      "shuttle-deck": { label: "ship: Space Shuttle flight deck", constants: { HULL_JET: 1, DECK: 1, DECK_SHUTTLE: 1 } },
    };
    this.device
      .createRenderPipelineAsync({
        label: own[f]!.label,
        layout: "auto",
        vertex: deck ? { ...this.shipVertex, entryPoint: "deckVs" } : this.shipVertex,
        fragment: {
          module: this.module,
          entryPoint: "fs",
          targets: [{ format: "rgba16float" }],
          constants: own[f]!.constants,
        },
        primitive: { topology: "triangle-list", cullMode: "back", frontFace: "ccw" },
        depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "greater-equal" },
        multisample: { count: SHIP_MSAA },
      })
      .then(
        (p) => {
          F.pipe = p;
          this.onLoaded?.();
        },
        (e) => console.warn(`the ${f}'s own shader refused:`, e),
      );
  }
  /** (N21) the Shuttle's television's two pipelines (ship.wgsl tvVs, tvFs; tvSky…), asked at its first picture; their bind groups by camera */
  private tvPipes: { craft: GPURenderPipeline; sky: GPURenderPipeline } | null = null;
  private tvAsked = false;
  private tvBinds = new WeakMap<GPUBuffer, { gen: number; craft: GPUBindGroup; sky: GPUBindGroup }>();
  /** The flown Shuttle, its arm, Hubble, before the probe's sky, from a television camera: as posed and lit by the frame's own drawing. */
  drawTv(rp: GPURenderPassEncoder, tv: GPUBuffer) {
    const module = this.module,
      vertex = this.shipVertex;
    if (!module || !vertex || !this.shipEntries) return;
    if (!this.tvAsked) {
      this.tvAsked = true;
      const d = this.device;
      const depthStencil = (on: boolean): GPUDepthStencilState => ({
        format: "depth32float",
        depthWriteEnabled: on,
        depthCompare: on ? "greater" : "always",
      });
      const targets: GPUColorTargetState[] = [{ format: "rgba16float" }];
      Promise.all([
        d.createRenderPipelineAsync({
          label: "ship: Space Shuttle, television",
          layout: "auto",
          vertex: { ...vertex, entryPoint: "tvVs" },
          fragment: { module, entryPoint: "tvFs", targets },
          primitive: { topology: "triangle-list", cullMode: "back", frontFace: "ccw" },
          depthStencil: depthStencil(true),
          multisample: { count: 4 },
        }),
        d.createRenderPipelineAsync({
          label: "ship: television's sky",
          layout: "auto",
          vertex: { module, entryPoint: "tvSkyVs" },
          fragment: { module, entryPoint: "tvSkyFs", targets },
          primitive: { topology: "triangle-list" },
          depthStencil: depthStencil(false),
          multisample: { count: 4 },
        }),
      ]).then(
        ([craft, sky]) => (this.tvPipes = { craft, sky }),
        (e) => console.warn("the Shuttle's television refused:", e),
      );
    }
    const P = this.tvPipes;
    if (!P) return;
    let B = this.tvBinds.get(tv);
    if (B?.gen !== this.bindGen) {
      const own = [...this.familyEntries("shuttle"), { binding: 47, resource: { buffer: tv } }];
      const group = (p: GPURenderPipeline, used: number[]) =>
        this.device.createBindGroup({ layout: p.getBindGroupLayout(0), entries: own.filter((e) => used.includes(e.binding)) });
      B = { gen: this.bindGen, craft: group(P.craft, [0, 1, 2, 3, 7, 8, 12, 16, 27, 28, 47]), sky: group(P.sky, [0, 1, 2, 3, 47]) };
      this.tvBinds.set(tv, B);
    }
    rp.setPipeline(P.sky);
    rp.setBindGroup(0, B.sky);
    rp.draw(3);
    rp.setPipeline(P.craft);
    rp.setBindGroup(0, B.craft);
    for (const dr of this.draws) {
      if (dr.cabin || dr.mesh.family !== "shuttle") continue;
      rp.setVertexBuffer(0, dr.mesh.vbuf);
      rp.setIndexBuffer(dr.mesh.ibuf, "uint32");
      rp.drawIndexed(dr.mesh.solid ?? dr.mesh.count, 1, 0, 0, dr.inst);
    }
  }
  /** What its television needs of the main view: the ship's axes in the camera, the eye in the ship's frame, the displays' atlas and its
   *  mips; null: no flight deck drawn. */
  tvView() {
    const C = this.lastCam;
    if (!C || !this.duTex || !this.deckDrawn) return null;
    return {
      R: C.R,
      eye: this.camShip,
      tan: [C.tanX, C.tanY] as const,
      atlas: this.duTex,
      mips: (enc: GPUCommandEncoder, r: [number, number, number, number]) => void this.mips().run(this.duTex!, enc, [r]),
    };
  }
  /** (a measure) what the last image sent of the craft one sits in: its opaque indices, of all it has, in how many draws */
  lastCull = { sent: 0, of: 0, draws: 0 };
  /** the Ranger's landing gear (gear-mesh.ts), made at its first draw */
  private gearMeshBuf: Mesh | null = null;
  /** the cockpit (the Ranger's cabin): its mesh, its sticks' pivots; loading */
  private cockpit: { mesh: Mesh; pivots: V3[]; solid: number; controls: Mesh } | null = null;
  /** the cabin's screens as lights (cockpit/lights.ts), from its mesh */
  private screenLights: ScreenLight[] = [];
  /** the craft's lamps set on its hull (ship-lights.ts: the Ranger's, the F-35's), how many lit now */
  private lampsPlaced: Partial<Record<VesselId, PlacedLamp[]>> = {};
  private lampCount = 0;
  /** the controls' poses (cockpit/controls.ts: ship.wgsl Controls) */
  private ctlBuf: GPUBuffer | null = null;
  private cockpitLoading = false;
  /** the sticks' deflections, eased (forward, right, twist) [rad], and when last eased */
  private stick: V3 = [0, 0, 0];
  private stickAt = NaN;
  /** the Lander's maps (1×1 until loaded) */
  private maps: { albedo: GPUTexture; normal: GPUTexture; lights: GPUTexture } | null = null;
  private mapSamp: GPUSampler;
  /** the flown craft's mesh bound (the plumes' depth range), and its thrusters */
  private bound = { c: [0, 0, 0] as V3, r: 1, lo: [-1, -1, -1] as V3, hi: [1, 1, 1] as V3 };
  private vessel: VesselId = "ranger";
  /** a craft flown this frame (else only the others are drawn) */
  private flown = true;
  /** the occlusion depth bound into the per-target groups (a stand-in when none) */
  private momentsBuf: GPUBuffer | null = null;
  private shadowTex: GPUTexture;
  private pipes!: {
    copy: GPUComputePipeline;
    down: GPUComputePipeline;
    ggx: GPUComputePipeline;
    sh: GPUComputePipeline;
    ship: GPURenderPipeline;
    shipJet: GPURenderPipeline;
    shadow: GPURenderPipeline;
    mirror: GPURenderPipeline;
    comp: GPURenderPipeline;
    plume: GPURenderPipeline;
    plumeIn: GPURenderPipeline;
    hullDepth: GPURenderPipeline;
    glow: GPURenderPipeline;
    sheath: GPURenderPipeline;
    trail: GPURenderPipeline;
    lamp: GPURenderPipeline;
    dist: GPURenderPipeline;
    glass: GPURenderPipeline;
    jetGlass: GPURenderPipeline;
    cabin: GPURenderPipeline;
    depthPre: GPURenderPipeline;
    ownMask: GPURenderPipeline;
    ctl: GPURenderPipeline;
  };
  private envBinds: { copy: GPUBindGroup[]; down: GPUBindGroup[]; ggx: GPUBindGroup[]; sh: GPUBindGroup } | null = null;
  /** the shading's bindings but the traced image (one bind group per target: shipBindFor) */
  private shipEntries: GPUBindGroupEntry[] | null = null;
  private shadowBind: GPUBindGroup | null = null;
  private targets = new WeakMap<GPUTexture, ShipTargetRes>();

  /** the ship's bounding sphere in the camera frame and the projection's half-extents (the scissor) */
  private onScreen: { c: V3; r: number; tx: number; ty: number; corners: V3[] } | null = null;
  /** the probe's GGX pre-filtered radiance (mip = roughness · (specMips − 1)): the walking astronaut's reflections */
  /** the probe's GGX levels (roughness = level / 5): the sea's mirrored sky copies them (sea/fft-gpu.ts takeSky) */
  get envSpecTexture() {
    return this.envSpec;
  }
  get envSpecView() {
    return this.envSpec.createView();
  }
  readonly specMips = SPEC_MIPS;
  /** the shadow map's view (the tracer shadows the ground with it) */
  get shadowView() {
    return this.shadowTex.createView();
  }
  /** the ship's bounding sphere in the camera's axes (x right, y up, z forward) [m], as last drawn */
  get shadowBound(): { c: V3; r: number } | null {
    return this.onScreen ? { c: this.onScreen.c, r: this.onScreen.r } : null;
  }
  /** the nearest carrier's sphere (the map's second half), as last drawn; null: none */
  get shadowBound2(): { c: V3; r: number } | null {
    return this.bound2;
  }
  private bound2: { c: V3; r: number } | null = null;
  /** a launch pad's floodlights in the uniform */
  private floodOn = false;

  /** The pixels the ship can cover on a w × h target: [x, y, w, h] (the whole target when the camera is inside its sphere). */
  private scissor(w: number, h: number): [number, number, number, number] {
    const o = this.onScreen;
    // (the mesh's box projected: a corner at or behind the near plane — the camera in or at the
    // ship — the whole image)
    if (!o || o.corners.some((q) => q[2] < 0.06)) return [0, 0, w, h];
    let x0 = Infinity,
      x1 = -Infinity,
      y0 = Infinity,
      y1 = -Infinity;
    for (const q of o.corners) {
      const nx = q[0] / (q[2] * o.tx),
        ny = q[1] / (q[2] * o.ty);
      (x0 = Math.min(x0, nx)), (x1 = Math.max(x1, nx)), (y0 = Math.min(y0, ny)), (y1 = Math.max(y1, ny));
    }
    // (a pixel of margin for the MSAA footprint)
    const mx = 4 / w,
      my = 4 / h;
    (x0 -= mx), (x1 += mx), (y0 -= my), (y1 += my);
    const px = (n: number) => Math.min(w, Math.max(0, Math.floor(((n + 1) / 2) * w)));
    const py = (n: number) => Math.min(h, Math.max(0, Math.floor(((1 - n) / 2) * h)));
    const X0 = px(Math.min(x0, x1)),
      X1 = Math.min(w, px(Math.max(x0, x1)) + 2);
    const Y0 = py(Math.max(y0, y1)),
      Y1 = Math.min(h, py(Math.min(y0, y1)) + 2);
    return X1 > X0 && Y1 > Y0 ? [X0, Y0, X1 - X0, Y1 - Y0] : [0, 0, 1, 1];
  }

  private shadowTick = 0;
  /** (decision 42) the shadow map's key this frame and the one it was drawn with (null: none — drawn every other frame) */
  private shadowKey: string | null = null;
  private shadowKeyDrawn: string | null = null;
  /** (an A/B's) the shadow maps drawn so far */
  shadowDraws = 0;
  /** (an A/B's) the map drawn every other frame whatever its key, as before decision 42 */
  tuneShadowEvery = false;
  /** the renderer's GPU profiler (timestamps per pass) */
  prof: GpuProfiler | null = null;
  private occDummy: GPUTexture | null = null;
  private pass<T extends GPUComputePassDescriptor | GPURenderPassDescriptor>(label: string, d?: T): T {
    return this.prof ? this.prof.pass(label, d) : ((d ?? {}) as T);
  }

  constructor(
    private device: GPUDevice,
    shipWGSL: string,
  ) {
    const d = device;
    // (the probe's texels, then its key light: trace.wgsl env; then the J3-1 probe — PLAN-J3: the key's air two ways — the march's
    // transmittance and the clouds', the table's and the height —, the sky's light on a level surface two ways — the ground's, the craft's —,
    // the up direction on the probe's axes —; then the aerial table's reach for the craft's air — J3-2 —; then the probe's storage scale)
    this.envBuf = d.createBuffer({
      size: (ENV_W * ENV_H + 9) * 16,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
    });
    // (COPY_SRC: the sea's mirrored sky takes the GGX levels — sea/fft-gpu.ts takeSky)
    const envUsage = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC;
    this.envRaw = d.createTexture({ size: [ENV_W, ENV_H], format: "rgba16float", mipLevelCount: RAW_MIPS, usage: envUsage });
    this.envSpec = d.createTexture({ size: [ENV_W, ENV_H], format: "rgba16float", mipLevelCount: SPEC_MIPS, usage: envUsage });
    for (let l = 0; l < SPEC_MIPS; l++) {
      const b = d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      d.queue.writeBuffer(b, 0, new Float32Array([Math.max(l / (SPEC_MIPS - 1), 0.02), RAW_MIPS, GGX_SAMPLES[l]!, 0]));
      this.ggxBufs.push(b);
    }
    this.shBuf = d.createBuffer({ size: 24 * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC }); // (sh[13..21] free since band 4 was retired at J5-R; sh[22] the probe's scale)
    this.uniform = d.createBuffer({ size: SHIP_UNIFORM_BYTES, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    // (the traffic's plain airliners' gear legs and liveries' places: constants)
    d.queue.writeBuffer(this.uniform, TGEAR_AT, gearUniform(AIRLINER_MESH));
    d.queue.writeBuffer(this.uniform, TPAINT_AT, TRAFFIC_PAINT_GEO);
    this.jetBuf = d.createBuffer({ size: this.jetData.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.trailBuf = d.createBuffer({ size: MAX_SEGMENTS * SEG_FLOATS * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.instBuf = d.createBuffer({ size: this.instData.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.mapSamp = d.createSampler({
      magFilter: "linear",
      minFilter: "linear",
      mipmapFilter: "linear",
      addressModeU: "repeat",
      addressModeV: "repeat",
      maxAnisotropy: 8,
    });
    // (two maps side by side: the flown craft's, the nearest carrier's — ship.wgsl lightClipB)
    this.shadowTex = this.makeShadow(SHADOW);
    const module = (this.module = d.createShaderModule({
      code: this.gisPicturesOn ? shipWGSL : shipWithoutGisPictures(shipWGSL),
      label: "ship",
    }));
    const cp = (entryPoint: string) => d.createComputePipeline({ layout: "auto", compute: { module, entryPoint } });
    const vertex: GPUVertexState = {
      module,
      entryPoint: "vs",
      buffers: [
        {
          arrayStride: STRIDE,
          attributes: [
            { shaderLocation: 0, offset: 0, format: "float32x3" },
            { shaderLocation: 1, offset: 12, format: "float32x3" },
            { shaderLocation: 2, offset: 24, format: "float32" },
            { shaderLocation: 3, offset: 28, format: "float32" },
            { shaderLocation: 4, offset: 32, format: "float32x2" },
          ],
        },
      ],
    };
    // (the F-35's canopy and visor: after the opaque draws, blended (premultiplied), the depth tested not written —
    // its mode the e2e's A/B: ship.wgsl GLASS_MODE)
    // (B5, 16 Dec 2026: the variants past the F-35's own — the A320's, the deck's highlight, the lab's A/B modes — compiled apart,
    // asynchronously, asked ahead: glassOf)
    const glassDesc = (mode: number, a320 = mode === 3, entryPoint = "fsJetGlass"): GPURenderPipelineDescriptor => ({
      layout: "auto",
      vertex,
      fragment: {
        module,
        entryPoint,
        constants: { GLASS_MODE: mode, GLASS_A320: a320 ? 1 : 0 },
        targets: [
          {
            format: "rgba16float",
            blend: {
              color: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" },
              alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" },
            },
          },
        ],
      },
      primitive: { topology: "triangle-list", cullMode: "none" },
      depthStencil: { format: "depth32float", depthWriteEnabled: false, depthCompare: "greater-equal" },
      multisample: { count: SHIP_MSAA },
    });
    this.glassCompile = (mode, a320) => d.createRenderPipelineAsync(glassDesc(mode, a320));
    // (its alpha: the coverage as any glass's, but 0.9991 over the opaque deck — the blend constant —: composeColor's mark of a picture that
    // changes at each frame, so the history's few frames leave no second figure beside the first)
    this.hudCompile = () => {
      const D = glassDesc(0, false, "fsHud");
      const alpha: GPUBlendComponent = { srcFactor: "one-minus-dst-alpha", dstFactor: "constant", operation: "add" };
      const [q] = D.fragment!.targets as GPUColorTargetState[];
      return d.createRenderPipelineAsync({
        ...D,
        fragment: { ...D.fragment!, targets: [{ ...q!, blend: { color: q!.blend!.color, alpha } }] },
        label: "ship: Shuttle head-up displays",
      });
    };
    this.shipVertex = vertex;
    this.pipes = {
      copy: cp("envCopy"),
      down: cp("envDown"),
      ggx: cp("envGGX"),
      sh: cp("envSH"),
      ship: d.createRenderPipeline({
        layout: "auto",
        vertex,
        fragment: { module, entryPoint: "fs", targets: [{ format: "rgba16float" }] },
        // (back faces culled: the mesh's inward-wound triangles are its hidden inner faces — none of its
        // pixels goes missing from 288 viewpoints around it — and the pass is ~20 % faster)
        primitive: { topology: "triangle-list", cullMode: "back", frontFace: "ccw" },
        // (reversed depth in float: a hatch at a metre and a craft tens of kilometres off, both exact;
        // after the depth pre-pass: the nearest surface only)
        depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "greater-equal" },
        multisample: { count: SHIP_MSAA },
      }),
      // (the F-35's meshes: their maps alone — ship.wgsl HULL_JET)
      shipJet: d.createRenderPipeline({
        layout: "auto",
        vertex,
        fragment: { module, entryPoint: "fs", targets: [{ format: "rgba16float" }], constants: { HULL_JET: 1 } },
        primitive: { topology: "triangle-list", cullMode: "back", frontFace: "ccw" },
        depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "greater-equal" },
        multisample: { count: SHIP_MSAA },
      }),
      // the craft's images in the sea: under it, mirrored (their winding reversed), after the craft — nearer than
      // them nothing is drawn —, their depth their own
      mirror: d.createRenderPipeline({
        layout: "auto",
        vertex: { ...vertex, entryPoint: "mirrorVs" },
        fragment: { module, entryPoint: "fs", targets: [{ format: "rgba16float" }], constants: { MIRROR: 1 } },
        primitive: { topology: "triangle-list", cullMode: "back", frontFace: "cw" },
        depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "greater" },
        multisample: { count: SHIP_MSAA },
      }),
      shadow: d.createRenderPipeline({
        layout: "auto",
        vertex: { ...vertex, entryPoint: "shadowVs" },
        primitive: { topology: "triangle-list", cullMode: "none" },
        depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "less" },
      }),
      // the plumes: emission added over the sky (and the hull: the display adds them), in a pass of
      // their own at half resolution — soft, they need no more — hidden by the hull's depth drawn first
      // there; by their front faces, or by their back faces without the depth test for a plume the
      // camera is in (rare: then the hull does not hide it)
      ...(() => {
        const blend: GPUBlendState = {
          color: { srcFactor: "one", dstFactor: "one", operation: "add" },
          alpha: { srcFactor: "zero", dstFactor: "one", operation: "add" },
        };
        const plume = (inside: boolean) =>
          d.createRenderPipeline({
            layout: "auto",
            vertex: { module, entryPoint: "plumeVs" },
            fragment: { module, entryPoint: "plumeFs", targets: [{ format: "rgba16float", blend }] },
            primitive: { topology: "triangle-list", cullMode: inside ? "front" : "back" },
            depthStencil: { format: "depth24plus", depthWriteEnabled: false, depthCompare: inside ? "always" : "less" },
          });
        return {
          plume: plume(false),
          plumeIn: plume(true),
          // the re-entry: the hull glowing (its visible faces: the depth equal to the pre-pass's), the
          // plasma marched through (back faces, wherever the camera is), the hull's distance for it
          glow: d.createRenderPipeline({
            layout: "auto",
            vertex: { ...vertex, entryPoint: "glowVs" },
            fragment: { module, entryPoint: "glowFs", targets: [{ format: "rgba16float", blend }] },
            primitive: { topology: "triangle-list", cullMode: "back", frontFace: "ccw" },
            depthStencil: { format: "depth24plus", depthWriteEnabled: false, depthCompare: "less-equal" },
          }),
          sheath: d.createRenderPipeline({
            layout: "auto",
            vertex: { module, entryPoint: "sheathVs" },
            fragment: { module, entryPoint: "sheathFs", targets: [{ format: "rgba16float", blend }] },
            primitive: { topology: "triangle-list", cullMode: "front" },
            depthStencil: { format: "depth24plus", depthWriteEnabled: false, depthCompare: "always" },
          }),
          // the condensation trails: their scattered light added, their coverage summed in alpha (the
          // display dims what is behind by it); hidden by the hull's depth
          trail: d.createRenderPipeline({
            layout: "auto",
            vertex: { module, entryPoint: "trailVs" },
            fragment: {
              module,
              entryPoint: "trailFs",
              targets: [
                {
                  format: "rgba16float",
                  blend: {
                    color: { srcFactor: "one", dstFactor: "one", operation: "add" },
                    alpha: { srcFactor: "one", dstFactor: "one", operation: "add" },
                  },
                },
              ],
            },
            primitive: { topology: "triangle-list", cullMode: "none" },
            depthStencil: { format: "depth24plus", depthWriteEnabled: false, depthCompare: "less" },
          }),
          // the Ranger's lamps' glare: added, hidden by the hull's depth (ship-lights.ts — K6)
          lamp: d.createRenderPipeline({
            layout: "auto",
            vertex: { module, entryPoint: "lampVs" },
            fragment: {
              module,
              entryPoint: "lampFs",
              targets: [
                {
                  format: "rgba16float",
                  blend: {
                    color: { srcFactor: "one", dstFactor: "one", operation: "add" },
                    alpha: { srcFactor: "zero", dstFactor: "one", operation: "add" },
                  },
                },
              ],
            },
            primitive: { topology: "triangle-list", cullMode: "none" },
            depthStencil: { format: "depth24plus", depthWriteEnabled: false, depthCompare: "always" },
          }),
          dist: d.createRenderPipeline({
            layout: "auto",
            vertex: { ...vertex, entryPoint: "distVs" },
            fragment: { module, entryPoint: "distFs", targets: [{ format: "r16float" }] },
            primitive: { topology: "triangle-list", cullMode: "back", frontFace: "ccw" },
            depthStencil: { format: "depth24plus", depthWriteEnabled: true, depthCompare: "less" },
          }),
          hullDepth: d.createRenderPipeline({
            layout: "auto",
            vertex: { ...vertex, entryPoint: "hullDepthVs" },
            fragment: { module, entryPoint: "hullDepthFs", targets: [{ format: "rgba16float", writeMask: 0 }] },
            primitive: { topology: "triangle-list", cullMode: "back", frontFace: "ccw" },
            depthStencil: { format: "depth24plus", depthWriteEnabled: true, depthCompare: "less" },
          }),
        };
      })(),
      // the cabin (fsCabin: its own lean shader) and its glass — over what the opaque draws left,
      // premultiplied, its depth not written, both faces
      cabin: d.createRenderPipeline({
        layout: "auto",
        vertex,
        fragment: { module, entryPoint: "fsCabin", targets: [{ format: "rgba16float" }] },
        primitive: { topology: "triangle-list", cullMode: "back", frontFace: "ccw" },
        depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "greater-equal" },
        multisample: { count: SHIP_MSAA },
      }),
      ctl: d.createRenderPipeline({
        layout: "auto",
        vertex: { ...vertex, entryPoint: "ctlVs" },
        fragment: { module, entryPoint: "fsCabin", targets: [{ format: "rgba16float" }] },
        primitive: { topology: "triangle-list", cullMode: "back", frontFace: "ccw" },
        depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "greater-equal" },
        multisample: { count: SHIP_MSAA },
      }),
      glass: d.createRenderPipeline({
        layout: "auto",
        vertex,
        fragment: {
          module,
          entryPoint: "fsCabinGlass",
          targets: [
            {
              format: "rgba16float",
              blend: {
                color: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" },
                alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" },
              },
            },
          ],
        },
        primitive: { topology: "triangle-list", cullMode: "none" },
        depthStencil: { format: "depth32float", depthWriteEnabled: false, depthCompare: "greater-equal" },
        multisample: { count: SHIP_MSAA },
      }),
      jetGlass: d.createRenderPipeline(glassDesc(0)),
      // the flown craft's own opaque parts alone, covered or not (the next frame's cockpit mask)
      ownMask: d.createRenderPipeline({
        layout: "auto",
        vertex: { ...vertex, entryPoint: "depthVs" },
        fragment: { module, entryPoint: "ownMaskFs", targets: [{ format: "r8unorm" }] },
        primitive: { topology: "triangle-list", cullMode: "back", frontFace: "ccw" },
      }),
      // the depth alone, first: the shading then runs once a pixel
      depthPre: d.createRenderPipeline({
        layout: "auto",
        vertex: { ...vertex, entryPoint: "depthVs" },
        fragment: { module, entryPoint: "hullDepthFs", targets: [{ format: "rgba16float", writeMask: 0 }] },
        primitive: { topology: "triangle-list", cullMode: "back", frontFace: "ccw" },
        depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "greater" },
        multisample: { count: SHIP_MSAA },
      }),
      comp: d.createRenderPipeline({
        layout: "auto",
        vertex: { module, entryPoint: "compVs" },
        fragment: {
          module,
          entryPoint: "compFs",
          targets: [
            {
              format: "rgba16float",
              // premultiplied over; the alpha channel (the pixel's variance estimate) is kept
              blend: {
                color: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" },
                alpha: { srcFactor: "zero", dstFactor: "one", operation: "add" },
              },
            },
          ],
        },
        primitive: { topology: "triangle-list" },
      }),
    };
    // (PLAN-J1 J1-5: the craft into the scene — its motion pass and the composition —, compiled aside: until they are, the craft
    // composited by the display as before)
    this.prevPoseBuf = d.createBuffer({
      label: "ship: the frame before's poses",
      size: (4 + MAX_INST * 16) * 4,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    this.composeBuf = d.createBuffer({ label: "ship: composition", size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    void Promise.all([
      d.createRenderPipelineAsync({
        layout: "auto",
        vertex: { ...vertex, entryPoint: "motionVs" },
        fragment: { module, entryPoint: "motionFs", targets: [{ format: "rgba32float" }] },
        primitive: { topology: "triangle-list", cullMode: "back", frontFace: "ccw" },
        depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "greater" },
      }),
      d.createComputePipelineAsync({ layout: "auto", compute: { module, entryPoint: "composeColor" } }),
      d.createComputePipelineAsync({ layout: "auto", compute: { module, entryPoint: "composeSurface" } }),
    ]).then(
      ([motion, color, surface]) => (this.composePipes = { motion, color, surface }),
      (e) => console.error("ship: the composition's pipelines", e),
    );
  }

  /** Downloads the Ranger's mesh (1 MB); the other craft's when first drawn (loadVessel). */
  async load(get: (url: string) => Promise<Response> = fetch) {
    this.getter = get;
    await this.loadVessel("ranger");
    this.bind();
    this.ready = true;
  }
  private getter: (url: string) => Promise<Response> = fetch;

  /** Whether a craft's mesh is there (starting its download if not). */
  /** A mesh made by the game (src/world/approach-lights.ts — its vertices in the common layout, material 90's flat colours), drawn as
   *  the traffic's are under its key as the instance's id; made again under the same key: replaced (the old buffers freed once the GPU
   *  is done with them). Its levels of detail none — a few thousand triangles. */
  /** (DS7) the flown drone's airframe its model is made from (the FPV 5″ until a drone is flown) */
  private droneAf: Airframe = FPV5_FREESTYLE;
  /** The flown drone's airframe (DS7: the FPV's, a photo drone's): its model made anew when it changes — a relaunch with another
   *  preset —, once, on the frame it is seen. */
  setDroneAirframe(af: Airframe) {
    if (af === this.droneAf) return;
    this.droneAf = af;
    if (!this.meshes.drone) return;
    const m = droneMesh(af);
    this.setDynamicMesh("drone", m.verts, m.idx);
  }

  setDynamicMesh(key: string, verts: Float32Array, idx: Uint32Array, reach?: { lo: V3; hi: V3 }) {
    const d = this.device;
    const old = this.meshes[key as ShipMeshId];
    const lo: V3 = [Infinity, Infinity, Infinity],
      hi: V3 = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < verts.length; i += 10)
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k]!, verts[i + k]!);
        hi[k] = Math.max(hi[k]!, verts[i + k]!);
      }
    const vbuf = d.createBuffer({ size: verts.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    d.queue.writeBuffer(vbuf, 0, verts as Float32Array<ArrayBuffer>);
    const ibuf = d.createBuffer({ size: idx.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
    d.queue.writeBuffer(ibuf, 0, idx as Uint32Array<ArrayBuffer>);
    const c: V3 = [0, 1, 2].map((j) => (lo[j]! + hi[j]!) / 2) as V3;
    const mesh: Mesh = { vbuf, ibuf, count: idx.length, bound: { c, r: Math.hypot(...sub(hi, lo)) / 2, lo, hi } };
    // (a GIS object's cut or faded material — its alpha word over 1.5 on a flat colour or a picture: ship.wgsl gisKeep —: its passes
    // the cut pipelines', compiled at the first)
    // (G4-3D, animations: the word under its pose group's eighths — ship.wgsl jetAo; a moving part's vertices: no levels of detail,
    // their simplification would weld parts that move apart)
    let moving = false;
    if (key.startsWith("gis:") || key === "drone" || key.startsWith("drone:"))
      for (let i = 0; i < verts.length; i += 10) {
        const m = verts[i + 6]!;
        const gis = isGisMaterial(m);
        if (gis && verts[i + 7]! >= 8) moving = true;
        // (a vertex colour's 199: its AO the colour's blue, never a word)
        if (!mesh.cut && gis && m > 199.5 - 110 && Math.round(m) !== 199 && verts[i + 7]! % 8 > 1.5) {
          mesh.cut = true;
          this.cutWanted = true;
          this.cutPipesFor();
        }
        if (mesh.cut && moving) break;
      }
    // (a moving object's reach: its parts' boxes over its clips — models3d.ts animReach —, its bounds those)
    if (reach)
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k]!, reach.lo[k]!);
        hi[k] = Math.max(hi[k]!, reach.hi[k]!);
      }
    if (reach) {
      mesh.bound.c = [0, 1, 2].map((j) => (lo[j]! + hi[j]!) / 2) as V3;
      mesh.bound.r = Math.hypot(...sub(hi, lo)) / 2;
    }
    this.meshes[key as ShipMeshId] = mesh;
    // (a GIS object — PLAN-GIS-VIEWER-AAA G4-3D: the Eiffel Tower's 559 000 triangles cost 9–17 ms of kerr-mini's frame from the
    // Trocadéro, e2e gis-eiffel 5 Dec —: its levels of detail made in the CPU worker as the traffic's, drawn whole until they come)
    if (key.startsWith("gis:") && !moving) this.lodsFor(mesh, verts, idx);
    if (old)
      void d.queue.onSubmittedWorkDone().then(() => {
        old.vbuf.destroy();
        old.ibuf.destroy();
      });
  }
  /** (G4-3D, transparency) the depth pre-pass, shadow map and motion pass of the meshes holding a cut or faded GIS material
   *  (ship.wgsl depthCutVs/Fs, shadowCutVs/Fs, motionCutVs/Fs): compiled when the first such mesh comes — none otherwise, the
   *  others' passes untouched —; their bind groups by the entries' generation */
  private cutPipes: { depth: GPURenderPipeline; shadow: GPURenderPipeline; motion: GPURenderPipeline } | null = null;
  private cutPipesAsked = false;
  private cutBinds: { gen: number; depth: GPUBindGroup; shadow: GPUBindGroup; motion: GPUBindGroup } | null = null;
  /** a mesh holding such a material came (its pipelines then wanted) */
  private cutWanted = false;
  /** the hull's vertex state (its layout), kept for the pipelines made later */
  private shipVertex: GPUVertexState | null = null;
  /** the dither's frame (ship.wgsl gisDither: S.air.y), 0…63 */
  private ditherFrame = 0;
  private cutPipesFor() {
    if (this.cutPipesAsked || !this.cutWanted || !this.module || !this.shipVertex) return;
    this.cutPipesAsked = true;
    const d = this.device,
      module = this.module,
      vertex = this.shipVertex;
    void Promise.all([
      d.createRenderPipelineAsync({
        layout: "auto",
        vertex: { ...vertex, entryPoint: "depthCutVs" },
        fragment: { module, entryPoint: "depthCutFs", targets: [{ format: "rgba16float", writeMask: 0 }] },
        primitive: { topology: "triangle-list", cullMode: "back", frontFace: "ccw" },
        depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "greater" },
        multisample: { count: SHIP_MSAA },
      }),
      d.createRenderPipelineAsync({
        layout: "auto",
        vertex: { ...vertex, entryPoint: "shadowCutVs" },
        fragment: { module, entryPoint: "shadowCutFs", targets: [] },
        primitive: { topology: "triangle-list", cullMode: "none" },
        depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "less" },
      }),
      d.createRenderPipelineAsync({
        layout: "auto",
        vertex: { ...vertex, entryPoint: "motionCutVs" },
        fragment: { module, entryPoint: "motionCutFs", targets: [{ format: "rgba32float" }] },
        primitive: { topology: "triangle-list", cullMode: "back", frontFace: "ccw" },
        depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "greater" },
      }),
    ]).then(
      ([depth, shadow, motion]) => (this.cutPipes = { depth, shadow, motion }),
      (e) => console.error("ship: the cut pipelines", e),
    );
  }
  /** the cut pipelines' bind groups (the pictures' array, its sampler, the uniform, the instances; the light's for the shadow, the
   *  poses before for the motion) */
  private cutBindsNow() {
    const P = this.cutPipes;
    if (this.debugSkip.has("gis-cut")) return null;
    if (!P) {
      if (this.cutWanted) this.cutPipesFor();
      return null;
    }
    if (!this.shipEntries) return null;
    if (this.cutBinds?.gen === this.bindGen) return this.cutBinds;
    const pick = (keep: number[]) => this.shipEntries!.filter((e) => keep.includes(e.binding));
    const pics = this.gisPicturesOn ? [16, 44, 46] : [];
    this.cutBinds = {
      gen: this.bindGen,
      depth: this.device.createBindGroup({ layout: P.depth.getBindGroupLayout(0), entries: pick([0, 12, ...pics]) }),
      shadow: this.device.createBindGroup({ layout: P.shadow.getBindGroupLayout(0), entries: pick([0, 1, 12, ...pics]) }),
      motion: this.device.createBindGroup({
        layout: P.motion.getBindGroupLayout(0),
        entries: [...pick([0, 12, ...pics]), { binding: 30, resource: { buffer: this.prevPoseBuf! } }],
      }),
    };
    return this.cutBinds;
  }
  /** whether a dynamic mesh is there under its key (setDynamicMesh) */
  hasDynamic(key: string) {
    return !!this.meshes[key as ShipMeshId];
  }
  /** A dynamic mesh dropped (its buffers freed once the GPU is done with them). */
  dropDynamic(key: string) {
    const old = this.meshes[key as ShipMeshId];
    if (!old) return;
    delete this.meshes[key as ShipMeshId];
    void this.device.queue.onSubmittedWorkDone().then(() => {
      old.vbuf.destroy();
      old.ibuf.destroy();
    });
  }
  /**
   * A picture of a GIS object into its array (its mips made from it, scaled to GIS_PICTURE_PX² — the UVs span the picture whatever
   * its shape): its layer (the vertices' material 200 + layer), the same for the same key; null when the array is full. The array
   * grown by doubling — its layers copied, the bind groups made again.
   */
  async gisPicture(key: string, make: () => Promise<ImageBitmap | null>): Promise<number | null> {
    // (a device of 16 textures a stage: none — the pictures' average colours, as past the array's last layer)
    if (!this.gisPicturesOn) return null;
    const had = this.gisPictures.get(key);
    if (had !== undefined) return had;
    // (G4-3D, 5 Dec 2026: the picture read before its layer is taken — one that could not be read, missing, had a layer left
    // white: its object drawn white with no word; now none, its material's colour and a note on its source)
    const p = (async () => {
      const bm = await make();
      if (!bm) return null;
      if (this.gisNextLayer >= GIS_PICTURE_LAYERS) {
        bm.close();
        return null;
      }
      return this.gisUpload(bm, this.gisNextLayer++);
    })();
    this.gisPictures.set(key, p);
    return p;
  }
  private async gisUpload(bm: ImageBitmap, layer: number): Promise<number> {
    const d = this.device;
    const N = GIS_PICTURE_PX;
    const levels = Math.log2(N) + 1;
    const mips: ImageBitmap[] = [];
    for (let l = 0; l < levels; l++) {
      const w = Math.max(1, N >> l);
      mips.push(await createImageBitmap(bm, { resizeWidth: w, resizeHeight: w, resizeQuality: "high" }));
    }
    bm.close();
    const want = Math.max(4, 2 ** Math.ceil(Math.log2(layer + 1)));
    if (!this.gisMaps || this.gisMaps.depthOrArrayLayers < want) {
      const t = d.createTexture({
        size: [N, N, want],
        format: "rgba8unorm-srgb",
        mipLevelCount: levels,
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC | GPUTextureUsage.RENDER_ATTACHMENT,
      });
      const old = this.gisMaps;
      if (old) {
        const e = d.createCommandEncoder();
        for (let l = 0; l < levels; l++) {
          const w = Math.max(1, N >> l);
          e.copyTextureToTexture({ texture: old, mipLevel: l }, { texture: t, mipLevel: l }, [w, w, old.depthOrArrayLayers]);
        }
        d.queue.submit([e.finish()]);
        void d.queue.onSubmittedWorkDone().then(() => old.destroy());
      }
      this.gisMaps = t;
      this.bind();
    }
    for (let l = 0; l < levels; l++) {
      const w = Math.max(1, N >> l);
      d.queue.copyExternalImageToTexture({ source: mips[l]! }, { texture: this.gisMaps, mipLevel: l, origin: [0, 0, layer] }, [w, w]);
      mips[l]!.close();
    }
    return layer;
  }
  /** the GIS pictures held: layers used and allocated; (D4) the compressed ones: their layers used and allocated, their bytes */
  get gisPictureStats() {
    return {
      used: this.gisNextLayer,
      layers: this.gisMaps?.depthOrArrayLayers ?? 0,
      ktx: {
        used: this.gisKtxNext,
        layers: this.gisKtxMaps?.depthOrArrayLayers ?? 0,
        bytes: this.gisKtxBytes,
        format: this.gisKtxMaps?.format ?? null,
      },
    };
  }

  /**
   * (PLAN-DRONE-AAA D4) A GIS object's KTX2 picture — a drone scan's —, transcoded off the thread (system/ktx2.ts) to the device's
   * compressed format and written into the compressed array at GIS_KTX_PX² (a larger picture: its first levels skipped; a smaller or
   * an oblong one, or a device without BC7 or ASTC: through the 512² array, its RGBA level ≤ 512 there). Its layer as model-mesh
   * reads it — KTX_LAYER_BASE + layer, or the 512² array's —, the same for the same key; null when it cannot be read, or past the
   * array's layers or its budget (GIS_KTX_BUDGET).
   */
  async gisKtxPicture(key: string, read: () => Promise<Uint8Array | null>): Promise<number | null> {
    if (!this.gisPicturesOn) return null;
    const had = this.gisKtxPictures.get(key);
    if (had !== undefined) return had;
    const p = (async () => {
      const bytes = await read();
      if (!bytes) return null;
      const d = this.device;
      const compressed = ktxTarget(d);
      const fits = async (target: typeof compressed) => {
        try {
          return await ktxLevelsOf(bytes, target, key);
        } catch {
          return null;
        }
      };
      let r = compressed === "rgba" ? null : await fits(compressed);
      const skip = r ? Math.log2(r.width / GIS_KTX_PX) : -1;
      if (!r || r.width !== r.height || !Number.isInteger(skip) || skip < 0 || r.levels.length <= skip) {
        // (the 512² way: its RGBA levels, the first ≤ GIS_PICTURE_PX)
        r = await fits("rgba");
        if (!r) return null;
        const R = r;
        const l = R.levels.findIndex((_, k) => Math.max(1, R.width >> k) <= GIS_PICTURE_PX && Math.max(1, R.height >> k) <= GIS_PICTURE_PX);
        if (l < 0) return null;
        const w = Math.max(1, R.width >> l),
          h = Math.max(1, R.height >> l);
        const px = R.levels[l]!;
        return this.gisPicture(`${key}#rgba`, () =>
          createImageBitmap(new ImageData(new Uint8ClampedArray(px.buffer as ArrayBuffer, px.byteOffset, w * h * 4), w, h)),
        );
      }
      const levels = r.levels.slice(skip);
      const size = levels.reduce((s, x) => s + x.byteLength, 0);
      if (this.gisKtxNext >= KTX_LAYERS || this.gisKtxBytes + size > GIS_KTX_BUDGET) return null;
      const layer = this.gisKtxNext++;
      this.gisKtxBytes += size;
      const format = ktxFormat(compressed);
      const mips = Math.log2(GIS_KTX_PX) + 1;
      const want = Math.min(KTX_LAYERS, Math.max(4, 2 ** Math.ceil(Math.log2(layer + 1))));
      if (!this.gisKtxMaps || this.gisKtxMaps.depthOrArrayLayers < want) {
        const t = d.createTexture({
          label: "ship: GIS compressed pictures",
          size: [GIS_KTX_PX, GIS_KTX_PX, want],
          format,
          mipLevelCount: mips,
          usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC,
        });
        const old = this.gisKtxMaps;
        if (old) {
          const e = d.createCommandEncoder();
          for (let l = 0; l < mips; l++) {
            // (a level under a block: its whole block)
            const w = Math.max(4, Math.ceil((GIS_KTX_PX >> l) / 4) * 4);
            e.copyTextureToTexture({ texture: old, mipLevel: l }, { texture: t, mipLevel: l }, [w, w, old.depthOrArrayLayers]);
          }
          d.queue.submit([e.finish()]);
          void d.queue.onSubmittedWorkDone().then(() => old.destroy());
        }
        this.gisKtxMaps = t;
        this.bind();
      }
      writeLevels(d, this.gisKtxMaps, levels, GIS_KTX_PX, GIS_KTX_PX, compressed, layer);
      return KTX_LAYER_BASE + layer;
    })();
    this.gisKtxPictures.set(key, p);
    return p;
  }

  has(id: ShipMeshId) {
    if (this.meshes[id]) return true;
    if (!this.loadingMesh.has(id) && this.ready) {
      this.loadingMesh.add(id);
      (isTraffic(id) ? this.loadTraffic(id) : isStack(id) ? this.loadParts(isPayload(id) ? "payload" : "stack") : this.loadVessel(id)).then(
        () => this.onLoaded?.(),
        (e) => {
          const name = isTraffic(id) || isStack(id) ? id : (VESSELS[id]?.name ?? String(id));
          // (the network's failure — offline, a file the Service Worker never kept —: the craft not drawn for now, asked
          // again after a while; it had stayed "loading" for the session, never asked again — zones-usa-night, 10 Nov 2026)
          if (e instanceof TypeError) {
            console.warn(`${name}: not loaded (${e.message}) — asked again in 30 s`);
            setTimeout(() => this.loadingMesh.delete(id), 30_000);
          } else console.error(`${name}:`, e);
        },
      );
    }
    return false;
  }

  /**
   * A traffic's mesh — an airliner's, a ship's (assets/traffic/*.bin, "TRFC": the common layout already —
   * position, normal, material, AO, UV) —, its bounds; the colour maps' array with the first.
   */
  private async loadTraffic(id: TrafficMeshId) {
    const d = this.device;
    const buf = await this.getter(TRAFFIC_MESHES[id]).then(inflated);
    if (new TextDecoder().decode(new Uint8Array(buf, 0, 4)) !== "TRFC") throw new Error(`bad mesh for ${id}`);
    const u32 = new Uint32Array(buf, 0, 4);
    const nv = u32[2]!,
      ni = u32[3]!;
    const b = new Float32Array(buf, 16, 6);
    const lo: V3 = [b[0]!, b[1]!, b[2]!],
      hi: V3 = [b[3]!, b[4]!, b[5]!];
    const verts = new Float32Array(buf, 40, nv * 10);
    const idx = new Uint32Array(buf, 40 + nv * 40, ni);
    const vbuf = d.createBuffer({ size: verts.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    d.queue.writeBuffer(vbuf, 0, verts);
    const ibuf = d.createBuffer({ size: idx.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
    d.queue.writeBuffer(ibuf, 0, idx);
    const c: V3 = [0, 1, 2].map((j) => (lo[j]! + hi[j]!) / 2) as V3;
    const mesh: Mesh = { vbuf, ibuf, count: ni, bound: { c, r: Math.hypot(...sub(hi, lo)) / 2, lo, hi } };
    this.meshes[id] = mesh;
    // (a launch pad's: its materials are its own pipeline's, none of the traffic's maps)
    if (isPad(id)) {
      mesh.family = "pad";
      this.askFamily("pad");
      this.lodsFor(mesh, verts, idx);
      return;
    }
    // (the Shuttle's chute: drawn with it, its runway's lights through its cloth)
    if (id === "shuttle-chute") mesh.family = "shuttle";
    this.lodsFor(mesh, verts, idx);
    // (the maps: the traffic's with its first mesh; again with the carriers' with the first carrier)
    const want = isCarrier(id)
      ? TRAFFIC_MAPS.length + BOEING_MAPS.length + CARRIER_MAPS.length
      : id in BOEING
        ? TRAFFIC_MAPS.length + BOEING_MAPS.length
        : TRAFFIC_MAPS.length;
    if (want > this.trafficMapsLayers) {
      this.trafficMapsLayers = want;
      await this.loadTrafficMaps(want);
    }
  }

  /** A mesh's levels of detail (ship-lod.ts), made in the CPU worker: drawn whole until they come, or if they never do. */
  private lodsFor(mesh: Mesh, verts: Float32Array, idx: Uint32Array) {
    const d = this.device;
    void meshLodsOff(verts, idx, mesh.solid ?? idx.length).then((levels) => {
      if (!levels?.length || mesh.lods) return;
      mesh.lods = levels.map((l) => {
        const b = d.createBuffer({ size: l.idx.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
        d.queue.writeBuffer(b, 0, l.idx as Uint32Array<ArrayBuffer>);
        const solid = mesh.solid === undefined ? undefined : l.solid;
        return {
          mesh: { vbuf: mesh.vbuf, ibuf: b, count: l.idx.length, solid, bound: mesh.bound, cut: mesh.cut, family: mesh.family },
          error: l.error,
        };
      });
    });
  }

  /** The traffic's colour maps: one array, a layer each, its mipmaps made from the image. */
  private async loadTrafficMaps(layers: number) {
    const d = this.device;
    const urls = [...TRAFFIC_MAPS, ...BOEING_MAPS, ...CARRIER_MAPS].slice(0, layers);
    const size = this.lightMaps ? 1024 : 2048;
    const levels = Math.floor(Math.log2(size)) + 1;
    // (each map's mip chain made off the page's thread — cpu-worker.ts: 115 ms of resizes held the flight's start, PLAN-J7 J7-8 —; the
    // copies into the array a map an image)
    const mips = await Promise.all(urls.map(async (url) => imageMipsOff(await this.getter(url).then((r) => r.blob()), size)));
    // (a later, larger array asked meanwhile: this one dropped)
    if (layers < this.trafficMapsLayers) {
      for (const m of mips) for (const b of m) b.close();
      return;
    }
    const t = d.createTexture({
      size: [size, size, urls.length],
      format: "rgba8unorm-srgb",
      mipLevelCount: levels,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    for (let i = 0; i < urls.length; i++) {
      for (let l = 0; l < levels; l++) {
        const w = Math.max(1, size >> l);
        const bm = mips[i]![l]!;
        d.queue.copyExternalImageToTexture({ source: bm }, { texture: t, mipLevel: l, origin: [0, 0, i] }, [w, w]);
        bm.close();
      }
      if (i < urls.length - 1) await new Promise((q) => setTimeout(q, 0));
    }
    // A larger atlas may have been requested while uploads yielded to the page.
    if (layers < this.trafficMapsLayers) {
      t.destroy();
      return;
    }
    this.trafficMaps?.destroy();
    this.trafficMaps = t;
    this.bind();
  }
  /** (a mesh arrived: the renderer redraws) */
  onLoaded?: () => void;

  /**
   * A craft's mesh, into the common vertex layout (position, normal, material, AO, UV): the Ranger's and
   * the Endurance's (8 floats: no UV; the Endurance's at its 64 m and its materials from 20 on), the
   * Lander's as built (its maps with it). Its hull for contacts, too.
   */
  private async loadVessel(id: VesselId) {
    if (id === "f35") return this.loadJet();
    if (id === "a320") return this.loadA320();
    if (id === "shuttle") return this.loadShuttle();
    const heli = heliOf(id);
    if (heli) return this.loadHeli(heli);
    // (the piloted drone — PLAN-DRONE-SIM-AAA DS2b, DS2c —: its family's model made from its airframe — drone/model.ts: the X frame
    // of a 5″, its props' dithered blur; the airframe chosen by a setting in DS6 —. Each craft named: an unknown one had fallen
    // through to the Endurance's 64 m mesh)
    if (id === "drone") {
      const m = droneMesh(this.droneAf);
      this.setDynamicMesh("drone", m.verts, m.idx);
      return;
    }
    const d = this.device;
    const url = id === "ranger" ? rangerUrl : id === "lander" ? landerUrl : id === "endurance" ? enduranceUrl : null;
    if (!url) throw new Error(`no mesh for ${id}`);
    const buf = await this.getter(url).then(inflated);
    const magic = new TextDecoder().decode(new Uint8Array(buf, 0, 4));
    const u32 = new Uint32Array(buf, 0, 4);
    const nv = u32[2]!,
      ni = u32[3]!;
    const inStride = magic === "LNDR" ? 10 : 8;
    if (!["RNGR", "ENDR", "LNDR"].includes(magic)) throw new Error(`bad mesh for ${id}`);
    const src = new Float32Array(buf, 40, nv * inStride);
    const idx = new Uint32Array(buf, 40 + nv * inStride * 4, ni);
    // (the Endurance's model: a ring of diameter 1)
    const k = id === "endurance" ? 64 : 1;
    const matOff = id === "endurance" ? 20 : 0;
    const verts = new Float32Array(nv * 10);
    const lo: V3 = [Infinity, Infinity, Infinity],
      hi: V3 = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < nv; i++) {
      const o = 10 * i,
        q = inStride * i;
      for (let c = 0; c < 3; c++) {
        const x = src[q + c]! * k;
        verts[o + c] = x;
        lo[c] = Math.min(lo[c]!, x);
        hi[c] = Math.max(hi[c]!, x);
        verts[o + 3 + c] = src[q + 3 + c]!;
      }
      verts[o + 6] = src[q + 6]! + matOff;
      verts[o + 7] = src[q + 7]!;
      if (inStride === 10) (verts[o + 8] = src[q + 8]!), (verts[o + 9] = src[q + 9]!);
    }
    // (its hull for contacts: points a half metre apart — two on the Endurance —, its triangles)
    const pos = new Float32Array(nv * 3);
    for (let i = 0; i < nv; i++) pos.set(verts.subarray(10 * i, 10 * i + 3), 3 * i);
    const c: V3 = [0, 1, 2].map((j) => (lo[j]! + hi[j]!) / 2) as V3;
    const r = Math.hypot(...sub(hi, lo)) / 2;
    const H = vesselHulls[id];
    H.points = samplePoints(verts, 10, nv, id === "endurance" ? 2 : 0.5);
    // (the tree built off the page's thread — cpu-worker.ts, PLAN-J7 J7-7: ~100 ms held an image at a craft change)
    H.bvh = await buildBVH(pos, new Uint32Array(idx));
    H.radius = r + Math.hypot(...c);
    H.lo = lo;
    H.hi = hi;
    const vbuf = d.createBuffer({ size: verts.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    d.queue.writeBuffer(vbuf, 0, verts);
    const ibuf = d.createBuffer({ size: idx.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
    d.queue.writeBuffer(ibuf, 0, idx);
    if (id === "lander") await this.loadMaps();
    this.meshes[id] = { vbuf, ibuf, count: ni, bound: { c, r, lo, hi } };
  }

  /**
   * The F-35 (assets/f35/f35.bin: scripts/build-f35.py): its vertices as built (the gear out, the surfaces at
   * rest; the vertex shader poses each part), its glass's triangles last; its hull for contacts; its maps.
   */
  private async loadJet() {
    const d = this.device;
    const m = (this.jetMesh = parseF35(await this.getter(f35Url).then(inflated)));
    const { verts, lo, hi } = m;
    const nv = verts.length / 10;
    // (the glass — the canopy 32, the visor 34 — last: drawn by its own pass, out of the shadow map; one surface of each —
    // f35/glass-shell.ts: the model's four layers blended were the craft's whole cost)
    const partOf = (t: number) => Math.round(verts[10 * m.idx[3 * t]! + 6]!);
    const solidIdx: number[] = [];
    const glassIdx: Record<number, number[]> = { 32: [], 34: [] };
    for (let t = 0; t < m.idx.length / 3; t++) {
      const k = partOf(t);
      const into = k === 32 || k === 34 ? glassIdx[k]! : solidIdx;
      into.push(m.idx[3 * t]!, m.idx[3 * t + 1]!, m.idx[3 * t + 2]!);
    }
    // (the pilot's head: the visor's centre — within the canopy's shell)
    const head: V3 = [0, 0, 0];
    for (const i of glassIdx[34]!) for (let j = 0; j < 3; j++) head[j] = head[j]! + verts[10 * i + j]! / glassIdx[34]!.length;
    const inside: V3 = glassIdx[34]!.length ? head : [0, 1.95, 4.56];
    const thin = [32, 34].map((k) => thinGlass(new Uint32Array(glassIdx[k]!), verts, 10, inside));
    const idx = new Uint32Array(solidIdx.length + thin[0]!.length + thin[1]!.length);
    idx.set(solidIdx);
    idx.set(thin[0]!, solidIdx.length);
    idx.set(thin[1]!, solidIdx.length + thin[0]!.length);
    const solid = solidIdx.length;
    const pos = new Float32Array(nv * 3);
    for (let i = 0; i < nv; i++) pos.set(verts.subarray(10 * i, 10 * i + 3), 3 * i);
    const c: V3 = [0, 1, 2].map((j) => (lo[j]! + hi[j]!) / 2) as V3;
    const r = Math.hypot(...sub(hi, lo)) / 2;
    const H = vesselHulls.f35;
    H.points = samplePoints(verts, 10, nv, 0.5);
    H.bvh = await buildBVH(pos, idx.slice(0, solid));
    H.radius = r + Math.hypot(...c);
    H.lo = lo;
    H.hi = hi;
    const vbuf = d.createBuffer({ size: verts.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    d.queue.writeBuffer(vbuf, 0, verts);
    const ibuf = d.createBuffer({ size: idx.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
    d.queue.writeBuffer(ibuf, 0, idx);
    this.meshes.f35 = { vbuf, ibuf, count: idx.length, solid, bound: { c, r, lo, hi }, cull: new ShipCull(verts, idx, solid, posedByPart) };
    void this.loadJetMaps();
  }

  /**
   * The A320 (assets/a320/a320.bin: scripts/build-a320.py): its vertices as built (everything at rest: the vertex
   * shader poses each part by its rig node's map), its glass's and lenses' triangles last; its hull; its maps.
   */
  private async loadA320() {
    const d = this.device;
    const m = (this.a320Mesh = parseA320(await this.getter(a320Bin).then(inflated)));
    const { verts, lo, hi } = m;
    const nv = verts.length / 10;
    // (the windshield 106, the lenses 107–109, the fan's blur disc 115: drawn by the glass pass)
    const glass = (t: number) => {
      const k = Math.round(verts[10 * m.idx[3 * t]! + 6]!);
      return (k >= 106 && k <= 109) || k === 115;
    };
    const idx = new Uint32Array(m.idx.length);
    let o = 0,
      solid = 0;
    for (const g of [false, true])
      for (let t = 0; t < m.idx.length / 3; t++)
        if (glass(t) === g) {
          idx.set(m.idx.subarray(3 * t, 3 * t + 3), 3 * o++);
          if (!g) solid = 3 * o;
        }
    const pos = new Float32Array(nv * 3);
    for (let i = 0; i < nv; i++) pos.set(verts.subarray(10 * i, 10 * i + 3), 3 * i);
    const c: V3 = [0, 1, 2].map((j) => (lo[j]! + hi[j]!) / 2) as V3;
    const r = Math.hypot(...sub(hi, lo)) / 2;
    const H = vesselHulls.a320;
    H.points = samplePoints(verts, 10, nv, 0.6);
    H.bvh = await buildBVH(pos, idx.slice(0, solid));
    H.radius = r + Math.hypot(...c);
    H.lo = lo;
    H.hi = hi;
    const vbuf = d.createBuffer({ size: verts.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    d.queue.writeBuffer(vbuf, 0, verts);
    const ibuf = d.createBuffer({ size: idx.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
    d.queue.writeBuffer(ibuf, 0, idx);
    this.meshes.a320 = {
      vbuf,
      ibuf,
      count: idx.length,
      solid,
      bound: { c, r, lo, hi },
      cull: new ShipCull(verts, idx, solid, posedByPart),
    };
    this.meshes.a320.family = "a320";
    this.askFamily("a320");
    // (its glass's pipeline compiled now, before its first frame — B5)
    this.glassOf(0, true);
    // (its levels of detail — the traffic's A320s, drawn rigged near the view: their parts apart, ship-lod.ts; never the flown one)
    this.lodsFor(this.meshes.a320, verts, idx);
    void this.loadA320Maps();
  }

  /** The Space Shuttle's orbiter (assets/shuttle/orbiter.bin: scripts/build-shuttle.py): as the A320, its windows opaque — no glass pass —;
   *  its hull for contacts from its still parts and its gear; its maps. */
  private shuttleMesh: A320Mesh | null = null;
  private shuttleMaps: { albedo: GPUTexture; normal: GPUTexture } | null = null;
  private async loadShuttle() {
    const d = this.device;
    const m = (this.shuttleMesh = parseA320(await this.getter(shuttleBin).then(inflated), "SHTL"));
    const { verts, idx, lo, hi } = m;
    const nv = verts.length / 10;
    const pos = new Float32Array(nv * 3);
    for (let i = 0; i < nv; i++) pos.set(verts.subarray(10 * i, 10 * i + 3), 3 * i);
    const c: V3 = [0, 1, 2].map((j) => (lo[j]! + hi[j]!) / 2) as V3;
    const r = Math.hypot(...sub(hi, lo)) / 2;
    const H = vesselHulls.shuttle;
    H.points = samplePoints(verts, 10, nv, 0.8);
    H.bvh = await buildBVH(pos, new Uint32Array(idx));
    H.radius = r + Math.hypot(...c);
    H.lo = lo;
    H.hi = hi;
    const vbuf = d.createBuffer({ size: verts.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    d.queue.writeBuffer(vbuf, 0, verts);
    const ibuf = d.createBuffer({ size: idx.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
    d.queue.writeBuffer(ibuf, 0, idx);
    const mesh: Mesh = { vbuf, ibuf, count: idx.length, bound: { c, r, lo, hi }, family: "shuttle" };
    mesh.cull = new ShipCull(verts, idx, idx.length, posedByPart);
    this.meshes.shuttle = mesh;
    this.askFamily("shuttle");
    this.lodsFor(mesh, verts, idx);
    void this.loadShuttleMaps();
  }
  /** A helicopter (HELIS): the A320's materials over its own maps, its glass, its lenses and its rotors' blur last; its hull for contacts
   *  without them; its maps. */
  private heliMesh: Partial<Record<HeliId, A320Mesh>> = {};
  private heliMaps: Partial<Record<HeliId, { albedo: GPUTexture; normal: GPUTexture }>> = {};
  /** its parts as drawn now: its lamps ride them */
  private heliNow: { mats: Float32Array; props: Props } | null = null;
  private async loadHeli(id: HeliId) {
    const d = this.device;
    const { bin, albedo: colours, normal: normals, family } = HELIS[id];
    const m = (this.heliMesh[id] = parseA320(await this.getter(bin).then(inflated)));
    const { verts, lo, hi } = m;
    const nv = verts.length / 10;
    const seen = (t: number) => {
      const k = Math.round(verts[10 * m.idx[3 * t]! + 6]!);
      return (k >= 106 && k <= 109) || k === 116 || k === 127;
    };
    const idx = new Uint32Array(m.idx.length);
    let o = 0,
      solid = 0;
    for (const g of [false, true])
      for (let t = 0; t < m.idx.length / 3; t++)
        if (seen(t) === g) {
          idx.set(m.idx.subarray(3 * t, 3 * t + 3), 3 * o++);
          if (!g) solid = 3 * o;
        }
    const pos = new Float32Array(nv * 3);
    for (let i = 0; i < nv; i++) pos.set(verts.subarray(10 * i, 10 * i + 3), 3 * i);
    const c: V3 = [0, 1, 2].map((j) => (lo[j]! + hi[j]!) / 2) as V3;
    const r = Math.hypot(...sub(hi, lo)) / 2;
    const H = vesselHulls[id];
    H.points = samplePoints(verts, 10, nv, 0.4);
    H.bvh = await buildBVH(pos, idx.slice(0, solid));
    H.radius = r + Math.hypot(...c);
    H.lo = lo;
    H.hi = hi;
    const vbuf = d.createBuffer({ size: verts.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    d.queue.writeBuffer(vbuf, 0, verts);
    const ibuf = d.createBuffer({ size: idx.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
    d.queue.writeBuffer(ibuf, 0, idx);
    const mesh: Mesh = { vbuf, ibuf, count: idx.length, solid, bound: { c, r, lo, hi }, family };
    mesh.cull = new ShipCull(verts, idx, solid, posedByPart);
    this.meshes[id] = mesh;
    this.askFamily(family);
    this.glassOf(0, true);
    this.lodsFor(mesh, verts, idx);
    try {
      const [albedo, normal] = await Promise.all([this.craftArray(colours, true), this.craftArray(normals, false)]);
      this.heliMaps[id] = { albedo, normal };
      this.bind();
      this.onLoaded?.();
    } catch (e) {
      console.error(`${id} maps:`, e);
    }
  }
  /** The flown helicopter's mesh and rig (null: none, not loaded). */
  get heli(): A320Mesh | null {
    return this.heliMesh[heliOf(this.vessel) ?? "h145"] ?? null;
  }
  private shuttleMapsAsked = false;
  private partsLoading: Partial<Record<"stack" | "payload", Promise<void>>> = {};
  /** The Shuttle's tank and booster (assets/shuttle/stack.bin), or Hubble and its berth (hubble.bin — scripts/build-shuttle.py: two parts of
   *  one file each): a mesh each, the booster brought back onto its own axis (the file has it 5.3 m up), their materials 22 on (ship.wgsl
   *  shuttleMat): their parts are not the orbiter's rig's. Its maps with them. */
  private loadParts(what: "stack" | "payload"): Promise<void> {
    return (this.partsLoading[what] ??= (async () => {
      const d = this.device;
      const stack = what === "stack";
      const m = parseA320(await this.getter(stack ? shuttleStackBin : hubbleBin).then(inflated), "SHTL");
      (stack ? STACK_MESHES : PAYLOAD_MESHES).forEach((id, part) => {
        const map = new Map<number, number>();
        const out: number[] = [];
        const idx: number[] = [];
        for (let t = 0; t < m.idx.length; t += 3) {
          if (Math.floor(m.verts[10 * m.idx[t]! + 7]!) !== part) continue;
          for (let k = 0; k < 3; k++) {
            const v = m.idx[t + k]!;
            let j = map.get(v);
            if (j === undefined) {
              map.set(v, (j = map.size));
              const a = m.verts.subarray(10 * v, 10 * v + 10);
              out.push(a[0]!, a[1]! - (stack && part ? 5.3 : 0), a[2]!, a[3]!, a[4]!, a[5]!, a[6]! + 22, a[7]! % 1, a[8]!, a[9]!);
            }
            idx.push(j);
          }
        }
        const verts = new Float32Array(out),
          tri = new Uint32Array(idx);
        const lo: V3 = [Infinity, Infinity, Infinity],
          hi: V3 = [-Infinity, -Infinity, -Infinity];
        for (let i = 0; i < verts.length; i += 10)
          for (let k = 0; k < 3; k++) {
            lo[k] = Math.min(lo[k]!, verts[i + k]!);
            hi[k] = Math.max(hi[k]!, verts[i + k]!);
          }
        const vbuf = d.createBuffer({ size: verts.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
        d.queue.writeBuffer(vbuf, 0, verts);
        const ibuf = d.createBuffer({ size: tri.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
        d.queue.writeBuffer(ibuf, 0, tri);
        const c: V3 = [0, 1, 2].map((j) => (lo[j]! + hi[j]!) / 2) as V3;
        const mesh: Mesh = {
          vbuf,
          ibuf,
          count: tri.length,
          bound: { c, r: Math.hypot(...sub(hi, lo)) / 2, lo, hi },
          family: "shuttle",
        };
        this.meshes[id] = mesh;
        this.lodsFor(mesh, verts, tri);
      });
      this.askFamily("shuttle");
      if (!this.shuttleMaps) void this.loadShuttleMaps();
    })());
  }
  private async loadShuttleMaps() {
    if (this.shuttleMapsAsked) return;
    this.shuttleMapsAsked = true;
    try {
      const [albedo, normal] = await Promise.all([
        this.craftArray([shuttleAlbedo0, shuttleAlbedo1, shuttleAlbedo2], true),
        this.craftArray([shuttleNormal0, shuttleNormal1, shuttleNormal2], false),
      ]);
      this.shuttleMaps = { albedo, normal };
      this.bind();
      this.onLoaded?.();
    } catch (e) {
      console.error("Shuttle maps:", e);
      this.shuttleMapsAsked = false;
    }
  }
  /** A craft's KTX2 maps of one size as an array, a layer each (lightCraftMaps: their finest level left out, as the A320's). */
  private async craftArray(urls: string[], srgb: boolean): Promise<GPUTexture> {
    const d = this.device;
    const target = ktxTarget(d);
    const ims = await Promise.all(urls.map((u) => ktxLevels(u, target)));
    const k = this.lightMaps && ims[0]!.levels.length > 1 ? 1 : 0;
    const [w, h, n] = [ims[0]!.width >> k, ims[0]!.height >> k, ims[0]!.levels.length - k];
    const usage = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST;
    const s = srgb ? "-srgb" : "";
    const format = (
      target === "bc7" ? `bc7-rgba-unorm${s}` : target === "astc" ? `astc-4x4-unorm${s}` : `rgba8unorm${s}`
    ) as GPUTextureFormat;
    const tex = d.createTexture({ size: [w, h, ims.length], format, mipLevelCount: n, usage });
    ims.forEach((im, layer) => writeLevels(d, tex, im.levels.slice(k), w, h, target, layer));
    return tex;
  }
  /** The orbiter's mesh and rig (null: not loaded). */
  get shuttle(): A320Mesh | null {
    return this.shuttleMesh;
  }

  /** The flown A320's lamps now (src/a320/rig.ts lamps — FlightGear's light models): each on the part it rides,
   *  its beam turned with it; the wingtip's those of the fences or of the sharklets fitted. */
  /** the lamps lit whose beams light the world (craft axes) */
  beams: CraftBeam[] = [];
  private rigLamps(m: A320Mesh, now: { mats: Float32Array; props: Props } | null, heli = false): PlacedLamp[] {
    const sharklets = Number(now?.props["sim/multiplay/generic/int[12]"] ?? 0) > 0.5;
    const COL: Record<string, V3> = { red: [3, 0.18, 0.09], green: [0.24, 3, 0.9], white: [2.4, 2.3, 2] };
    const out: PlacedLamp[] = [];
    m.lamps.forEach((L, k) => {
      if (L.wingtip && (L.wingtip === "sharklet") !== sharklets) return;
      const M = now && L.node !== undefined && L.node >= 0 ? now.mats.subarray((L.node + 1) * 12, (L.node + 2) * 12) : null;
      const ap = (q: V3, w: number): V3 =>
        M ? ([0, 1, 2].map((r) => M[r * 4]! * q[0] + M[r * 4 + 1]! * q[1] + M[r * 4 + 2]! * q[2] + w * M[r * 4 + 3]!) as V3) : q;
      const side = L.p[0] >= 0 ? 1 : -1;
      const beam: V3 | undefined =
        L.kind === "landing"
          ? norm([0, heli ? -0.55 : -0.1, 1])
          : L.kind === "taxi"
            ? norm([0, -0.22, 1])
            : L.kind === "turnoff"
              ? norm([side * 0.7, -0.12, 0.7])
              : undefined;
      const colour: V3 =
        L.kind === "strobe"
          ? [4, 4, 4.4]
          : L.kind === "beacon"
            ? [4, 0.25, 0.12]
            : L.kind === "landing"
              ? [7, 6.8, 6.2]
              : L.kind === "taxi" || L.kind === "turnoff"
                ? [5, 4.9, 4.5]
                : COL[L.colour]!;
      out.push({
        id: `${L.kind}${k}`,
        kind: L.kind,
        at: L.p,
        out: [0, 1, 0],
        colour,
        // (a landing light folds out of the wing or the belly: lit only out, its beam where it points then — turned with its arm it lit the sky)
        beam: beam && (L.kind === "landing" ? beam : norm(ap(beam, 0))),
        cone: beam ? Math.cos(((L.kind === "landing" ? 12 : L.kind === "taxi" ? 18 : 25) * Math.PI) / 180) : undefined,
        p: ap(L.p, 1),
        n: [0, 1, 0],
      });
    });
    return out;
  }

  /** A flight deck (assets/a320/a320-cockpit.bin, assets/shuttle/shuttle-cockpit.bin: scripts/build-a320-cockpit.py,
   *  build-shuttle-cockpit.py): its vertices as built, its glass last; its maps — the A320's four layers added to its own (4–7), the
   *  Shuttle's two in an array of theirs. */
  private async loadDeck(id: DeckCraft) {
    if (this.deckLoading.has(id)) return;
    this.deckLoading.add(id);
    const d = this.device;
    const m = parseDeck(await this.getter(DECKS[id].bin).then(inflated));
    const { verts, lo, hi } = m;
    const glass = (t: number) => {
      const k = Math.round(verts[10 * m.idx[3 * t]! + 6]!);
      return k >= 127 && k <= 129;
    };
    const idx = new Uint32Array(m.idx.length);
    let o = 0,
      solid = 0;
    // (each object's runs of triangles as drawn — the pointer's highlight draws them again: deckHover)
    const runs = new Map<number, [number, number][]>();
    for (const g of [false, true])
      for (let t = 0; t < m.idx.length / 3; t++)
        if (glass(t) === g) {
          const ob = m.triObj[t]!;
          const list = runs.get(ob) ?? [];
          const last = list[list.length - 1];
          if (last && last[0] + last[1] === 3 * o) last[1] += 3;
          else list.push([3 * o, 3]);
          runs.set(ob, list);
          idx.set(m.idx.subarray(3 * t, 3 * t + 3), 3 * o++);
          if (!g) solid = 3 * o;
        }
    // (the highlight of the control under the pointer: compiled now, before the first hover — B5)
    this.glassOf(3);
    const c: V3 = [0, 1, 2].map((j) => (lo[j]! + hi[j]!) / 2) as V3;
    const r = Math.hypot(...sub(hi, lo)) / 2;
    const vbuf = d.createBuffer({ size: verts.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    d.queue.writeBuffer(vbuf, 0, verts);
    const ibuf = d.createBuffer({ size: idx.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
    d.queue.writeBuffer(ibuf, 0, idx);
    const family = DECKS[id].family;
    const mesh: Mesh = {
      vbuf,
      ibuf,
      count: idx.length,
      solid,
      bound: { c, r, lo, hi },
      cull: new ShipCull(verts, idx, solid, posedByPart),
      family,
    };
    this.decks[id] = { deck: m, mesh, runs };
    this.askFamily(family);
    if (id === "a320") void this.loadDeckLayers();
    else if (id === "h145" || id === "ec130") void this.loadHeliDeckMaps(id);
    else {
      void this.loadShuttleDeckMaps();
      this.hudCompile?.().then(
        (p) => (this.hudPipe = p),
        (e) => console.warn("the Shuttle's head-up display's shader refused:", e),
      );
    }
    this.onLoaded?.();
  }

  /** A helicopter's cockpit's sheet (scripts/build-h145-cockpit.py, build-ec130-cockpit.py), in the same place. */
  private heliDeckMaps: Partial<Record<HeliId, GPUTexture>> = {};
  private async loadHeliDeckMaps(id: HeliId) {
    if (this.heliDeckMaps[id]) return;
    try {
      this.heliDeckMaps[id] = await this.craftArray([HELIS[id].deck], true);
      this.bind();
      this.onLoaded?.();
    } catch (e) {
      console.error(`${id} cockpit maps:`, e);
    }
  }

  /** The Shuttle's flight deck's two sheets (scripts/shuttle/panels.py): in the A320's colour array's place for its own pipeline. */
  private shuttleDeckMaps: GPUTexture | null = null;
  private async loadShuttleDeckMaps() {
    if (this.shuttleDeckMaps) return;
    try {
      this.shuttleDeckMaps = await this.craftArray([shuttleDeck0, shuttleDeck1], true);
      this.bind();
      this.onLoaded?.();
    } catch (e) {
      console.error("Shuttle deck maps:", e);
    }
  }

  /** The A320's colour array made again with `layers` layers (its own copied over; the old one destroyed once the GPU is done with it):
   *  the traffic's white livery (layer 3), the deck's four (4–7). */
  private growA320Albedo(layers: number): GPUTexture {
    const d = this.device;
    const target = ktxTarget(d);
    const old = this.a320Maps!.albedo;
    if (old.depthOrArrayLayers >= layers) return old;
    const tex = d.createTexture({
      size: [old.width, old.height, layers],
      format: old.format,
      mipLevelCount: old.mipLevelCount,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC,
    });
    const enc = d.createCommandEncoder();
    for (let l = 0; l < old.mipLevelCount; l++) {
      const w = Math.max(1, old.width >> l),
        h = Math.max(1, old.height >> l);
      const bw = target === "rgba" ? w : Math.ceil(w / 4) * 4,
        bh = target === "rgba" ? h : Math.ceil(h / 4) * 4;
      enc.copyTextureToTexture({ texture: old, mipLevel: l }, { texture: tex, mipLevel: l }, [bw, bh, old.depthOrArrayLayers]);
    }
    d.queue.submit([enc.finish()]);
    this.a320Maps = { ...this.a320Maps!, albedo: tex };
    // (a livery written meanwhile went to the old array: painted again on the new one — paintA320 sees it)
    this.device.queue.onSubmittedWorkDone().then(() => old.destroy());
    return tex;
  }

  /** The deck's maps: the A320's colour array made again with eight layers — its three, the traffic's white livery's (3: written
   *  when a traffic airliner first asks it), the deck's four. */
  private async loadDeckLayers() {
    if (this.deckLayers || !this.a320Maps) return;
    this.deckLayers = true;
    const d = this.device;
    const target = ktxTarget(d);
    try {
      const imgs = await Promise.all([a320Deck0, a320Deck1, a320Deck2, a320Deck3].map((u) => ktxLevels(u, target)));
      const tex = this.growA320Albedo(8);
      imgs.forEach((im, k) => this.putA320(tex, im, 4 + k));
      this.bind();
      this.onLoaded?.();
    } catch (e) {
      console.error("A320 deck maps:", e);
      this.deckLayers = false;
    }
  }

  /**
   * The traffic's white livery (layer 3 of the A320's colour array — under the airlines' colours, traffic/livery.ts, ship.wgsl
   * trafficPaint): asked by the first traffic airliner drawn as the game's A320 — its 4 096² map, ~21 MiB in BC7/ASTC, not made for a
   * flown A320 alone. Until it is in, the traffic's A320s their colours over the livery flown (its record's flag, A320_LIVERY_REC).
   */
  private trafficWhite: "" | "loading" | "ok" = "";
  private async loadTrafficWhite() {
    if (this.trafficWhite || !this.a320Maps) return;
    this.trafficWhite = "loading";
    const d = this.device;
    const target = ktxTarget(d);
    try {
      const W = await ktxLevels(liveryWhite, target);
      if (!this.a320Maps) throw new Error("A320 maps gone");
      const tex = this.growA320Albedo(4);
      this.putA320(tex, W, 3);
      this.trafficWhite = "ok";
      this.bind();
      this.onLoaded?.();
    } catch (e) {
      console.error("A320 traffic livery:", e);
      this.trafficWhite = "";
    }
  }

  /** A craft's flight deck as built (its rig, its controls, its objects) — null: not loaded. */
  deckOf(id: DeckCraft): DeckMesh | null {
    return this.decks[id]?.deck ?? null;
  }
  get a320DeckMesh(): DeckMesh | null {
    return this.deckOf("a320");
  }

  /** The A320's mesh as built (its rig, its lamps) — null: not loaded. */
  get a320(): A320Mesh | null {
    return this.a320Mesh;
  }

  /** The A320's maps: the static layers, then the livery asked; drawn white until then. */
  private async loadA320Maps() {
    if (this.a320MapsLoading) return;
    this.a320MapsLoading = true;
    const d = this.device;
    const target = ktxTarget(d);
    const fmt = (srgb: boolean): GPUTextureFormat =>
      target === "bc7"
        ? srgb
          ? "bc7-rgba-unorm-srgb"
          : "bc7-rgba-unorm"
        : target === "astc"
          ? srgb
            ? "astc-4x4-unorm-srgb"
            : "astc-4x4-unorm"
          : srgb
            ? "rgba8unorm-srgb"
            : "rgba8unorm";
    try {
      const [a1, a2, n0, n1, n2] = await Promise.all(
        [a320Albedo1, a320Albedo2, a320Normal0, a320Normal1, a320Normal2].map((u) => ktxLevels(u, target)),
      );
      const make = (srgb: boolean, w: number, h: number, mips: number) =>
        d.createTexture({
          size: [w, h, 3],
          format: fmt(srgb),
          mipLevelCount: mips,
          usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC,
        });
      // (lightCraftMaps: their finest level left out — every later write the same, putA320)
      this.a320Skip = this.lightMaps && a1!.levels.length > 1 && n0!.levels.length > 1 ? 1 : 0;
      const k = this.a320Skip;
      const albedo = make(true, a1!.width >> k, a1!.height >> k, a1!.levels.length - k);
      const normal = make(false, n0!.width >> k, n0!.height >> k, n0!.levels.length - k);
      this.putA320(albedo, a1!, 1);
      this.putA320(albedo, a2!, 2);
      [n0, n1, n2].forEach((im, layer) => this.putA320(normal, im!, layer));
      this.a320Maps = { albedo, normal };
      this.a320Livery = "";
      await this.paintA320();
      this.bind();
      this.onLoaded?.();
      // (the deck seen first — from the seat, at once —: its layers waited for these)
      if (this.decks.a320) void this.loadDeckLayers();
    } catch (e) {
      console.error("A320 maps:", e);
    }
  }

  /** The A320's livery (A320_LIVERIES — the house's "kerr" by default): painted when its maps are there. */
  setA320Livery(id: string) {
    this.a320LiveryWant = A320_LIVERIES[id] ? id : "kerr";
    if (this.a320Maps) void this.paintA320();
  }
  private painting = false;
  private async paintA320() {
    const want = this.a320LiveryWant;
    if (!this.a320Maps || this.painting || this.a320Livery === want) return;
    this.painting = true;
    try {
      const target = ktxTarget(this.device);
      const [fu, en] = A320_LIVERIES[want]!;
      const [F, E] = await Promise.all([ktxLevels(fu, target), ktxLevels(en, target)]);
      const tex = this.a320Maps.albedo;
      this.putA320(tex, F, 0);
      this.putA320(tex, E, 2, [0, 0]);
      // (the array made again meanwhile — the deck's layers added —: painted again)
      this.a320Livery = tex === this.a320Maps.albedo ? want : "";
      this.onLoaded?.();
    } catch (e) {
      console.error("A320 livery:", e);
    } finally {
      this.painting = false;
    }
    // (asked for another while this one was painted)
    if (this.a320LiveryWant !== this.a320Livery) void this.paintA320();
  }

  /** The F-35's maps: KTX2 transcoded for this GPU (BC7 / ASTC), two layers a map; drawn grey until then. */
  private async loadJetMaps() {
    if (this.jetMapsLoading) return;
    this.jetMapsLoading = true;
    const d = this.device;
    const target = ktxTarget(d);
    const make = async (urls: string[], srgb: boolean) => {
      const imgs = await Promise.all(urls.map((u) => ktxLevels(u, target)));
      // (lightened: their finest level left out — lightCraftMaps)
      const skip = this.lightMaps && imgs[0]!.levels.length > 1 ? 1 : 0;
      const width = imgs[0]!.width >> skip;
      const height = imgs[0]!.height >> skip;
      const format: GPUTextureFormat =
        target === "bc7"
          ? srgb
            ? "bc7-rgba-unorm-srgb"
            : "bc7-rgba-unorm"
          : target === "astc"
            ? srgb
              ? "astc-4x4-unorm-srgb"
              : "astc-4x4-unorm"
            : srgb
              ? "rgba8unorm-srgb"
              : "rgba8unorm";
      const tex = d.createTexture({
        size: [width, height, urls.length],
        format,
        mipLevelCount: imgs[0]!.levels.length - skip,
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
      });
      imgs.forEach((im, layer) => writeLevels(d, tex, im.levels.slice(skip), im.width >> skip, im.height >> skip, target, layer));
      return tex;
    };
    try {
      const [albedo, normal, mr] = await Promise.all([
        make([f35Albedo0, f35Albedo1], true),
        make([f35Normal0, f35Normal1], false),
        make([f35Mr0, f35Mr1], false),
      ]);
      this.jetMaps = { albedo, normal, mr };
      this.bind();
      this.onLoaded?.();
    } catch (e) {
      console.error("F-35 maps:", e);
    }
  }

  /** The vessel's box in its own frame (x left, y up, z nose) [m]: its mesh's, the Ranger's gear out with it — the
   *  walking astronaut keeps out of it; null: its mesh not loaded. */
  hullBound(id: VesselId): { lo: V3; hi: V3 } | null {
    const m = this.meshes[id];
    if (!m) return null;
    const lo: V3 = [...m.bound.lo],
      hi: V3 = [...m.bound.hi];
    if (id === "ranger") {
      const g = this.gearMesh().bound;
      for (let k = 0; k < 3; k++) (lo[k] = Math.min(lo[k]!, g.lo[k]!)), (hi[k] = Math.max(hi[k]!, g.hi[k]!));
    }
    return { lo, hi };
  }

  /** The Ranger's landing gear's mesh (gear-mesh.ts), made once. */
  private gearMesh(): Mesh {
    if (this.gearMeshBuf) return this.gearMeshBuf;
    const g = gearMesh();
    const d = this.device;
    const vbuf = d.createBuffer({ size: g.verts.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    d.queue.writeBuffer(vbuf, 0, g.verts);
    const ibuf = d.createBuffer({ size: g.idx.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
    d.queue.writeBuffer(ibuf, 0, g.idx);
    const c: V3 = [0, 1, 2].map((j) => (g.lo[j]! + g.hi[j]!) / 2) as V3;
    return (this.gearMeshBuf = {
      vbuf,
      ibuf,
      count: g.idx.length,
      bound: { c, r: Math.hypot(...sub(g.hi, g.lo)) / 2, lo: g.lo, hi: g.hi },
    });
  }

  /** A pixel's ray in the ship's frame (the last frame's camera; ndc: −1…1, y up): from the eye, unit. */
  cabinRay(ndcX: number, ndcY: number): { o: V3; d: V3 } | null {
    const C = this.lastCam;
    if (!C) return null;
    const c: V3 = [ndcX * C.tanX, ndcY * C.tanY, 1];
    const d: V3 = [0, 1, 2].map((k) => c[0] * C.R[0]![k]! + c[1] * C.R[1]![k]! + c[2] * C.R[2]![k]!) as V3;
    const l = Math.hypot(...d);
    // (in the cabin's own frame: another craft's cabin is offset — X6b–c)
    const k = this.cabinOffset;
    return { o: [this.camShip[0] - k[0], this.camShip[1] - k[1], this.camShip[2] - k[2]], d: [d[0] / l, d[1] / l, d[2] / l] };
  }
  /** the cabin's place in the flown craft's frame (another craft's than the Ranger's: its offset) [m] */
  private cabinOffset: V3 = [0, 0, 0];

  /** A point of the ship's frame in the last frame's view: its ndc (y up), or null behind the eye. */
  cabinProject(p: V3): [number, number] | null {
    const C = this.lastCam;
    if (!C) return null;
    const q: V3 = [p[0] - this.camShip[0], p[1] - this.camShip[1], p[2] - this.camShip[2]];
    const c = C.R.map((r) => r[0]! * q[0] + r[1]! * q[1] + r[2]! * q[2]) as V3;
    return c[2] > 1e-3 ? [c[0] / (c[2] * C.tanX), c[1] / (c[2] * C.tanY)] : null;
  }

  /** The Ranger's cockpit (assets/ranger/cockpit.bin, gzip: scripts/build-cockpit.ts), when first needed. */
  private loadCockpit() {
    if (this.cockpitLoading) return;
    this.cockpitLoading = true;
    const d = this.device;
    this.getter(cockpitUrl)
      .then(async (r) => {
        // (served compressed: inflated here)
        const buf = await inflated(r);
        if (new TextDecoder().decode(new Uint8Array(buf, 0, 4)) !== "CKPT") throw new Error("bad cockpit.bin");
        const [ver, nv, ni] = new Uint32Array(buf, 4, 3) as unknown as [number, number, number];
        const bb = new Float32Array(buf, 16, 6);
        const lo: V3 = [bb[0]!, bb[1]!, bb[2]!],
          hi: V3 = [bb[3]!, bb[4]!, bb[5]!];
        let off = 40;
        const pivots: V3[] = [];
        if (ver >= 2) {
          const n = new Uint32Array(buf, 40, 1)[0]!;
          for (let i = 0; i < n; i++) {
            const p = new Float32Array(buf, 44 + 16 * i, 3);
            pivots.push([p[0]!, p[1]!, p[2]!]);
          }
          off = 44 + 16 * n;
        }
        const verts = new Float32Array(buf.slice(off, off + nv * STRIDE));
        const idx0 = new Uint32Array(buf.slice(off + nv * STRIDE, off + nv * STRIDE + ni * 4));
        this.screenLights = screenLights(verts, idx0);
        // (the glass's triangles last: its pass draws them alone)
        const isGlass = (t: number) => Math.round(verts[10 * idx0[3 * t]! + 6]!) === 71;
        const idx = new Uint32Array(ni);
        let o = 0;
        for (const glassPass of [false, true])
          for (let t = 0; t < ni / 3; t++) if (isGlass(t) === glassPass) idx.set(idx0.subarray(3 * t, 3 * t + 3), o++ * 3);
        let firstGlass = 0;
        while (firstGlass < ni / 3 && !isGlassTri(idx, verts, firstGlass)) firstGlass++;
        const vbuf = d.createBuffer({ size: verts.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
        d.queue.writeBuffer(vbuf, 0, verts);
        const ibuf = d.createBuffer({ size: idx.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
        d.queue.writeBuffer(ibuf, 0, idx);
        const c: V3 = [0, 1, 2].map((j) => (lo[j]! + hi[j]!) / 2) as V3;
        const bound = { c, r: Math.hypot(...sub(hi, lo)) / 2, lo, hi };
        // (its controls: generated — cockpit/controls.ts —, drawn after it, their moving parts posed)
        const cm = controlMesh();
        const cv = d.createBuffer({ size: cm.verts.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
        d.queue.writeBuffer(cv, 0, cm.verts);
        const ci = d.createBuffer({ size: cm.idx.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
        d.queue.writeBuffer(ci, 0, cm.idx);
        this.ctlBuf ??= d.createBuffer({ size: MAX_CONTROLS * POSE_VEC4 * 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
        d.queue.writeBuffer(this.ctlBuf, 0, poseData({}));
        this.cockpit = {
          mesh: { vbuf, ibuf, count: ni, bound },
          pivots,
          solid: firstGlass * 3,
          controls: { vbuf: cv, ibuf: ci, count: cm.idx.length, bound },
        };
        // (its walls for the camera moving about it: the triangles in a hierarchy)
        const pos = new Float32Array(nv * 3);
        for (let i = 0; i < nv; i++) pos.set(verts.subarray(10 * i, 10 * i + 3), 3 * i);
        // (built off the page's thread: the camera's walls a moment later)
        void buildBVH(pos, idx).then((b) => (cockpitHull.bvh = b));
        cockpitHull.verts = verts;
        cockpitHull.lo = lo;
        cockpitHull.hi = hi;
        this.onLoaded?.();
      })
      .catch((e) => console.error("cockpit:", e));
  }

  /** The Lander's maps: colour (sRGB), normals, the lights' emission (sRGB); mip-mapped here. */
  private async loadMaps() {
    const d = this.device;
    const tex = async (url: string, format: GPUTextureFormat) => {
      const img = await createImageBitmap(await this.getter(url).then((r) => r.blob()));
      const levels = Math.floor(Math.log2(Math.max(img.width, img.height))) + 1;
      const t = d.createTexture({
        size: [img.width, img.height],
        format,
        mipLevelCount: levels,
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
      });
      for (let l = 0; l < levels; l++) {
        const w = Math.max(1, img.width >> l),
          h = Math.max(1, img.height >> l);
        const b = l === 0 ? img : await createImageBitmap(img, { resizeWidth: w, resizeHeight: h, resizeQuality: "high" });
        d.queue.copyExternalImageToTexture({ source: b }, { texture: t, mipLevel: l }, [w, h]);
      }
      return t;
    };
    const [albedo, normal, lights] = await Promise.all([
      tex(landerAlbedoUrl, "rgba8unorm-srgb"),
      tex(landerNormalUrl, "rgba8unorm"),
      tex(landerLightsUrl, "rgba8unorm-srgb"),
    ]);
    this.maps = { albedo, normal, lights };
    // (the shading's bind groups hold the maps: made again)
    this.bind();
  }

  private bindGen = 0;
  /** (PLAN-J3 J3-2) the tracer's aerial table (renderer.ts aerialTex), read by the hull and the trails (ship.wgsl shipAir); set once */
  private aerial: { a: GPUTexture; b: GPUTexture; samp: GPUSampler } | null = null;
  setAerial(a: GPUTexture, b: GPUTexture, samp: GPUSampler) {
    this.aerial = { a, b, samp };
    // (bound with the rest once the craft is loaded — load(); again now if it is)
    if (this.ready) this.bind();
  }
  /** (G4-3D, 7th lot) the relief's and buildings' map from the Sun (TerrainRaster.sunDepth), read for the GIS objects (ship.wgsl
   *  sceneSun, binding 45); a 1 × 1 clear map until it is set */
  private sunMap: GPUTexture | null = null;
  get sunMapSet() {
    return this.sunMap;
  }
  setSunMap(t: GPUTexture) {
    if (this.sunMap === t) return;
    this.sunMap = t;
    if (this.ready) this.bind();
  }
  /** the scene's shadow from the Sun on the GIS objects (a measuring lever: off, lit as before the 7th lot) */
  gisSceneShadow = true;
  private sunData = new Float32Array(44);
  /** This frame's map from the Sun read as the tracer reads it (renderer.ts encodeSunShadow): the Earth's axes on the craft's camera
   *  frame C (each axis's C coordinates), the TABLE_SUN rows (6) and its cascades' (2); null: no map this frame (none read) */
  setSceneSun(s: { axes: readonly (readonly number[])[]; table: Float32Array; cascades: Float32Array } | null) {
    const u = this.sunData;
    u.fill(0);
    if (s && this.gisSceneShadow) {
      s.axes.forEach((a, j) => u.set([a[0]!, a[1]!, a[2]!, 0], 4 * j));
      u.set(s.table.subarray(0, 24), 12);
      u.set(s.cascades.subarray(0, 8), 36);
    }
    this.device.queue.writeBuffer(this.uniform, SUN_AT, u);
  }
  private aerialEntries(): GPUBindGroupEntry[] {
    const d = this.device;
    const A = (this.aerial ??= (() => {
      const t = () => d.createTexture({ size: [1, 1, 1], dimension: "3d", format: "rgba16float", usage: GPUTextureUsage.TEXTURE_BINDING });
      return { a: t(), b: t(), samp: d.createSampler() };
    })());
    return [
      { binding: 41, resource: A.a.createView() },
      { binding: 42, resource: A.b.createView() },
      { binding: 43, resource: A.samp },
    ];
  }

  private bind() {
    const d = this.device;
    const raw = (l: number) => this.envRaw.createView({ baseMipLevel: l, mipLevelCount: 1 });
    const spec = (l: number) => this.envSpec.createView({ baseMipLevel: l, mipLevelCount: 1 });
    const envSamp = d.createSampler({ magFilter: "linear", minFilter: "linear", mipmapFilter: "linear", addressModeU: "repeat" });
    this.envBinds = {
      copy: [raw(0), spec(0)].map((view) =>
        d.createBindGroup({
          layout: this.pipes.copy.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: this.envBuf } },
            { binding: 1, resource: view },
          ],
        }),
      ),
      down: Array.from({ length: RAW_MIPS - 1 }, (_, i) =>
        d.createBindGroup({
          layout: this.pipes.down.getBindGroupLayout(0),
          entries: [
            { binding: 1, resource: raw(i + 1) },
            { binding: 2, resource: raw(i) },
          ],
        }),
      ),
      ggx: Array.from({ length: SPEC_MIPS - 1 }, (_, i) =>
        d.createBindGroup({
          layout: this.pipes.ggx.getBindGroupLayout(0),
          entries: [
            { binding: 1, resource: spec(i + 1) },
            { binding: 2, resource: this.envRaw.createView() },
            { binding: 4, resource: envSamp },
            { binding: 5, resource: { buffer: this.ggxBufs[i + 1]! } },
          ],
        }),
      ),
      sh: d.createBindGroup({
        layout: this.pipes.sh.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: this.envBuf } },
          { binding: 3, resource: { buffer: this.shBuf } },
        ],
      }),
    };
    const samp = d.createSampler({
      magFilter: "linear",
      minFilter: "linear",
      mipmapFilter: "linear",
      addressModeU: "repeat",
      addressModeV: "clamp-to-edge",
      maxAnisotropy: 8,
    });
    const cmp = d.createSampler({ compare: "less-equal", magFilter: "linear", minFilter: "linear" });
    const dummy = (format: GPUTextureFormat) => d.createTexture({ size: [1, 1], format, usage: GPUTextureUsage.TEXTURE_BINDING });
    const maps = this.maps ?? { albedo: dummy("rgba8unorm-srgb"), normal: dummy("rgba8unorm"), lights: dummy("rgba8unorm-srgb") };
    // (the F-35's: grey, flat, mid-rough until they load)
    const dummyArray = (px: number[], format: GPUTextureFormat, layers = 2) => {
      const t = d.createTexture({ size: [1, 1, layers], format, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
      d.queue.writeTexture(
        { texture: t },
        new Uint8Array(Array.from({ length: layers }, () => px).flat()),
        { bytesPerRow: 4, rowsPerImage: 1 },
        [1, 1, layers],
      );
      return t;
    };
    // (the A320's: white paint, flat, until they load)
    const am = this.a320Maps ?? {
      albedo: dummyArray([232, 233, 235, 255], "rgba8unorm-srgb", 3),
      normal: dummyArray([128, 128, 255, 255], "rgba8unorm", 3),
    };
    const jm = this.jetMaps ?? {
      albedo: dummyArray([110, 112, 116, 255], "rgba8unorm-srgb"),
      normal: dummyArray([128, 128, 255, 255], "rgba8unorm"),
      mr: dummyArray([255, 110, 40, 255], "rgba8unorm"),
    };
    this.shipEntries = [
      { binding: 0, resource: { buffer: this.uniform } },
      { binding: 1, resource: { buffer: this.shBuf } },
      { binding: 2, resource: this.envSpec.createView() },
      { binding: 3, resource: samp },
      { binding: 7, resource: this.shadowTex.createView() },
      { binding: 8, resource: cmp },
      { binding: 9, resource: { buffer: this.jetBuf } },
      { binding: 12, resource: { buffer: this.instBuf } },
      { binding: 13, resource: maps.albedo.createView() },
      { binding: 14, resource: maps.normal.createView() },
      { binding: 15, resource: maps.lights.createView() },
      { binding: 16, resource: this.mapSamp },
      { binding: 22, resource: jm.albedo.createView({ dimension: "2d-array" }) },
      { binding: 23, resource: jm.normal.createView({ dimension: "2d-array" }) },
      { binding: 24, resource: jm.mr.createView({ dimension: "2d-array" }) },
      { binding: 25, resource: this.screenBinding().createView() },
      // (the airliners' paint: a light grey until it loads)
      {
        binding: 26,
        resource: (this.trafficMaps ?? dummyArray([200, 202, 206, 255], "rgba8unorm-srgb")).createView({ dimension: "2d-array" }),
      },
      { binding: 27, resource: am.albedo.createView({ dimension: "2d-array" }) },
      { binding: 28, resource: am.normal.createView({ dimension: "2d-array" }) },
      // (the GIS objects' pictures: white until the first — none on a device of 16 textures a stage, gisPicturesOn)
      ...(this.gisPicturesOn
        ? [
            {
              binding: 44,
              resource: (this.gisMaps ?? dummyArray([255, 255, 255, 255], "rgba8unorm-srgb")).createView({
                dimension: "2d-array",
              }),
            },
            {
              binding: 45,
              resource: (
                this.sunMap ?? d.createTexture({ size: [1, 1], format: "depth32float", usage: GPUTextureUsage.TEXTURE_BINDING })
              ).createView(),
            },
            // (D4: the compressed pictures — white until the first)
            {
              binding: 46,
              resource: (this.gisKtxMaps ?? dummyArray([255, 255, 255, 255], "rgba8unorm-srgb")).createView({ dimension: "2d-array" }),
            },
          ]
        : []),
      ...this.aerialEntries(),
    ];
    this.bindGen++;

    // (the hull's passes read the instances: the F-35's parts posed — the flames' own groups, with the air they read — J3-2 shipAir —
    // and each target's occlusion depth, made per target: res.plumeBind)
    const pb = (p: GPURenderPipeline) =>
      d.createBindGroup({
        layout: p.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: this.uniform } },
          { binding: 12, resource: { buffer: this.instBuf } },
        ],
      });
    this.plumeBinds = {
      hullDepth: pb(this.pipes.hullDepth),
      glow: pb(this.pipes.glow),
      dist: pb(this.pipes.dist),
    };
    this.shadowBind = d.createBindGroup({
      layout: this.pipes.shadow.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: this.uniform } },
        { binding: 1, resource: { buffer: this.shBuf } },
        { binding: 12, resource: { buffer: this.instBuf } },
      ],
    });
  }

  /** The hulls' bindings with a family's own maps in the A320's places (27, 28 — ship.wgsl shuttleMat; the Shuttle's deck's sheets, 27:
   *  deckMat); the A320's own until they load. */
  private familyEntries(f: Family | undefined): GPUBindGroupEntry[] {
    const sheet = (t: GPUTexture | null | undefined) => (t ? { albedo: t, normal: null } : null);
    const own = {
      shuttle: this.shuttleMaps,
      heli: this.heliMaps.h145,
      ec130: this.heliMaps.ec130,
      "shuttle-deck": sheet(this.shuttleDeckMaps),
      "heli-deck": sheet(this.heliDeckMaps.h145),
      "ec130-deck": sheet(this.heliDeckMaps.ec130),
    }[f as string];
    if (!own) return this.shipEntries!;
    return this.shipEntries!.map((e) => {
      const tex = e.binding === 27 ? own.albedo : e.binding === 28 ? own.normal : null;
      return tex ? { binding: e.binding, resource: tex.createView({ dimension: "2d-array" }) } : e;
    });
  }

  /** Parts of the raster left out, to measure what each costs (the e2e's A/B): "shadow", "pre" (the depth
   *  pre-pass), "hull" (the craft's solid triangles), "glass" (the F-35's canopy and visor; "glass-sr" without the
   *  traced image's reflection, "glass-flat" a flat tint), "plume" (the flames, trails, lamps), "motion"
   *  (its motion pass), "gis-cut" (the GIS objects' cut pipelines: their cut-out and faded materials' depth, shadow and motion
   *  drawn whole — the e2e gis-alpha's witness), "gis-anim" (the GIS objects' animations: drawn at rest), "gis-anim-motion" (their
   *  moving parts' own motion left out of the motion pass — the e2e gis-anim's witnesses). */
  debugSkip = new Set<string>();
  /** (a measuring lever) the casters on the ground other than the war's units — the traffic's airliners, the ships (ship-casters.ts) —
   *  in the shadow map's second half; false: none of them (their shadows' cost, tests/e2e/traffic-runways) */
  trafficCast = true;
  /** (a measuring lever) the GIS viewer's 3D objects (keys `gis:…`, PLAN-GIS-VIEWER-AAA G4-3D) casters too, as the traffic is: in the
   *  shadow map's second half — shadowed by their own parts (a tower's lattice on its floors) and their shadows on the ground under
   *  them (trace.wgsl shipShadow) — when the one the view looks at; false: none (their shadows' cost, tests/e2e/gis-eiffel) */
  gisCast = true;
  /** (a measuring mask, 0 in play but its 2 with a walker out — ship.wgsl fs, S.air.x): 1 no shadow map read, 2 no screen reflection, 4 no probe specular, 8 no shading
   *  at all (a flat grey: the geometry's cost alone) — the
   *  hull's shading's parts priced by A/B (tests/e2e/perf-ab.e2e.test.ts SET=ship); a uniform, no recompile */
  debugFs = 0;
  /** the last box the craft's pass drew in: [x, y, w, h, image w, image h] (a measure — its MSAA's area) */
  lastBox: number[] = [];
  /** (a measure) the instances drawn last: their mesh, its solid triangles, their distance [m], their bounding radius on the image as
   *  a share of its half-height (× H/2: pixels), in the shadow map (1 the first half, 2 the second) — tests/e2e/traffic-cost */
  lastDraws: { id: string; tris: number; d: number; r: number; cast: number }[] = [];
  /** a launcher's flames are the launch's effects' this frame (launch/fx-renderer.ts): not drawn here */
  launchFlames = false;
  /** the largest craft seen from outside in the last frame: its bounding sphere's radius over the image's half height (0: none) — the light
   *  meter's (space-eye.ts craftHold) */
  outsideR = 0;
  /** The traffic's levels of detail (ship-lod.ts): each instance drawn at the coarsest whose error stays within this many pixels where
   *  it stands (0.5: under half a pixel — the same image); 0: the meshes whole (a measuring lever, as before 25 Nov 2026). */
  lodPx = 0.5;
  /** the image drawn into's height [px] (encodeShip): the levels of detail's pixels */
  private imageH = 1000;
  /** (a measuring lever, 0 in play) the shadow map's, the shading's (its depth pre-pass, hulls, glass) and the motion's passes drawn that many
   *  times more: their cost amplified above the frame's noise (tests/e2e/traffic-cost — a pass's cost = Δ / repeats) */
  debugRepeat = { shadow: 0, shade: 0, motion: 0 };
  /** (a measuring lever, null in play) the other craft drawn: those it keeps — tests/e2e/traffic-cost prices them by kind and distance */
  debugOthers: ((o: ShipInstance) => boolean) | null = null;
  /** the craft's pass's samples this page (SHIP_MSAA: 4, or 1 set before the load as a measure) */
  readonly msaa = SHIP_MSAA;
  /** the glass's variants compiled apart ("mode:a320"): null while compiling; a refused one forgotten (asked again) */
  /** the Shuttle's head-up displays' (ship.wgsl fsHud), compiled with its deck; its bind group */
  private hudCompile: (() => Promise<GPURenderPipeline>) | null = null;
  private hudPipe: GPURenderPipeline | null = null;
  private hudBind: { g: GPUBindGroup; gen: number } | null = null;
  private glassPipes = new Map<string, GPURenderPipeline | null>();
  private glassCompile?: (mode: number, a320: boolean) => Promise<GPURenderPipeline>;
  /** a glass variant (ship.wgsl GLASS_MODE, GLASS_A320): null until its asynchronous compile is in — asked ahead where its use
   *  becomes possible (the A320's loaded, the deck's controls mapped), never compiled synchronously in a frame (B5) */
  glassOf(mode: number, a320 = mode === 3): GPURenderPipeline | null {
    const k = `${mode}:${a320 ? 1 : 0}`;
    if (this.glassPipes.has(k)) return this.glassPipes.get(k) ?? null;
    if (!this.glassCompile) return null;
    this.glassPipes.set(k, null);
    this.glassCompile(mode, a320).then(
      (p) => this.glassPipes.set(k, p),
      () => this.glassPipes.delete(k),
    );
    return null;
  }

  private seaCast: SeaCast | null = null;
  /**
   * What the craft less than `most` [m] away shade of the sea at rest, in an image of the view's size (ship.wgsl seaShadowVs): the near sea lays it on its
   * waves (Sam, 30 Dec 2026: « ils ne font pas d'ombre sur la mer »). After their own passes, on the same places; null: none casts any, or its pipeline is
   * still being made.
   */
  encodeSeaShadow(enc: GPUCommandEncoder, W: number, H: number, most: number): GPUTexture | null {
    const cast = this.draws.filter((dr) => dr.sea !== undefined && dr.sea < most);
    if (!cast.length || !this.module || !this.shipVertex) return null;
    const d = this.device;
    if (!this.seaCast) {
      const mine: SeaCast = { pipe: null, tex: null, bind: null, of: null };
      this.seaCast = mine;
      d.createRenderPipelineAsync({
        label: "ship: shadow on the sea",
        layout: "auto",
        vertex: { ...this.shipVertex, entryPoint: "seaShadowVs" },
        fragment: { module: this.module, entryPoint: "seaShadowFs", targets: [{ format: "r8unorm" }] },
        primitive: { topology: "triangle-list", cullMode: "none" },
      }).then(
        (p) => (mine.pipe = p),
        (e) => console.error("ship: shadow on the sea:", e),
      );
    }
    const C = this.seaCast;
    if (!C.pipe) return null;
    if (C.tex?.width !== W || C.tex.height !== H) {
      C.tex?.destroy();
      C.tex = d.createTexture({
        label: "ship: shadow on the sea",
        size: [W, H],
        format: "r8unorm",
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      });
    }
    if (!C.bind || C.of !== this.instBuf) {
      C.of = this.instBuf;
      C.bind = d.createBindGroup({
        layout: C.pipe.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: this.uniform } },
          { binding: 1, resource: { buffer: this.shBuf } },
          { binding: 12, resource: { buffer: this.instBuf } },
        ],
      });
    }
    const rp = enc.beginRenderPass(
      this.pass("ship: shadow on the sea", {
        colorAttachments: [{ view: C.tex.createView(), loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 0] }],
      }),
    );
    rp.setPipeline(C.pipe);
    rp.setBindGroup(0, C.bind);
    for (const dr of cast) {
      rp.setVertexBuffer(0, dr.mesh.vbuf);
      rp.setIndexBuffer(dr.mesh.ibuf, "uint32");
      rp.drawIndexed(dr.mesh.solid ?? dr.mesh.count, 1, 0, 0, dr.inst);
    }
    rp.end();
    return C.tex;
  }

  /** Probe → box mips, GGX pre-filtered mips, spherical harmonics (after the tracer's env pass). */
  encodeEnv(enc: GPUCommandEncoder) {
    if (!this.envBinds) return;
    const groups = (l: number) => [Math.ceil(Math.max(1, ENV_W >> l) / 8), Math.ceil(Math.max(1, ENV_H >> l) / 8)] as const;
    let pass = enc.beginComputePass(this.pass("ship probe: mips"));
    pass.setPipeline(this.pipes.copy);
    for (const g of this.envBinds.copy) {
      pass.setBindGroup(0, g);
      pass.dispatchWorkgroups(ENV_W / 8, ENV_H / 8);
    }
    pass.setPipeline(this.pipes.down);
    this.envBinds.down.forEach((g, i) => {
      pass.setBindGroup(0, g);
      pass.dispatchWorkgroups(...groups(i + 1));
    });
    pass.end();
    pass = enc.beginComputePass(this.pass("ship probe: GGX"));
    pass.setPipeline(this.pipes.ggx);
    this.envBinds.ggx.forEach((g, i) => {
      pass.setBindGroup(0, g);
      pass.dispatchWorkgroups(...groups(i + 1));
    });
    pass.end();
    pass = enc.beginComputePass(this.pass("ship probe: SH"));
    pass.setPipeline(this.pipes.sh);
    pass.setBindGroup(0, this.envBinds.sh);
    pass.dispatchWorkgroups(1);
    pass.end();
  }

  /**
   * The thrusters firing now → the jets' buffer: both main engines at the throttle; each attitude
   * thruster by how much its push helps the translation asked and its torque the rotation asked,
   * pulsed (as real RCS valves are) when that is little.
   */
  private writeJets(th: Thrust | null | undefined) {
    const out = this.jetData;
    let n = 0;
    const haze: ShipRenderer["haze"] = [];
    if (th) {
      const air = Math.min(Math.max(th.air, 0), 1);
      const V = VESSELS[this.vessel];
      const defs: JetDef[] = V.jets;
      for (let i = 0; i < defs.length && n < MAX_JETS; i++) {
        let J = defs[i]!;
        if (J.launch && this.launchFlames) continue;
        // (which fire, how hard: jets.ts — the sound's the same)
        const level = jetLevel(V, J, i, th);
        if (level <= 0) continue;
        // (an air-breathing engine's — the F-35's: kind 2 — its afterburner's share in u.w: the flame is the
        // afterburner's, a few metres; dry, the exhaust is clear)
        const jet = J.main && (this.vessel === "f35" || this.vessel === "a320");
        // (the F-35B's nozzle swivelled: the plume from its exit, along it)
        const ex = jet && this.vessel === "f35" ? this.jetExit : null;
        if (ex) J = { ...J, p: ex.p, d: ex.d };
        const ab = jet ? Math.min(Math.max(((th.boost ?? 1) - 1) / 0.5, 0), 1) : 0;
        // (the A320's: each CFM56's, its hot core within the bypass's cooler flow — a wider, gentler column)
        if (jet)
          haze.push(
            this.vessel === "a320"
              ? { p: J.p, d: J.d, r: J.half[0] * 1.6, k: air * Math.min(0.2 + 0.85 * level, 1.05) }
              : { p: J.p, d: J.d, r: J.half[0], k: air * Math.min(0.35 + 0.65 * level + 0.8 * ab, 1.4) },
          );
        const len = jet
          ? 2.5 + 8 * ab
          : J.main && J.len
            ? J.len * (0.3 + 0.7 * Math.min(level, 1)) * (1 + 0.6 * (1 - air))
            : J.main
              ? (4 + 20 * level) * (1 - 0.45 * air) * V.flame
              : J.len
                ? J.len * (0.4 + 0.6 * level)
                : 1.2 + 1.6 * level;
        out.set(
          [...J.p, level, ...J.d, jet ? 2 : J.solid ? 3 : J.main ? 0 : 1, J.half[0], J.half[1], len, (i * 0.618) % 1, ...J.u, ab],
          n * JET_FLOATS,
        );
        // (the camera inside its proxy — the shader's frustum, a margin for the near plane)
        const spread = J.main ? 0.16 * (1 - air) + 0.03 * air : 0.45;
        const o = sub(this.camShip, J.p);
        const sAx = dot(o, J.d);
        const rad = (h: number) => (h + Math.max(sAx, 0) * spread) * 1.45 + 0.05 + 0.3;
        this.jetInside[n] =
          sAx > -0.45 &&
          sAx < 0.85 * len + 0.3 &&
          Math.abs(dot(o, J.u)) < rad(J.half[0]) &&
          Math.abs(dot(o, cross(J.d, J.u))) < rad(J.half[1]);
        n++;
      }
    }
    this.jetCount = n;
    this.haze = haze;
    if (n) this.device.queue.writeBuffer(this.jetBuf, 0, out, 0, n * JET_FLOATS);
  }

  /**
   * The others' main jets (docs/PLAN-RESEAU.md R1), after the flown craft's in the same buffer: each brought
   * from its craft's frame into the flown craft's (the jets' pass draws them there) — an F-35's from its
   * nozzle's exit as its pose has it, its afterburner's flame with its boost.
   */
  /**
   * The missiles' motors (src/game/missile-models.ts): each a rocket's plume out of its nozzle — the jets' record (ship.wgsl
   * plumeFs, kind 3: a solid motor), full while it burns, its length the shape's at sea level, half again in the thin air
   * high up — after the others' jets.
   */
  private appendMotors(
    list: { R: M3; t: V3; shape: (typeof MISSILE_SHAPES)[MissileMeshId]; level: number; air: number }[],
    R0: M3,
    t0: V3,
  ) {
    const out = this.jetData;
    let n = this.jetCount;
    const first = n;
    const back = (w: V3): V3 => [0, 1, 2].map((j) => R0[0]![j]! * w[0] + R0[1]![j]! * w[1] + R0[2]![j]! * w[2]) as V3;
    for (const r of list) {
      if (n >= MAX_JETS) break;
      const toCam = (q: V3): V3 => [dot(r.R[0]!, q), dot(r.R[1]!, q), dot(r.R[2]!, q)];
      const pc = toCam([0, 0, r.shape.nozzleZ]);
      const p = back([pc[0] + r.t[0] - t0[0], pc[1] + r.t[1] - t0[1], pc[2] + r.t[2] - t0[2]]);
      const d = back(toCam([0, 0, -1]));
      const u = back(toCam([1, 0, 0]));
      const air = Math.min(Math.max(r.air, 0), 1);
      const len = r.shape.plume * r.level * (1 + 0.5 * (1 - air));
      // (kind 3: a solid motor — ship.wgsl plumeFs —; u.w its light on the craft near, orange — the launch's flash on the jet)
      out.set([...p, r.level, ...d, 3, r.shape.nozzleR, r.shape.nozzleR, len, (n * 0.37) % 1, ...u, 0.6 * r.level], n * JET_FLOATS);
      this.jetInside[n] = false;
      n++;
    }
    if (n > first) this.device.queue.writeBuffer(this.jetBuf, first * JET_FLOATS * 4, out, first * JET_FLOATS, (n - first) * JET_FLOATS);
    this.jetCount = n;
  }

  private appendJets(
    lit: { id: VesselId; R: M3; t: V3; thrust: NonNullable<ShipInstance["thrust"]>; exit: { p: V3; d: V3 } | null }[],
    R0: M3,
    t0: V3,
    time: number,
  ) {
    const out = this.jetData;
    let n = this.jetCount;
    const first = n;
    // (a camera-frame point and vector → the flown craft's frame: R0ᵀ (x − t0))
    const back = (w: V3): V3 => [0, 1, 2].map((j) => R0[0]![j]! * w[0] + R0[1]![j]! * w[1] + R0[2]![j]! * w[2]) as V3;
    for (const r of lit) {
      const V = VESSELS[r.id];
      const air = Math.min(Math.max(r.thrust.air, 0), 1);
      V.jets.forEach((J0, i) => {
        if (!J0.main || n >= MAX_JETS) return;
        const level = jetLevel(V, J0, i, {
          throttle: r.thrust.throttle,
          boost: r.thrust.boost,
          force: [0, 0, 0],
          torque: [0, 0, 0],
          time,
          air,
          levels: r.thrust.levels,
        });
        if (level <= 0) return;
        const jet = r.id === "f35" || r.id === "a320";
        const J = jet && r.exit ? { ...J0, p: r.exit.p, d: r.exit.d } : J0;
        const ab = jet ? Math.min(Math.max((r.thrust.boost - 1) / 0.5, 0), 1) : 0;
        const len = jet
          ? 2.5 + 8 * ab
          : J.len
            ? J.len * (0.3 + 0.7 * Math.min(level, 1)) * (1 + 0.6 * (1 - air))
            : (4 + 20 * level) * (1 - 0.45 * air) * V.flame;
        const toCam = (q: V3): V3 => [dot(r.R[0]!, q), dot(r.R[1]!, q), dot(r.R[2]!, q)];
        const pc = toCam(J.p);
        const p = back([pc[0] + r.t[0] - t0[0], pc[1] + r.t[1] - t0[1], pc[2] + r.t[2] - t0[2]]);
        const d = back(toCam(J.d));
        const u = back(toCam(J.u));
        out.set(
          [...p, level, ...d, jet ? 2 : J.solid ? 3 : 0, J.half[0], J.half[1], len, (i * 0.618 + n * 0.37) % 1, ...u, ab],
          n * JET_FLOATS,
        );
        const spread = 0.16 * (1 - air) + 0.03 * air;
        const o = sub(this.camShip, p);
        const sAx = dot(o, d);
        const rad = (h: number) => (h + Math.max(sAx, 0) * spread) * 1.45 + 0.35;
        this.jetInside[n] =
          sAx > -0.45 && sAx < 0.85 * len + 0.3 && Math.abs(dot(o, u)) < rad(J.half[0]) && Math.abs(dot(o, cross(d, u))) < rad(J.half[1]);
        n++;
      });
    }
    if (n > first) this.device.queue.writeBuffer(this.jetBuf, first * JET_FLOATS * 4, out, first * JET_FLOATS, (n - first) * JET_FLOATS);
    this.jetCount = n;
  }

  private writeUniform(v: ShipView, mesh: Mesh) {
    this.bound = mesh.bound;
    let { S: R, t } = v.place ?? shipToCamera(v.mount, v.look[0], v.look[1]);
    if (v.lean) {
      const o = leaned([0, 0, 0], v.lean);
      const ax = [leaned([1, 0, 0], v.lean, true), leaned([0, 1, 0], v.lean, true), leaned([0, 0, 1], v.lean, true)];
      const on = (row: V3, q: V3) => row[0] * q[0] + row[1] * q[1] + row[2] * q[2];
      t = R.map((row, i) => t[i]! + on(row, o)) as V3;
      R = R.map((row) => ax.map((q) => on(row, q))) as M3;
    }
    // (the camera in the ship's frame: −Rᵀ t)
    this.camShip = [0, 1, 2].map((k) => -(R[0]![k]! * t[0] + R[1]![k]! * t[1] + R[2]![k]! * t[2])) as V3;
    this.writeJets(this.flown ? v.thrust : null);
    // column-major mat4: columns = images of the ship's x, y, z axes, then the translation
    const m = new Float32Array(56);
    const model = (R: M3, t: V3, out: Float32Array, o: number) => {
      for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) out[o + c * 4 + r] = R[r]![c]!;
      out.set([...t, 1], o + 12);
    };
    model(R, t, m, 0);
    const tanH = Math.tan((v.fov * Math.PI) / 360);
    this.lastCam = { R, tanX: tanH * v.aspect, tanY: tanH };
    // (the landing gear: out, its oleos' compression — ship.wgsl S.gear)
    const gc = v.gear?.comp ?? [];
    this.device.queue.writeBuffer(
      this.uniform,
      448,
      new Float32Array([v.gear?.ext ?? 0, gc[0] ?? 0, gc[1] ?? 0, gc[2] ?? 0, ...GEAR_HINGES.flatMap((h) => [...h.at, h.door])]),
    );
    if (v.controls && this.ctlBuf) this.device.queue.writeBuffer(this.ctlBuf, 0, v.controls);
    // (the flown craft's lamps, those lit — ship.wgsl S.lampN, S.lamp: the Ranger's, the F-35's)
    {
      const a320 =
        this.vessel === "a320" && this.a320Mesh
          ? this.rigLamps(this.a320Mesh, this.a320Now)
          : heliOf(this.vessel) && this.heli
            ? this.rigLamps(this.heli, this.heliNow, true)
            : null;
      const defs = a320 ?? (this.vessel === "ranger" ? RANGER_LAMPS : this.vessel === "f35" ? F35_LAMPS : null);
      const H = defs ? vesselHulls[this.vessel].bvh : null;
      if (defs && H && !a320 && !this.lampsPlaced[this.vessel]) this.lampsPlaced[this.vessel] = placeLamps(H, defs);
      const placed = a320 ?? this.lampsPlaced[this.vessel] ?? null;
      const on = this.flown && !!defs && !!v.lamps && !!placed;
      // (each hidden by the hull from where the eye is — a ray against its triangles, not its depth drawn
      // again: that cost 1.3 ms a frame —, stopped 60 cm short: the lips round a lamp, a wingtip's own skin seen from above, do not hide it)
      const levels = on ? lampLevels(defs!, v.lamps!, v.lamps!.t) : [];
      // (the F-35's landing light rides its nose gear: lit only with the gear down)
      if (on && this.vessel === "f35") defs!.forEach((L, i) => L.kind === "landing" && (v.jet?.gear ?? 1) < 0.97 && (levels[i] = 0));
      // (the A320's: its landing lights shine extended, its taxi and turn-off lights with its nose gear down)
      // (a helicopter's: its landing light shines turned out; its « taxi » light is its searchlight, turned where it is asked)
      if (on && a320 && heliOf(this.vessel))
        defs!.forEach((L, i) => {
          if (L.kind === "taxi") {
            levels[i] = v.search ? 1 : 0;
            if (v.search) Object.assign(L, { beam: v.search, cone: SEARCH_CONE, colour: [9, 8.7, 7.8] });
          }
        });
      else if (on && a320) {
        const P = this.a320Now?.props ?? {};
        const gear = Number(P["gear/gear[0]/position-norm"] ?? 1);
        const ext = Number(P["controls/lighting/landing-light-pos-l"] ?? 0);
        // (and the deck's switches: the taxi, turn-off and wing lights off — main.ts deck/…, 1 when never set)
        const sw = (k: string) => Number(P[`deck/${k}`] ?? 1) > 0.5;
        defs!.forEach((L, i) => {
          if ((L.kind === "taxi" || L.kind === "turnoff") && gear < 0.97) levels[i] = 0;
          if (L.kind === "landing" && ext < 0.9) levels[i] = 0;
          if ((L.kind === "taxi" || L.kind === "turnoff" || L.kind === "wing") && !sw(L.kind)) levels[i] = 0;
        });
      }
      // (what they throw on the world: craft-beams.ts, before this one is drawn — of the frame before)
      this.beams = on
        ? placed!
            .flatMap((L, i): CraftBeam[] => {
              const reach = L.kind === "taxi" && heliOf(this.vessel) ? REACH.search : REACH[L.kind as "landing"];
              return levels[i]! > 0 && L.beam && reach ? [{ p: L.p, d: L.beam, cone: L.cone ?? 0.97, reach }] : [];
            })
            .sort((a, b) => b.reach - a.reach)
        : [];
      if (on && H)
        placed!.forEach((L, i) => {
          if (!levels[i]) return;
          const e = this.camShip;
          const d = Math.hypot(L.p[0] - e[0], L.p[1] - e[1], L.p[2] - e[2]);
          const k = Math.max(d - 0.6, 0) / d;
          if (H.segment(e, [e[0] + (L.p[0] - e[0]) * k, e[1] + (L.p[1] - e[1]) * k, e[2] + (L.p[2] - e[2]) * k])) levels[i] = 0;
        });
      const u = lampUniform(on ? placed! : [], levels, v.glares ?? []);
      this.lampCount = u[0]! + u[1]!;
      this.device.queue.writeBuffer(this.uniform, LAMPS_AT, u);
    }
    // (the cabin's light: the lamps, the screens — ship.wgsl S.cab, S.scr)
    if (v.inside)
      this.device.queue.writeBuffer(
        this.uniform,
        512,
        cabinUniform(v.cabin ?? { level: 1, red: 0 }, this.screenLights, v.cabin?.colours ?? null),
      );
    const c = R.map((r) => dot(r, this.bound.c) + 0) as V3;
    // near and far planes about the ship where it is (the outside views: up to tens of km — not a fixed
    // 80 m, beyond which it vanished), its plumes (a few hundred metres) within them
    const dist = Math.hypot(c[0] + t[0], c[1] + t[1], c[2] + t[2]);
    const reach = this.bound.r * 1.2 + 400;
    // (the others in view — an aggressor kilometres off —: the far plane out to them)
    const farOthers = Math.max(0, ...(v.others ?? []).map((o) => Math.hypot(...o.t) + 60));
    // (and the near plane in to the nearest of them — the eye riding a missile kilometres from the flown craft: its near plane
    // had been hundreds of metres out, the missile cut away)
    const nearOthers = Math.min(Infinity, ...(v.others ?? []).map((o) => Math.hypot(...o.t) - (this.meshes[o.id]?.bound.r ?? 50) - 1));
    const near = Math.max(
      0.05,
      Math.min(dist - reach, 0.5 * dist, Number.isFinite(nearOthers) ? Math.max(nearOthers * 0.5, 0.05) : Infinity),
    );
    m.set([tanH * v.aspect, tanH, near, Math.max(80, dist + reach, farOthers)], 16);
    m.set([v.albedo, v.metal, v.rough, SPEC_MIPS], 20);
    // the instances: the flown craft, then the others in view whose mesh is there — their transforms,
    // their kind, whether they are in the shadow map and hidden by what the traced image holds nearer
    const kind = {
      ranger: 0,
      lander: 1,
      endurance: 2,
      f35: 3,
      a320: 21,
      shuttle: 36,
      h145: 37,
      ec130: 37,
      a320t: 4,
      crj900: 5,
      b738: 32,
      b772: 33,
      b77w: 34,
      b744: 35,

      cargo: 6,
      tanker: 7,
      ferry: 8,
      trawler: 9,
      sailboat: 10,
      yacht: 10,
      motorboat: 10,
      ford: 11,
      kiev: 12,
      implacable: 13,
      cdg: 25,
      frigate: 14,
      mrtt: 15,
      drogue: 16,
      "aar-pod": 16,
      probe: 17,
      "lamp-red": 18,
      "lamp-amber": 19,
      "lamp-green": 20,
      "gs-tug": 22,
      "gs-stairs": 22,
      "gs-gpu": 22,
      "gs-fuel": 22,
      "gs-catering": 22,
      "gs-catering-box": 22,
      "gs-chock-nose": 22,
      "gs-chock-left": 22,
      "gs-chock-right": 22,
      "gs-deice": 22,
      "gs-belt": 22,
      "msl-aim120": 23,
      "msl-aim9x": 23,
      "msl-sam": 23,
      "msl-jsm": 23,
      "msl-gbu32": 23,
      // (the ejection's: a flat paint, as the missiles')
      "ej-seat": 23,
      "ej-seat0": 23,
      "ej-chute": 23,
      "ej-ground": 23,
      "ej-water": 23,
      "heli-hoist": 23,
      "heli-cable": 23,
      "heli-hook": 23,
      "heli-crate": 23,
      "heli-bucket": 23,
      "heli-rescuer": 23,
      "heli-survivor": 23,
      "heli-float": 23,
      "heli-victim": 23,
      "heli-castaway": 23,
      "heli-raft": 23,
      "heli-pad": 23,
      "bo-fall": 23,
      "bo-chute": 23,
      "bo-ground": 23,
      "bo-water": 23,
      "bo-pole": 23,
      "bo-hatch": 23,
      "shuttle-chute": 23,
      "shuttle-tank": 36,
      "shuttle-srb": 36,
      hubble: 36,
      "hubble-berth": 36,
      "gu-tel": 24,
      "gu-tank": 24,
      "gu-truck": 24,
      "gu-bunker": 24,
      "gu-has": 24,
      "gu-tower": 24,
      "gu-fuel": 24,
      "gu-crater": 24,
      "gu-aaa": 24,
    } as const;
    let jetSlot = 0;
    // (G4-3D, animations: the GIS objects' moving parts' records taken this frame)
    let gisNodes = 0;
    this.gisNodesNow = [];
    // (the missiles' records written — up to the last one's instance —, their motors burning)
    let mslRecs = 0;
    const motors: { R: M3; t: V3; shape: (typeof MISSILE_SHAPES)[MissileMeshId]; level: number; air: number }[] = [];
    // (inside the Ranger: its cabin instead of its hull — the Lander's and the Endurance's the same cabin placed at their
    // cockpit's: PLAN-VAISSEAUX X6b–c)
    const hasCabin = this.vessel === "ranger" || !!VESSELS[this.vessel as VesselId]?.cabin;
    if (v.inside && this.flown && hasCabin) this.loadCockpit();
    const inCabin = !!(v.inside && this.flown && hasCabin && this.cockpit);
    this.inCabin = inCabin;
    this.cabinOffset = inCabin ? (VESSELS[this.vessel as VesselId]?.cabin?.offset ?? [0, 0, 0]) : [0, 0, 0];
    const sea = v.sea ?? null;
    const list: {
      id: ShipMeshId;
      R: M3;
      t: V3;
      shadow: boolean;
      far: boolean;
      jet?: F35Pose;
      a320?: ShipInstance["a320"];
      shuttle?: ShipInstance["shuttle"];
      heli?: ShipInstance["heli"];
      thrust?: ShipInstance["thrust"];
      big?: boolean;
      pad?: ShipInstance["pad"];
      mirror: boolean;
      /** over the sea about, whatever mirrors it */
      sea?: boolean;
      fins?: number[];
      motor?: ShipInstance["motor"];
      ground?: ShipInstance["ground"];
      cast?: boolean;
      traffic?: ShipInstance["traffic"];
      nodes?: Float32Array;
    }[] = this.flown
      ? // (hidden where the scene holds something nearer — far — whenever the eye is outside it: a spectator's, an outside view's. 25 Nov
        // 2026: the flown craft was tested only placed by a spectator; the « around » view 24 m before it on Mont Faron drew it over
        // a tree's crown 5–6 m from the eye — every one of its pixels)
        [
          {
            id: this.vessel,
            R,
            t,
            shadow: true,
            far: !!v.place || !v.inside,
            mirror: imagedInSea(sea, undefined, Math.hypot(...t)),
            sea: !!sea?.flown,
          },
        ]
      : [];
    // (a launch pad's parts, the Shuttle's stack: once their own pipeline is there — the common one does not know their materials)
    for (const o of v.others ?? [])
      if (
        list.length < MAX_INST &&
        this.meshes[o.id] &&
        (!isPad(o.id) || this.families.get("pad")?.pipe) &&
        (!isStack(o.id) || this.families.get("shuttle")?.pipe) &&
        (!this.debugOthers || this.debugOthers(o))
      )
        list.push({
          id: o.id,
          R: o.S,
          t: o.t,
          shadow: o.shadow,
          far: o.far ?? true,
          jet: o.jet,
          a320: o.a320,
          shuttle: o.shuttle,
          heli: o.heli,
          thrust: o.thrust,
          big: o.big,
          pad: o.pad,
          mirror: imagedInSea(sea, o.mirror, Math.hypot(...o.t)),
          // (its shadow: on the bed too, for an eye under the water)
          sea: !!sea && (o.mirror ?? sea.flown),
          fins: o.fins,
          motor: o.motor,
          ground: o.ground,
          cast: o.cast,
          traffic: o.traffic,
          nodes: o.nodes,
        });
    // (a Shuttle's drag chute: a mesh of its own behind it, as open as it is — its x and y scaled)
    for (const it of [...list]) {
      const C = it.id === "shuttle" ? (it === list[0] && this.flown ? v.shuttle : it.shuttle)?.chute : null;
      if (!C || list.length >= MAX_INST || !this.has("shuttle-chute")) continue;
      const at: V3 = [CHUTE_AT[0], CHUTE_AT[1], CHUTE_AT[2] - C.away];
      list.push({
        id: "shuttle-chute",
        R: it.R.map((r) => [r[0] * C.open, r[1] * C.open, r[2] * C.out]) as M3,
        t: it.t.map((x, r) => x + dot(it.R[r]! as V3, at)) as V3,
        shadow: it.shadow,
        far: true,
        mirror: false,
      });
    }
    // (the nearest carrier within 20 km: the map's second half)
    let big = -1;
    list.forEach((it, i) => {
      if (it.big && Math.hypot(...it.t) < 20_000 && (big < 0 || Math.hypot(...it.t) < Math.hypot(...list[big]!.t))) big = i;
    });
    // (no carrier: the casters on the ground looked at — the war's ground units, the traffic's airliners on the ground or low over it,
    // the ships — the second half instead: the one nearest the view's centre within 4 km and those about it, a few decimetres a texel
    // (ship-casters.ts — Sam, 6 Nov 2026: « ajoute les ombres »; 24 Nov 2026: the traffic's too))
    let pad: ShipInstance["pad"] | null = null;
    if (big < 0)
      for (const it of list)
        if (it.pad && Math.hypot(...it.pad.c) < 4000 && (!pad || Math.hypot(...it.pad.c) < Math.hypot(...pad.c))) pad = it.pad;
    const group =
      big < 0 && !pad
        ? shadowGroup(
            list.map((it) => ({
              t: it.t,
              r: this.meshes[it.id]?.bound.r ?? 50,
              kind: GROUND_UNITS[it.id as GroundUnitId]
                ? ("unit" as const)
                : (it.cast && this.trafficCast) || (this.gisCast && it.id.startsWith("gis:"))
                  ? ("craft" as const)
                  : null,
            })),
          )
        : new Set<number>();
    const groupBalls: { c: V3; r: number }[] = [];
    // (the others' engines firing: their jets after the flown craft's — appendJets)
    const lit: { id: VesselId; R: M3; t: V3; thrust: NonNullable<ShipInstance["thrust"]>; exit: { p: V3; d: V3 } | null }[] = [];
    this.draws = [];
    this.lastDraws = [];
    this.outsideR = 0;
    this.bound2 = null;
    // (PLAN-J1 J1-5: each instance's key — its pose the frame before matched by it, its motion on the image from that)
    const ranks = new Map<string, number>();
    this.instKeys = list.map((it, i) => {
      if (i === 0 && this.flown) return `flown:${it.id}:${inCabin ? "cabin" : "hull"}:${v.place ? "placed" : "mounted"}`;
      const n = ranks.get(it.id) ?? 0;
      ranks.set(it.id, n + 1);
      return `${it.id}#${n}`;
    });
    const key0 = this.instKeys[0] ?? "";
    if (key0 !== this.craftKey) (this.craftKey = key0), (this.craftGen = (this.craftGen + 1) % 0xffe);
    const corners: V3[] = [];
    // (the shadow map's sphere: about the flown craft and those near it)
    let sc: V3 | null = null,
      sr = 0;
    // (the image's pixels a metre at a metre's distance: an instance's level of detail by its error there — lodPx)
    const pxM = (0.5 * this.imageH) / tanH;
    list.forEach((it, i) => {
      const whole = i === 0 && inCabin ? this.cockpit!.mesh : this.meshes[it.id]!;
      // (not the flown craft — its own mask, its cockpit —: the others by their distance, their nearest point's)
      let me = whole;
      if (whole.lods && this.lodPx > 0 && !(i === 0 && this.flown)) {
        const k = pickLod(
          whole.lods.map((l) => l.error),
          pxM / Math.max(Math.hypot(...it.t) - whole.bound.r * Math.hypot(...it.R[0]!), 1),
          this.lodPx,
        );
        if (k >= 0) me = whole.lods[k]!.mesh;
      }
      // (the cabin in another craft: moved by its offset on the craft's axes)
      const o = i === 0 && inCabin ? this.cabinOffset : null;
      const tt: V3 = o ? ([0, 1, 2].map((r) => it.t[r]! + it.R[r]![0]! * o[0] + it.R[r]![1]! * o[1] + it.R[r]![2]! * o[2]) as V3) : it.t;
      model(it.R, tt, this.instData, i * INST_FLOATS);
      // (an F-35: its parts' maps after the instances — the flown one's pose, the others' at rest)
      let parts = 0;
      if (it.id === "f35" && this.jetMesh && jetSlot < JET_SLOTS) {
        parts = MAX_INST + jetSlot++ * MAX_PARTS;
        let pose = i === 0 && this.flown ? (v.jet ?? restPose()) : (it.jet ?? restPose());
        if (i === 0 && v.inside) pose = { ...pose, pilot: false };
        const mats = partMatrices(this.jetMesh, pose);
        this.writeParts(mats, parts);
        if (i === 0) this.jetExit = nozzleExit(this.jetMesh, mats);
        else if (it.thrust) lit.push({ id: "f35", R: it.R, t: it.t, thrust: it.thrust, exit: nozzleExit(this.jetMesh, mats) });
      } else if (it.id === "a320" && this.a320Mesh && jetSlot < JET_SLOTS && partCount(this.a320Mesh) <= A320_LIVERY_REC) {
        // (an A320: its rig's maps — the flown one's, another's as it sent them, else at rest)
        parts = MAX_INST + jetSlot++ * MAX_PARTS;
        const R = i === 0 && this.flown ? v.a320 : it.a320;
        const mats = rigMatrices(this.a320Mesh, R?.props ?? A320_REST.props, R?.spins ?? {});
        this.writeParts(mats, parts);
        // (its wings' bend: the tip's rise in its first part's record — ship.wgsl a320Flex, src/a320/flex.ts)
        this.instData[parts * INST_FLOATS + 16] = Number(R?.props?.["sim/wing-flex"] ?? 0) || 0;
        // (a traffic airliner's livery — its slot's last record; zeros: its own livery, the flown one's, another player's)
        const liv = i === 0 && this.flown ? null : (it.traffic?.livery ?? null);
        const rec = liveryRecord(liv, 1);
        // (its white livery under the colours: layer 3, asked by the first — model[2].w 1 once it is in)
        if (liv) {
          if (this.trafficWhite === "") void this.loadTrafficWhite();
          rec[11] = this.trafficWhite === "ok" ? 1 : 0;
        }
        this.instData.set(rec, (parts + A320_LIVERY_REC) * INST_FLOATS);
        if (i === 0 && this.flown) this.a320Now = { mats, props: R?.props ?? A320_REST.props };
        if (i > 0 && it.thrust) lit.push({ id: "a320", R: it.R, t: it.t, thrust: it.thrust, exit: null });
      } else if (it.id === "shuttle" && this.shuttleMesh && jetSlot < JET_SLOTS) {
        // (the Space Shuttle: its rig's maps — the flown one's, another's as it sent them, else in orbit: its gear up)
        parts = MAX_INST + jetSlot++ * MAX_PARTS;
        const R = (i === 0 && this.flown ? v.shuttle : it.shuttle) ?? SHUTTLE_REST;
        this.writeParts(rigMatrices(this.shuttleMesh, R.props, R.spins), parts);
        if (i > 0 && it.thrust) lit.push({ id: "shuttle", R: it.R, t: it.t, thrust: it.thrust, exit: null });
      } else if (heliOf(it.id) && this.heliMesh[heliOf(it.id)!] && jetSlot < JET_SLOTS) {
        const kind = heliOf(it.id)!;
        parts = MAX_INST + jetSlot++ * MAX_PARTS;
        const P = (i === 0 && this.flown ? v.heli : it.heli) ?? HELIS[kind].rest;
        // (its pilot, the panel before them: seen from outside; from the seat, the cockpit's own file draws the panel)
        const props = { ...P.props, [`${kind}/crew`]: i === 0 && this.flown && v.inside ? 0 : 1 };
        const mats = rigMatrices(this.heliMesh[kind]!, props, P.spins);
        this.writeParts(mats, parts);
        // (its blades', its fan's way during an image, for their blur — ship.wgsl rotorBlur —, in its first part's record, with whose they are)
        this.instData.set([0, ...P.smear, kind === "ec130" ? 1 : 0], parts * INST_FLOATS + 16);
        if (i === 0 && this.flown) this.heliNow = { mats, props };
      } else if (i > 0 && it.thrust && !isTraffic(it.id) && VESSELS[it.id as VesselId])
        // (a craft's own jets: a mesh of the game's own — another's drone, `drone:<airframe>` — has none: DS11, 11 Dec 2026)
        lit.push({ id: it.id as VesselId, R: it.R, t: it.t, thrust: it.thrust, exit: null });
      // (a missile: its fins' record — their deflections, the hinge's station and roll —, its motor's plume)
      const shape = MISSILE_SHAPES[it.id as MissileMeshId];
      if (shape) {
        parts = MSL_AT + i;
        const f = it.fins ?? [0, 0, 0, 0];
        this.instData.set([f[0] ?? 0, f[1] ?? 0, f[2] ?? 0, f[3] ?? 0, shape.hingeZ, shape.roll0, 0, 0], parts * INST_FLOATS);
        mslRecs = Math.max(mslRecs, i + 1);
        if (it.motor && it.motor.level > 0) motors.push({ R: it.R, t: it.t, shape, ...it.motor });
      }
      // (a plain traffic airliner: its gear and its livery — ship.wgsl trafficGearPos, trafficPaint)
      if (it.traffic && it.id !== "a320") {
        parts = MSL_AT + i;
        this.instData.set(liveryRecord(it.traffic.livery, it.traffic.gear), parts * INST_FLOATS);
        const posed = trafficMatrices(it.id, it.traffic.gear, it.traffic.pose);
        if (posed) {
          const base = TRAFFIC_POSE_AT + i * TRAFFIC_PARTS;
          this.writeParts(posed, base, TRAFFIC_PARTS);
          this.instData[parts * INST_FLOATS + 16] = base;
          this.device.queue.writeBuffer(
            this.instBuf,
            base * INST_FLOATS * 4,
            this.instData,
            base * INST_FLOATS,
            (posed.length / 12) * INST_FLOATS,
          );
        }
        mslRecs = Math.max(mslRecs, i + 1);
      }
      // (a ground unit: its turret's and arm's pose, its rails' missiles, its burning — ship.wgsl groundPos)
      const unit = GROUND_UNITS[it.id as GroundUnitId];
      if (unit) {
        parts = MSL_AT + i;
        const g = it.ground ?? { yaw: 0, pitch: unit.rest, left: unit.rails, burnt: 0 };
        this.instData.set([g.yaw, g.pitch, g.left, g.burnt, unit.turretZ, unit.armY, unit.armZ, 0], parts * INST_FLOATS);
        mslRecs = Math.max(mslRecs, i + 1);
      }
      // (a GIS object moving: its pose groups' maps in the pool — ship.wgsl gisNodeMap —; none left: drawn at rest)
      const nn = it.nodes ? it.nodes.length / 12 : 0;
      // (debugSkip "gis-anim": drawn at rest — the e2e gis-anim's witness)
      if (nn && it.id.startsWith("gis:") && gisNodes + nn <= GIS_NODES && !this.debugSkip.has("gis-anim")) {
        parts = GIS_NODE_AT + gisNodes;
        this.writeParts(it.nodes!, parts, nn);
        this.gisNodesNow.push({ i, base: parts, n: nn });
        this.device.queue.writeBuffer(this.instBuf, parts * INST_FLOATS * 4, this.instData, parts * INST_FLOATS, nn * INST_FLOATS);
        gisNodes += nn;
      }
      // (in the shadow maps: the first half's — 1 —, the second's — 2 —; hidden behind the traced image — bit 0 —,
      // mirrored in the sea — bit 1)
      const second = i === big || group.has(i) || (!!pad && it.pad?.id === pad.id);
      // (a dynamic mesh — setDynamicMesh: the approach lights' structures — its flat colours' kind, the ground vehicles')
      this.instData.set(
        [
          kind[it.id as keyof typeof kind] ?? 22,
          it.shadow ? 1 : second ? 2 : 0,
          // (bit 2: a GIS object — the scene's shadow from the Sun on it, ship.wgsl sceneSun)
          (it.far ? 1 : 0) + (it.mirror ? 2 : 0) + (this.gisSceneShadow && it.id.startsWith("gis:") ? 4 : 0),
          parts,
        ],
        i * INST_FLOATS + 16,
      );
      {
        const d = Math.hypot(...it.t);
        if (d > me.bound.r) this.outsideR = Math.max(this.outsideR, me.bound.r / d / tanH);
        this.lastDraws.push({
          id: it.id,
          tris: Math.round((me.solid ?? me.count) / 3),
          d: Math.round(d),
          r: +(me.bound.r / Math.max(d, 1e-3) / tanH).toFixed(5),
          cast: it.shadow ? 1 : second ? 2 : 0,
        });
      }
      this.draws.push({
        mesh: me,
        shadow: it.shadow || second,
        cabin: i === 0 && inCabin,
        inst: i,
        mirror: it.mirror && !(i === 0 && inCabin),
        sea: it.sea && !(i === 0 && inCabin) ? Math.max(Math.hypot(...it.t) - me.bound.r, 0) : undefined,
      });
      // (the Ranger's landing gear, out: drawn with it — its own mesh, the craft's instance)
      const gear = it.id === "ranger" && !(i === 0 && inCabin) && (v.gear?.ext ?? 0) > 0 ? this.gearMesh() : null;
      if (gear) this.draws.push({ mesh: gear, shadow: it.shadow, inst: i });
      for (const b of gear ? [me.bound, gear.bound] : [me.bound])
        for (let k = 0; k < 8; k++) {
          const q: V3 = [k & 1 ? b.hi[0] : b.lo[0], k & 2 ? b.hi[1] : b.lo[1], k & 4 ? b.hi[2] : b.lo[2]];
          const c: V3 = [dot(it.R[0]!, q) + it.t[0], dot(it.R[1]!, q) + it.t[1], dot(it.R[2]!, q) + it.t[2]];
          corners.push(c);
          // (its image in the sea: on the screen too)
          if (it.mirror && sea) {
            const h = dot(sea.n, c) - sea.d;
            if (h > 0) corners.push([c[0] - 2 * h * sea.n[0], c[1] - 2 * h * sea.n[1], c[2] - 2 * h * sea.n[2]]);
          }
        }
      const b = me.bound;
      if (second) {
        this.bound2 = pad
          ? { c: pad.c, r: pad.r }
          : { c: [dot(it.R[0]!, b.c) + it.t[0], dot(it.R[1]!, b.c) + it.t[1], dot(it.R[2]!, b.c) + it.t[2]], r: b.r * 1.02 };
        if (group.has(i)) groupBalls.push(this.bound2);
      }
      if (!it.shadow) return;
      const cc: V3 = [dot(it.R[0]!, b.c) + it.t[0], dot(it.R[1]!, b.c) + it.t[1], dot(it.R[2]!, b.c) + it.t[2]];
      if (!sc) (sc = cc), (sr = b.r);
      else {
        // (the smallest sphere holding both)
        const d = Math.hypot(...sub(cc, sc));
        if (d + b.r > sr) {
          if (d + sr <= b.r) (sc = cc), (sr = b.r);
          else {
            const R2 = (d + sr + b.r) / 2;
            const k2 = (R2 - sr) / Math.max(d, 1e-9);
            sc = [sc[0] + (cc[0] - sc[0]) * k2, sc[1] + (cc[1] - sc[1]) * k2, sc[2] + (cc[2] - sc[2]) * k2];
            sr = R2;
          }
        }
      }
    });
    // (inside the flown A320, the flown Shuttle: its flight deck — its own instance after the others', its rig's maps after the jets')
    let nInst = list.length;
    this.deckDrawn = false;
    if (isDeckCraft(this.vessel) && this.flown && v.inside) {
      void this.loadDeck(this.vessel);
      const { mesh: dm, deck } = this.deckState ?? {};
      const props = this.vessel === "a320" ? v.a320Deck : heliOf(this.vessel) ? v.heliDeck : v.shuttleDeck;
      if (dm && deck && nInst < MAX_INST && partCount(deck) <= DECK_PARTS) {
        const at = MAX_INST + JET_SLOTS * MAX_PARTS;
        model(R, t, this.instData, nInst * INST_FLOATS);
        const kept = this.deckMatsNow?.length === 12 * partCount(deck) ? this.deckMatsNow : undefined;
        const mats = rigMatrices(deck, props ?? {}, {}, kept);
        this.deckMatsNow = mats;
        this.writeParts(mats, at, DECK_PARTS);
        this.instData.set([kind.a320, 1, v.place ? 1 : 0, at], nInst * INST_FLOATS + 16);
        this.instKeys[nInst] = "deck";
        this.draws.push({ mesh: dm, shadow: true, inst: nInst++ });
        this.deckDrawn = true;
        this.device.queue.writeBuffer(this.instBuf, at * INST_FLOATS * 4, this.instData, at * INST_FLOATS, partCount(deck) * INST_FLOATS);
      }
    }
    this.device.queue.writeBuffer(this.instBuf, 0, this.instData, 0, nInst * INST_FLOATS);
    // (from inside: the hull's and the flight deck's runs the view holds — the shadow map keeps them all)
    this.lastCull = { sent: 0, of: 0, draws: 0 };
    if (v.inside && this.flown && !this.debugSkip.has("ship-cull"))
      for (const dr of this.draws) {
        const deck = this.deckDrawn && dr.mesh === this.deckMesh;
        if (!dr.mesh.cull || dr.cabin || (dr.inst !== 0 && !deck)) continue;
        const parts = this.instData[dr.inst * INST_FLOATS + 19]!;
        if (!(parts > 0)) continue;
        // (the A320's wings bent past where their parts' maps put them: ship.wgsl a320Flex, its tip's rise × 1.05² at most)
        const bend = deck ? 0 : Math.abs(this.instData[parts * INST_FLOATS + 16]!) * 1.2;
        dr.runs = dr.mesh.cull.visible(this.instData, dr.inst, parts, tanH * v.aspect, tanH, bend, this.runsKept[deck ? 1 : 0]);
        for (let i = 1; i < dr.runs.length; i += 2) this.lastCull.sent += dr.runs[i]!;
        this.lastCull.of += dr.mesh.solid ?? dr.mesh.count;
        this.lastCull.draws += dr.runs.length / 2;
      }
    if (jetSlot)
      this.device.queue.writeBuffer(
        this.instBuf,
        MAX_INST * INST_FLOATS * 4,
        this.instData,
        MAX_INST * INST_FLOATS,
        jetSlot * MAX_PARTS * INST_FLOATS,
      );
    // (the ground units' group: one sphere holding them all — their centre's mean, out to the farthest's edge)
    if (groupBalls.length) {
      const c = [0, 1, 2].map((k) => groupBalls.reduce((a, g) => a + g.c[k]!, 0) / groupBalls.length) as V3;
      this.bound2 = { c, r: Math.max(...groupBalls.map((g) => Math.hypot(...sub(g.c, c)) + g.r)) * 1.02 };
    }
    if (mslRecs)
      this.device.queue.writeBuffer(this.instBuf, MSL_AT * INST_FLOATS * 4, this.instData, MSL_AT * INST_FLOATS, mslRecs * INST_FLOATS);
    // (none in the shadow map: its sphere about the first, unused)
    if (!sc) (sc = list[0]!.t), (sr = this.meshes[list[0]!.id]!.bound.r);
    m.set([sc[0], sc[1], sc[2], sr * 1.02], 24);
    this.onScreen = { c: sc, r: sr * 1.02, tx: tanH * v.aspect, ty: tanH, corners };
    m.set([v.light * (v.pre ?? 1), v.coat, v.pre ?? 1, v.scratches ?? 0], 28);
    m.set(v.plasma ?? [0, 0, 1, 0], 32);
    const ax = v.probeAxes ?? [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ];
    ax.forEach((a, i) => m.set([...a, 0], 36 + 4 * i));
    m.set([0, 0, 1, 1], 48); // (the whole image: encodeShip narrows it to the ship's box)
    if (lit.length && this.flown) this.appendJets(lit, R, t, v.thrust?.time ?? 0);
    if (motors.length && this.flown) this.appendMotors(motors, R, t);
    m.set([this.jetCount, v.glow ?? 1, v.thrust?.time ?? 0, v.thrust?.air ?? 0], 52);
    this.device.queue.writeBuffer(this.uniform, 0, m);
    const b2 = this.bound2 as { c: V3; r: number } | null;
    this.device.queue.writeBuffer(
      this.uniform,
      SEA_AT,
      new Float32Array([
        ...(b2 ? [...b2.c, b2.r] : [0, 0, 0, 0]),
        ...(sea ? [...sea.n, sea.d] : [0, 1, 0, -1e9]),
        sea?.hs ?? 0,
        sea?.t ?? 0,
        0,
        0,
      ]),
    );
    const P = v.pcd;
    this.device.queue.writeBuffer(
      this.uniform,
      PCD_AT,
      new Float32Array([
        ...(P?.touch ? [P.touch.u, P.touch.v, P.touch.age] : [0, 0, -1]),
        P?.style ?? 0,
        P?.level ?? 1,
        P?.change ? P.change.age : -1,
        v.fine?.i ?? 0,
        v.fine?.k ?? 1,
        ...(P?.change ? P.change.rect : [0, 0, 0, 0]),
      ]),
    );
    const G = v.a320Glass;
    // (the Shuttle's head-up displays in their place: how bright each is — its power, its knob)
    const hudLit = (side: string) =>
      Number(v.shuttleDeck?.[`fdm/jsbsim/systems/electrical/hud/${side}-pwr-switch`] ?? 0) *
      (0.25 + 0.75 * Number(v.shuttleDeck?.[`fdm/jsbsim/systems/light/hud-dim-${side}`] ?? 1)) *
      // (its three places: NIGHT, AUTO, DAY)
      ([0.35, 1, 1.5][Number(v.shuttleDeck?.[`fdm/jsbsim/systems/light/hud-bright-${side}`] ?? 1)] ?? 1);
    // (its optical alignment sight: src/shuttle/deckgame.ts sightSync)
    const coas = (k: string) => Number(v.shuttleDeck?.[`kerr/coas-${k}`] ?? 0);
    this.device.queue.writeBuffer(
      this.uniform,
      GLASS_AT,
      new Float32Array(
        G
          ? [G.rain, G.clock, G.airspeed, G.frost, ...G.wipers, ...G.rates]
          : [0, hudLit("cmd"), hudLit("plt"), 0, coas("fwd"), coas("aft"), 0, coas("filter")],
      ),
    );
    if (v.shuttleDeck) this.device.queue.writeBuffer(this.uniform, DECKL_AT, deckLights(v.shuttleDeck));
    this.device.queue.writeBuffer(this.uniform, LIFT_AT, new Float32Array(sea && v.lift ? v.lift : [0, 0, 0, 0]));
    if (v.flood || this.floodOn) {
      const F = v.flood;
      this.floodOn = !!F;
      const at = (F?.at ?? []).slice(0, FLOODS_MAX);
      const u = new Float32Array(4 * (1 + FLOODS_MAX));
      u.set([F?.level ?? 0, at.length, F?.bay ?? 0, F?.reach ?? 0]);
      at.forEach((p, i) => u.set([...p, F?.w?.[i] ?? 1], 4 + 4 * i));
      this.device.queue.writeBuffer(this.uniform, FLOOD_AT, u);
    }
    // (y: the GIS objects' dither's frame — ship.wgsl gisDither)
    this.ditherFrame = (this.ditherFrame + 1) % 64;
    const shut = this.flown ? bayDark(v.shuttle) : 0;
    // (someone on foot: the image holds what is no scene at infinity — the hull mirrored the astronaut's orange suit on the Moon,
    // 29 Dec 2026 —: the probe's reflections alone)
    const fs = v.forceShadow ? this.debugFs | 2 : this.debugFs;
    this.device.queue.writeBuffer(this.uniform, AIR_AT, new Float32Array([fs, this.ditherFrame, v.airOn ? 1 : 0, shut]));
    // (the flown craft's x and y axes in C — the columns of R —, else the camera's: S.shRefA/B, read by no shader since the map's
    // frame went back to the camera's, 5 Nov — its slots kept for the layout; to retire with the uniform's next reshuffle)
    this.device.queue.writeBuffer(
      this.uniform,
      SHREF_AT,
      new Float32Array(this.flown ? [R[0]![0]!, R[1]![0]!, R[2]![0]!, 0, R[0]![1]!, R[1]![1]!, R[2]![1]!, 0] : [0, 1, 0, 0, 1, 0, 0, 0]),
    );
    // (decision 42: the key that keeps the map — the light in the craft's frame to ~0.3°, its pose, the casters, the sphere —;
    // null: drawn every other frame as before)
    const casters = list.filter((it) => it.shadow).length;
    const lC = v.keyDir;
    if (this.flown && lC && casters === 1 && !this.tuneShadowEvery) {
      const lS = [0, 1, 2].map((c) => R[0]![c]! * lC[0] + R[1]![c]! * lC[1] + R[2]![c]! * lC[2]);
      const q = (x: number) => Math.round(x * 200) / 200;
      // (the craft's pose in the camera too — the map's frame the camera's, as its readers': kept while neither the light against
      // the craft nor the camera against it turns — the cockpit's —, drawn again as a view turns about it)
      const pose = [R[0]![0]!, R[1]![0]!, R[2]![0]!, R[0]![1]!, R[1]![1]!, R[2]![1]!].map(q);
      this.shadowKey = JSON.stringify([lS.map(q), pose, v.jet ?? null, v.gear ?? null, v.a320?.props ?? null, inCabin], (_k, x) =>
        typeof x === "number" ? Math.round(x * 100) / 100 : x,
      );
    } else this.shadowKey = null;
    this.writeReentry(v.reentry, mesh, list[0]?.id === "shuttle", !!v.inside);
    const tr = this.flown ? v.contrails : null;
    this.trailCount = tr ? Math.min(tr.n, MAX_SEGMENTS) : 0;
    if (this.trailCount) this.device.queue.writeBuffer(this.trailBuf, 0, tr!.data, 0, this.trailCount * SEG_FLOATS);
    // the cockpit: the sticks following the attitude commands (the effort the wheels give: the pilot's
    // and the autopilots'), eased over a tenth of a second; the dashboard's figures
    if (inCabin) {
      const th = v.thrust;
      const tq = th?.torque ?? [0, 0, 0];
      const want: V3 = [-tq[0] * 0.26, -tq[2] * 0.26, -tq[1] * 0.2];
      const now = th?.time ?? 0;
      const k = Number.isFinite(this.stickAt) ? 1 - Math.exp(-Math.max(now - this.stickAt, 0) / 0.1) : 1;
      this.stickAt = now;
      this.stick = this.stick.map((a, j) => a + (want[j]! - a) * k) as V3;
      const P = this.cockpit!.pivots;
      const D = v.dash ?? { up: [0, 1, 0], fwd: [0, 0, 1], speed: 0, alt: 0, time: now };
      this.device.queue.writeBuffer(
        this.uniform,
        256,
        new Float32Array([
          ...this.stick,
          th?.throttle ?? 0,
          ...(P[0] ?? [1.2, 1.2, 2.9]),
          0,
          ...(P[1] ?? [-1.2, 1.2, 2.9]),
          0,
          ...D.up,
          D.speed,
          ...D.fwd,
          D.alt,
          D.time,
          0,
          0,
          th?.throttle ?? 0,
        ]),
      );
    }
  }
  /** The F-35's parts' maps (rows of 3 × 4, partMatrices) into the instance records from `base`: each a mat4,
   *  column-major (ship.wgsl jetMap). */
  private writeParts(m: Float32Array, base: number, max = MAX_PARTS) {
    const n = Math.min(m.length / 12, max);
    for (let k = 0; k < n; k++) {
      const o = (base + k) * INST_FLOATS,
        r = 12 * k;
      for (let c = 0; c < 3; c++) for (let row = 0; row < 3; row++) this.instData[o + c * 4 + row] = m[r + row * 4 + c]!;
      this.instData[o + 3] = this.instData[o + 7] = this.instData[o + 11] = 0;
      this.instData[o + 12] = m[r + 3]!;
      this.instData[o + 13] = m[r + 7]!;
      this.instData[o + 14] = m[r + 11]!;
      this.instData[o + 15] = 1;
    }
  }

  /**
   * The re-entry's uniforms: the flow (ship frame) and the plasma's level from the heat flux (from
   * 40 kW/m², full by 2 MW/m²), the skin's temperatures, Mach and the air's density, the gas's glow; the
   * body along the flow — its front and back from its centre, its radius across the flow (from its box's
   * projected area), the wake's length.
   */
  private writeReentry(re: Reentry | null | undefined, mesh: Mesh, shuttle: boolean, inside: boolean) {
    const blk = new Float32Array(24);
    this.reOn = { glow: false, sheath: false };
    if (re && this.flown) {
      const lev = Math.min(Math.max((Math.log10(Math.max(re.heat, 1)) - 4.6) / 1.7, 0), 1);
      const { lo, hi } = mesh.bound;
      const c: V3 = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
      const L: V3 = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
      const u = norm(re.u);
      let front = -Infinity,
        back = Infinity;
      for (let k = 0; k < 8; k++) {
        const q: V3 = [(k & 1 ? hi[0] : lo[0]) - c[0], (k & 2 ? hi[1] : lo[1]) - c[1], (k & 4 ? hi[2] : lo[2]) - c[2]];
        const d = dot(q, u);
        front = Math.max(front, d);
        back = Math.min(back, d);
      }
      const area = 0.75 * (Math.abs(u[0]) * L[1] * L[2] + Math.abs(u[1]) * L[0] * L[2] + Math.abs(u[2]) * L[0] * L[1]);
      const Rp = Math.sqrt(area / Math.PI);
      const vapour = re.mach > 0.85 && re.mach < 1.15 && re.rho > 0.25;
      // (the Shuttle's skin tells its own heat, tile by tile, in its own program: ship.wgsl shuttleSkin)
      this.reOn = { glow: !shuttle && Math.max(re.shield, re.hull) > 720, sheath: lev > 0 || vapour };
      blk.set([
        ...u,
        lev,
        re.shield,
        re.hull,
        re.mach,
        re.rho / 1.225,
        ...re.glow,
        shuttle ? 1 : 0,
        inside ? 1 : 0,
        0,
        0,
        0,
        front,
        back,
        Rp,
        Rp * (4 + 14 * lev),
        ...c,
        re.time,
      ]);
    }
    this.device.queue.writeBuffer(this.uniform, 352, blk);
  }

  /** the cabin drawn this frame (its glass then) */
  private inCabin = false;
  private cabinBinds: { gen: number; cabin: GPUBindGroup; glass: GPUBindGroup; ctl: GPUBindGroup } | null = null;
  /** the cockpit's screens: the telemetry drawn (ui/cockpitscreens.ts), 4 × 2 slots, mip-mapped */
  private screens: GPUTexture | null = null;
  /** The controls' placards (cockpit/placards.ts), drawn once. */
  private placardTexture() {
    if (this.placards) return this.placards;
    const lv = placardLevels();
    const tex = this.device.createTexture({
      size: [lv[0]!.width, lv[0]!.height],
      format: "rgba8unorm",
      mipLevelCount: lv.length,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    lv.forEach((c, l) => this.device.queue.copyExternalImageToTexture({ source: c }, { texture: tex, mipLevel: l }, [c.width, c.height]));
    return (this.placards = tex);
  }
  private placards: GPUTexture | null = null;

  private screenTexture() {
    return (this.screens ??= this.device.createTexture({
      size: [2048, 1024],
      format: "rgba8unorm-srgb",
      mipLevelCount: 11,
      // (COPY_SRC: its mip 4 read back for the cabin's light — readScreensGlow)
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
    }));
  }
  /** The A320's displays' atlas (src/a320/du: 4096², each display a cell — deck.ts screens), mip-mapped: made with
   *  the first picture; bound in the F-35's display's place while the A320 is flown. */
  private duTex: GPUTexture | null = null;
  /** (lightCockpitScreens — PLAN-REGLAGES-MACHINES M2, small machines only) the displays' atlas's side [px]: 4096, or 2048 (the
   *  displays at 512² each: 21 MiB with its mips instead of 85); craft-feed.ts makes its DuSet to it */
  duAtlas = 4096;
  /** The displays' atlas at 2048² or 4096² (settings.lightCockpitScreens through quality-policy lightOn): a change drops the atlas — the
   *  next picture makes it again at the new size, the DuSet with it (craft-feed.ts) —, the F-35's display bound meanwhile. */
  setLightScreens(on: boolean) {
    const side = on ? 2048 : 4096;
    if (side === this.duAtlas) return;
    this.duAtlas = side;
    const old = this.duTex;
    if (!old) return;
    this.duTex = null;
    this.bind();
    this.device.queue.onSubmittedWorkDone().then(() => old.destroy());
  }
  private screenBound: "jet" | "du" | "dark" = "jet";
  /** Which displays' picture the craft wants: the F-35's, a flight deck's atlas, or nothing lit while that atlas has no picture yet (it
   *  showed the F-35's last pages on the A320's panel for its first seconds, 30 Dec 2026). */
  private screenWanted(): "jet" | "du" | "dark" {
    return !isDeckCraft(this.vessel) ? "jet" : this.duTex ? "du" : "dark";
  }
  private darkScreen: GPUTexture | null = null;
  private screenBinding(): GPUTexture {
    this.screenBound = this.screenWanted();
    if (this.screenBound === "dark")
      return (this.darkScreen ??= this.device.createTexture({
        label: "ship: displays not drawn yet",
        size: [1, 1],
        format: "rgba8unorm-srgb",
        usage: GPUTextureUsage.TEXTURE_BINDING,
      }));
    return this.screenBound === "du" ? this.duTex! : this.jetScreenTexture();
  }
  /** How the displays' canvases reach the GPU (canvas-copy.ts): the browser's way, the plain one for good once the other is refused.
   *  Written by a measure alone (tests/e2e/probes/screen-copy.e2e.test.ts). */
  screenCopy: CanvasWay = canvasWay(navigator.userAgent, typeof VideoFrame !== "undefined");
  private copyScreen(
    source: OffscreenCanvas | HTMLCanvasElement,
    from: { x: number; y: number },
    destination: GPUCopyExternalImageDestInfo,
    size: [number, number],
  ) {
    if (!copyCanvas(this.device.queue, this.screenCopy, source, from, destination, size)) this.screenCopy = "direct";
  }
  /** PLAN-J3 J3-0 — the instruments' age: each display surface's last upload [ms, performance.now()] — −1 never (displayAges) */
  displayAt = { jet: -1, du: -1, screens: -1 };
  /**
   * The instruments' age now [ms]: the time since each display surface — the F-35's panoramic display (`jet`), the A320's displays'
   * atlas (`du`), the other cabins' screens (`screens`) — was last uploaded; null never. A display whose picture does not change is
   * not uploaded again: its age grows without its information being stale — in flight the F-35's moves all the time (heading, fuel,
   * map), its age there the information's (PLAN-J3 J3-0, docs/progress/j3).
   */
  displayAges(now = performance.now()): { jet: number | null; du: number | null; screens: number | null } {
    const age = (t: number) => (t < 0 ? null : Math.max(0, now - t));
    return { jet: age(this.displayAt.jet), du: age(this.displayAt.du), screens: age(this.displayAt.screens) };
  }
  private duBoard: CanvasBoard | null = null;
  /** The A320's displays' new pictures: each canvas into its cell [px], then the atlas's mips. */
  updateDu(parts: CanvasPart[]) {
    if (!parts.length) return;
    this.displayAt.du = performance.now();
    const fresh = !this.duTex;
    const tex = (this.duTex ??= this.device.createTexture({
      label: "ship: the A320's displays",
      size: [this.duAtlas, this.duAtlas],
      format: "rgba8unorm-srgb",
      // (down to 16², as the 4096² atlas's 9 levels)
      mipLevelCount: Math.log2(this.duAtlas) - 3,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    }));
    // (by VideoFrames, the displays of one image cross together — canvas-copy.ts CanvasBoard)
    if (this.screenCopy === "frame" && parts.length > 1) {
      this.duBoard ??= new CanvasBoard(this.device, tex.format);
      if (!this.duBoard.copy(parts, tex)) this.screenCopy = "direct";
    } else
      for (const p of parts) this.copyScreen(p.src, { x: 0, y: 0 }, { texture: tex, mipLevel: 0, origin: { x: p.x, y: p.y } }, [p.w, p.h]);
    // (the cells redrawn alone: their mips — the whole atlas's at its first picture)
    this.mips().run(tex, undefined, fresh ? undefined : parts.map((p) => [p.x, p.y, p.w, p.h] as [number, number, number, number]));
    if (fresh) this.bind();
  }
  /** The F-35's panoramic display's picture (src/f35/pcd.ts), mip-mapped: made at its first use. */
  private jetScreen: GPUTexture | null = null;
  private jetScreenTexture() {
    return (this.jetScreen ??= this.device.createTexture({
      size: [PCD_W, PCD_H],
      format: "rgba8unorm-srgb",
      mipLevelCount: 8,
      // (COPY_SRC: the EOTS's thermal view reads its page's symbology back from it — system/thermal-view.ts)
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
    }));
  }
  /** (W13b) the panoramic display's texture, for the EOTS's thermal view composited into it; its mips over a rectangle */
  jetScreenOut() {
    return this.jetScreenTexture();
  }
  jetScreenMips(tex: GPUTexture, enc: GPUCommandEncoder, rects: [number, number, number, number][]) {
    this.mips().run(tex, enc, rects);
  }
  /** (W13b) a mesh loaded (the EOTS's target drawn in temperature): its buffers and bounds, or null */
  meshOf(id: ShipMeshId) {
    return this.meshes[id] ?? null;
  }
  /** (W13b) told each upload of the display's canvas (its parts; null: all of it) */
  onJetScreen: ((parts: PcdRect[] | null) => void) | null = null;
  /** the canvases' mips, made on the GPU */
  private mipGen: MipGen | null = null;
  private mips() {
    return (this.mipGen ??= new MipGen(this.device));
  }
  /** The panoramic display's new picture: the parts of its canvas drawn (all of it: null) copied, then its mips. */
  updateJetScreen(src: OffscreenCanvas | HTMLCanvasElement, parts: PcdRect[] | null = null) {
    this.displayAt.jet = performance.now();
    this.onJetScreen?.(parts);
    const tex = this.jetScreenTexture();
    for (const r of parts ?? [{ x: 0, y: 0, w: PCD_W, h: PCD_H }])
      this.copyScreen(src, r, { texture: tex, mipLevel: 0, origin: { x: r.x, y: r.y } }, [r.w, r.h]);
    this.mips().run(tex);
  }
  /** Readies the panoramic display's texture, the canvas's copy and its mips' pipeline (the F-35 chosen: no stall at
   *  the first look) — its (black) canvas uploaded once the pipeline is compiled. */
  warmJetScreen(src: OffscreenCanvas | HTMLCanvasElement) {
    const tex = this.jetScreenTexture();
    void this.mips()
      .warm(tex.format)
      .then(() => this.updateJetScreen(src));
  }

  /** The screens' new picture: a 2048 × 1024 canvas, then its mips. */
  updateScreens(src: HTMLCanvasElement | OffscreenCanvas, glow?: (px: Uint8ClampedArray) => void) {
    this.displayAt.screens = performance.now();
    const tex = this.screenTexture();
    this.copyScreen(src, { x: 0, y: 0 }, { texture: tex, mipLevel: 0 }, [2048, 1024]);
    this.mips().run(tex);
    if (glow) this.readScreensGlow(tex, glow);
  }
  /** the screens' mip 4 (128 × 64) read back without waiting — one at a time —: their mean colours for the cabin's light
   *  (cockpit/lights.ts). Was a canvas read on the main thread, whose getImageData waited for the GPU process: 434 ms of kerr-mini's
   *  cold launch while the scene's kernel translated (PLAN-REGLAGES-MACHINES « Fin de B ») */
  private glowBuf: GPUBuffer | null = null;
  private glowBusy = false;
  private readScreensGlow(tex: GPUTexture, glow: (px: Uint8ClampedArray) => void) {
    if (this.glowBusy) return;
    this.glowBusy = true;
    const buf = (this.glowBuf ??= this.device.createBuffer({
      label: "ship: screens' glow",
      size: 128 * 4 * 64,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    }));
    const enc = this.device.createCommandEncoder({ label: "ship: screens' glow" });
    enc.copyTextureToBuffer({ texture: tex, mipLevel: 4 }, { buffer: buf, bytesPerRow: 128 * 4 }, [128, 64]);
    this.device.queue.submit([enc.finish()]);
    buf.mapAsync(GPUMapMode.READ).then(
      () => {
        glow(new Uint8ClampedArray(buf.getMappedRange().slice(0)));
        buf.unmap();
        this.glowBusy = false;
      },
      () => {
        this.glowBusy = false;
      },
    );
  }
  /** Whether the cabin is drawn (its screens are worth drawing). */
  get cabinShown() {
    return this.inCabin;
  }
  private depthBind: GPUBindGroup | null = null;

  /** The ship's own images for an HDR target (its size): created on first use. */
  target(hdr: GPUTexture): ShipTargetRes {
    let res = this.targets.get(hdr);
    if (!res || res.w !== hdr.width || res.h !== hdr.height) {
      if (res) this.forget(hdr);
      const resolved = this.device.createTexture({
        size: [hdr.width, hdr.height],
        format: "rgba16float",
        // (STORAGE: the composition writes it — PLAN-J1 J1-5; RENDER: a launch's smoke dims its edges — launch/fx-renderer.ts)
        usage:
          GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
      });
      const scene = this.device.createTexture({
        label: "ship: in the scene",
        size: [hdr.width, hdr.height],
        format: "rgba8unorm",
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
      });
      const plume = this.device.createTexture({
        size: [Math.ceil(hdr.width / 2), Math.ceil(hdr.height / 2)],
        format: "rgba16float",
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
      });
      const plumeDepth = this.device.createTexture({
        size: [plume.width, plume.height],
        format: "depth24plus",
        usage: GPUTextureUsage.RENDER_ATTACHMENT,
      });
      const hullDist = this.device.createTexture({
        size: [plume.width, plume.height],
        format: "r16float",
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
      });
      res = {
        w: hdr.width,
        h: hdr.height,
        resolved,
        scene,
        sceneDirty: false,
        box: null,
        rect: [0, 0, 0, 0],
        plume,
        plumeDepth,
        plumeDirty: true,
        hullDist,
      };
      this.targets.set(hdr, res);
    }
    return res;
  }

  /** PLAN-SCANNER-AAA SC1: where the flown craft went into the scene this frame (r 1 — the composition's mask, the image's size), or
   *  null — the scanner never covers it */
  sceneMaskOf(hdr: GPUTexture): GPUTexture | null {
    return this.targets.get(hdr)?.scene ?? null;
  }

  /** Where the ship was drawn last in this target's image: [x, y, w, h] (for the display). */
  rectFor(hdr: GPUTexture): [number, number, number, number] {
    return this.targets.get(hdr)?.rect ?? [0, 0, 0, 0];
  }

  /**
   * Draws the ship for an HDR target: the shadow map; the shading with 4× MSAA in targets the size of
   * its box on screen (its bounding sphere's, rounded up by 128 px: a chase view's ship covers a
   * fraction of the image — the whole-screen MSAA clear and resolve cost as much as the drawing),
   * resolved and copied into its image, which the display composites over the traced one.
   */
  encodeShip(
    enc: GPUCommandEncoder,
    hdr: GPUTexture,
    v: ShipView,
    occluder?: { depth: GPUTexture; rect: [number, number, number, number] },
    sceneDepth?: GPUBuffer,
    compose?: ShipCompose,
  ) {
    this.ownDrawn = false;
    this.composed = false;
    if (!this.ready) return;
    // (none flown: only the others — the Ranger's mesh, always there, for the plumes' unused range)
    this.flown = !!v.vessel;
    this.vessel = v.vessel ?? "ranger";
    // (the displays' texture bound: the A320's atlas while it is flown, else the F-35's)
    if (this.screenWanted() !== this.screenBound) this.bind();
    const mesh = this.meshes[this.vessel];
    if (!this.has(this.vessel) || !mesh) return;
    for (const o of v.others ?? []) this.has(o.id);
    if (!this.flown && !(v.others ?? []).some((o) => this.meshes[o.id])) return;
    const res = this.target(hdr);
    this.imageH = hdr.height;
    this.writeUniform(v, mesh);
    // (the image's size and the metres per M: the other craft's depths against the traced image's)
    this.device.queue.writeBuffer(this.uniform, 240, new Float32Array([hdr.width, hdr.height, v.mPerM ?? 1, sceneDepth ? 1 : 0]));
    // the box: the sphere's screen box within the image, its size rounded up (few re-allocations)
    const W = hdr.width,
      H = hdr.height;
    const sc = this.scissor(W, H);
    const up = (x: number, max: number) => Math.min(max, Math.max(128, Math.ceil(x / 128) * 128));
    const bw = up(sc[2], W),
      bh = up(sc[3], H);
    const x0 = Math.min(Math.max(sc[0], 0), W - bw),
      y0 = Math.min(Math.max(sc[1], 0), H - bh);
    // (read by the measures: the box's share of the image — its MSAA's clear and resolve follow its area)
    this.lastBox = [x0, y0, bw, bh, W, H];
    if (!res.box || res.box.w !== bw || res.box.h !== bh) {
      const old = res.box;
      if (old)
        this.device.queue
          .onSubmittedWorkDone()
          .then(() => [old.color, old.depth, old.small, old.mot, old.motDepth].forEach((t) => t.destroy()));
      const d = this.device,
        size = [bw, bh];
      res.box = {
        w: bw,
        h: bh,
        color: d.createTexture({ size, format: "rgba16float", sampleCount: SHIP_MSAA, usage: GPUTextureUsage.RENDER_ATTACHMENT }),
        depth: d.createTexture({
          size,
          format: "depth32float",
          sampleCount: SHIP_MSAA,
          // (an attachment only — nothing samples it; TEXTURE_BINDING dropped 14 Nov 2026, no cost change measured)
          usage: GPUTextureUsage.RENDER_ATTACHMENT,
        }),
        // (read by the composition — PLAN-J1 J1-5)
        small: d.createTexture({
          size,
          format: "rgba16float",
          usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC | GPUTextureUsage.TEXTURE_BINDING,
        }),
        mot: d.createTexture({
          label: "ship: motion",
          size,
          format: "rgba32float",
          usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
        }),
        motDepth: d.createTexture({ size, format: "depth32float", usage: GPUTextureUsage.RENDER_ATTACHMENT }),
      };
    }
    // (the box's ndc: centre and scale of the full image's ndc; y up, pixels down)
    this.device.queue.writeBuffer(this.uniform, 192, new Float32Array([(2 * x0 + bw) / W - 1, 1 - (2 * y0 + bh) / H, W / bw, H / bh]));
    // (the station's box and depth: it hides the hull where it stands before it)
    const occ = occluder && occluder.rect[2] > 0 ? occluder : null;
    this.device.queue.writeBuffer(this.uniform, 224, new Float32Array(occ ? occ.rect : [0, 0, 0, 0]));
    const occTex =
      occ?.depth ??
      (this.occDummy ??= this.device.createTexture({ size: [1, 1], format: "rg16float", usage: GPUTextureUsage.TEXTURE_BINDING }));
    if (res.occBind?.tex !== occTex) {
      res.occBind = {
        tex: occTex,
        g: this.device.createBindGroup({
          layout: this.pipes!.ship.getBindGroupLayout(1),
          entries: [{ binding: 0, resource: occTex.createView() }],
        }),
      };
    }
    res.rect = [x0, y0, bw, bh];
    // (the self-shadowing, every other frame: the light turns slowly against the ship)
    // (a carrier in the map: each frame — it moves across the view, its shadow with it)
    // (decision 42: kept while its key holds — the light turned under ~0.3° against the craft, its pose the same —; else every
    // other frame, as before; a carrier or the walker's forcing: each frame)
    const keep = this.shadowKey !== null && this.shadowKey === this.shadowKeyDrawn;
    const draw = v.forceShadow || this.bound2 || (!keep && this.shadowTick++ % 2 === 0);
    if (draw) {
      this.shadowKeyDrawn = this.shadowKey;
      this.shadowDraws++;
    }
    for (let rep = draw ? this.debugRepeat.shadow : -1; rep >= 0 && !this.debugSkip.has("shadow"); rep--) {
      const sp = enc.beginRenderPass(
        this.pass("ship: shadow map", {
          colorAttachments: [],
          depthStencilAttachment: { view: this.shadowTex.createView(), depthClearValue: 1, depthLoadOp: "clear", depthStoreOp: "store" },
        }),
      );
      sp.setPipeline(this.pipes.shadow);
      sp.setBindGroup(0, this.shadowBind!);
      const cutB = this.cutBindsNow();
      let cutNow = false;
      this.draws.forEach((dr) => {
        if (!dr.shadow) return;
        // (a mesh holding a cut or faded GIS material: its own pipeline — G4-3D)
        const cut = !!(dr.mesh.cut && cutB);
        if (cut !== cutNow) {
          sp.setPipeline(cut ? this.cutPipes!.shadow : this.pipes.shadow);
          sp.setBindGroup(0, cut ? cutB!.shadow : this.shadowBind!);
          cutNow = cut;
        }
        sp.setVertexBuffer(0, dr.mesh.vbuf);
        sp.setIndexBuffer(dr.mesh.ibuf, "uint32");
        sp.drawIndexed(dr.cabin ? this.cockpit!.solid : (dr.mesh.solid ?? dr.mesh.count), 1, 0, 0, dr.inst);
      });
      sp.end();
    }
    const b = res.box;
    const jets = this.jetCount > 0;
    const mb = sceneDepth ?? (this.momentsBuf ??= this.device.createBuffer({ size: 16, usage: GPUBufferUsage.STORAGE }));
    // (debugRepeat.shade, a measure: the pass drawn that many times more — its cost amplified above the frame's noise)
    for (let rep = this.debugRepeat.shade; rep >= 0; rep--) {
      const rp = enc.beginRenderPass(
        this.pass("ship: shading (MSAA)", {
          colorAttachments: [
            SHIP_MSAA === 4
              ? {
                  view: b.color.createView(),
                  resolveTarget: b.small.createView(),
                  loadOp: "clear",
                  storeOp: "discard",
                  clearValue: [0, 0, 0, 0],
                }
              : // (one sample — a measure —: drawn straight into the resolved image)
                { view: b.small.createView(), loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 0] },
          ],
          depthStencilAttachment: { view: b.depth.createView(), depthClearValue: 0, depthLoadOp: "clear", depthStoreOp: "discard" },
        }),
      );
      // the depth pre-pass (its bindings: the uniform, the instances)
      this.depthBind ??= this.device.createBindGroup({
        layout: this.pipes.depthPre.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: this.uniform } },
          { binding: 12, resource: { buffer: this.instBuf } },
        ],
      });
      rp.setPipeline(this.pipes.depthPre);
      rp.setBindGroup(0, this.depthBind);
      const cutB = this.cutBindsNow();
      let cutNow = false;
      if (!this.debugSkip.has("pre"))
        this.draws.forEach((dr) => {
          // (a mesh holding a cut or faded GIS material: its own pipeline — G4-3D)
          const cut = !!(dr.mesh.cut && cutB);
          if (cut !== cutNow) {
            rp.setPipeline(cut ? this.cutPipes!.depth : this.pipes.depthPre);
            rp.setBindGroup(0, cut ? cutB!.depth : this.depthBind!);
            cutNow = cut;
          }
          rp.setVertexBuffer(0, dr.mesh.vbuf);
          rp.setIndexBuffer(dr.mesh.ibuf, "uint32");
          if (dr.runs) drawRuns(rp, dr.runs, dr.inst);
          else rp.drawIndexed(dr.cabin ? this.cockpit!.solid : (dr.mesh.solid ?? dr.mesh.count), 1, 0, 0, dr.inst);
        });
      rp.setPipeline(this.pipes.ship);
      // (the traced image the craft are drawn over: its sharp reflections — ship.wgsl screenRefl —, its
      // depths: what hides the other craft)
      if (!res.bind || res.bindGen !== this.bindGen || res.bindMoments !== mb) {
        res.bind = this.device.createBindGroup({
          layout: this.pipes!.ship.getBindGroupLayout(0),
          entries: [...this.shipEntries!, { binding: 10, resource: hdr.createView() }, { binding: 11, resource: { buffer: mb } }],
        });
        res.bindGen = this.bindGen;
        res.bindMoments = mb;
      }
      // (the F-35's own pipeline for its meshes — ship.wgsl HULL_JET: its maps alone, the other craft's procedural plating and
      // grime out of its pixels, the whole cockpit's from inside —, its bind groups its own: an auto layout is its pipeline's)
      if (!res.jetBind || res.jetBindGen !== this.bindGen || res.jetBindMoments !== mb || res.jetBindHdr !== hdr) {
        res.jetBind = this.device.createBindGroup({
          layout: this.pipes!.shipJet.getBindGroupLayout(0),
          entries: [...this.shipEntries!, { binding: 10, resource: hdr.createView() }, { binding: 11, resource: { buffer: mb } }],
        });
        res.jetBindGen = this.bindGen;
        res.jetBindMoments = mb;
        res.jetBindHdr = hdr;
      }
      if (res.jetOcc?.tex !== occTex)
        res.jetOcc = {
          tex: occTex,
          g: this.device.createBindGroup({
            layout: this.pipes.shipJet.getBindGroupLayout(1),
            entries: [{ binding: 0, resource: occTex.createView() }],
          }),
        };
      // (a craft's own pipeline, once compiled: its bind groups — debugSkip "deck-lean", "a320-lean", measures: the common one)
      const own = (f: Family | undefined): FamilyPipe | null => {
        const F = f && !this.debugSkip.has(`${f}-lean`) ? this.families.get(f) : null;
        if (!F?.pipe) return null;
        if (F.bind?.gen !== this.bindGen || F.bind.hdr !== hdr || F.bind.mb !== mb)
          F.bind = {
            gen: this.bindGen,
            hdr,
            mb,
            g: this.device.createBindGroup({
              layout: F.pipe.getBindGroupLayout(0),
              entries: [...this.familyEntries(f), { binding: 10, resource: hdr.createView() }, { binding: 11, resource: { buffer: mb } }],
            }),
          };
        if (F.occ?.tex !== occTex)
          F.occ = {
            tex: occTex,
            g: this.device.createBindGroup({
              layout: F.pipe.getBindGroupLayout(1),
              entries: [{ binding: 0, resource: occTex.createView() }],
            }),
          };
        return F;
      };
      let pipeNow: GPURenderPipeline = this.pipes.ship;
      rp.setBindGroup(0, res.bind);
      rp.setBindGroup(1, res.occBind!.g);
      this.draws.forEach((dr) => {
        if (dr.cabin || this.debugSkip.has("hull") || (dr.mesh === this.deckMesh && this.debugSkip.has("deck"))) return;
        if (dr.inst === 0 && this.deckDrawn && this.debugSkip.has("a320-hull")) return;
        const jet = dr.mesh === this.meshes.f35;
        const F = jet ? null : own(dr.mesh.family);
        const pipe = jet ? this.pipes!.shipJet : (F?.pipe ?? this.pipes!.ship);
        if (pipe !== pipeNow) {
          rp.setPipeline(pipe);
          rp.setBindGroup(0, jet ? res.jetBind! : (F?.bind?.g ?? res.bind!));
          rp.setBindGroup(1, jet ? res.jetOcc!.g : (F?.occ?.g ?? res.occBind!.g));
          pipeNow = pipe;
        }
        rp.setVertexBuffer(0, dr.mesh.vbuf);
        rp.setIndexBuffer(dr.mesh.ibuf, "uint32");
        // (debugSkip "hull-half", a measure: the first half of each hull's triangles — is its cost the geometry's? PLAN-J3 J3-6)
        const n = dr.mesh.solid ?? dr.mesh.count;
        if (dr.runs && !this.debugSkip.has("hull-half")) drawRuns(rp, dr.runs, dr.inst);
        else rp.drawIndexed(this.debugSkip.has("hull-half") ? Math.floor(n / 6) * 3 : n, 1, 0, 0, dr.inst);
      });
      // the craft's images in the sea, where nothing else is drawn
      const mirrored = v.sea ? this.draws.filter((dr) => dr.mirror) : [];
      if (mirrored.length) {
        if (!res.mirrorBind || res.mirrorGen !== this.bindGen || res.mirrorMoments !== mb || res.mirrorHdr !== hdr) {
          res.mirrorBind = this.device.createBindGroup({
            layout: this.pipes.mirror.getBindGroupLayout(0),
            entries: [...this.shipEntries!, { binding: 10, resource: hdr.createView() }, { binding: 11, resource: { buffer: mb } }],
          });
          res.mirrorGen = this.bindGen;
          res.mirrorMoments = mb;
          res.mirrorHdr = hdr;
        }
        if (res.mirrorOcc?.tex !== occTex)
          res.mirrorOcc = {
            tex: occTex,
            g: this.device.createBindGroup({
              layout: this.pipes.mirror.getBindGroupLayout(1),
              entries: [{ binding: 0, resource: occTex.createView() }],
            }),
          };
        rp.setPipeline(this.pipes.mirror);
        rp.setBindGroup(0, res.mirrorBind);
        rp.setBindGroup(1, res.mirrorOcc.g);
        for (const dr of mirrored) {
          rp.setVertexBuffer(0, dr.mesh.vbuf);
          rp.setIndexBuffer(dr.mesh.ibuf, "uint32");
          rp.drawIndexed(dr.mesh.solid ?? dr.mesh.count, 1, 0, 0, dr.inst);
        }
      }
      // the F-35's glass, over all that (its canopy, the helmet's visor)
      // (inside the A320: its hull's glass too — its windshield's water and frost only, ship.wgsl a320Glass: tinted, it
      // would hide the view)
      const hudMesh = this.deckDrawn ? this.decks.shuttle?.mesh : undefined;
      const glassy = this.draws.filter(
        (dr) => !dr.cabin && dr.mesh !== hudMesh && dr.mesh.solid !== undefined && dr.mesh.solid < dr.mesh.count,
      );
      const hud = hudMesh && this.hudPipe && this.duTex ? this.draws.find((dr) => dr.mesh === hudMesh) : undefined;
      if (hud) {
        // (the Shuttle's two combiners: their glass is all its deck has — ship.wgsl fsHud)
        if (this.hudBind?.gen !== this.bindGen)
          this.hudBind = {
            gen: this.bindGen,
            g: this.device.createBindGroup({
              layout: this.hudPipe!.getBindGroupLayout(0),
              entries: this.shipEntries!.filter((e) => [0, 12, 16, 25].includes(e.binding)),
            }),
          };
        rp.setPipeline(this.hudPipe!);
        rp.setBlendConstant([0, 0, 0, 0.9991]);
        rp.setBindGroup(0, this.hudBind.g);
        rp.setVertexBuffer(0, hud.mesh.vbuf);
        rp.setIndexBuffer(hud.mesh.ibuf, "uint32");
        rp.drawIndexed(hud.mesh.count - hud.mesh.solid!, 1, hud.mesh.solid!, 0, hud.inst);
      }
      // (an A320 among them: the pipeline with its glass's code — GLASS_A320; its glass left out the frames its compile runs)
      const a320 = glassy.some((dr) => [this.meshes.a320, this.meshes.h145, this.meshes.ec130].includes(dr.mesh));
      const main = a320 ? this.glassOf(0, true) : this.pipes.jetGlass;
      if (glassy.length && !this.debugSkip.has("glass") && main) {
        // (11: the occlusion depth — the glass hidden where the scene is nearer, as the hull — 25 Nov 2026)
        const glassEntries = (): GPUBindGroupEntry[] => [
          ...this.shipEntries!.filter((e) => [0, 1, 2, 3, 12, 16, 22, 27, 41, 42, 43].includes(e.binding)),
          { binding: 10, resource: hdr.createView() },
          { binding: 11, resource: { buffer: mb } },
        ];
        if (
          !res.jetGlassBind ||
          res.jetGlassGen !== this.bindGen ||
          res.jetGlassHdr !== hdr ||
          res.jetGlassPipe !== main ||
          res.jetGlassMoments !== mb
        ) {
          res.jetGlassBind = this.device.createBindGroup({ layout: main.getBindGroupLayout(0), entries: glassEntries() });
          res.jetGlassGen = this.bindGen;
          res.jetGlassHdr = hdr;
          res.jetGlassPipe = main;
          res.jetGlassMoments = mb;
        }
        const gm = this.debugSkip.has("glass-flat") ? 2 : this.debugSkip.has("glass-sr") ? 1 : 0;
        // (the lab's A/B modes: the usual glass while theirs compiles)
        const gp = (gm ? this.glassOf(gm) : null) ?? main;
        rp.setPipeline(gp);
        rp.setBindGroup(
          0,
          gp !== main ? this.device.createBindGroup({ layout: gp.getBindGroupLayout(0), entries: glassEntries() }) : res.jetGlassBind,
        );
        for (const dr of glassy) {
          rp.setVertexBuffer(0, dr.mesh.vbuf);
          rp.setIndexBuffer(dr.mesh.ibuf, "uint32");
          rp.drawIndexed(dr.mesh.count - dr.mesh.solid!, 1, dr.mesh.solid!, 0, dr.inst);
        }
      }
      // the deck's control under the pointer: its triangles again, lit (FlightGear's highlight — GLASS_MODE 3)
      const hov = this.deckDrawn && this.deckHover?.length && this.deckState ? this.deckHover : null;
      const deckDraw = hov ? this.draws.find((dr) => dr.mesh === this.deckMesh) : null;
      const gp = hov && deckDraw ? this.glassOf(3) : null;
      if (hov && deckDraw && gp) {
        if (!this.hoverBind || this.hoverBind.gen !== this.bindGen || this.hoverBind.hdr !== hdr || this.hoverBind.mb !== mb)
          this.hoverBind = {
            g: this.device.createBindGroup({
              layout: gp.getBindGroupLayout(0),
              entries: [
                ...this.shipEntries!.filter((e) => [0, 1, 2, 3, 12, 16, 22, 27, 41, 42, 43].includes(e.binding)),
                { binding: 10, resource: hdr.createView() },
                { binding: 11, resource: { buffer: mb } },
              ],
            }),
            gen: this.bindGen,
            hdr,
            mb,
          };
        rp.setPipeline(gp);
        rp.setBindGroup(0, this.hoverBind.g);
        rp.setVertexBuffer(0, this.deckMesh!.vbuf);
        rp.setIndexBuffer(this.deckMesh!.ibuf, "uint32");
        for (const ob of hov) for (const [first, n] of this.deckState!.runs.get(ob) ?? []) rp.drawIndexed(n, 1, first, 0, deckDraw.inst);
      }
      // the cabin (its own shader), then its glass, over the cabin and the view
      if (this.inCabin && this.cockpit) {
        if (!this.cabinBinds || this.cabinBinds.gen !== this.bindGen) {
          const make = (layout: GPUBindGroupLayout) =>
            this.device.createBindGroup({
              layout,
              entries: [
                ...this.shipEntries!.filter((e) => [0, 1, 2, 3, 7, 8, 12].includes(e.binding)),
                { binding: 17, resource: this.screenTexture().createView() },
                { binding: 20, resource: { buffer: this.ctlBuf! } },
                { binding: 21, resource: this.placardTexture().createView() },
              ],
            });
          this.cabinBinds = {
            gen: this.bindGen,
            cabin: make(this.pipes.cabin.getBindGroupLayout(0)),
            glass: make(this.pipes.glass.getBindGroupLayout(0)),
            ctl: make(this.pipes.ctl.getBindGroupLayout(0)),
          };
        }
        rp.setVertexBuffer(0, this.cockpit.mesh.vbuf);
        rp.setIndexBuffer(this.cockpit.mesh.ibuf, "uint32");
        // (the solid triangles, then the glass's — the last of the indices)
        const ck = this.cockpit;
        rp.setPipeline(this.pipes.cabin);
        rp.setBindGroup(0, this.cabinBinds.cabin);
        rp.drawIndexed(ck.solid, 1, 0, 0, 0);
        // (its controls, their moving parts posed — before the glass, which blends over all)
        rp.setPipeline(this.pipes.ctl);
        rp.setBindGroup(0, this.cabinBinds.ctl);
        rp.setVertexBuffer(0, ck.controls.vbuf);
        rp.setIndexBuffer(ck.controls.ibuf, "uint32");
        rp.drawIndexed(ck.controls.count, 1, 0, 0, 0);
        rp.setVertexBuffer(0, ck.mesh.vbuf);
        rp.setIndexBuffer(ck.mesh.ibuf, "uint32");
        rp.setPipeline(this.pipes.glass);
        rp.setBindGroup(0, this.cabinBinds.glass);
        rp.drawIndexed(ck.mesh.count - ck.solid, 1, ck.solid, 0, 0);
      }
      rp.end();
    }
    // (the flown craft's own opaque parts alone — from the cockpit: the next frame's rays they hide not traced)
    // (and, within, what the scene's lights are hidden by — a runway's through the panel: lampVs —, in this very frame)
    const masked = !!v.inside && !!v.glares?.length;
    let lampMask: { tex: GPUTexture; rect: readonly number[] } | null = null;
    if ((v.ownMask || masked) && this.flown && this.draws.some((dr) => dr.inst === 0)) {
      if (!res.own || res.own.w !== bw || res.own.h !== bh) {
        const old = res.own?.tex;
        if (old) this.device.queue.onSubmittedWorkDone().then(() => old.destroy());
        res.own = {
          tex: this.device.createTexture({
            size: [bw, bh],
            format: "r8unorm",
            // (COPY_SRC: read under the traffic's labels — renderer labelProbeFor)
            usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC,
          }),
          w: bw,
          h: bh,
          rect: [x0, y0, bw, bh],
          pose: [],
          valid: false,
        };
      }
      this.ownBind ??= this.device.createBindGroup({
        layout: this.pipes.ownMask.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: this.uniform } },
          { binding: 12, resource: { buffer: this.instBuf } },
        ],
      });
      const mp = enc.beginRenderPass(
        this.pass("ship: own mask", {
          colorAttachments: [{ view: res.own.tex.createView(), loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 0] }],
        }),
      );
      mp.setPipeline(this.pipes.ownMask);
      mp.setBindGroup(0, this.ownBind);
      // (the A320's flight deck too: its own instance)
      for (const dr of this.draws) {
        if (dr.inst !== 0 && dr.mesh !== this.deckMesh) continue;
        // (debugSkip "own", a measure: the mask cleared, not drawn — what its redraw of the mesh costs)
        if (this.debugSkip.has("own")) continue;
        mp.setVertexBuffer(0, dr.mesh.vbuf);
        mp.setIndexBuffer(dr.mesh.ibuf, "uint32");
        if (dr.runs) drawRuns(mp, dr.runs, dr.inst);
        else mp.drawIndexed(dr.cabin ? this.cockpit!.solid : (dr.mesh.solid ?? dr.mesh.count), 1, 0, 0, dr.inst);
      }
      mp.end();
      res.own.rect = [x0, y0, bw, bh];
      res.own.pose = ownPose(v.look, v.fov, v.mount);
      res.own.valid = !!v.ownMask;
      this.ownDrawn ||= !!v.ownMask;
      if (masked) lampMask = res.own;
    } else if (res.own) res.own.valid = false;
    if (this.lampCount > 0)
      this.device.queue.writeBuffer(
        this.uniform,
        LAMPS_AT + 8,
        new Float32Array(lampMask ? [1 + lampMask.rect[0]!, lampMask.rect[1]!] : [0, 0]),
      );
    const re = this.reOn;
    const trails = this.trailCount > 0;
    // (from the cabin, its walls hide them: not drawn)
    const lamps = this.lampCount > 0 && !this.inCabin;
    if ((jets || re.glow || re.sheath || trails || lamps) && !this.debugSkip.has("plume")) {
      const B = this.plumeBinds!;
      // (what hides the flames and the plasma: the hull — from inside, the cabin's walls, not its glass)
      const occl =
        this.inCabin && this.cockpit ? { m: this.cockpit.mesh, n: this.cockpit.solid } : { m: mesh, n: mesh.solid ?? mesh.count };
      if (re.sheath) {
        const dp = enc.beginRenderPass(
          this.pass("ship: hull distance", {
            colorAttachments: [{ view: res.hullDist.createView(), loadOp: "clear", storeOp: "store", clearValue: [60000, 0, 0, 0] }],
            depthStencilAttachment: {
              view: res.plumeDepth.createView(),
              depthClearValue: 1,
              depthLoadOp: "clear",
              depthStoreOp: "discard",
            },
          }),
        );
        dp.setPipeline(this.pipes.dist);
        dp.setBindGroup(0, B.dist);
        dp.setVertexBuffer(0, occl.m.vbuf);
        dp.setIndexBuffer(occl.m.ibuf, "uint32");
        dp.drawIndexed(occl.n);
        // (its flight deck: the plasma stops at what stands before the windows — the panels, the head-up displays)
        const deck = this.draws.find((dr) => dr.mesh === this.deckMesh);
        if (deck) {
          dp.setVertexBuffer(0, deck.mesh.vbuf);
          dp.setIndexBuffer(deck.mesh.ibuf, "uint32");
          if (deck.runs) drawRuns(dp, deck.runs, deck.inst);
          else dp.drawIndexed(deck.mesh.solid ?? deck.mesh.count, 1, 0, 0, deck.inst);
        }
        dp.end();
      }
      const pp = enc.beginRenderPass(
        this.pass("ship: thrusters and plasma", {
          colorAttachments: [{ view: res.plume.createView(), loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 0] }],
          depthStencilAttachment: { view: res.plumeDepth.createView(), depthClearValue: 1, depthLoadOp: "clear", depthStoreOp: "discard" },
        }),
      );
      // (the lamps alone: hidden by rays — writeUniform —, the hull's depth not needed)
      // (debugSkip "plume-occl", "plume-jets", "trails", "lamps" — measures: the pass's parts one at a time)
      if ((jets || re.glow || re.sheath || trails) && !this.debugSkip.has("plume-occl")) {
        pp.setPipeline(this.pipes.hullDepth);
        pp.setBindGroup(0, B.hullDepth);
        // Every rendered opaque airframe occludes trails in this pass. sceneDepth is
        // composed only afterwards, so testing it alone cannot hide trails behind traffic.
        for (const dr of this.draws) {
          const own = this.flown && dr.inst === 0;
          const hull = own ? occl.m : dr.mesh;
          pp.setVertexBuffer(0, hull.vbuf);
          pp.setIndexBuffer(hull.ibuf, "uint32");
          pp.drawIndexed(own ? occl.n : dr.cabin ? this.cockpit!.solid : (hull.solid ?? hull.count), 1, 0, 0, dr.inst);
        }
      }
      // (the flames' groups with this target's occlusion depth — 25 Nov 2026: their march ends at the scene)
      if (this.jetCount > 0 && (!res.plumeBind || res.plumeBind.gen !== this.bindGen || res.plumeBind.mb !== mb)) {
        const withDepth = (p: GPURenderPipeline) =>
          this.device.createBindGroup({
            layout: p.getBindGroupLayout(0),
            entries: [
              { binding: 0, resource: { buffer: this.uniform } },
              { binding: 9, resource: { buffer: this.jetBuf } },
              { binding: 1, resource: { buffer: this.shBuf } },
              ...this.aerialEntries(),
              { binding: 11, resource: { buffer: mb } },
            ],
          });
        res.plumeBind = { gen: this.bindGen, mb, out: withDepth(this.pipes.plume), in: withDepth(this.pipes.plumeIn) };
      }
      for (const inside of this.debugSkip.has("plume-jets") || !res.plumeBind ? [] : [false, true]) {
        pp.setPipeline(inside ? this.pipes.plumeIn : this.pipes.plume);
        pp.setBindGroup(0, inside ? res.plumeBind!.in : res.plumeBind!.out);
        for (let i = 0; i < this.jetCount; i++) if (this.jetInside[i] === inside) pp.draw(36, 1, 0, i);
      }
      if (trails && !this.debugSkip.has("trails")) {
        if (!res.trailBind || res.trailMoments !== mb || res.trailGen !== this.bindGen) {
          res.trailBind = this.device.createBindGroup({
            layout: this.pipes.trail.getBindGroupLayout(0),
            entries: [
              { binding: 0, resource: { buffer: this.uniform } },
              { binding: 1, resource: { buffer: this.shBuf } },
              { binding: 11, resource: { buffer: mb } },
              { binding: 19, resource: { buffer: this.trailBuf } },
              ...this.aerialEntries(),
            ],
          });
          res.trailMoments = mb;
          res.trailGen = this.bindGen;
        }
        pp.setPipeline(this.pipes.trail);
        pp.setBindGroup(0, res.trailBind);
        pp.draw(6, this.trailCount);
      }
      if (lamps && !this.debugSkip.has("lamps")) {
        const own = lampMask?.tex ?? this.ownMaskDummy();
        if (!res.lampBind || res.lampMoments !== mb || res.lampGen !== this.bindGen || res.lampOwn !== own) {
          res.lampBind = this.device.createBindGroup({
            layout: this.pipes.lamp.getBindGroupLayout(0),
            entries: [
              { binding: 0, resource: { buffer: this.uniform } },
              { binding: 11, resource: { buffer: mb } },
              // (J3-2: the glare dimmed by the air — shipAir)
              { binding: 1, resource: { buffer: this.shBuf } },
              { binding: 31, resource: own.createView() },
              ...this.aerialEntries(),
            ],
          });
          res.lampMoments = mb;
          res.lampGen = this.bindGen;
          res.lampOwn = own;
        }
        pp.setPipeline(this.pipes.lamp);
        pp.setBindGroup(0, res.lampBind);
        pp.draw(6, this.lampCount);
      }
      if (re.glow && !this.inCabin) {
        pp.setPipeline(this.pipes.glow);
        pp.setBindGroup(0, B.glow);
        pp.setVertexBuffer(0, mesh.vbuf);
        pp.setIndexBuffer(mesh.ibuf, "uint32");
        pp.drawIndexed(mesh.count);
      }
      if (re.sheath) {
        res.sheathBind ??= this.device.createBindGroup({
          layout: this.pipes.sheath.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: this.uniform } },
            { binding: 18, resource: res.hullDist.createView() },
          ],
        });
        pp.setPipeline(this.pipes.sheath);
        pp.setBindGroup(0, res.sheathBind);
        pp.draw(36);
      }
      pp.end();
      res.plumeDirty = true;
    } else if (res.plumeDirty) {
      // (the flames out: their image cleared once)
      enc
        .beginRenderPass({
          colorAttachments: [{ view: res.plume.createView(), loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 0] }],
        })
        .end();
      res.plumeDirty = false;
    }
    // (PLAN-J1 J1-5: into the scene — its opaque pixels in the scene's colour, motion, identity and depth —, the rest for the display;
    // else its whole image for the display, as before)
    if (compose && sceneDepth && this.composePipes) this.encodeCompose(enc, hdr, res, compose, v, sceneDepth);
    else {
      enc.copyTextureToTexture({ texture: b.small }, { texture: res.resolved, origin: [x0, y0] }, [bw, bh]);
      if (res.sceneDirty) {
        enc
          .beginRenderPass({
            colorAttachments: [{ view: res.scene.createView(), loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 0] }],
          })
          .end();
        res.sceneDirty = false;
      }
    }
  }

  /**
   * PLAN-J1 J1-5 — the craft into the scene, before the history: its motion pass (outside it — from inside, the cockpit is under its
   * own mask, the history never read there: no history, the nearest), then over its box the composition (ship.wgsl composeColor,
   * composeSurface): where its image is opaque, its colour into `hdr`, its distance into the occlusion depth, its stars removed, its
   * motion (w 1) and identity into the scene's targets; its image for the display without them (their alpha kept), the in-scene mask.
   */
  private encodeCompose(enc: GPUCommandEncoder, hdr: GPUTexture, res: ShipTargetRes, c: ShipCompose, v: ShipView, sceneDepth: GPUBuffer) {
    const P = this.composePipes!;
    const b = res.box!;
    const [x0, y0, bw, bh] = res.rect;
    const d = this.device;
    // (debugSkip "motion", a measure: its motion pass left out — the composition then writes none)
    const drawMotion = (!v.inside || !!v.fine) && !this.debugSkip.has("motion");
    this.writePrevPoses(c.frame);
    for (let rep = drawMotion ? this.debugRepeat.motion : -1; rep >= 0; rep--) {
      this.motionBind ??= d.createBindGroup({
        layout: P.motion.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: this.uniform } },
          { binding: 12, resource: { buffer: this.instBuf } },
          { binding: 30, resource: { buffer: this.prevPoseBuf } },
        ],
      });
      const mp = enc.beginRenderPass(
        this.pass("ship: motion", {
          colorAttachments: [{ view: b.mot.createView(), loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 0] }],
          depthStencilAttachment: { view: b.motDepth.createView(), depthClearValue: 0, depthLoadOp: "clear", depthStoreOp: "discard" },
        }),
      );
      mp.setPipeline(P.motion);
      mp.setBindGroup(0, this.motionBind);
      const cutB = this.cutBindsNow();
      let cutNow = false;
      for (const dr of this.draws) {
        // (a mesh holding a cut or faded GIS material: its own pipeline — G4-3D)
        const cut = !!(dr.mesh.cut && cutB);
        if (cut !== cutNow) {
          mp.setPipeline(cut ? this.cutPipes!.motion : P.motion);
          mp.setBindGroup(0, cut ? cutB!.motion : this.motionBind);
          cutNow = cut;
        }
        mp.setVertexBuffer(0, dr.mesh.vbuf);
        mp.setIndexBuffer(dr.mesh.ibuf, "uint32");
        // (what is in the field alone, as the image drew it)
        if (dr.runs) drawRuns(mp, dr.runs, dr.inst);
        else mp.drawIndexed(dr.cabin ? this.cockpit!.solid : (dr.mesh.solid ?? dr.mesh.count), 1, 0, 0, dr.inst);
      }
      mp.end();
    }
    const motion = c.motion && c.motion.width === res.w && c.motion.height === res.h ? c.motion : null;
    const ident = c.identity && c.identity.width === res.w && c.identity.height === res.h ? c.identity : null;
    const deck = this.draws.find((dr) => dr.mesh === this.deckMesh)?.inst ?? 0;
    const flags = (drawMotion ? 1 : 0) | (motion ? 2 : 0) | (ident ? 4 : 0) | (v.fine ? 8 : 0) | (deck << 8);
    d.queue.writeBuffer(this.composeBuf, 0, new Uint32Array([x0, y0, bw, bh, res.w, res.h, flags, this.craftGen]));
    this.composeDummies ??= {
      motion: d.createTexture({ size: [1, 1], format: "rgba16float", usage: GPUTextureUsage.STORAGE_BINDING }),
      ident: d.createTexture({ size: [1, 1], format: "r32uint", usage: GPUTextureUsage.STORAGE_BINDING }),
    };
    const mt = motion ?? this.composeDummies.motion,
      it = ident ?? this.composeDummies.ident;
    const key = `${this.texId(hdr)}.${this.texId(mt)}.${this.texId(it)}.${this.bufId(sceneDepth)}.${this.bufId(c.stars)}`;
    // (its image for the display whole, the in-scene mask cleared: the composition writes only where it goes into the scene)
    enc.copyTextureToTexture({ texture: b.small }, { texture: res.resolved, origin: [x0, y0] }, [bw, bh]);
    enc
      .beginRenderPass({
        colorAttachments: [{ view: res.scene.createView(), loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 0] }],
      })
      .end();
    if (b.compose?.key !== key) {
      const common = [
        { binding: 31, resource: b.small.createView() },
        { binding: 32, resource: b.mot.createView() },
        { binding: 33, resource: { buffer: this.composeBuf } },
      ];
      b.compose = {
        key,
        color: d.createBindGroup({
          layout: P.color.getBindGroupLayout(0),
          entries: [
            ...common,
            { binding: 34, resource: hdr.createView({ baseMipLevel: 0, mipLevelCount: 1 }) },
            { binding: 35, resource: res.resolved.createView() },
            { binding: 36, resource: res.scene.createView() },
            { binding: 37, resource: { buffer: sceneDepth } },
            { binding: 38, resource: { buffer: c.stars } },
            { binding: 39, resource: mt.createView() },
          ],
        }),
        surface: d.createBindGroup({
          layout: P.surface.getBindGroupLayout(0),
          entries: [...common, { binding: 40, resource: it.createView() }],
        }),
      };
    }
    const cp = enc.beginComputePass(this.pass("ship: into the scene"));
    cp.setPipeline(P.color);
    cp.setBindGroup(0, b.compose.color);
    cp.dispatchWorkgroups(Math.ceil(bw / 8), Math.ceil(bh / 8));
    if (ident) {
      cp.setPipeline(P.surface);
      cp.setBindGroup(0, b.compose.surface);
      cp.dispatchWorkgroups(Math.ceil(bw / 8), Math.ceil(bh / 8));
    }
    cp.end();
    res.sceneDirty = true;
    this.composed = true;
  }

  /** the frame before's poses for this frame's instances (matched by key; none when the last frame drew none), then this frame's
   *  kept for the next */
  private writePrevPoses(frame: number) {
    const out = this.prevPoseData;
    const n = Math.min(this.instKeys.length, MAX_INST);
    const cont = this.poseFrame === frame - 1;
    out.fill(0, 0, 4 + n * 16);
    out.set(this.prevProj, 0);
    for (let i = 0; i < n; i++) {
      const m = cont ? this.prevModels.get(this.instKeys[i]!) : undefined;
      if (m) out.set(m, 4 + i * 16);
    }
    this.device.queue.writeBuffer(this.prevPoseBuf, 0, out, 0, 4 + n * 16);
    const next = new Map<string, Float32Array>();
    for (let i = 0; i < n; i++) next.set(this.instKeys[i]!, this.instData.slice(i * INST_FLOATS, i * INST_FLOATS + 16));
    this.prevModels = next;
    // (G4-3D, animations: the moving parts' maps the frame before, GIS_NODES records after this frame's — the same object by its key
    // and its count; else this frame's, no motion)
    const nextNodes = new Map<string, Float32Array>();
    for (const g of this.gisNodesNow) {
      const key = this.instKeys[g.i]!;
      const now = this.instData.slice(g.base * INST_FLOATS, (g.base + g.n) * INST_FLOATS);
      const before = cont ? this.prevNodes.get(key) : undefined;
      // (debugSkip "gis-anim-motion": the frame before's taken as this one's — the parts' own motion left out of the motion pass, a
      // witness)
      const b = before && before.length === now.length && !this.debugSkip.has("gis-anim-motion") ? before : now;
      this.instData.set(b, (g.base + GIS_NODES) * INST_FLOATS);
      this.device.queue.writeBuffer(this.instBuf, (g.base + GIS_NODES) * INST_FLOATS * 4, b as Float32Array<ArrayBuffer>);
      nextNodes.set(key, now);
    }
    this.prevNodes = nextNodes;
    if (this.lastCam) this.prevProj = [this.lastCam.tanX, this.lastCam.tanY];
    this.poseFrame = frame;
  }
  private ids = new WeakMap<object, number>();
  private idNext = 0;
  private texId(t: GPUTexture) {
    let n = this.ids.get(t);
    if (n === undefined) this.ids.set(t, (n = ++this.idNext));
    return n;
  }
  private bufId(b: GPUBuffer) {
    return this.texId(b as unknown as GPUTexture);
  }

  /** the flown craft's own opaque parts drawn by the last encodeShip (its early returns: not) */
  ownDrawn = false;
  /** (PLAN-J1 J1-5) the last encodeShip put the craft into the scene (its `compose`): the display and the bloom composite only its
   *  edges and its glass, the scene's motion target has its pixels */
  composed = false;
  /** the composition's pipelines, once compiled (null: the display composites the whole craft, as before) */
  private composePipes: { motion: GPURenderPipeline; color: GPUComputePipeline; surface: GPUComputePipeline } | null = null;
  /** whether the composition can run (its pipelines compiled) */
  get composeReady() {
    return !!this.composePipes;
  }
  private composeBuf: GPUBuffer;
  private prevPoseBuf: GPUBuffer;
  private prevPoseData = new Float32Array(4 + MAX_INST * 16);
  /** each instance's key this frame (writeUniform): the flown craft's by its vessel and mount, the others' by kind and rank */
  private instKeys: string[] = [];
  /** the key of the instance drawn `i`th at the last frame (`<mesh id>#<n>`; the identity's craft instance — surfaceAt's `craft`):
   *  a click on a GIS object finds its feature by it (gis/models3d.ts featureOfInstance) */
  instanceKey(i: number): string | null {
    return this.instKeys[i] ?? null;
  }
  /** the frame before's craft → camera maps by key, its projection's half tangents, its frame's number */
  private prevModels = new Map<string, Float32Array>();
  private prevProj: [number, number] = [1, 1];
  private poseFrame = -2;
  /** the craft's generation (the identity's 12 bits — surface-id.ts craftSurfaceId): a new flown craft or mount, a new one */
  craftGen = 0;
  private craftKey = "";
  private motionBind: GPUBindGroup | null = null;
  private composeDummies: { motion: GPUTexture; ident: GPUTexture } | null = null;
  /** The flown craft's own opaque parts as the last frame drew them for this image (encodeShip's ownMask), or null. */
  ownMaskOf(hdr: GPUTexture) {
    const o = this.targets.get(hdr)?.own;
    return o?.valid ? o : null;
  }
  private ownDummy?: GPUTexture;
  /** a 1 × 1 empty mask (bound while none is drawn) */
  ownMaskDummy() {
    return (this.ownDummy ??= this.device.createTexture({ size: [1, 1], format: "r8unorm", usage: GPUTextureUsage.TEXTURE_BINDING }));
  }
  private ownBind?: GPUBindGroup;

  /** Frees the per-target buffers of a destroyed HDR texture. */
  forget(hdr: GPUTexture) {
    const r = this.targets.get(hdr);
    if (!r) return;
    r.resolved.destroy();
    r.scene.destroy();
    r.plume.destroy();
    r.plumeDepth.destroy();
    r.hullDist.destroy();
    if (r.box) [r.box.color, r.box.depth, r.box.small, r.box.mot, r.box.motDepth].forEach((t) => t.destroy());
    r.own?.tex.destroy();
    this.targets.delete(hdr);
  }
}
