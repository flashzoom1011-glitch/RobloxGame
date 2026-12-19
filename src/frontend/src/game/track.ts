export type Vec2 = {
  x: number;
  y: number;
};

export type TrackSample = {
  point: Vec2;
  tangent: Vec2;
};

export const TRACK_WORLD_SCALE = 20;
export const TRACK_WIDTH = 1000;

const BASE_CONTROL_POINTS: Vec2[] = [
  { x: -610, y: -515 },
  { x: -360, y: -545 },
  { x: -165, y: -445 },
  { x: -90, y: -340 },
  { x: 45, y: -320 },
  { x: 55, y: -245 },
  { x: 28, y: -168 },
  { x: 108, y: -120 },
  { x: 230, y: -155 },
  { x: 318, y: -98 },
  { x: 312, y: -16 },
  { x: 402, y: 12 },
  { x: 380, y: 80 },
  { x: 282, y: 175 },
  { x: 510, y: 220 },
  { x: 548, y: 510 },
  { x: 372, y: 510 },
  { x: 392, y: 392 },
  { x: 286, y: 384 },
  { x: 224, y: 270 },
  { x: 124, y: 330 },
  { x: 20, y: 292 },
  { x: -136, y: 380 },
  { x: -136, y: 122 },
  { x: -212, y: -35 },
  { x: -360, y: -70 },
  { x: -474, y: 152 },
  { x: -612, y: 412 },
  { x: -768, y: 160 },
  { x: -604, y: 8 },
  { x: -680, y: -220 },
  { x: -530, y: -282 },
  { x: -610, y: -430 }
];

const catmullRom = (p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, t: number): Vec2 => {
  const t2 = t * t;
  const t3 = t2 * t;

  return {
    x:
      0.5 *
      ((2 * p1.x) +
        (-p0.x + p2.x) * t +
        (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
        (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y:
      0.5 *
      ((2 * p1.y) +
        (-p0.y + p2.y) * t +
        (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
        (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3)
  };
};

const smoothClosedTrack = (points: Vec2[], segmentsPerEdge = 14): Vec2[] => {
  const result: Vec2[] = [];
  for (let i = 0; i < points.length; i += 1) {
    const p0 = points[(i - 1 + points.length) % points.length];
    const p1 = points[i];
    const p2 = points[(i + 1) % points.length];
    const p3 = points[(i + 2) % points.length];

    for (let step = 0; step < segmentsPerEdge; step += 1) {
      const t = step / segmentsPerEdge;
      result.push(catmullRom(p0, p1, p2, p3, t));
    }
  }

  return result;
};

export const getTrackPoints = (): Vec2[] => {
  const scaled = BASE_CONTROL_POINTS.map((point) => ({ x: point.x * TRACK_WORLD_SCALE, y: point.y * TRACK_WORLD_SCALE }));
  return smoothClosedTrack(scaled);
};

export const buildTrackLengths = (points: Vec2[]) => {
  const lengths: number[] = [0];
  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1];
    const next = points[i];
    lengths.push(lengths[i - 1] + Math.hypot(next.x - prev.x, next.y - prev.y));
  }

  const final = points[points.length - 1];
  const first = points[0];
  const loopSegment = Math.hypot(first.x - final.x, first.y - final.y);
  return {
    lengths,
    total: lengths[lengths.length - 1] + loopSegment
  };
};

export const wrapDistance = (distance: number, total: number) => {
  if (distance < 0) return ((distance % total) + total) % total;
  return distance % total;
};

export const sampleTrack = (points: Vec2[], lengths: number[], total: number, distanceRaw: number): TrackSample => {
  const distance = wrapDistance(distanceRaw, total);

  for (let i = 1; i < lengths.length; i += 1) {
    if (distance <= lengths[i]) {
      const start = points[i - 1];
      const end = points[i];
      const segmentLength = lengths[i] - lengths[i - 1] || 1;
      const t = (distance - lengths[i - 1]) / segmentLength;

      const dx = end.x - start.x;
      const dy = end.y - start.y;
      const tangentLength = Math.hypot(dx, dy) || 1;

      return {
        point: { x: start.x + dx * t, y: start.y + dy * t },
        tangent: { x: dx / tangentLength, y: dy / tangentLength }
      };
    }
  }

  const start = points[points.length - 1];
  const end = points[0];
  const prevDistance = lengths[lengths.length - 1];
  const loopDistance = total - prevDistance || 1;
  const t = (distance - prevDistance) / loopDistance;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const tangentLength = Math.hypot(dx, dy) || 1;

  return {
    point: { x: start.x + dx * t, y: start.y + dy * t },
    tangent: { x: dx / tangentLength, y: dy / tangentLength }
  };
};
