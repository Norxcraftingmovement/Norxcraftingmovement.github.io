// [Claude] 30 Dec 2026 (review P2): the distance chips on the Race Calendar mean exactly what they say.
// A race matches when any of its distances (km, as published) is in the chip's range.
export const BUCKET = Object.freeze({
  short: (d) => d > 0 && d <= 10,        // ไม่เกิน 10K: up to and including 10 km (10.5 is not)
  half: (d) => d >= 21 && d < 22,        // 21K: 21 to 21.0975 and 21.1
  full: (d) => d >= 42,                  // 42K ขึ้นไป: 42 km, 42.195 and longer
});
export const matchesDistance = (distances, key) => !key || (Array.isArray(distances) && distances.some((d) => typeof d === "number" && BUCKET[key]?.(d)));
