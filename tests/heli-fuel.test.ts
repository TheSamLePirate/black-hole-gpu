import { beforeEach, expect, test } from "bun:test";
import type { Sticks } from "../src/heli/afcs";
import { HeliFlight } from "../src/heli/flight";
import { MACHINES } from "../src/heli/machines";
import { chooseAircraft, type FlightChoice, lastFlight } from "../src/ui/title/plane";
import { fuelFull, type HeliId, startFuel, VESSELS } from "../src/vessels";

// The helicopters' fuel (Sam, 1 Jan 2027: « 100 % » is a full tank, and they leave with half of it): the flight sheet's share is of the tank
// their own machine has, and a flight with it full is still one.
const IDS: HeliId[] = ["h145", "ec130"];
const LET_GO: Sticks = { roll: 0, pitch: 0, yaw: 0, lever: 0, climb: 0 };
let c: FlightChoice;
beforeEach(() => {
  c = lastFlight();
});

test("100 % is the machine's whole tank; it leaves with half, as it always did", () => {
  for (const id of IDS) {
    const K = MACHINES[id];
    expect([id, fuelFull(id)]).toEqual([id, K.tank]);
    expect([id, startFuel(id)]).toEqual([id, 0.5]);
    expect(VESSELS[id].fuelKg).toBe(K.fuel);
    // (to 3 kg: 215 of 425, 360 of 723)
    expect(Math.abs(startFuel(id) * fuelFull(id) - K.fuel)).toBeLessThan(3);
  }
  // (the planes': all of it, as before)
  for (const id of ["f35", "a320"] as const) {
    expect(fuelFull(id)).toBe(VESSELS[id].fuelKg!);
    expect(startFuel(id)).toBe(1);
  }
});

test("another aircraft chosen leaves with its own share, the player's kept", () => {
  c.aircraft = "f35";
  c.fuel = 1;
  chooseAircraft(c, "ec130");
  expect(c.fuel).toBe(0.5);
  chooseAircraft(c, "h145");
  expect(c.fuel).toBe(0.5);
  chooseAircraft(c, "a320");
  expect(c.fuel).toBe(1);
  c.fuel = 0.25;
  chooseAircraft(c, "h145");
  expect(c).toMatchObject({ aircraft: "h145", fuel: 0.25 });
});

test("full, each is heavier by what was poured, still hovers hands off, and flies twice as long", () => {
  for (const id of IDS) {
    const K = MACHINES[id];
    const mass: number[] = [],
      torque: number[] = [],
      hours: number[] = [];
    for (const share of [startFuel(id), 1]) {
      const F = new HeliFlight({ lat: 0.75, lon: 0.1, heading: 0.5 }, () => 100, undefined, K);
      F.state.fuel = share * fuelFull(id);
      mass.push(F.mass);
      expect([id, share, F.placeAir({ lat: 0.75, lon: 0.1, heading: 0.5, h: 130 }, 0)]).toEqual([id, share, true]);
      const h0 = F.geodetic().h;
      const f0 = F.state.fuel;
      for (let k = 0; k < 20 * 60; k++) F.advance(1 / 60, LET_GO);
      expect([id, share, F.lost]).toEqual([id, share, null]);
      expect(Math.abs(F.geodetic().h - h0)).toBeLessThan(3);
      torque.push(Math.max(...F.out!.torque));
      hours.push(f0 / ((f0 - F.state.fuel) * 180));
    }
    console.log(
      `  ${id}: ${mass.map((m) => m.toFixed(0)).join(" → ")} kg, torque ${torque.map((t) => (100 * t).toFixed(0)).join(" → ")} %, hover ${hours.map((h) => (60 * h).toFixed(0)).join(" → ")} min`,
    );
    expect(mass[1]! - mass[0]!).toBeCloseTo(0.5 * fuelFull(id), 6);
    expect(torque[1]!).toBeGreaterThan(torque[0]!);
    expect(torque[1]!).toBeLessThan(1);
    expect(hours[1]! / hours[0]!).toBeWithin(1.5, 2);
  }
});
