import { useEffect, useMemo, useRef, useState } from 'react';

type RacerGameProps = {
  onExit: () => void;
};

type InputState = {
  accelerate: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
};

type EngineCar = {
  distance: number;
  lateralOffset: number;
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

const TRACK_WIDTH = 56;
const NPC_FOLLOW_GAP = 170;
const PLAYER_MAX_SPEED = 520;
const PLAYER_REVERSE_SPEED = -150;
const NPC_MAX_SPEED = 500;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));

const TRACK_POINTS: Vec2[] = [
  { x: -610, y: -515 },
  { x: -360, y: -545 },
  { x: -165, y: -445 },
  { x: -90, y: -340 },
  { x: 45, y: -320 },
  { x: 55, y: -245 },
  { x: 28, y: -168 },
  { x: 48, y: -120 },
  { x: 108, y: -120 },
  { x: 152, y: -165 },
  { x: 230, y: -155 },
  { x: 318, y: -98 },
  { x: 312, y: -16 },
  { x: 402, y: 12 },
  { x: 380, y: 80 },
  { x: 300, y: 104 },
  { x: 282, y: 175 },
  { x: 510, y: 220 },
  { x: 548, y: 510 },
  { x: 372, y: 510 },
  { x: 418, y: 478 },
  { x: 418, y: 432 },
  { x: 392, y: 392 },
  { x: 344, y: 404 },
  { x: 286, y: 384 },
  { x: 300, y: 302 },
  { x: 224, y: 270 },
  { x: 160, y: 282 },
  { x: 124, y: 330 },
  { x: 184, y: 362 },
  { x: 104, y: 418 },
  { x: 84, y: 336 },
  { x: 20, y: 292 },
  { x: -66, y: 306 },
  { x: -136, y: 380 },
  { x: -136, y: 122 },
  { x: -112, y: -72 },
  { x: -166, y: -82 },
  { x: -212, y: -35 },
  { x: -238, y: -94 },
  { x: -298, y: -94 },
  { x: -360, y: -70 },
  { x: -408, y: 8 },
  { x: -474, y: 152 },
  { x: -542, y: 290 },
  { x: -612, y: 412 },
  { x: -666, y: 426 },
  { x: -688, y: 316 },
  { x: -756, y: 236 },
  { x: -768, y: 160 },
  { x: -714, y: 118 },
  { x: -622, y: 96 },
  { x: -604, y: 8 },
  { x: -624, y: -86 },
  { x: -674, y: -140 },
  { x: -680, y: -220 },
  { x: -640, y: -330 },
  { x: -530, y: -282 },
  { x: -476, y: -338 },
  { x: -540, y: -398 },
  { x: -610, y: -430 }
];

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
    total: lengths[lengths.length - 1] + loopSegment,
    loopSegment
  };
};

const wrapDistance = (distance: number, total: number) => {
  if (distance < 0) return ((distance % total) + total) % total;
  return distance % total;
};

export default function RacerGame({ onExit }: RacerGameProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number>();

  const inputRef = useRef<InputState>({ accelerate: false, brake: false, left: false, right: false });
  const playerRef = useRef<EngineCar>({ distance: 0, lateralOffset: 0, speed: 0, heading: 0 });
  const npcRef = useRef<EngineCar>({ distance: -NPC_FOLLOW_GAP, lateralOffset: 0, speed: 0, heading: 0 });

  const [constantSpeedMode, setConstantSpeedMode] = useState(false);
  const [hud, setHud] = useState({ playerSpeed: 0, npcSpeed: 0, gap: NPC_FOLLOW_GAP });

  const trackMeta = useMemo(() => buildTrackLengths(TRACK_POINTS), []);

  const sampleTrack = (distanceRaw: number): TrackSample => {
    const distance = wrapDistance(distanceRaw, trackMeta.total);
    const { lengths } = trackMeta;

    for (let i = 1; i < lengths.length; i += 1) {
      if (distance <= lengths[i]) {
        const start = TRACK_POINTS[i - 1];
        const end = TRACK_POINTS[i];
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

    const start = TRACK_POINTS[TRACK_POINTS.length - 1];
    const end = TRACK_POINTS[0];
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
    };

    const onUp = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (key === 'arrowup' || key === 'w') inputRef.current.accelerate = false;
      if (key === 'arrowdown' || key === 's') inputRef.current.brake = false;
      if (key === 'arrowleft' || key === 'a') inputRef.current.left = false;
      if (key === 'arrowright' || key === 'd') inputRef.current.right = false;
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

    const renderTrack = (camera: Vec2) => {
      ctx.fillStyle = '#080a10';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.save();
      ctx.translate(canvas.width / 2 - camera.x, canvas.height / 2 - camera.y);

      ctx.strokeStyle = '#20242f';
      ctx.lineWidth = TRACK_WIDTH + 12;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      TRACK_POINTS.forEach((point, index) => {
        if (index === 0) ctx.moveTo(point.x, point.y);
        else ctx.lineTo(point.x, point.y);
      });
      ctx.closePath();
      ctx.stroke();

      ctx.strokeStyle = '#101521';
      ctx.lineWidth = TRACK_WIDTH;
      ctx.beginPath();
      TRACK_POINTS.forEach((point, index) => {
        if (index === 0) ctx.moveTo(point.x, point.y);
        else ctx.lineTo(point.x, point.y);
      });
      ctx.closePath();
      ctx.stroke();

      ctx.strokeStyle = '#6e7489';
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.6;
      ctx.beginPath();
      TRACK_POINTS.forEach((point, index) => {
        if (index === 0) ctx.moveTo(point.x, point.y);
        else ctx.lineTo(point.x, point.y);
      });
      ctx.closePath();
      ctx.stroke();
      ctx.globalAlpha = 1;

      ctx.restore();
    };

    const drawF1Car = (position: Vec2, heading: number, color: string, camera: Vec2) => {
      const sx = canvas.width / 2 + (position.x - camera.x);
      const sy = canvas.height / 2 + (position.y - camera.y);

      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(heading);

      ctx.fillStyle = '#05070d';
      ctx.fillRect(-16, -25, 32, 8);
      ctx.fillRect(-16, 17, 32, 8);

      ctx.fillStyle = color;
      ctx.fillRect(-8, -32, 16, 64);
      ctx.fillRect(-14, -8, 28, 16);
      ctx.fillRect(-6, -48, 12, 18);

      ctx.fillStyle = '#f4f6ff';
      ctx.fillRect(-5, -20, 10, 14);

      ctx.fillStyle = '#0f1422';
      ctx.fillRect(-18, -32, 8, 14);
      ctx.fillRect(10, -32, 8, 14);
      ctx.fillRect(-18, 18, 8, 14);
      ctx.fillRect(10, 18, 8, 14);

      ctx.restore();
    };

    const tick = (now: number) => {
      const dt = clamp((now - previous) / 1000, 0, 0.05);
      previous = now;

      const player = playerRef.current;
      const npc = npcRef.current;
      const inputs = inputRef.current;

      if (constantSpeedMode) {
        player.speed += (320 - player.speed) * dt * 5;
        npc.speed += (300 - npc.speed) * dt * 4;
      } else {
        const accel = inputs.accelerate ? 350 : 0;
        const brake = inputs.brake ? 340 : 0;
        const drag = 1.7;

        player.speed += (accel - brake - player.speed * drag) * dt;
        player.speed = clamp(player.speed, PLAYER_REVERSE_SPEED, PLAYER_MAX_SPEED);
      }

      const steerTarget = ((inputs.right ? 1 : 0) - (inputs.left ? 1 : 0)) * (TRACK_WIDTH * 0.35);
      const steerResponse = constantSpeedMode ? 3.8 : 6.3;
      player.lateralOffset += (steerTarget - player.lateralOffset) * dt * steerResponse;
      player.lateralOffset = clamp(player.lateralOffset, -TRACK_WIDTH * 0.36, TRACK_WIDTH * 0.36);

      player.distance = wrapDistance(player.distance + player.speed * dt, trackMeta.total);

      const desiredNpcDistance = wrapDistance(player.distance - NPC_FOLLOW_GAP, trackMeta.total);
      let npcDelta = desiredNpcDistance - npc.distance;
      if (npcDelta > trackMeta.total / 2) npcDelta -= trackMeta.total;
      if (npcDelta < -trackMeta.total / 2) npcDelta += trackMeta.total;

      const followSpeedTarget = clamp(Math.abs(npcDelta) * 3.5, 180, NPC_MAX_SPEED);
      npc.speed += (followSpeedTarget - npc.speed) * dt * 1.7;

      // Overtake behavior intentionally disabled for troubleshooting NPC corner-following.
      // const canAttemptOvertake = Math.abs(npcDelta) < 80 && npc.speed > player.speed + 35;
      // if (canAttemptOvertake) {
      //   npc.lateralOffset = clamp(player.lateralOffset + TRACK_WIDTH * 0.22, -TRACK_WIDTH * 0.34, TRACK_WIDTH * 0.34);
      // } else {
      //   npc.lateralOffset += (player.lateralOffset * 0.75 - npc.lateralOffset) * dt * 2.2;
      // }

      npc.lateralOffset += (player.lateralOffset * 0.7 - npc.lateralOffset) * dt * 2.2;
      npc.distance = wrapDistance(npc.distance + npc.speed * dt * Math.sign(npcDelta || 1), trackMeta.total);

      const playerPose = toWorldPosition(player);
      const npcPose = toWorldPosition(npc);

      player.heading = Math.atan2(playerPose.tangent.y, playerPose.tangent.x) + Math.PI / 2;
      npc.heading = Math.atan2(npcPose.tangent.y, npcPose.tangent.x) + Math.PI / 2;

      const camera = {
        x: playerPose.point.x + playerPose.tangent.x * 55,
        y: playerPose.point.y + playerPose.tangent.y * 55
      };

      renderTrack(camera);
      drawF1Car(npcPose.point, npc.heading, '#ff6b8d', camera);
      drawF1Car(playerPose.point, player.heading, '#5ad0ff', camera);

      const gap = wrapDistance(player.distance - npc.distance, trackMeta.total);
      setHud({
        playerSpeed: Math.round(Math.abs(player.speed)),
        npcSpeed: Math.round(Math.abs(npc.speed)),
        gap: Math.round(Math.min(gap, trackMeta.total - gap))
      });

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [constantSpeedMode, trackMeta.total]);

  return (
    <section className="game-shell" aria-label="Racer gameplay view">
      <header className="game-topbar">
        <div>
          <h2>Neon Circuit Sprint</h2>
          <p>Narrow circuit + F1 style cars. NPC follows behind through corners for AI tuning.</p>
        </div>
        <div className="game-controls">
          <button type="button" onClick={() => setConstantSpeedMode((prev) => !prev)}>
            {constantSpeedMode ? 'Disable Constant Speed' : 'Simulate Constant Speed'}
          </button>
          <button type="button" onClick={onExit}>
            Back to Menu
          </button>
        </div>
      </header>

      <canvas ref={canvasRef} className="game-canvas" width={1180} height={660} />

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
      </aside>
    </section>
  );
}
