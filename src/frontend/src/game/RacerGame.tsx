import { useEffect, useRef, useState } from 'react';

type RacerGameProps = {
  onExit: () => void;
};

type InputState = {
  accelerate: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
  drift: boolean;
};

type KartState = {
  x: number;
  y: number;
  heading: number;
  speed: number;
  driftCharge: number;
};

const TRACK_CENTER_X = 0;
const TRACK_CENTER_Y = 0;
const TRACK_HALF_W = 520;
const TRACK_HALF_H = 320;
const TRACK_CORNER_RADIUS = 180;
const TRACK_LANE_WIDTH = 150;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const roundedRectSignedDistance = (x: number, y: number) => {
  const localX = Math.abs(x - TRACK_CENTER_X) - (TRACK_HALF_W - TRACK_CORNER_RADIUS);
  const localY = Math.abs(y - TRACK_CENTER_Y) - (TRACK_HALF_H - TRACK_CORNER_RADIUS);

  const qx = Math.max(localX, 0);
  const qy = Math.max(localY, 0);
  const outsideDistance = Math.hypot(qx, qy) - TRACK_CORNER_RADIUS;
  const insideDistance = Math.min(Math.max(localX, localY), 0) - TRACK_CORNER_RADIUS;

  return outsideDistance + insideDistance;
};

const isOnRoad = (x: number, y: number) => {
  const distance = Math.abs(roundedRectSignedDistance(x, y));
  return distance < TRACK_LANE_WIDTH * 0.5;
};

export default function RacerGame({ onExit }: RacerGameProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animationRef = useRef<number>();
  const inputRef = useRef<InputState>({ accelerate: false, brake: false, left: false, right: false, drift: false });
  const kartRef = useRef<KartState>({ x: 0, y: 220, heading: -Math.PI / 2, speed: 0, driftCharge: 0 });
  const [hud, setHud] = useState({ speed: 0, boost: 0 });

  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowUp' || event.key === 'w') inputRef.current.accelerate = true;
      if (event.key === 'ArrowDown' || event.key === 's') inputRef.current.brake = true;
      if (event.key === 'ArrowLeft' || event.key === 'a') inputRef.current.left = true;
      if (event.key === 'ArrowRight' || event.key === 'd') inputRef.current.right = true;
      if (event.key === ' ') inputRef.current.drift = true;
    };

    const keyup = (event: KeyboardEvent) => {
      if (event.key === 'ArrowUp' || event.key === 'w') inputRef.current.accelerate = false;
      if (event.key === 'ArrowDown' || event.key === 's') inputRef.current.brake = false;
      if (event.key === 'ArrowLeft' || event.key === 'a') inputRef.current.left = false;
      if (event.key === 'ArrowRight' || event.key === 'd') inputRef.current.right = false;
      if (event.key === ' ') inputRef.current.drift = false;
    };

    window.addEventListener('keydown', keydown);
    window.addEventListener('keyup', keyup);

    return () => {
      window.removeEventListener('keydown', keydown);
      window.removeEventListener('keyup', keyup);
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const context = canvas.getContext('2d');
    if (!context) return;

    let previous = performance.now();

    const renderTrack = (ctx: CanvasRenderingContext2D, camX: number, camY: number) => {
      ctx.fillStyle = '#0a1224';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.save();
      ctx.translate(canvas.width / 2 - camX, canvas.height / 2 - camY);

      const drawRoundedRect = (fill: string, inflate: number) => {
        const width = TRACK_HALF_W * 2 + inflate * 2;
        const height = TRACK_HALF_H * 2 + inflate * 2;
        const radius = TRACK_CORNER_RADIUS + inflate;

        ctx.beginPath();
        ctx.roundRect(-width / 2, -height / 2, width, height, radius);
        ctx.fillStyle = fill;
        ctx.fill();
      };

      drawRoundedRect('#2b7d45', 340);
      drawRoundedRect('#191d28', TRACK_LANE_WIDTH * 0.5);
      drawRoundedRect('#303747', -TRACK_LANE_WIDTH * 0.5);

      ctx.strokeStyle = '#d6e0ff';
      ctx.lineWidth = 6;
      ctx.setLineDash([22, 18]);
      ctx.beginPath();
      ctx.roundRect(
        -TRACK_HALF_W + TRACK_LANE_WIDTH * 0.5,
        -TRACK_HALF_H + TRACK_LANE_WIDTH * 0.5,
        TRACK_HALF_W * 2 - TRACK_LANE_WIDTH,
        TRACK_HALF_H * 2 - TRACK_LANE_WIDTH,
        TRACK_CORNER_RADIUS - TRACK_LANE_WIDTH * 0.5
      );
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#7fd7ff';
      ctx.fillRect(-16, TRACK_HALF_H - TRACK_LANE_WIDTH * 0.5 - 120, 32, 120);

      ctx.restore();
    };

    const renderKart = (ctx: CanvasRenderingContext2D, kart: KartState, camX: number, camY: number) => {
      const screenX = canvas.width / 2 + (kart.x - camX);
      const screenY = canvas.height / 2 + (kart.y - camY);

      ctx.save();
      ctx.translate(screenX, screenY);
      ctx.rotate(kart.heading);

      ctx.fillStyle = '#57c2ff';
      ctx.fillRect(-18, -30, 36, 60);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-8, -25, 16, 18);
      ctx.fillStyle = '#0f1736';
      ctx.fillRect(-22, -28, 8, 16);
      ctx.fillRect(14, -28, 8, 16);
      ctx.fillRect(-22, 12, 8, 16);
      ctx.fillRect(14, 12, 8, 16);

      ctx.restore();
    };

    const tick = (now: number) => {
      const dt = clamp((now - previous) / 1000, 0, 0.05);
      previous = now;

      const kart = kartRef.current;
      const controls = inputRef.current;

      const acceleration = controls.accelerate ? 240 : 0;
      const braking = controls.brake ? 220 : 0;
      const drag = 1.45;

      kart.speed += (acceleration - braking - kart.speed * drag) * dt;
      kart.speed = clamp(kart.speed, -140, 420);

      const turnStrength = controls.drift ? 1.8 : 1.15;
      const steerInput = (controls.right ? 1 : 0) - (controls.left ? 1 : 0);
      const turnRate = steerInput * turnStrength * clamp(Math.abs(kart.speed) / 180, 0.3, 1.8);
      kart.heading += turnRate * dt;

      if (controls.drift && Math.abs(steerInput) > 0.2 && Math.abs(kart.speed) > 120) {
        kart.driftCharge = clamp(kart.driftCharge + dt * 28, 0, 100);
      } else if (!controls.drift && kart.driftCharge > 22) {
        kart.speed += 160 * (kart.driftCharge / 100);
        kart.driftCharge = 0;
      } else {
        kart.driftCharge = Math.max(kart.driftCharge - dt * 20, 0);
      }

      const traction = isOnRoad(kart.x, kart.y) ? 1 : 0.55;
      const velocity = kart.speed * traction;

      kart.x += Math.cos(kart.heading - Math.PI / 2) * velocity * dt;
      kart.y += Math.sin(kart.heading - Math.PI / 2) * velocity * dt;

      const camX = kart.x + Math.cos(kart.heading - Math.PI / 2) * 90;
      const camY = kart.y + Math.sin(kart.heading - Math.PI / 2) * 90;

      renderTrack(context, camX, camY);
      renderKart(context, kart, camX, camY);

      setHud({ speed: Math.round(Math.abs(kart.speed)), boost: Math.round(kart.driftCharge) });

      animationRef.current = requestAnimationFrame(tick);
    };

    animationRef.current = requestAnimationFrame(tick);

    return () => {
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
    };
  }, []);

  return (
    <section className="game-shell" aria-label="Racer gameplay view">
      <header className="game-topbar">
        <div>
          <h2>Neon Circuit Sprint</h2>
          <p>Arcade kart prototype — Arrow Keys / WASD to drive, Space to drift boost.</p>
        </div>
        <button type="button" onClick={onExit}>
          Back to Menu
        </button>
      </header>

      <canvas ref={canvasRef} className="game-canvas" width={1100} height={620} />

      <aside className="hud-panel" aria-live="polite">
        <p>
          <span>Speed</span>
          <strong>{hud.speed} km/h</strong>
        </p>
        <p>
          <span>Boost</span>
          <strong>{hud.boost}%</strong>
        </p>
      </aside>
    </section>
  );
}
