"use client";

import { useEffect, useRef } from "react";

interface Props {
  originalImage: string;
  segmentedObjectImage: string;
  replayKey: number;
  onComplete?: () => void;
}

interface Particle {
  x: number; y: number; vx: number; vy: number; size: number;
  life: number; color: string; phase: number;
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
}

/** Canvas particle dissolve: samples only every fourth pixel for a light RAF loop. */
export function BackgroundDissolveCanvas({ originalImage, segmentedObjectImage, replayKey, onComplete }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let frame = 0;
    let disposed = false;
    let completed = false;
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;

    void Promise.all([loadImage(originalImage), loadImage(segmentedObjectImage)]).then(([original, object]) => {
      if (disposed) return;
      const width = original.naturalWidth;
      const height = original.naturalHeight;
      canvas.width = width;
      canvas.height = height;

      // Read both aligned images once. Transparent object pixels identify background.
      const sourceCanvas = document.createElement("canvas");
      const objectCanvas = document.createElement("canvas");
      sourceCanvas.width = objectCanvas.width = width;
      sourceCanvas.height = objectCanvas.height = height;
      const sourceContext = sourceCanvas.getContext("2d", { willReadFrequently: true })!;
      const objectContext = objectCanvas.getContext("2d", { willReadFrequently: true })!;
      sourceContext.drawImage(original, 0, 0, width, height);
      objectContext.drawImage(object, 0, 0, width, height);
      const sourcePixels = sourceContext.getImageData(0, 0, width, height).data;
      const objectPixels = objectContext.getImageData(0, 0, width, height).data;
      const particles: Particle[] = [];
      for (let y = 0; y < height; y += 4) {
        for (let x = 0; x < width; x += 4) {
          const p = (y * width + x) * 4;
          if (objectPixels[p + 3] > 24) continue;
          const alpha = sourcePixels[p + 3] / 255;
          if (alpha < 0.08) continue;
          const color = `rgba(${sourcePixels[p]},${sourcePixels[p + 1]},${sourcePixels[p + 2]},${alpha})`;
          particles.push({ x, y, vx: (Math.random() - 0.5) * 0.45 + 0.22, vy: -0.3 - Math.random() * 0.9, size: 1 + Math.random() * 1.7, life: 1, color, phase: Math.random() * Math.PI * 2 });
        }
      }

      const started = performance.now();
      const duration = 1200;
      const draw = (now: number) => {
        if (disposed) return;
        const progress = Math.min(1, (now - started) / duration);
        context.clearRect(0, 0, width, height);

        // Lift and softly glow the isolated object while background particles disperse.
        const scale = 1 + 0.05 * Math.min(1, progress * 2.5);
        context.save();
        context.translate(width / 2, height / 2);
        context.scale(scale, scale);
        context.shadowColor = "rgba(122, 255, 210, 0.72)";
        context.shadowBlur = 18 * (1 - progress * 0.35);
        context.drawImage(object, -width / 2, -height / 2, width, height);
        context.restore();

        for (const particle of particles) {
          const age = Math.max(0, (now - started) / duration - particle.phase * 0.025);
          if (age >= 1) continue;
          const turbulence = Math.sin(now * 0.004 + particle.phase + particle.y * 0.012);
          const x = particle.x + particle.vx * now * 0.12 + turbulence * 14 * age;
          const y = particle.y + particle.vy * now * 0.11 - 24 * age;
          context.globalAlpha = (1 - age) * (1 - progress * 0.25);
          context.fillStyle = particle.color;
          context.fillRect(x, y, particle.size, particle.size);
        }
        context.globalAlpha = 1;

        if (progress < 1) frame = requestAnimationFrame(draw);
        else {
          // Leave only the transparent cutout when the dissolve is finished.
          context.clearRect(0, 0, width, height);
          context.drawImage(object, 0, 0, width, height);
          if (!completed) { completed = true; onComplete?.(); }
        }
      };
      frame = requestAnimationFrame(draw);
    }).catch(() => onComplete?.());

    return () => { disposed = true; cancelAnimationFrame(frame); };
  }, [originalImage, segmentedObjectImage, replayKey, onComplete]);

  return <canvas ref={canvasRef} aria-label="Ảnh đã tách nền với hiệu ứng tan biến" className="pointer-events-none absolute inset-0 h-full w-full object-contain" />;
}
