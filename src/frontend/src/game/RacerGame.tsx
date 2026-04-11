import { useEffect, useMemo, useRef, useState } from 'react';
import { TRACK_WIDTH, buildTrackLengths, getTrackPoints, sampleTrack, wrapDistance, type TrackSample, type Vec2 } from './track';

type RacerGameProps = {
  onExit: () => void;
};

type InputState = {
  accelerate: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
  boost: boolean;
  tiltUp: boolean;
  tiltDown: boolean;
};

type EngineCar = {
  distance: number;
  lateralOffset: number;
  lateralVelocity: number;
  speed: number;
  heading: number;
};

type CarRenderDynamics = {
  steer: number;
  speedRatio: number;
  brake: number;
};

const NPC_FOLLOW_GAP = 190;
const PLAYER_MAX_SPEED = 580;
const PLAYER_REVERSE_SPEED = -160;
const NPC_MAX_SPEED = 560;
const BASE_CAMERA_ZOOM = 0.9;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export default function RacerGame({ onExit }: RacerGameProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number>();
  const cameraRef = useRef<{ x: number; y: number; heading: number }>({ x: 0, y: 0, heading: 0 });
  const boostPulseRef = useRef(0);
  const zoomRef = useRef(1);
  const tiltRef = useRef(0.58);
  const targetZoomRef = useRef(1);
  const targetTiltRef = useRef(0.58);

  const inputRef = useRef<InputState>({ accelerate: false, brake: false, left: false, right: false, boost: false, tiltUp: false, tiltDown: false });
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
  const [hud, setHud] = useState({ playerSpeed: 0, npcSpeed: 0, gap: NPC_FOLLOW_GAP, drift: 0, zoom: 100, tilt: 58 });

  const trackPoints = useMemo(() => getTrackPoints(), []);
  const trackMeta = useMemo(() => buildTrackLengths(trackPoints), [trackPoints]);

  const toWorldPosition = (car: EngineCar): TrackSample => {
    const sample = sampleTrack(trackPoints, trackMeta.lengths, trackMeta.total, car.distance);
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
      if (event.shiftKey && key === 'arrowup') {
        inputRef.current.tiltUp = true;
        event.preventDefault();
        return;
      }
      if (event.shiftKey && key === 'arrowdown') {
        inputRef.current.tiltDown = true;
        event.preventDefault();
        return;
      }
      if (key === 'arrowup' || key === 'w') inputRef.current.accelerate = true;
      if (key === 'arrowdown' || key === 's') inputRef.current.brake = true;
      if (key === 'arrowleft' || key === 'a') inputRef.current.left = true;
      if (key === 'arrowright' || key === 'd') inputRef.current.right = true;
      if (key === 'b') inputRef.current.boost = true;
    };

    const onUp = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (key === 'arrowup' || key === 'w') inputRef.current.accelerate = false;
      if (key === 'arrowdown' || key === 's') inputRef.current.brake = false;
      if (key === 'arrowleft' || key === 'a') inputRef.current.left = false;
      if (key === 'arrowright' || key === 'd') inputRef.current.right = false;
      if (key === 'arrowup') inputRef.current.tiltUp = false;
      if (key === 'arrowdown') inputRef.current.tiltDown = false;
      if (key === 'b') inputRef.current.boost = false;
    };

    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const delta = -event.deltaY * 0.0012;
      targetZoomRef.current = clamp(targetZoomRef.current + delta, 0.55, 2.1);
    };

    const canvas = canvasRef.current;
    canvas?.addEventListener('wheel', onWheel, { passive: false });

    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      canvas?.removeEventListener('wheel', onWheel);
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let previous = performance.now();

    const drawF1Car = (
      position: Vec2,
      heading: number,
      color: string,
      camera: { x: number; y: number; heading: number },
      dynamics: CarRenderDynamics,
      scale = 1.6
    ) => {
      const dx = position.x - camera.x;
      const dy = position.y - camera.y;
      const cos = Math.cos(-camera.heading);
      const sin = Math.sin(-camera.heading);
      const rx = dx * cos - dy * sin;
      const ry = dx * sin + dy * cos;

      const sx = canvas.width / 2 + rx * BASE_CAMERA_ZOOM * zoomRef.current;
      const sy = canvas.height * 0.68 + ry * BASE_CAMERA_ZOOM * tiltRef.current;

      ctx.save();
      const lateralLoadShift = dynamics.steer * Math.min(2.2, 1.2 + dynamics.speedRatio);
      const pitchVisual = (dynamics.brake * 1.2 - dynamics.speedRatio * 0.35) * 0.8;
      ctx.translate(sx + lateralLoadShift, sy + pitchVisual);
      ctx.rotate(heading - camera.heading);
      ctx.scale(scale * 1, scale * (0.76 + dynamics.speedRatio * 0.03));

      ctx.fillStyle = '#060913';
      ctx.fillRect(-24, -34, 48, 6); // front wing plane
      ctx.fillRect(-21, 27, 42, 7); // rear wing plane
      ctx.fillRect(-14, 33, 28, 4); // diffuser hint

      ctx.fillStyle = color;
      ctx.beginPath(); // nose cone
      ctx.moveTo(0, -49);
      ctx.lineTo(5.2, -24);
      ctx.lineTo(-5.2, -24);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath(); // central slim body with wider rear aero section
      ctx.moveTo(0, -30);
      ctx.lineTo(8.4, -14);
      ctx.lineTo(10.8, 8);
      ctx.lineTo(12, 21);
      ctx.lineTo(8, 38);
      ctx.lineTo(-8, 38);
      ctx.lineTo(-12, 21);
      ctx.lineTo(-10.8, 8);
      ctx.lineTo(-8.4, -14);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#0d1836';
      ctx.beginPath(); // sidepod suggestions
      ctx.ellipse(-10.5, 4, 3.8, 10, -0.12, 0, Math.PI * 2);
      ctx.ellipse(10.5, 4, 3.8, 10, 0.12, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#d8ecff';
      ctx.beginPath(); // cockpit / driver cell hint
      ctx.ellipse(0, -6, 4.8, 8.5, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#0b1020'; // exposed open wheels
      ctx.beginPath();
      ctx.roundRect(-22, -31, 9, 14, 2.5);
      ctx.roundRect(13, -31, 9, 14, 2.5);
      ctx.roundRect(-23, 17, 10, 15, 2.5);
      ctx.roundRect(13, 17, 10, 15, 2.5);
      ctx.fill();

      ctx.restore();
    };

    const renderTrack = (camera: { x: number; y: number; heading: number }) => {
      ctx.fillStyle = '#05080f';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.save();
      ctx.translate(canvas.width / 2, canvas.height * 0.68);
      ctx.rotate(-camera.heading);
      const dynamicZoom = BASE_CAMERA_ZOOM * zoomRef.current;
      ctx.transform(dynamicZoom, 0, -0.34 * dynamicZoom, tiltRef.current * dynamicZoom, 0, 0);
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
      const brakeInput = inputs.brake ? 1 : 0;

      if (boostPulseRef.current > 0) {
        boostPulseRef.current = Math.max(boostPulseRef.current - dt, 0);
      }

      const wantsBoost = (inputs.boost || boostPulseRef.current > 0) && boostEnergyRef.current > 0;

      if (inputs.tiltUp) targetTiltRef.current = clamp(targetTiltRef.current + dt * 0.28, 0.46, 0.9);
      if (inputs.tiltDown) targetTiltRef.current = clamp(targetTiltRef.current - dt * 0.28, 0.46, 0.9);

      zoomRef.current = lerp(zoomRef.current, targetZoomRef.current, clamp(dt * 6.2, 0, 1));
      tiltRef.current = lerp(tiltRef.current, targetTiltRef.current, clamp(dt * 5.8, 0, 1));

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

        const boostAccel = wantsBoost ? 440 : 0;
        const accelForce = accelInput * (400 + boostAccel);
        const brakeForce = brakeInput * 520;
        const aeroDrag = 0.0019 * player.speed * Math.abs(player.speed);
        const rollingDrag = 1.15 * player.speed;

        player.speed += (accelForce - brakeForce - aeroDrag - rollingDrag) * dt;
        const dynamicTopSpeed = wantsBoost ? PLAYER_MAX_SPEED + 130 : PLAYER_MAX_SPEED;
        player.speed = clamp(player.speed, PLAYER_REVERSE_SPEED, dynamicTopSpeed);
      }

      const steerInput = (inputs.right ? 1 : 0) - (inputs.left ? 1 : 0);
      const speedRatio = clamp(Math.abs(player.speed) / (PLAYER_MAX_SPEED + 130), 0, 1);
      const steerAuthority = lerp(305, 214, speedRatio);
      const centeringForce = lerp(0.52, 0.84, speedRatio);
      const gripDamping = lerp(8.2, 10.8, speedRatio);
      const rearRotationPulse = steerInput * brakeInput * 12;

      player.lateralVelocity += (steerInput * steerAuthority + rearRotationPulse) * dt;
      player.lateralVelocity += -player.lateralOffset * centeringForce * dt;
      player.lateralVelocity *= Math.exp(-dt * gripDamping);
      player.lateralVelocity = clamp(player.lateralVelocity, -96, 96);

      player.lateralOffset += player.lateralVelocity * dt;

      const railLimit = TRACK_WIDTH * 0.45;
      const railOverflow = Math.abs(player.lateralOffset) - railLimit;
      if (railOverflow > 0) {
        const railDirection = Math.sign(player.lateralOffset);
        player.lateralOffset -= railDirection * railOverflow * 0.42;
        player.lateralVelocity -= railDirection * railOverflow * 18;
        player.speed *= 1 - clamp(railOverflow / 95, 0.02, 0.12);
      }

      const slipPenalty = clamp(Math.abs(player.lateralVelocity) * 0.00072, 0, 0.18);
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

      const targetPlayerHeading = Math.atan2(playerPose.tangent.y, playerPose.tangent.x) + Math.PI / 2 + player.lateralVelocity * 0.0012;
      player.heading = lerp(player.heading, targetPlayerHeading, clamp(dt * 13, 0, 1));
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
      drawF1Car(npcPose.point, npc.heading, '#ff6f96', cameraRef.current, { steer: npc.lateralVelocity * 0.02, speedRatio: 0.7, brake: 0 }, 1.56);
      drawF1Car(playerPose.point, player.heading, '#63d8ff', cameraRef.current, { steer: steerInput, speedRatio, brake: brakeInput }, 1.74);

      const gap = wrapDistance(player.distance - npc.distance, trackMeta.total);
      setHud({
        playerSpeed: Math.round(Math.abs(player.speed)),
        npcSpeed: Math.round(Math.abs(npc.speed)),
        gap: Math.round(Math.min(gap, trackMeta.total - gap)),
        drift: Math.round(Math.abs(player.lateralVelocity) * 2.3),
        zoom: Math.round(zoomRef.current * 100),
        tilt: Math.round(tiltRef.current * 100)
      });

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [constantSpeedMode, trackMeta.total, trackMeta.lengths, trackPoints]);

  return (
    <section className="game-shell" aria-label="Racer gameplay view">
      <header className="game-topbar">
        <div>
          <h2>Neon Circuit Sprint</h2>
          <p>3D-leaning camera, wheel zoom, Shift+Up/Down tilt, momentum drift, and nitrous burst boost.</p>
        </div>
        <div className="game-controls">
          <button type="button" onClick={() => setConstantSpeedMode((prev) => !prev)}>
            {constantSpeedMode ? 'Disable Constant Speed' : 'Simulate Constant Speed'}
          </button>
          <button type="button" onClick={() => (boostPulseRef.current = 0.9)}>
Nitrous Burst (B)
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
        <p>
          <span>Zoom</span>
          <strong>{hud.zoom}%</strong>
        </p>
        <p>
          <span>Tilt</span>
          <strong>{hud.tilt}%</strong>
        </p>
      </aside>
    </section>
  );
}
