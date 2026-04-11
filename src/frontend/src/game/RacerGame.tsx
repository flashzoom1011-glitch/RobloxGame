import { useEffect, useMemo, useRef, useState } from 'react';

type RacerGameProps = {
  onExit: () => void;
};

type InputState = {
  accelerate: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
  boost: boolean;
};

type EngineCar = {
  distance: number;
  lateralOffset: number;
  lateralVelocity: number;
  speed: number;
  heading: number;
};

type Vec2 = {
  x: number;
  y: number;
};

type TrackSample = {
  point: Vec2;
  tangent: Vec2;
};

const TRACK_WIDTH = 86;
const NPC_FOLLOW_GAP = 190;
const PLAYER_MAX_SPEED = 580;
const PLAYER_REVERSE_SPEED = -160;
const NPC_MAX_SPEED = 560;
const CAMERA_ZOOM = 0.9;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

const CONTROL_POINTS: Vec2[] = [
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

const smoothClosedTrack = (points: Vec2[], segmentsPerEdge = 10): Vec2[] => {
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

const buildTrackLengths = (points: Vec2[]) => {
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

const wrapDistance = (distance: number, total: number) => {
  if (distance < 0) return ((distance % total) + total) % total;
  return distance % total;
};

export default function RacerGame({ onExit }: RacerGameProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number>();
  const cameraRef = useRef<{ x: number; y: number; heading: number }>({ x: 0, y: 0, heading: 0 });
  const boostPulseRef = useRef(0);

  const inputRef = useRef<InputState>({ accelerate: false, brake: false, left: false, right: false, boost: false });
  const playerRef = useRef<EngineCar>({ distance: 0, lateralOffset: 0, lateralVelocity: 0, speed: 0, heading: 0 });
  const npcRef = useRef<EngineCar>({
    distance: -NPC_FOLLOW_GAP,
    lateralOffset: 0,
    lateralVelocity: 0,
    speed: 0,
    heading: 0
  });

  const [constantSpeedMode, setConstantSpeedMode] = useState(false);
  const [boostEnergy, setBoostEnergy] = useState(100);
  const boostEnergyRef = useRef(100);
  const [hud, setHud] = useState({ playerSpeed: 0, npcSpeed: 0, gap: NPC_FOLLOW_GAP, drift: 0 });

  const trackPoints = useMemo(() => smoothClosedTrack(CONTROL_POINTS), []);
  const trackMeta = useMemo(() => buildTrackLengths(trackPoints), [trackPoints]);

  const sampleTrack = (distanceRaw: number): TrackSample => {
    const distance = wrapDistance(distanceRaw, trackMeta.total);
    const { lengths } = trackMeta;

    for (let i = 1; i < lengths.length; i += 1) {
      if (distance <= lengths[i]) {
        const start = trackPoints[i - 1];
        const end = trackPoints[i];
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

    const start = trackPoints[trackPoints.length - 1];
    const end = trackPoints[0];
    const prevDistance = lengths[lengths.length - 1];
    const loopDistance = trackMeta.total - prevDistance || 1;
    const t = (distance - prevDistance) / loopDistance;
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const tangentLength = Math.hypot(dx, dy) || 1;

    return {
      point: { x: start.x + dx * t, y: start.y + dy * t },
      tangent: { x: dx / tangentLength, y: dy / tangentLength }
    };
  };

  const toWorldPosition = (car: EngineCar): TrackSample => {
    const sample = sampleTrack(car.distance);
    const normal = { x: -sample.tangent.y, y: sample.tangent.x };

    return {
      point: {
        x: sample.point.x + normal.x * car.lateralOffset,
        y: sample.point.y + normal.y * car.lateralOffset
      },
      tangent: sample.tangent
    };
  };

  useEffect(() => {
    const onDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (key === 'arrowup' || key === 'w') inputRef.current.accelerate = true;
      if (key === 'arrowdown' || key === 's') inputRef.current.brake = true;
      if (key === 'arrowleft' || key === 'a') inputRef.current.left = true;
      if (key === 'arrowright' || key === 'd') inputRef.current.right = true;
      if (key === 'shift') inputRef.current.boost = true;
    };

    const onUp = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (key === 'arrowup' || key === 'w') inputRef.current.accelerate = false;
      if (key === 'arrowdown' || key === 's') inputRef.current.brake = false;
      if (key === 'arrowleft' || key === 'a') inputRef.current.left = false;
      if (key === 'arrowright' || key === 'd') inputRef.current.right = false;
      if (key === 'shift') inputRef.current.boost = false;
    };

    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let previous = performance.now();

    const drawF1Car = (position: Vec2, heading: number, color: string, camera: { x: number; y: number; heading: number }, scale = 1.6) => {
      const dx = position.x - camera.x;
      const dy = position.y - camera.y;
      const cos = Math.cos(-camera.heading);
      const sin = Math.sin(-camera.heading);
      const rx = dx * cos - dy * sin;
      const ry = dx * sin + dy * cos;

      const sx = canvas.width / 2 + rx * CAMERA_ZOOM;
      const sy = canvas.height * 0.68 + ry * CAMERA_ZOOM * 0.58;

      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(heading - camera.heading);
      ctx.scale(scale * 1, scale * 0.78);

      ctx.fillStyle = '#05070d';
      ctx.fillRect(-14, -26, 28, 7);
      ctx.fillRect(-14, 19, 28, 7);

      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, -44);
      ctx.lineTo(9, -20);
      ctx.lineTo(10, 24);
      ctx.lineTo(0, 42);
      ctx.lineTo(-10, 24);
      ctx.lineTo(-9, -20);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#d8ecff';
      ctx.beginPath();
      ctx.ellipse(0, -8, 5.2, 8.2, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#0f1422';
      ctx.fillRect(-18, -31, 9, 14);
      ctx.fillRect(9, -31, 9, 14);
      ctx.fillRect(-18, 17, 9, 14);
      ctx.fillRect(9, 17, 9, 14);

      ctx.restore();
    };

    const renderTrack = (camera: { x: number; y: number; heading: number }) => {
      ctx.fillStyle = '#05080f';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.save();
      ctx.translate(canvas.width / 2, canvas.height * 0.68);
      ctx.rotate(-camera.heading);
      ctx.transform(CAMERA_ZOOM, 0, -0.34 * CAMERA_ZOOM, 0.58 * CAMERA_ZOOM, 0, 0);
      ctx.translate(-camera.x, -camera.y);

      ctx.strokeStyle = '#1b2232';
      ctx.lineWidth = TRACK_WIDTH + 20;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      trackPoints.forEach((point, index) => {
        if (index === 0) ctx.moveTo(point.x, point.y);
        else ctx.lineTo(point.x, point.y);
      });
      ctx.closePath();
      ctx.stroke();

      ctx.strokeStyle = '#0f1422';
      ctx.lineWidth = TRACK_WIDTH;
      ctx.beginPath();
      trackPoints.forEach((point, index) => {
        if (index === 0) ctx.moveTo(point.x, point.y);
        else ctx.lineTo(point.x, point.y);
      });
      ctx.closePath();
      ctx.stroke();

      ctx.strokeStyle = '#6f7895';
      ctx.lineWidth = 2.5;
      ctx.globalAlpha = 0.62;
      ctx.beginPath();
      trackPoints.forEach((point, index) => {
        if (index === 0) ctx.moveTo(point.x, point.y);
        else ctx.lineTo(point.x, point.y);
      });
      ctx.closePath();
      ctx.stroke();

      ctx.restore();
    };

    const tick = (now: number) => {
      const dt = clamp((now - previous) / 1000, 0, 0.05);
      previous = now;

      const player = playerRef.current;
      const npc = npcRef.current;
      const inputs = inputRef.current;

      if (boostPulseRef.current > 0) {
        boostPulseRef.current = Math.max(boostPulseRef.current - dt, 0);
      }

      const wantsBoost = (inputs.boost || boostPulseRef.current > 0) && boostEnergyRef.current > 0;

      if (wantsBoost) {
        boostEnergyRef.current = Math.max(boostEnergyRef.current - dt * 38, 0);
      } else {
        boostEnergyRef.current = Math.min(boostEnergyRef.current + dt * 16, 100);
      }
      setBoostEnergy(Math.round(boostEnergyRef.current));

      if (constantSpeedMode) {
        const targetSpeed = wantsBoost ? 470 : 355;
        player.speed += (targetSpeed - player.speed) * dt * 4.4;
        npc.speed += (332 - npc.speed) * dt * 4;
      } else {
        const accelInput = inputs.accelerate ? 1 : 0;
        const brakeInput = inputs.brake ? 1 : 0;

        const boostAccel = wantsBoost ? 440 : 0;
        const accelForce = accelInput * (400 + boostAccel);
        const brakeForce = brakeInput * 470;
        const aeroDrag = 0.0019 * player.speed * Math.abs(player.speed);
        const rollingDrag = 0.9 * player.speed;

        player.speed += (accelForce - brakeForce - aeroDrag - rollingDrag) * dt;
        const dynamicTopSpeed = wantsBoost ? PLAYER_MAX_SPEED + 130 : PLAYER_MAX_SPEED;
        player.speed = clamp(player.speed, PLAYER_REVERSE_SPEED, dynamicTopSpeed);
      }

      const steerInput = (inputs.right ? 1 : 0) - (inputs.left ? 1 : 0);
      const speedRatio = clamp(Math.abs(player.speed) / (PLAYER_MAX_SPEED + 130), 0, 1);
      const momentumFactor = 1 - speedRatio * 0.44;
      const steerAuthority = 220 * momentumFactor;

      player.lateralVelocity += steerInput * steerAuthority * dt;
      player.lateralVelocity += -player.lateralOffset * 0.25 * dt;
      player.lateralVelocity *= Math.exp(-dt * (3.7 - speedRatio * 1.35));

      player.lateralOffset += player.lateralVelocity * dt;

      const railLimit = TRACK_WIDTH * 0.45;
      const railOverflow = Math.abs(player.lateralOffset) - railLimit;
      if (railOverflow > 0) {
        const railDirection = Math.sign(player.lateralOffset);
        player.lateralOffset -= railDirection * railOverflow * 0.42;
        player.lateralVelocity -= railDirection * railOverflow * 18;
        player.speed *= 1 - clamp(railOverflow / 95, 0.02, 0.12);
      }

      const slipPenalty = clamp(Math.abs(player.lateralVelocity) * 0.00125, 0, 0.31);
      player.distance = wrapDistance(player.distance + player.speed * (1 - slipPenalty) * dt, trackMeta.total);

      const desiredNpcDistance = wrapDistance(player.distance - NPC_FOLLOW_GAP, trackMeta.total);
      let npcDelta = desiredNpcDistance - npc.distance;
      if (npcDelta > trackMeta.total / 2) npcDelta -= trackMeta.total;
      if (npcDelta < -trackMeta.total / 2) npcDelta += trackMeta.total;

      const followTargetSpeed = clamp(Math.abs(npcDelta) * 2.9 + 220, 160, NPC_MAX_SPEED);
      npc.speed += (followTargetSpeed - npc.speed) * dt * 2;

      // Overtake behavior intentionally disabled to debug follow-only AI behavior.
      // const canAttemptOvertake = Math.abs(npcDelta) < 74 && npc.speed > player.speed + 32;
      // if (canAttemptOvertake) {
      //   const desiredPassingOffset = clamp(player.lateralOffset + TRACK_WIDTH * 0.26, -TRACK_WIDTH * 0.42, TRACK_WIDTH * 0.42);
      //   npc.lateralVelocity += (desiredPassingOffset - npc.lateralOffset) * dt * 11;
      // }

      const npcFollowOffset = player.lateralOffset * 0.64;
      npc.lateralVelocity += (npcFollowOffset - npc.lateralOffset) * dt * 8;
      npc.lateralVelocity *= Math.exp(-dt * 4.8);
      npc.lateralOffset += npc.lateralVelocity * dt;
      npc.lateralOffset = clamp(npc.lateralOffset, -TRACK_WIDTH * 0.43, TRACK_WIDTH * 0.43);

      npc.distance = wrapDistance(npc.distance + npc.speed * dt * Math.sign(npcDelta || 1), trackMeta.total);

      const playerPose = toWorldPosition(player);
      const npcPose = toWorldPosition(npc);

      player.heading = Math.atan2(playerPose.tangent.y, playerPose.tangent.x) + Math.PI / 2 + player.lateralVelocity * 0.0022;
      npc.heading = Math.atan2(npcPose.tangent.y, npcPose.tangent.x) + Math.PI / 2 + npc.lateralVelocity * 0.0014;

      const targetCamera = {
        x: playerPose.point.x + playerPose.tangent.x * 84,
        y: playerPose.point.y + playerPose.tangent.y * 84,
        heading: Math.atan2(playerPose.tangent.y, playerPose.tangent.x) + Math.PI / 2
      };

      cameraRef.current.x = lerp(cameraRef.current.x, targetCamera.x, clamp(dt * 4.6, 0, 1));
      cameraRef.current.y = lerp(cameraRef.current.y, targetCamera.y, clamp(dt * 4.6, 0, 1));
      cameraRef.current.heading = lerp(cameraRef.current.heading, targetCamera.heading, clamp(dt * 3.6, 0, 1));

      renderTrack(cameraRef.current);
      drawF1Car(npcPose.point, npc.heading, '#ff6f96', cameraRef.current, 1.56);
      drawF1Car(playerPose.point, player.heading, '#63d8ff', cameraRef.current, 1.74);

      const gap = wrapDistance(player.distance - npc.distance, trackMeta.total);
      setHud({
        playerSpeed: Math.round(Math.abs(player.speed)),
        npcSpeed: Math.round(Math.abs(npc.speed)),
        gap: Math.round(Math.min(gap, trackMeta.total - gap)),
        drift: Math.round(Math.abs(player.lateralVelocity) * 2.3)
      });

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [constantSpeedMode, trackMeta.total, trackPoints]);

  return (
    <section className="game-shell" aria-label="Racer gameplay view">
      <header className="game-topbar">
        <div>
          <h2>Neon Circuit Sprint</h2>
          <p>3D-leaning camera, wider road ratio, momentum drift, and nitrous burst boost.</p>
        </div>
        <div className="game-controls">
          <button type="button" onClick={() => setConstantSpeedMode((prev) => !prev)}>
            {constantSpeedMode ? 'Disable Constant Speed' : 'Simulate Constant Speed'}
          </button>
          <button type="button" onClick={() => (boostPulseRef.current = 0.9)}>
            Nitrous Burst
          </button>
          <button type="button" onClick={onExit}>
            Back to Menu
          </button>
        </div>
      </header>

      <canvas ref={canvasRef} className="game-canvas" width={1260} height={710} />

      <aside className="hud-panel" aria-live="polite">
        <p>
          <span>Player Speed</span>
          <strong>{hud.playerSpeed} km/h</strong>
        </p>
        <p>
          <span>NPC Speed</span>
          <strong>{hud.npcSpeed} km/h</strong>
        </p>
        <p>
          <span>Gap</span>
          <strong>{hud.gap} m</strong>
        </p>
        <p>
          <span>Drift Load</span>
          <strong>{hud.drift}%</strong>
        </p>
        <p>
          <span>Nitrous</span>
          <strong>{boostEnergy}%</strong>
        </p>
      </aside>
    </section>
  );
}
