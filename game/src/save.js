// Save: best laps only, in localStorage. Serializable state, never renderer
// objects. All reads are guarded so a blocked storage never breaks the game.

const KEY = 'emberline-gp-best-laps-v1';

export function loadBestLaps() {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return {};
    const data = JSON.parse(raw);
    return data && typeof data === 'object' ? data : {};
  } catch (e) {
    return {};
  }
}

export function bestLapFor(trackId, carId) {
  const all = loadBestLaps();
  const v = all[`${trackId}:${carId}`];
  return typeof v === 'number' && isFinite(v) && v > 0 ? v : 0;
}

export function saveBestLap(trackId, carId, seconds) {
  if (!isFinite(seconds) || seconds <= 0) return false;
  try {
    const all = loadBestLaps();
    const k = `${trackId}:${carId}`;
    if (all[k] && all[k] <= seconds) return false;
    all[k] = seconds;
    window.localStorage.setItem(KEY, JSON.stringify(all));
    return true;
  } catch (e) {
    return false;
  }
}
