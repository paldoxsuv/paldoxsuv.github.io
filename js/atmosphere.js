/**
 * Тонкий атмосферный слой тлеющих искр и пепла на canvas.
 * Автоматически отключается при prefers-reduced-motion: reduce.
 */

export function initAtmosphere(canvas) {
  if (!canvas || typeof window === "undefined") return;

  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  if (reducedMotion && reducedMotion.matches) {
    return;
  }

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  let width = 0;
  let height = 0;
  let rafId = 0;

  const particles = Array.from({ length: 34 }, (_, idx) => ({
    x: Math.random(),
    y: Math.random(),
    radius: 0.7 + Math.random() * 1.9,
    speedY: 0.00018 + Math.random() * 0.00038,
    driftX: (Math.random() - 0.5) * 0.00018,
    phase: Math.random() * Math.PI * 2,
    warm: idx % 5 === 0
  }));

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function frame(now) {
    ctx.clearRect(0, 0, width, height);

    for (const p of particles) {
      p.y -= p.speedY;
      p.x += p.driftX + Math.sin(now * 0.0004 + p.phase) * 0.00008;

      if (p.y < -0.04) {
        p.y = 1.04;
        p.x = Math.random();
      }
      if (p.x < -0.04) p.x = 1.04;
      if (p.x > 1.04) p.x = -0.04;

      const alpha = 0.14 + 0.24 * (0.5 + 0.5 * Math.sin(now * 0.0012 + p.phase));
      ctx.beginPath();
      ctx.arc(p.x * width, p.y * height, p.radius, 0, Math.PI * 2);
      ctx.fillStyle = p.warm
        ? `rgba(232, 162, 92, ${alpha.toFixed(3)})`
        : `rgba(186, 134, 252, ${alpha.toFixed(3)})`;
      ctx.fill();
    }

    rafId = window.requestAnimationFrame(frame);
  }

  resize();
  window.addEventListener("resize", resize, { passive: true });
  rafId = window.requestAnimationFrame(frame);

  return () => {
    window.cancelAnimationFrame(rafId);
    window.removeEventListener("resize", resize);
  };
}
