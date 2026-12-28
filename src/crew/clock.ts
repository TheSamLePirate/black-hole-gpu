/** a launch's clock: T−3:12, T+0:45 */
export const clockOf = (t: number) => {
  const a = Math.abs(t);
  const h = Math.floor(a / 3600);
  const m = Math.floor((a % 3600) / 60);
  const s = String(Math.floor(a % 60)).padStart(2, "0");
  return `T${t < 0 ? "−" : "+"}${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${s}`;
};
