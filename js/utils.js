export const MAX_PER_SHOW = 20;
export const TURNAROUND_BUFFER_MIN = 30;

export function getTodayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function formatMilTime(hhmm) {
  return String(hhmm || "00:00").replace(":", "") + " hrs";
}

export function makeEpochRange(dateStr, timeStr, runtimeMin, bufferMin = TURNAROUND_BUFFER_MIN) {
  const [y, mo, da] = String(dateStr).split("-").map(Number);
  const [h, m] = String(timeStr).split(":").map(Number);
  const startMs = new Date(y, mo - 1, da, h, m, 0, 0).getTime();
  const endMs = startMs + (runtimeMin + bufferMin) * 60000;
  return { startMs, endMs };
}

export function formatEndDateTime(endMs) {
  const d = new Date(endMs);
  const datePart = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const timePart = `${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")} hrs`;
  return `${datePart} ${timePart}`;
}

export function parseRuntimeMin(movie) {
  if (movie && Number.isFinite(Number(movie.runtimeMin)) && Number(movie.runtimeMin) > 0) {
    return Number(movie.runtimeMin);
  }
  const match = String(movie?.runtime || "").match(/(\d+)/);
  return match ? Number(match[1]) : 120;
}

export function getBookingWindow(b) {
  if (Number.isFinite(b.startMs) && Number.isFinite(b.endMs)) {
    return {
      startMs: b.startMs,
      endMs: b.endMs,
      runtimeMin: b.runtimeMin || 120,
      bufferMin: b.bufferMin ?? TURNAROUND_BUFFER_MIN
    };
  }
  const range = makeEpochRange(b.date, b.time, b.runtimeMin || 120, b.bufferMin ?? TURNAROUND_BUFFER_MIN);
  return { ...range, runtimeMin: b.runtimeMin || 120, bufferMin: b.bufferMin ?? TURNAROUND_BUFFER_MIN };
}

export function getSeatCount(list) {
  return (list || []).reduce((sum, b) => sum + (Number(b.seats) || 1), 0);
}

export function isComingSoon(movie) {
  if (movie.isOtt || !movie.releaseDate) return false;
  const diffDays = (Date.now() - Date.parse(movie.releaseDate)) / (1000 * 60 * 60 * 24);
  return diffDays >= -30 && diffDays <= 45;
}

export function esc(s) {
  return String(s || "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

export function fallbackPoster(title, isOtt) {
  const c1 = isOtt ? "#0f3d3e" : "#3b0d12";
  const c2 = "#0d1017";
  const words = String(title || "Movie").split(" ").slice(0, 4);
  const lines = words.map((w, i) =>
    `<text x="150" y="${210 + i * 32}" text-anchor="middle" fill="#fff" font-family="Arial,sans-serif" font-weight="800" font-size="24">${esc(w)}</text>`
  ).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 450">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/></linearGradient></defs>
    <rect width="300" height="450" fill="url(#g)"/>
    ${lines}
    <text x="150" y="405" text-anchor="middle" fill="#9aa3b2" font-family="Arial,sans-serif" font-size="11" letter-spacing="2">BIOSCOPE BD</text>
  </svg>`;
  return "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(svg);
}
