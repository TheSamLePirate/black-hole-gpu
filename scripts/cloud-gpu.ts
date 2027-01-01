#!/usr/bin/env bun
/**
 * The game on a Google Cloud GPU, played from this Mac with Moonlight (docs/CLOUD-GPU.md).
 *
 *   bun scripts/cloud-gpu.ts up        create the VM (G2 + L4 vWS, spot, Belgium) or start it if stopped; open the
 *                                      Moonlight ports to this Mac's public IP only
 *   bun scripts/cloud-gpu.ts setup     install the GRID driver, Xorg, Chrome, Sunshine on it (idempotent, 3 min 20 on 21 Dec 2026)
 *   bun scripts/cloud-gpu.ts pair      pair this Mac's Moonlight with the VM's Sunshine (PIN sent over SSH);
 *                                      `pair 1234 ipad`: the PIN another device shows, and the name kept for it
 *   bun scripts/cloud-gpu.ts tailscale join the VM to the tailnet (a sign-in link), for the iPad; then its address
 *   bun scripts/cloud-gpu.ts play      open Moonlight on the « Kerr » app
 *   bun scripts/cloud-gpu.ts status    VM state, GPU, services, public IP
 *   bun scripts/cloud-gpu.ts web       SSH tunnel to Sunshine's web UI (https://localhost:47990)
 *   bun scripts/cloud-gpu.ts stop      stop the VM (the disk stays, ~5 €/month; nothing else billed)
 *   bun scripts/cloud-gpu.ts destroy   delete the VM and its disk
 *
 * Env: KERR_GCP_PROJECT (else gcloud's default project), KERR_GCP_ZONE (europe-west1-b), KERR_GCP_VM (kerr-cloud),
 * KERR_GCP_IMAGE (an exact Ubuntu image instead of the family's latest), KERR_CHROME=current (setup: Chrome's latest),
 * KERR_GCP_SPOT=0 for an on-demand VM, KERR_GCP_HOURS (3: the VM stops itself after that), KERR_URL (the game's URL).
 * Sunshine's web credentials live in ~/.config/kerr-cloud-gpu/ (never in the repo, never printed).
 */
import { $ } from "bun";
import { mkdirSync, existsSync, writeFileSync, readFileSync, chmodSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { randomBytes, randomInt } from "node:crypto";

// (the project: KERR_GCP_PROJECT, else gcloud's own default — `gcloud config set project <id>`; not written here, the repo is public)
const PROJECT =
  process.env.KERR_GCP_PROJECT ||
  (await $`gcloud config get-value project`.quiet().nothrow().text()).trim() ||
  (console.error("cloud-gpu: no project — set KERR_GCP_PROJECT or `gcloud config set project <id>`"), process.exit(2));
const ZONE = process.env.KERR_GCP_ZONE ?? "europe-west1-b";
const VM = process.env.KERR_GCP_VM ?? "kerr-cloud";
const SPOT = process.env.KERR_GCP_SPOT !== "0";
const HOURS = Number(process.env.KERR_GCP_HOURS ?? 3);
// (the family's latest, or an exact image: KERR_GCP_IMAGE=ubuntu-2204-jammy-v20261217 is the VM of 21 Dec 2026's)
const IMAGE = process.env.KERR_GCP_IMAGE ? `--image=${process.env.KERR_GCP_IMAGE}` : "--image-family=ubuntu-2204-lts";
const TAG = "kerr-moonlight";
const FW = "kerr-moonlight-from-mac";
const CONF = join(homedir(), ".config", "kerr-cloud-gpu");
const CREDS = join(CONF, "sunshine-web.json");
const MOONLIGHT = "/Applications/Moonlight.app/Contents/MacOS/Moonlight";
const G = ["--project", PROJECT, "--zone", ZONE, "--quiet"];

const log = (s: string) => console.log(`[cloud-gpu] ${s}`);

async function vmState(): Promise<string | null> {
  const r = await $`gcloud compute instances describe ${VM} ${G} ${"--format=value(status)"}`.nothrow().quiet();
  return r.exitCode === 0 ? r.stdout.toString().trim() : null;
}
async function vmIp(): Promise<string> {
  const fmt = "--format=value(networkInterfaces[0].accessConfigs[0].natIP)";
  return (await $`gcloud compute instances describe ${VM} ${G} ${fmt}`.text()).trim();
}
function ssh(cmd: string) {
  return $`gcloud compute ssh ${VM} ${G} --command=${cmd}`;
}
function creds(): { user: string; pass: string } {
  if (!existsSync(CREDS)) {
    mkdirSync(CONF, { recursive: true });
    writeFileSync(CREDS, JSON.stringify({ user: "kerr", pass: randomBytes(18).toString("base64url") }));
    chmodSync(CREDS, 0o600);
  }
  return JSON.parse(readFileSync(CREDS, "utf8"));
}

async function firewall() {
  const ip = (await $`curl -s https://api.ipify.org`.text()).trim();
  if (!/^\d+\.\d+\.\d+\.\d+$/.test(ip)) throw new Error(`public IP not read (${ip})`);
  const rules = ["--allow=tcp:47984,tcp:47989,tcp:48010,udp:47998-48000,udp:48010", `--source-ranges=${ip}/32`, `--target-tags=${TAG}`];
  const exists = (await $`gcloud compute firewall-rules describe ${FW} --project ${PROJECT}`.nothrow().quiet()).exitCode === 0;
  if (exists) await $`gcloud compute firewall-rules update ${FW} --project ${PROJECT} ${rules}`.quiet();
  else await $`gcloud compute firewall-rules create ${FW} --project ${PROJECT} --network=default --direction=INGRESS ${rules}`.quiet();
  log(`Moonlight ports open to this Mac only (${ip}/32)`);
}

async function up() {
  const st = await vmState();
  if (st === "RUNNING") log("VM already running");
  else if (st) {
    log(`VM ${st.toLowerCase()} → starting`);
    await $`gcloud compute instances start ${VM} ${G}`;
  } else {
    log(`creating ${VM}: g2-standard-8 + L4 vWS, ${SPOT ? "spot" : "on-demand"}, stops itself after ${HOURS} h`);
    const spot = SPOT ? ["--provisioning-model=SPOT"] : [];
    await $`gcloud compute instances create ${VM} ${G} --machine-type=g2-standard-8 --accelerator=type=nvidia-l4-vws,count=1 --maintenance-policy=TERMINATE ${spot} --instance-termination-action=STOP --max-run-duration=${HOURS}h ${IMAGE} --image-project=ubuntu-os-cloud --boot-disk-size=60GB --boot-disk-type=pd-balanced --tags=${TAG}`;
  }
  await firewall();
  for (let i = 0; i < 12; i++) {
    if ((await $`gcloud compute ssh ${VM} ${G} --command=true`.nothrow().quiet()).exitCode === 0) break;
    await Bun.sleep(10_000);
  }
  log(`up: ${await vmIp()}`);
}

async function setup() {
  const c = creds();
  const passFile = join(CONF, "pass.tmp");
  writeFileSync(passFile, c.pass, { mode: 0o600 });
  const here = import.meta.dir;
  await $`gcloud compute scp ${join(here, "cloud-gpu", "remote-setup.sh")} ${passFile} ${VM}:/tmp/ ${G}`.quiet();
  await $`rm -f ${passFile}`;
  const url = process.env.KERR_URL ?? "https://samlepirate.org/";
  const chrome = process.env.KERR_CHROME === "current" ? "current" : "";
  await ssh(`sudo KERR_URL='${url}' KERR_CHROME='${chrome}' bash /tmp/remote-setup.sh ${c.user} /tmp/pass.tmp`);
}

async function pair() {
  if (!existsSync(MOONLIGHT)) throw new Error("Moonlight is not installed (brew install --cask moonlight)");
  const ip = await vmIp();
  const c = creds();
  // A PIN given on the command line is the one Moonlight's window shows (pairing started by hand); without one,
  // Moonlight's CLI pairs with a PIN of ours.
  const given = process.argv[3];
  const name = (process.argv[4] ?? "mac").replace(/[^\w-]/g, "") || "mac";
  const pin = given ?? String(randomInt(0, 10000)).padStart(4, "0");
  log(`pairing Moonlight with ${ip}${given ? " (PIN from Moonlight's window)" : ""}`);
  const ml = given ? null : Bun.spawn([MOONLIGHT, "pair", ip, "--pin", pin], { stdout: "inherit", stderr: "inherit" });
  await $`gcloud compute scp ${join(import.meta.dir, "cloud-gpu", "sunshine-pin.py")} ${VM}:/tmp/ ${G}`.quiet();
  // The PIN reaches Sunshine over SSH, on the VM's localhost (its web UI is never opened to the Internet);
  // the credentials go on stdin, never on a command line.
  const r =
    await $`echo ${`${c.user}:${c.pass}`} | gcloud compute ssh ${VM} ${G} --command=${`python3 /tmp/sunshine-pin.py ${pin} ${name}`}`.nothrow();
  log(r.exitCode === 0 ? "pairing request answered by Sunshine" : "no pairing answered");
  if (ml) {
    await ml.exited;
    log(`Moonlight pair exited with ${ml.exitCode}`);
  }
}

/** The VM on the tailnet: the sign-in link said (opened by the user, once per VM), then its address for Moonlight. */
async function tailscale() {
  await ssh(
    "tailscale ip -4 2>/dev/null || { sudo systemd-run --quiet --collect --unit=ts-login tailscale up --hostname=kerr-cloud --accept-dns=false --accept-routes=false; " +
      `for i in $(seq 20); do u=$(tailscale status --json | grep -oE 'https://login.tailscale.com/[^"]+' | head -1); [ -n "$u" ] && break; sleep 1; done; echo "open: \${u:-no link, try again}"; }`,
  );
  log("once signed in, run `tailscale` again: it says the address to type in Moonlight on the iPad");
}

async function play() {
  const ip = await vmIp();
  Bun.spawn(
    [MOONLIGHT, "stream", ip, "Kerr", "--resolution", "1920x1080", "--fps", "60", "--display-mode", "windowed", "--performance-overlay"],
    {
      stdout: "ignore",
      stderr: "ignore",
    },
  ).unref();
  log(`Moonlight streaming « Kerr » from ${ip}`);
}

async function status() {
  const st = await vmState();
  log(`VM ${VM}: ${st ?? "absent"}`);
  if (st !== "RUNNING") return;
  log(`IP ${await vmIp()}`);
  await ssh(
    "nvidia-smi --query-gpu=name,driver_version,utilization.gpu,utilization.encoder,memory.used --format=csv; systemctl is-active kerr-xorg kerr-session",
  ).nothrow();
}

const cmd = process.argv[2];
const table: Record<string, () => Promise<unknown>> = {
  up,
  setup,
  pair,
  tailscale,
  play,
  status,
  web: async () => {
    log("Sunshine web UI on https://localhost:47990 (Ctrl-C closes the tunnel)");
    await $`gcloud compute ssh ${VM} ${G} -- -N -L 47990:localhost:47990`;
  },
  stop: async () => {
    await $`gcloud compute instances stop ${VM} ${G}`;
    log("stopped (disk kept)");
  },
  destroy: async () => {
    await $`gcloud compute instances delete ${VM} ${G}`.nothrow();
    await $`gcloud compute firewall-rules delete ${FW} --project ${PROJECT} --quiet`.nothrow().quiet();
    log("VM, disk and firewall rule deleted");
  },
};
if (!cmd || !table[cmd]) {
  console.log("usage: bun scripts/cloud-gpu.ts up|setup|pair|tailscale|play|status|web|stop|destroy");
  process.exit(cmd ? 1 : 0);
}
await table[cmd]();
