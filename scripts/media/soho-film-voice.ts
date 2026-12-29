// The narrator of SOHO's film (soho-film.ts), in French: each shot's lines said once by Gemini 3.8 Flash TTS (« Algieba ») through OpenRouter — the
// key of .env, never written anywhere —, cut apart, their silence trimmed, then written down by Deepgram and checked against their text. The text
// alone is sent: asked for a tone, this model reads the request aloud. (2.5 Pro left requests unanswered, each holding the account for minutes —
// TARS's too —, 29 Dec 2026.) A take is kept until its text changes (takes.json); `--again <line>…` says some of them again.
//
//   bun scripts/media/soho-film-voice.ts [--slow] [--again perdue-echo-1 …]     (all of a shot's lines named: said in one breath)
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { FILM_SHOTS, lineName, shotSeconds } from "./soho-film";
import { SHORT } from "./soho-film-short";

const OUT = process.env.SOHO_VOICE ?? `${process.env.HOME}/Documents/DEV/soho-data/film/voix`;
mkdirSync(OUT, { recursive: true });
const again = process.argv.includes("--again") ? process.argv.slice(process.argv.indexOf("--again") + 1) : [];
const SLOW = process.argv.includes("--slow");
interface Take {
  text: string;
  s: number;
  heard: string;
  match: number;
}
const book = join(OUT, "takes.json");
const takes: Record<string, Take> = existsSync(book) ? await Bun.file(book).json() : {};
const plain = (x: string) =>
  x
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ");
/** the share of a text's words heard, in their order (figures left out: written otherwise) */
function heardShare(text: string, heard: string) {
  const a = plain(text);
  const b = plain(heard);
  const L = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) L[i]![j] = a[i - 1] === b[j - 1] ? L[i - 1]![j - 1]! + 1 : Math.max(L[i - 1]![j]!, L[i]![j - 1]!);
  return L[a.length]![b.length]! / a.length;
}
const run = (...a: string[]) => {
  const p = Bun.spawnSync(a);
  if (p.exitCode !== 0) throw Error(`${a[0]}: ${p.stderr.toString().slice(0, 300)}`);
  return p.stdout.toString() + p.stderr.toString();
};
interface Line {
  name: string;
  text: string;
}
const api = (u: string, headers: Record<string, string>, body: BodyInit) =>
  fetch(u, { method: "POST", headers, body, signal: AbortSignal.timeout(120_000) });
const lasts = (f: string) => Number(run("ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f));
/** a line said too fast or too slowly for a documentary brought nearer — its pitch kept —: 10 to 14.5 characters a second, a seventh slower or faster at most */
function pace(name: string, text: string) {
  const raw = join(OUT, `${name}.raw.wav`);
  const wav = join(OUT, `${name}.wav`);
  const rate = text.length / lasts(raw);
  const k = rate > 14.5 ? Math.max(0.86, 14.5 / rate) : text.length > 20 && rate < 10 ? Math.min(1.16, 10 / rate) : 1;
  run("ffmpeg", "-v", "error", "-y", "-i", raw, "-af", `atempo=${k.toFixed(4)}`, "-c:a", "pcm_s16le", wav);
  return lasts(wav);
}
/** some lines said in one breath, then cut apart where the words written down say each begins and ends */
async function say(lines: Line[], id: string) {
  // (« lentement »: said aloud too, before the first word — cut off with what comes before it)
  const text = (SLOW ? "[lentement] " : "") + lines.map((l) => l.text).join("\n\n");
  // (402: the account holds a request's most until it is done — waited for, not a refusal of this one)
  const ask = () =>
    api(
      "https://openrouter.ai/api/v1/audio/speech",
      { Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`, "Content-Type": "application/json" },
      JSON.stringify({ model: "google/gemini-3.8-flash-tts", input: text, voice: "Algieba", response_format: "pcm" }),
    );
  let r = await ask();
  for (let i = 0; i < 12 && [402, 429, 502, 503].includes(r.status); i++) {
    await Bun.sleep(1000 * Math.min(120, Number(r.headers.get("retry-after")) || 60));
    r = await ask();
  }
  if (!r.ok || (r.headers.get("content-type") ?? "").includes("json")) throw Error(`${id}: ${r.status} ${(await r.text()).slice(0, 120)}`);
  const pcm = join(OUT, `take-${id}.pcm`);
  const whole = join(OUT, `take-${id}.wav`);
  await Bun.write(pcm, await r.arrayBuffer());
  run(...["ffmpeg", "-v", "error", "-y", "-f", "s16le", "-ar", "24000", "-ac", "1", "-i", pcm, "-ar", "48000", whole]);
  await Bun.file(pcm).delete();
  const d = await api(
    "https://api.deepgram.com/v1/listen?model=nova-3&language=fr&smart_format=false",
    { Authorization: `Token ${process.env.DEEPGRAM_API_KEY}`, "Content-Type": "audio/wav" },
    Bun.file(whole),
  );
  if (!d.ok) throw Error(`${id}: not written down, ${d.status}`);
  const words = (
    ((await d.json()) as any).results.channels[0].alternatives[0].words as { word: string; start: number; end: number }[]
  ).flatMap((x) => plain(x.word).map((word) => ({ ...x, word })));
  // (the text's words set against those heard, in order: each line's first and last heard)
  const T = lines.flatMap((l, i) => plain(l.text).map((word) => ({ word, i })));
  const L = Array.from({ length: T.length + 1 }, () => new Uint16Array(words.length + 1));
  for (let a = T.length - 1; a >= 0; a--)
    for (let b = words.length - 1; b >= 0; b--)
      L[a]![b] = T[a]!.word === words[b]!.word ? L[a + 1]![b + 1]! + 1 : Math.max(L[a + 1]![b]!, L[a]![b + 1]!);
  const first = lines.map(() => words.length);
  const last = lines.map(() => -1);
  for (let a = 0, b = 0; a < T.length && b < words.length; ) {
    if (T[a]!.word === words[b]!.word) {
      const i = T[a]!.i;
      first[i] = Math.min(first[i]!, b);
      last[i] = Math.max(last[i]!, b);
      a++;
      b++;
    } else if (L[a + 1]![b]! >= L[a]![b + 1]!) a++;
    else b++;
  }
  const end = Number(run("ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", whole));
  for (const [i, l] of lines.entries()) {
    if (last[i]! < 0) {
      console.log(`✗ ${l.name}: not heard`);
      continue;
    }
    // (cut in the middle of the silence before it and after it, what is silent trimmed after)
    const f = first[i]!;
    const z = last[i]!;
    const a = f > 0 ? Math.max(words[f]!.start - 0.6, (words[f - 1]!.end + words[f]!.start) / 2) : 0;
    const b = z + 1 < words.length ? Math.min(words[z]!.end + 0.9, (words[z]!.end + words[z + 1]!.start) / 2) : end;
    const raw = join(OUT, `${l.name}.raw.wav`);
    run(
      ...["ffmpeg", "-v", "error", "-y", "-ss", a.toFixed(3), "-to", b.toFixed(3), "-i", whole, "-af"],
      "silenceremove=start_periods=1:start_threshold=-46dB:start_silence=0.06,areverse,silenceremove=start_periods=1:start_threshold=-46dB:start_silence=0.14,afade=t=in:d=0.05,areverse,afade=t=in:d=0.02,highpass=f=60",
      ...["-ar", "48000", "-c:a", "pcm_s16le", raw],
    );
    const s = pace(l.name, l.text);
    const heard = words
      .slice(f, z + 1)
      .map((x) => x.word)
      .join(" ");
    takes[l.name] = { text: l.text, s, heard, match: heardShare(l.text, heard) };
  }
  await Bun.write(book, `${JSON.stringify(takes, null, 1)}\n`);
  console.log(`${id}: ${lines.length} lines, ${end.toFixed(0)} s`);
}
const jobs = [...FILM_SHOTS, ...SHORT]
  .flatMap(({ name, shot }) => (shot.say ?? []).map(([, text], i) => ({ shot: name, name: lineName(name, i), text })))
  .filter((j) => again.includes(j.name) || takes[j.name]?.text !== j.text || !existsSync(join(OUT, `${j.name}.raw.wav`)));
// (a shot's lines together: longer takes, their pauses written « [long pause] », were not answered in five minutes and held the account, 29 Dec 2026)
const groups: { id: string; lines: typeof jobs }[] = [];
for (const j of jobs) {
  const g = groups.at(-1);
  if (g && g.lines[0]!.shot === j.shot) g.lines.push(j);
  else groups.push({ id: j.name, lines: [j] });
}
console.log(`${jobs.length} lines to say in ${groups.length} takes, ${jobs.reduce((a, j) => a + j.text.length, 0)} characters`);
let k = 0;
await Promise.all(
  Array.from({ length: 1 }, async () => {
    while (k < groups.length) {
      const g = groups[k++]!;
      // (a request left without an answer: its hold on the account let go in some three minutes)
      for (let i = 0; i < 3; i++) {
        const e = await say(g.lines, g.id).then(
          () => null,
          (x) => String(x),
        );
        if (!e) break;
        console.log("✗", g.id, e);
        if (i < 2) await Bun.sleep(e.includes("Timeout") ? 150_000 : 4000);
      }
    }
  }),
);
for (const { name, shot } of [...FILM_SHOTS, ...SHORT])
  (shot.say ?? []).forEach(([, text], i) => {
    const t = takes[lineName(name, i)];
    if (t && existsSync(join(OUT, `${lineName(name, i)}.raw.wav`))) t.s = pace(lineName(name, i), text);
  });
await Bun.write(book, `${JSON.stringify(takes, null, 1)}\n`);
const secs = Object.fromEntries(Object.entries(takes).map(([n, t]) => [n, t.s]));
let total = 0;
for (const { name, shot } of [...FILM_SHOTS, ...SHORT]) {
  if (!name.startsWith("court-")) total += shotSeconds(name, shot, secs);
  (shot.say ?? []).forEach(([at, text], i) => {
    const n = lineName(name, i);
    const t = takes[n];
    if (!t) return console.log(`✗ ${n}: none`);
    // (a line begun before the one before it has ended)
    const before = i ? shot.say![i - 1]![0] + (takes[lineName(name, i - 1)]?.s ?? 0) : 0;
    const rate = text.length / t.s;
    const odd = [
      t.match < 0.8 ? `heard: ${t.heard}` : "",
      before > at - 0.25 ? `begins ${(before - at).toFixed(1)} s before the end of the last` : "",
      rate > 18 || rate < 8.5 ? `${rate.toFixed(1)} characters a second` : "",
    ].filter(Boolean);
    if (odd.length) console.log(`! ${n} (${t.s.toFixed(1)} s, ${(100 * t.match).toFixed(0)} %): ${odd.join(" · ")}`);
  });
}
console.log(
  `the film's shots: ${total.toFixed(0)} s (${Math.floor(total / 60)} min ${Math.round(total % 60)} s), words ${Object.values(secs)
    .reduce((a, x) => a + x, 0)
    .toFixed(0)} s`,
);
// (their lengths alone, for the filming on another machine)
await Bun.write(
  "scripts/media/soho-film-takes.json",
  `${JSON.stringify(Object.fromEntries(Object.entries(secs).map(([n, s]) => [n, Math.round(s * 1000) / 1000])), null, 1)}\n`,
);
