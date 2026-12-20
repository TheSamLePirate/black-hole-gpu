// The monuments made from open-licence models (docs/MONUMENTS.md): each a Sketchfab model under CC BY 4.0 (its title, author and
// page in assets/monument-sources/<source>.json, credited in its placemark), read by the game's reader, its pictures baked into
// colours, simplified, scaled to its documented size and set on its OSM footprint (import.ts). Fetched by hand like the Eiffel
// Tower's: the sources are not in the repository, the KMZ built from them is.
import { importModel } from "../import";
import { circle, type Mesh, rect, star } from "../mesh";
import { mat } from "../parts";
import type { MonumentSpec } from "../spec";

const white = (M: Mesh) => M.mat({ name: "imported", rgb: [255, 255, 255], twoSided: true });

const luma = (c: number[]) => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;

export const bigBen: MonumentSpec = {
  id: "elizabeth-tower",
  name: "Elizabeth Tower (Big Ben)",
  nameFr: "Tour Elizabeth (Big Ben)",
  place: "London, United Kingdom",
  wikidata: "Q41225",
  osm: "way/123557148",
  at: { lat: 51.50073, lon: -0.12463 },
  front: 0,
  height: 96,
  source: "big-ben",
  sources: "UK Parliament: 96 m (316 ft) to the finial, 12 m square, the four clock dials 7 m across at 55 m.",
  limits:
    "The Palace of Westminster it stands at the corner of is the game's buildings; its gilding and dials are colours, not lit at night.",
  build: (M) => importModel(M, white(M), { file: "big-ben.glb", triangles: 30000, height: 96 }).then(() => {}),
};

export const liberty: MonumentSpec = {
  id: "statue-of-liberty",
  name: "Statue of Liberty",
  nameFr: "Statue de la Liberté",
  place: "Liberty Island, New York, United States",
  wikidata: "Q9202",
  osm: "way/32965412",
  at: { lat: 40.68925, lon: -74.0445 },
  heading: 0,
  height: 93,
  source: "liberty",
  mask: "foot",
  sources:
    "NPS: heel to torch 151 ft 1 in (46.05 m), pedestal 89 ft (27.13 m), foundation 65 ft (19.8 m): ground to torch 305 ft 1 in (93 m); the pedestal 62 ft square at its foot, the foundation 91 ft; Fort Wood an eleven-pointed star. The statue faces south-east, towards the Narrows.",
  limits:
    "The statue is the open model; its pedestal, foundation and the star fort are modelled from their dimensions (the fort's points approached).",
  build: async (M) => {
    const stone = mat(M, "granitePink", { name: "pedestal-granite", rgb: [196, 186, 172] });
    const concrete = mat(M, "concrete", { name: "foundation", rgb: [182, 178, 168] });
    const fort = mat(M, "granite", { name: "fort-wood", rgb: [150, 140, 126] });
    const lawn = mat(M, "grass");
    // Fort Wood: an eleven-pointed star 6 m high, a lawn inside
    M.prism(fort, star(11, 48.5, 34.6), 0, 6.5);
    M.prism(lawn, circle(31, 44), 6.5, 6.7);
    // the foundation: 27.7 m square at its foot, 20.3 m at its top (19.8 m)
    M.taper(concrete, rect(1, 1), [
      [0, 27.7],
      [19.8, 20.3],
    ]);
    // the pedestal: its foot, its die with the loggias, its cornice and balcony, its parapet (19.8 → 46.9 m)
    const z0 = 19.8;
    M.taper(stone, rect(1, 1), [
      [z0, 18.9],
      [z0 + 6, 17.2],
      [z0 + 6, 15.6],
      [z0 + 19.5, 15.0],
      [z0 + 19.5, 17.2],
      [z0 + 21.5, 17.2],
      [z0 + 21.5, 14.2],
      [z0 + 27.1, 13.4],
    ]);
    // the statue, its own little plinth left out, facing south-east
    await importModel(M, white(M), {
      file: "liberty.glb",
      triangles: 36000,
      height: 46.05,
      dropBelow: 0.035,
      turn: LIBERTY_TURN,
      lift: z0 + 27.1,
    });
  },
};
/** the statue's turn so that it faces south-east (its model faces about 220°, read from its torch beside its chest; the placemark
 * is not turned: the star is symmetric) */
const LIBERTY_TURN = 85;

export const christ: MonumentSpec = {
  id: "christ-the-redeemer",
  name: "Christ the Redeemer",
  nameFr: "Christ Rédempteur",
  place: "Corcovado, Rio de Janeiro, Brazil",
  wikidata: "Q79961",
  at: { lat: -22.95192, lon: -43.21049 },
  heading: 110,
  height: 38,
  source: "christ",
  mask: "off",
  sources: "Santuário Cristo Redentor: the statue 30 m, its pedestal 8 m, its arms 28 m across; it looks east-south-east over the bay.",
  limits: "The summit's terrace and chapel are the game's ground; its bearing is approached.",
  build: (M) => importModel(M, white(M), { file: "christ.glb", triangles: 24000, height: 38 }).then(() => {}),
};

export const brandenburg: MonumentSpec = {
  id: "brandenburg-gate",
  name: "Brandenburg Gate",
  nameFr: "Porte de Brandebourg",
  place: "Berlin, Germany",
  wikidata: "Q82425",
  osm: "way/518071791",
  at: { lat: 52.51628, lon: 13.3777 },
  front: 90,
  fitZ: [16, 20],
  height: 26,
  source: "brandenburg",
  sources: "Berlin.de: 26 m to the Quadriga, 65.5 m wide with its guardhouses, 11 m deep; the Quadriga faces east, over Pariser Platz.",
  limits: "Its sandstone and the Quadriga's copper are colours.",
  build: (M) => importModel(M, white(M), { file: "brandenburg.glb", triangles: 30000, height: 26, turn: 180 }).then(() => {}),
};

export const taj: MonumentSpec = {
  id: "taj-mahal",
  name: "Taj Mahal",
  nameFr: "Taj Mahal",
  place: "Agra, India",
  wikidata: "Q9141",
  osm: "way/375257537",
  at: { lat: 27.17502, lon: 78.04215 },
  front: 180,
  height: 73,
  source: "taj",
  sources:
    "ASI: 73 m to the finial over the garden, the plinth 95 m square and 7 m high, four minarets 40 m; it faces south, towards its garden.",
  limits: "The garden, its pools, the mosque and the guest house beside it are not modelled.",
  build: (M) => importModel(M, white(M), { file: "taj.glb", triangles: 40000, height: 73 }).then(() => {}),
};

export const pisa: MonumentSpec = {
  id: "leaning-tower-of-pisa",
  name: "Leaning Tower of Pisa",
  nameFr: "Tour de Pise",
  place: "Pisa, Italy",
  wikidata: "Q39054",
  osm: "relation/12982355",
  at: { lat: 43.72303, lon: 10.39659 },
  heading: 0,
  height: 56.7,
  source: "pisa",
  sources:
    "Opera della Primaziale Pisana: 55.86 m on the low side, 56.67 m on the high side; leaning 3.97° to the south (since 2001's works).",
  limits: "Its marble's shades are approached.",
  build: (M) =>
    importModel(M, M.mat({ name: "marble", rgb: [242, 238, 228], twoSided: true }), {
      file: "pisa.glb",
      triangles: 30000,
      height: 56.7,
      tiltX: 3.97,
    }).then(() => {}),
};

export const hagia: MonumentSpec = {
  id: "hagia-sophia",
  name: "Hagia Sophia",
  nameFr: "Sainte-Sophie",
  place: "Istanbul, Türkiye",
  wikidata: "Q12506",
  osm: "way/109862851",
  at: { lat: 41.00852, lon: 28.97998 },
  front: 270,
  height: 60,
  source: "hagia",
  sources: "Its dome 55.6 m high and 31 m across, four minarets about 60 m; the narthex and its doors on the west.",
  limits: "Its outbuildings and tombs are approached.",
  build: (M) => importModel(M, white(M), { file: "hagia.glb", triangles: 40000, height: 60 }).then(() => {}),
};

export const sagrada: MonumentSpec = {
  id: "sagrada-familia",
  name: "Sagrada Família",
  nameFr: "Sagrada Família",
  place: "Barcelona, Spain",
  wikidata: "Q48435",
  osm: "relation/9194723",
  at: { lat: 41.40363, lon: 2.17436 },
  front: 135,
  height: 172.5,
  source: "sagrada",
  sources:
    "Basílica de la Sagrada Família: the tower of Jesus 172.5 m (topped out 2026), the nave 90 m long; the Glory façade south-east, the Nativity north-east.",
  limits: "The model shows the basilica as designed, its towers approached; its sculpture is in its shapes, not its colours.",
  build: (M) => importModel(M, white(M), { file: "sagrada.glb", triangles: 50000, height: 172.5, dropBelow: 0.015 }).then(() => {}),
};

export const cologne: MonumentSpec = {
  id: "cologne-cathedral",
  name: "Cologne Cathedral",
  nameFr: "Cathédrale de Cologne",
  place: "Cologne, Germany",
  wikidata: "Q4176",
  osm: "way/4532022",
  at: { lat: 50.94133, lon: 6.95812 },
  front: 270,
  height: 157.4,
  source: "cologne",
  sources: "Hohe Domkirche Köln: its two west towers 157.38 m, 144.5 m long, 86.5 m across the transept.",
  limits: "The model's sunset light is taken out (its colours turned to the sandstone's grey); its square is the game's ground.",
  build: (M) =>
    importModel(M, white(M), {
      file: "cologne.glb",
      triangles: 50000,
      height: 157.4,
      dropBelow: 0.03,
      recolour: (c) => {
        const l = Math.min(1, luma(c) * 1.6 + 0.03);
        return [l * 0.92, l * 0.9, l * 0.86];
      },
    }).then(() => {}),
};

export const basil: MonumentSpec = {
  id: "saint-basils-cathedral",
  name: "Saint Basil's Cathedral",
  nameFr: "Cathédrale Saint-Basile",
  place: "Moscow, Russia",
  wikidata: "Q129846",
  osm: "relation/3030568",
  at: { lat: 55.75253, lon: 37.62308 },
  front: 0,
  height: 65,
  source: "basil",
  sources: "Its central tent 65 m high over nine churches, their painted onion domes.",
  limits: "The model's display rock and trees are left out.",
  build: (M) =>
    importModel(M, white(M), {
      file: "basil.glb",
      triangles: 40000,
      height: 65,
      dropBelow: 0.2,
      keep: (_x, _y, _z, c) => !(c[1]! > c[0]! * 1.4 && c[1]! > c[2]! * 1.4),
    }).then(() => {}),
};

export const burj: MonumentSpec = {
  id: "burj-khalifa",
  name: "Burj Khalifa",
  nameFr: "Burj Khalifa",
  place: "Dubai, United Arab Emirates",
  wikidata: "Q12495",
  osm: "way/446646206",
  at: { lat: 25.19714, lon: 55.27437 },
  heading: 5,
  height: 828,
  source: "burj",
  budget: 60000,
  sources: "Emaar / CTBUH: 828 m to the tip, 163 floors; its Y plan of three wings stepping back in 27 setbacks to the spire.",
  limits: "Its podium and the hotel beside it are the game's buildings.",
  build: (M) => importModel(M, white(M), { file: "burj.glb", triangles: 45000, height: 828 }).then(() => {}),
};

export const arc: MonumentSpec = {
  id: "arc-de-triomphe",
  name: "Arc de Triomphe",
  nameFr: "Arc de Triomphe",
  place: "Paris, France",
  wikidata: "Q64436",
  osm: "way/226413508",
  at: { lat: 48.87378, lon: 2.29504 },
  front: 112,
  height: 49.5,
  source: "arc",
  sources:
    "Centre des monuments nationaux: 49.54 m high, 44.82 m wide, 22.21 m deep; its great arch 29.19 m high and 14.62 m wide; it faces the Champs-Élysées (east-south-east).",
  limits: "Its sculpted groups are in the model's shapes; its plan scaled to the documented width and depth.",
  build: (M) => importModel(M, white(M), { file: "arc.glb", triangles: 20000, height: 49.5, size: [44.8, 22.2] }).then(() => {}),
};

export const stonehenge: MonumentSpec = {
  id: "stonehenge",
  name: "Stonehenge",
  nameFr: "Stonehenge",
  place: "Wiltshire, United Kingdom",
  wikidata: "Q39671",
  at: { lat: 51.178882, lon: -1.826215 },
  heading: 0,
  height: 7.3,
  source: "stonehenge",
  mask: "off",
  sources:
    "English Heritage: the sarsen circle 33 m across, its stones 4.1 m high under their lintels; the great trilithon's tallest stone 7.3 m above the ground.",
  limits: "The bank and ditch around it and the Heel Stone are the game's ground; the scanned stones are simplified.",
  build: (M) =>
    importModel(M, white(M), {
      file: "stonehenge.glb",
      triangles: 30000,
      height: 7.3,
      dropMaterials: /^Perimeter$/,
      // the scanned ground's grass (olive: its green well over its blue) left out, the stones kept
      keep: (_x, _y, z, c) => z > 0.3 || c[1]! < c[2]! * 1.6,
    }).then(() => {}),
};

export const sydney: MonumentSpec = {
  id: "sydney-opera-house",
  name: "Sydney Opera House",
  nameFr: "Opéra de Sydney",
  place: "Sydney, Australia",
  wikidata: "Q45178",
  osm: "relation/9596872",
  at: { lat: -33.85678, lon: 151.2153 },
  front: 350,
  height: 67,
  source: "sydney",
  sources:
    "Sydney Opera House Trust: its highest shell 67 m above the sea, 183 m long and 120 m wide on its podium; the Monumental Steps face south, to the city, its glazed foyers north over the harbour.",
  limits: "The harbour around it is the game's sea.",
  build: (M) =>
    importModel(M, white(M), {
      file: "sydney.glb",
      triangles: 45000,
      height: 67,
      // its point and its glazed foyers (the harbour end, north) to +y
      turn: 90,
      dropMaterials: /^(WATER|material_9|material_0|material)$/,
      // the shells' tiles cream-white, the podium's granite warm (the model's are tinted blue)
      recolour: (c) => {
        const l = luma(c);
        return l > 0.3 ? [0.86, 0.84, 0.77].map((v) => v * Math.min(1, 0.55 + l)) : [l * 1.5, l * 1.2, l * 1.0];
      },
    }).then(() => {}),
};

export const colosseum: MonumentSpec = {
  id: "colosseum",
  name: "Colosseum",
  nameFr: "Colisée",
  place: "Rome, Italy",
  wikidata: "Q10285",
  osm: "relation/1834818",
  at: { lat: 41.89026, lon: 12.49237 },
  front: 70,
  height: 48.5,
  source: "colosseum-b",
  sources:
    "Parco archeologico del Colosseo: an ellipse 189 × 156 m, its outer wall 48.5 m high in four orders; its long axis east-north-east.",
  limits:
    "It is shown whole: the outer ring's fallen southern half and the arena's exposed hypogeum are not; its plan scaled to the documented axes.",
  build: (M) =>
    importModel(M, M.mat({ name: "travertine", rgb: [236, 226, 206], twoSided: true }), {
      file: "colosseum-b.glb",
      triangles: 30000,
      height: 48.5,
      size: [156, 189],
    }).then(() => {}),
};

export const castillo: MonumentSpec = {
  id: "el-castillo",
  name: "El Castillo (Temple of Kukulcán)",
  nameFr: "El Castillo (temple de Kukulcán)",
  place: "Chichén Itzá, Yucatán, Mexico",
  wikidata: "Q1128327",
  osm: "relation/3370923",
  at: { lat: 20.68299, lon: -88.56864 },
  // (its stairs make its plan a cross: its axes taken from its OSM outline's, 6°)
  heading: 6,
  height: 30,
  source: "castillo",
  sources:
    "INAH: nine terraces 55.3 m square at the foot, 24 m high, its temple 6 m more (30 m); four stairs of 91 steps, the serpents' heads at the foot of the northern one.",
  limits: "Its limestone's weathering is a single tint.",
  build: (M) =>
    importModel(M, M.mat({ name: "limestone", rgb: [206, 198, 178], twoSided: true }), {
      file: "castillo.glb",
      triangles: 20000,
      height: 30,
    }).then(() => {}),
};

export const notreDame: MonumentSpec = {
  id: "notre-dame-de-paris",
  name: "Notre-Dame de Paris",
  nameFr: "Notre-Dame de Paris",
  place: "Paris, France",
  wikidata: "Q2981",
  osm: "way/201611261",
  at: { lat: 48.85294, lon: 2.34987 },
  front: 290,
  height: 96,
  source: "notre-dame-b",
  sources:
    "Its spire 96 m (rebuilt 2024), its two west towers 69 m; 128 m long, 48 m wide; the west front looks over the parvis, west-north-west.",
  limits: "Its roofs' lead and its stone are the model's colours.",
  build: (M) =>
    importModel(M, white(M), { file: "notre-dame-b.glb", triangles: 40000, height: 96, dropBelow: 0.025, turn: 90 }).then(() => {}),
};

export const heaven: MonumentSpec = {
  id: "temple-of-heaven",
  name: "Hall of Prayer for Good Harvests (Temple of Heaven)",
  nameFr: "Salle de prière pour les bonnes moissons (temple du Ciel)",
  place: "Beijing, China",
  wikidata: "Q125445",
  osm: "way/43921139",
  at: { lat: 39.88225, lon: 116.40662 },
  heading: 0,
  height: 38,
  source: "heaven",
  mask: "foot",
  sources:
    "The hall 38 m high and 36 m across, under three blue-tiled roofs, on a three-tiered marble terrace; its stairs on the north–south axis.",
  limits: "The grounds' walls and gates are not modelled; its painted beams are in its colours, approached.",
  build: (M) =>
    importModel(M, white(M), {
      file: "heaven.glb",
      triangles: 30000,
      height: 38,
      keep: (x, y, z) => z > 0.05 || Math.hypot(x - 0.5, y - 0.5) < 0.45,
    }).then(() => {}),
};

export const IMPORTED: MonumentSpec[] = [
  bigBen,
  liberty,
  christ,
  brandenburg,
  taj,
  pisa,
  hagia,
  sagrada,
  cologne,
  basil,
  burj,
  arc,
  stonehenge,
  sydney,
  colosseum,
  castillo,
  notreDame,
  heaven,
];
