import { readPng } from "./png";

// Fixed crop above the horizon in the 1280×800 backlit tower probe.
// Compare only consecutive stills of that view. Exposure is recorded separately.
export function cloudStability(frames: Float32Array[], width: number, height: number) {
  if (width < 5 || height < 5 || frames.length < 2 || frames.some((f) => f.length !== width * height))
    throw Error("Invalid cloud sequence");
  let temporal = 0,
    spatial = 0,
    sum = 0,
    sum2 = 0,
    n = 0;
  for (let y = 2; y < height - 2; y++)
    for (let x = 2; x < width - 2; x++) {
      const p = y * width + x;
      let mean = 0;
      for (let i = 0; i < frames.length; i++) {
        const f = frames[i]!,
          v = f[p]!;
        if (i) temporal += Math.abs(v - frames[i - 1]![p]!);
        spatial += Math.abs(v - (f[p - 2]! + f[p + 2]! + f[p - 2 * width]! + f[p + 2 * width]!) / 4);
        mean += v;
      }
      mean /= frames.length;
      n++;
      sum += mean;
      sum2 += mean * mean;
    }
  return {
    temporal: temporal / n / (frames.length - 1),
    spatial: spatial / n / frames.length,
    mean: sum / n,
    contrast: Math.sqrt(Math.max(0, sum2 / n - (sum / n) ** 2)),
  };
}

export async function cloudEdgeStats(dir: string) {
  const frames: Float32Array[] = [];
  for (let k = 0; k < 5; k++) {
    const { width, height, channels, data } = readPng(await Bun.file(`${dir}/edge-${k}.png`).bytes());
    if (width !== 1280 || height !== 800) throw Error("FORM_EDGES requires the local 1280×800 viewport");
    const crop = new Float32Array(1084 * 319);
    let p = 0;
    for (let y = 63; y < 382; y++)
      for (let x = 98; x < 1182; x++) {
        const i = (y * width + x) * channels;
        crop[p++] = 0.213 * data[i]! + 0.715 * data[i + 1]! + 0.072 * data[i + 2]!;
      }
    frames.push(crop);
  }
  return cloudStability(frames, 1084, 319);
}
