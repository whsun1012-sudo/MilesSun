(() => {
  "use strict";

  const DURATION = 40;
  const TAU = Math.PI * 2;
  const canvas = document.getElementById("stage");
  const ctx = canvas.getContext("2d");
  const film = document.getElementById("film");

  const ui = {
    intro: document.getElementById("intro"),
    start: document.getElementById("start-button"),
    progress: document.getElementById("progress"),
    currentTime: document.getElementById("current-time"),
    play: document.getElementById("play-button"),
    playIcon: document.getElementById("play-icon"),
    sound: document.getElementById("sound-button"),
    soundIcon: document.getElementById("sound-icon"),
    fullscreen: document.getElementById("fullscreen-button"),
    chapterNumber: document.getElementById("chapter-number"),
    chapterName: document.getElementById("chapter-name"),
    chapter: document.getElementById("chapter"),
    subtitle: document.getElementById("subtitle"),
    ending: document.getElementById("ending"),
    replay: document.getElementById("replay-button"),
  };

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, value) => {
    const t = clamp((value - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
  const easeOut = (t) => 1 - Math.pow(1 - clamp(t), 3);

  function mulberry32(seed) {
    return function random() {
      let t = (seed += 0x6d2b79f5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const random = mulberry32(20261214);
  const stars = Array.from({ length: 170 }, (_, index) => ({
    x: random(),
    y: Math.pow(random(), 1.18) * 0.69,
    radius: 0.35 + random() * (index % 11 === 0 ? 1.7 : 1.05),
    phase: random() * TAU,
    speed: 0.45 + random() * 1.1,
    brightness: 0.22 + random() * 0.66,
    warm: random() > 0.78,
  }));

  const cloudSprite = document.createElement("canvas");
  cloudSprite.width = 512;
  cloudSprite.height = 128;
  const cloudContext = cloudSprite.getContext("2d");
  [
    [256, 76, 220, 25],
    [172, 66, 112, 34],
    [342, 70, 132, 30],
  ].forEach(([x, y, radiusX, radiusY]) => {
    cloudContext.save();
    cloudContext.translate(x, y);
    cloudContext.scale(1, radiusY / radiusX);
    const gradient = cloudContext.createRadialGradient(0, 0, 0, 0, 0, radiusX);
    gradient.addColorStop(0, "rgba(190, 215, 207, 0.24)");
    gradient.addColorStop(0.55, "rgba(190, 215, 207, 0.1)");
    gradient.addColorStop(1, "rgba(190, 215, 207, 0)");
    cloudContext.fillStyle = gradient;
    cloudContext.beginPath();
    cloudContext.arc(0, 0, radiusX, 0, TAU);
    cloudContext.fill();
    cloudContext.restore();
  });

  const clouds = Array.from({ length: 5 }, () => ({
    x: random(),
    y: 0.22 + random() * 0.35,
    width: 0.14 + random() * 0.22,
    speed: 0.0015 + random() * 0.0025,
    alpha: 0.3 + random() * 0.32,
  }));

  const grass = Array.from({ length: 115 }, () => ({
    x: random(),
    y: 0.73 + Math.pow(random(), 0.72) * 0.29,
    height: 0.45 + random() * 0.9,
    phase: random() * TAU,
    bend: -0.5 + random(),
    depth: random(),
  }));

  const fireflies = Array.from({ length: 18 }, () => ({
    x: 0.08 + random() * 0.84,
    y: 0.7 + random() * 0.2,
    radius: 0.8 + random() * 1.35,
    phase: random() * TAU,
    drift: 8 + random() * 24,
    speed: 0.25 + random() * 0.45,
  }));

  const chapters = [
    { start: 0, number: "01", name: "星落" },
    { start: 8.5, number: "02", name: "追寻" },
    { start: 17, number: "03", name: "相遇" },
    { start: 26, number: "04", name: "归途" },
  ];

  const subtitles = [
    [1.35, 5.7, "那一夜，一颗星星离开了天空。"],
    [9.1, 15.6, "小狐狸穿过原野，追赶那一点微弱的光。"],
    [18.1, 24.7, "“你也迷路了吗？”它轻轻地问。"],
    [27.3, 32.2, "星星升起时，整个原野都亮了。"],
    [34.0, 38.2, "原来微光从未远去，它只是回家了。"],
  ];

  let W = 0;
  let H = 0;
  let horizon = 0;
  let groundY = 0;
  let foxScale = 100;
  let starX = 0;
  let portrait = false;

  let current = 0;
  let playing = false;
  let started = false;
  let ended = false;
  let lastFrame = null;
  let lastChapter = -1;
  let activeSubtitle = "";
  let soundOn = true;
  let audio = null;

  function resize() {
    const bounds = canvas.getBoundingClientRect();
    W = Math.max(1, bounds.width);
    H = Math.max(1, bounds.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    portrait = W < 700 || W / H < 0.86;
    horizon = H * (portrait ? 0.625 : 0.675);
    groundY = horizon + H * (portrait ? 0.052 : 0.045);
    foxScale = clamp(Math.min(W * 0.105, H * 0.15), 57, 126);
    starX = W * (portrait ? 0.405 : 0.445);
  }

  window.addEventListener("resize", resize, { passive: true });
  resize();

  function radialGlow(x, y, radius, inner, outer = "rgba(255, 190, 110, 0)") {
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, inner);
    gradient.addColorStop(0.42, inner.replace(/[\d.]+\)$/g, "0.16)"));
    gradient.addColorStop(1, outer);
    ctx.fillStyle = gradient;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }

  function drawSky(time) {
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, "#06131d");
    sky.addColorStop(0.38, "#0c2632");
    sky.addColorStop(0.64, "#1c4149");
    sky.addColorStop(0.78, "#49645f");
    sky.addColorStop(1, "#0a2027");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    radialGlow(W * 0.36, horizon * 0.86, Math.max(W, H) * 0.55, "rgba(83, 143, 139, 0.13)");
    radialGlow(W * 0.72, horizon * 0.96, Math.max(W, H) * 0.35, "rgba(218, 142, 94, 0.12)");

    const milkyWay = ctx.createLinearGradient(W * 0.1, 0, W * 0.72, horizon);
    milkyWay.addColorStop(0, "rgba(112, 157, 164, 0)");
    milkyWay.addColorStop(0.5, "rgba(142, 180, 178, 0.035)");
    milkyWay.addColorStop(1, "rgba(112, 157, 164, 0)");
    ctx.fillStyle = milkyWay;
    ctx.beginPath();
    ctx.moveTo(W * 0.08, 0);
    ctx.lineTo(W * 0.34, 0);
    ctx.lineTo(W * 0.8, horizon);
    ctx.lineTo(W * 0.55, horizon);
    ctx.closePath();
    ctx.fill();

    for (const star of stars) {
      const x = star.x * W;
      const y = star.y * H;
      const twinkle = 0.68 + 0.32 * Math.sin(time * star.speed + star.phase);
      ctx.globalAlpha = star.brightness * twinkle;
      ctx.fillStyle = star.warm ? "#ffe0b4" : "#dceeee";
      ctx.beginPath();
      ctx.arc(x, y, star.radius, 0, TAU);
      ctx.fill();

      if (star.radius > 1.65) {
        ctx.globalAlpha *= 0.35;
        ctx.strokeStyle = "#e8f4ee";
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.moveTo(x - star.radius * 3.2, y);
        ctx.lineTo(x + star.radius * 3.2, y);
        ctx.moveTo(x, y - star.radius * 3.2);
        ctx.lineTo(x, y + star.radius * 3.2);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;

    const moonX = W * (portrait ? 0.71 : 0.68);
    const moonY = H * (portrait ? 0.145 : 0.17);
    const moonR = clamp(W * 0.022, 16, 32);
    radialGlow(moonX, moonY, moonR * 6, "rgba(211, 230, 211, 0.17)", "rgba(190, 220, 210, 0)");
    const moonGradient = ctx.createRadialGradient(moonX - moonR * 0.3, moonY - moonR * 0.3, 1, moonX, moonY, moonR);
    moonGradient.addColorStop(0, "#f4efd8");
    moonGradient.addColorStop(1, "#c7d5c6");
    ctx.fillStyle = moonGradient;
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonR, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "rgba(115, 143, 137, 0.12)";
    ctx.beginPath();
    ctx.arc(moonX - moonR * 0.28, moonY + moonR * 0.18, moonR * 0.19, 0, TAU);
    ctx.arc(moonX + moonR * 0.27, moonY - moonR * 0.25, moonR * 0.13, 0, TAU);
    ctx.arc(moonX + moonR * 0.18, moonY + moonR * 0.36, moonR * 0.1, 0, TAU);
    ctx.fill();

    for (const cloud of clouds) {
      const drift = ((cloud.x + time * cloud.speed) % 1.3) - 0.15;
      const x = drift * W;
      const y = cloud.y * H;
      const cw = cloud.width * W;
      ctx.globalAlpha = cloud.alpha;
      ctx.drawImage(cloudSprite, x - cw, y - cw * 0.13, cw * 2, cw * 0.26);
    }
    ctx.globalAlpha = 1;
  }

  function drawMountains() {
    const base = horizon + H * 0.015;
    const amp = H * (portrait ? 0.13 : 0.16);

    ctx.fillStyle = "#102f3a";
    ctx.beginPath();
    ctx.moveTo(-60, base + 30);
    for (let i = 0; i <= 9; i += 1) {
      const x = -60 + (i / 9) * (W + 120);
      const peak = base - amp * (0.25 + 0.7 * Math.abs(Math.sin(i * 1.47 + 0.8)));
      if (i === 0) ctx.lineTo(x, base);
      else ctx.lineTo(x, peak);
    }
    ctx.lineTo(W + 60, base + 40);
    ctx.lineTo(W + 60, H);
    ctx.lineTo(-60, H);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#0d2831";
    ctx.beginPath();
    ctx.moveTo(-60, base + H * 0.04);
    ctx.lineTo(-60, base - amp * 0.22);
    for (let i = 0; i < 6; i += 1) {
      const x0 = -60 + (i / 6) * (W + 120);
      const step = (W + 120) / 6;
      const peak = base - amp * (0.16 + 0.34 * Math.abs(Math.sin(i * 1.22 + 2.1)));
      ctx.quadraticCurveTo(x0 + step * 0.44, peak, x0 + step, base - amp * 0.12);
    }
    ctx.lineTo(W + 60, H);
    ctx.lineTo(-60, H);
    ctx.closePath();
    ctx.fill();

    const mist = ctx.createLinearGradient(0, base - 30, 0, base + 80);
    mist.addColorStop(0, "rgba(126, 167, 157, 0)");
    mist.addColorStop(0.5, "rgba(126, 167, 157, 0.075)");
    mist.addColorStop(1, "rgba(126, 167, 157, 0)");
    ctx.fillStyle = mist;
    ctx.fillRect(0, base - 30, W, 110);

    const ground = ctx.createLinearGradient(0, horizon, 0, H);
    ground.addColorStop(0, "#173b3e");
    ground.addColorStop(0.28, "#102e32");
    ground.addColorStop(0.7, "#0a2228");
    ground.addColorStop(1, "#06191f");
    ctx.fillStyle = ground;
    ctx.beginPath();
    ctx.moveTo(0, horizon + H * 0.015);
    ctx.bezierCurveTo(W * 0.18, horizon - H * 0.018, W * 0.34, horizon + H * 0.035, W * 0.53, horizon + H * 0.012);
    ctx.bezierCurveTo(W * 0.72, horizon - H * 0.012, W * 0.86, horizon + H * 0.025, W, horizon + H * 0.005);
    ctx.lineTo(W, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "rgba(8, 27, 31, 0.55)";
    ctx.beginPath();
    ctx.moveTo(0, horizon + H * 0.08);
    ctx.bezierCurveTo(W * 0.22, horizon + H * 0.025, W * 0.35, horizon + H * 0.11, W * 0.56, horizon + H * 0.085);
    ctx.bezierCurveTo(W * 0.77, horizon + H * 0.06, W * 0.88, horizon + H * 0.1, W, horizon + H * 0.07);
    ctx.lineTo(W, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    ctx.fill();
  }

  function drawPath() {
    const pathWidth = foxScale * 0.55;
    ctx.beginPath();
    ctx.moveTo(starX - pathWidth * 0.25, groundY - 3);
    ctx.bezierCurveTo(starX - pathWidth * 0.7, groundY + H * 0.07, W * 0.31, H * 0.84, W * 0.25, H + 20);
    ctx.lineTo(W * 0.49, H + 20);
    ctx.bezierCurveTo(W * 0.47, H * 0.87, starX + pathWidth * 0.9, groundY + H * 0.08, starX + pathWidth * 0.35, groundY - 3);
    ctx.closePath();
    ctx.fillStyle = "rgba(167, 163, 121, 0.075)";
    ctx.fill();

    ctx.strokeStyle = "rgba(193, 182, 137, 0.07)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(starX - pathWidth * 0.3, groundY + 4);
    ctx.bezierCurveTo(starX - pathWidth, groundY + H * 0.1, W * 0.34, H * 0.86, W * 0.29, H);
    ctx.stroke();

    const stones = [
      [0.02, -0.18], [0.09, 0.2], [0.18, -0.12], [0.29, 0.16],
      [0.42, -0.1], [0.57, 0.13], [0.72, -0.08],
    ];
    stones.forEach(([p, side], index) => {
      const y = lerp(groundY + 12, H + 8, p);
      const x = lerp(starX, W * 0.37, p) + side * foxScale * (0.4 + p * 1.4);
      const r = (1.2 + p * 3.1) * (index % 2 ? 0.8 : 1);
      ctx.fillStyle = `rgba(177, 183, 151, ${0.08 + p * 0.08})`;
      ctx.beginPath();
      ctx.ellipse(x, y, r * 1.8, r * 0.65, -0.15, 0, TAU);
      ctx.fill();
    });
  }

  function drawGrass(time, foreground = false) {
    const windStrength = 0.7 + smooth(7, 12, current) * 0.45;
    for (const blade of grass) {
      if (foreground !== (blade.y > 0.88)) continue;
      const x = blade.x * W;
      const y = blade.y * H;
      const height = blade.height * foxScale * (foreground ? 0.75 : 0.36) * (0.6 + blade.depth * 0.65);
      const sway = Math.sin(time * 0.85 + blade.phase) * 5 * windStrength;
      const bend = (blade.bend * 13 + sway) * (height / 50);
      ctx.strokeStyle = foreground
        ? `rgba(4, 20, 24, ${0.72 + blade.depth * 0.2})`
        : `rgba(10, 37, 38, ${0.35 + blade.depth * 0.35})`;
      ctx.lineWidth = foreground ? 1.2 + blade.depth * 1.3 : 0.7 + blade.depth;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + bend * 0.25, y - height * 0.55, x + bend, y - height);
      ctx.stroke();

      if (blade.depth > 0.78 && foreground) {
        ctx.beginPath();
        ctx.moveTo(x + 2, y);
        ctx.quadraticCurveTo(x - bend * 0.2, y - height * 0.45, x - 5 + bend * 0.4, y - height * 0.7);
        ctx.stroke();
      }
    }
  }

  function drawFireflies(time) {
    const visibility = 0.25 + smooth(15, 22, current) * 0.75;
    for (const fly of fireflies) {
      const x = fly.x * W + Math.sin(time * fly.speed + fly.phase) * fly.drift;
      const y = fly.y * H + Math.cos(time * fly.speed * 0.7 + fly.phase) * 10;
      const pulse = Math.max(0, Math.sin(time * 1.4 + fly.phase));
      const alpha = pulse * pulse * visibility * 0.65;
      if (alpha < 0.01) continue;
      radialGlow(x, y, 14, `rgba(255, 214, 133, ${alpha * 0.55})`);
      ctx.fillStyle = `rgba(255, 226, 159, ${alpha})`;
      ctx.beginPath();
      ctx.arc(x, y, fly.radius, 0, TAU);
      ctx.fill();
    }
  }

  function starPath(x, y, outer, inner, rotation = -Math.PI / 2) {
    ctx.beginPath();
    for (let i = 0; i < 10; i += 1) {
      const radius = i % 2 === 0 ? outer : inner;
      const angle = rotation + (i * Math.PI) / 5;
      const px = x + Math.cos(angle) * radius;
      const py = y + Math.sin(angle) * radius;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function starPosition() {
    const restRadius = clamp(foxScale * 0.14, 8, 17);
    const restX = starX;
    const restY = groundY - restRadius - 3;

    if (current < 1.2) {
      return {
        x: W * 0.84,
        y: H * 0.18,
        radius: restRadius * 0.8,
        rest: false,
      };
    }

    if (current < 5.8) {
      const p = clamp((current - 1.2) / 4.6);
      const fall = Math.pow(p, 1.28);
      return {
        x: lerp(W * 0.84, restX, p),
        y: lerp(H * 0.18, restY, fall),
        radius: lerp(restRadius * 0.8, restRadius, p),
        rest: false,
        fallProgress: p,
      };
    }

    if (current < 26.5) {
      const hopP = smooth(22.45, 23.05, current);
      const hop = Math.sin(hopP * Math.PI) * foxScale * 0.16;
      const pulse = 1 + Math.sin(current * 2.2) * 0.035;
      return {
        x: restX,
        y: restY - hop,
        radius: restRadius * pulse,
        rest: true,
      };
    }

    const rise = smooth(26.5, 34, current);
    return {
      x: lerp(restX, W * 0.53, easeOut(rise)),
      y: lerp(restY, H * 0.15, rise),
      radius: lerp(restRadius, restRadius * 0.58, rise),
      rest: false,
      rise,
    };
  }

  function drawShootingTrail(star) {
    if (current < 1.2 || current > 5.8 || !star.fallProgress) return;
    const p = star.fallProgress;
    const tailLength = 0.15 + Math.sin(p * Math.PI) * 0.07;
    const tailP = Math.max(0, p - tailLength);
    const tx = lerp(W * 0.84, starX, tailP);
    const ty = lerp(H * 0.18, groundY, Math.pow(tailP, 1.28));
    const gradient = ctx.createLinearGradient(star.x, star.y, tx, ty);
    gradient.addColorStop(0, "rgba(255, 231, 177, 0.7)");
    gradient.addColorStop(0.25, "rgba(255, 198, 123, 0.24)");
    gradient.addColorStop(1, "rgba(255, 188, 112, 0)");
    ctx.strokeStyle = gradient;
    ctx.lineWidth = Math.max(1.2, star.radius * 0.55);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(star.x, star.y);
    ctx.quadraticCurveTo(lerp(star.x, tx, 0.45), lerp(star.y, ty, 0.55) - 4, tx, ty);
    ctx.stroke();
  }

  function drawStar(time) {
    const star = starPosition();
    const breathe = 1 + Math.sin(time * 2.1) * 0.06;
    const glowRadius = star.radius * (star.rest ? 7.5 : 5.5) * breathe;
    const glowAlpha = current > 26.5 ? 0.5 : 0.68;
    radialGlow(star.x, star.y, glowRadius, `rgba(255, 198, 111, ${glowAlpha})`);

    ctx.save();
    ctx.shadowColor = "rgba(255, 190, 99, 0.85)";
    ctx.shadowBlur = star.radius * 1.8;
    const gradient = ctx.createLinearGradient(star.x, star.y - star.radius, star.x, star.y + star.radius);
    gradient.addColorStop(0, "#fff7ce");
    gradient.addColorStop(0.52, "#ffd18a");
    gradient.addColorStop(1, "#eda05e");
    starPath(star.x, star.y, star.radius, star.radius * 0.46, -Math.PI / 2 + (star.rest ? Math.sin(time) * 0.04 : 0));
    ctx.fillStyle = gradient;
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = "rgba(255, 239, 188, 0.55)";
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(star.x - star.radius * 1.9, star.y);
    ctx.lineTo(star.x - star.radius * 1.25, star.y);
    ctx.moveTo(star.x + star.radius * 1.25, star.y);
    ctx.lineTo(star.x + star.radius * 1.9, star.y);
    ctx.stroke();

    const faceAlpha = star.rest ? smooth(18.2, 19.4, current) * (1 - smooth(26.5, 28, current)) : 0;
    if (faceAlpha > 0.01 && star.radius > 9) {
      ctx.globalAlpha = faceAlpha;
      ctx.strokeStyle = "#76503a";
      ctx.fillStyle = "#76503a";
      ctx.lineWidth = Math.max(0.8, star.radius * 0.09);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(star.x - star.radius * 0.22, star.y - star.radius * 0.04, star.radius * 0.055, 0, TAU);
      ctx.arc(star.x + star.radius * 0.22, star.y - star.radius * 0.04, star.radius * 0.055, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(star.x, star.y + star.radius * 0.12, star.radius * 0.2, 0.15, Math.PI - 0.15);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    if (current > 22.6 && current < 24.2) {
      const ringP = (current - 22.6) / 1.6;
      ctx.globalAlpha = (1 - ringP) * 0.38;
      ctx.strokeStyle = "#ffd797";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(star.x, star.y, star.radius + ringP * foxScale * 0.65, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  function leg(x, y, length, angle, color, dark) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.lineCap = "round";
    ctx.strokeStyle = color;
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(1.5, length * 0.63);
    ctx.stroke();
    ctx.strokeStyle = dark;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(1.5, length * 0.55);
    ctx.lineTo(2, length);
    ctx.stroke();
    ctx.fillStyle = "#2c2726";
    ctx.beginPath();
    ctx.ellipse(3, length, 5.5, 3.2, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawFox(time) {
    const startX = W * 0.755;
    const finalX = starX + foxScale * 1.7;
    const runP = smooth(7.2, 16.4, current);
    let x = lerp(startX, finalX, runP);
    let y = groundY + 1;

    const approach = smooth(20.4, 22.2, current) * foxScale * 0.38;
    x -= approach;

    const running = smooth(7.0, 7.8, current) * (1 - smooth(15.4, 16.6, current));
    const standUp = smooth(4.1, 6.1, current);
    const initialSit = 1 - standUp;
    const finalSit = smooth(23.7, 25.6, current);
    const sit = current < 7 ? initialSit : finalSit;
    const runCycle = current * 2.75;
    const bob = Math.abs(Math.sin(runCycle * TAU)) * 2.6 * running;

    let gaze;
    if (current < 6.5) gaze = -0.26;
    else if (current < 16.5) gaze = 0.05;
    else if (current < 26.5) gaze = 0.2;
    else gaze = lerp(0.12, -0.42, smooth(26.5, 32.5, current));

    const breath = Math.sin(time * 1.7) * 0.7;
    const tailSway = Math.sin(time * (1.5 + running * 3) + 0.6) * (2.5 + running * 3);
    const blinkPhase = time % 4.8;
    const blinking = blinkPhase > 4.64 && blinkPhase < 4.78;

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(foxScale / 100, foxScale / 100);

    ctx.fillStyle = "rgba(2, 13, 17, 0.28)";
    ctx.beginPath();
    ctx.ellipse(-2, 2, 43 + sit * 5, 7.5, 0, 0, TAU);
    ctx.fill();

    if (current > 18) {
      const light = ctx.createRadialGradient(-28, -22, 2, -28, -22, 75);
      light.addColorStop(0, "rgba(255, 190, 105, 0.12)");
      light.addColorStop(1, "rgba(255, 190, 105, 0)");
      ctx.fillStyle = light;
      ctx.fillRect(-105, -105, 150, 130);
    }

    // Tail, with a cream tip.
    ctx.save();
    ctx.translate(25, -42);
    ctx.rotate((tailSway * Math.PI) / 180);
    ctx.translate(-25, 42);
    const tailGradient = ctx.createLinearGradient(28, -62, 76, -28);
    tailGradient.addColorStop(0, "#d87845");
    tailGradient.addColorStop(1, "#a94d34");
    ctx.fillStyle = tailGradient;
    ctx.beginPath();
    ctx.moveTo(27, -38);
    ctx.bezierCurveTo(43, -24, 67, -30, 72, -49);
    ctx.bezierCurveTo(78, -68, 58, -75, 50, -61);
    ctx.bezierCurveTo(61, -65, 66, -55, 59, -47);
    ctx.bezierCurveTo(49, -35, 38, -40, 27, -47);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#f0d7ac";
    ctx.beginPath();
    ctx.moveTo(50, -61);
    ctx.bezierCurveTo(55, -72, 70, -68, 73, -57);
    ctx.bezierCurveTo(68, -60, 62, -59, 59, -53);
    ctx.bezierCurveTo(55, -55, 52, -58, 50, -61);
    ctx.fill();
    ctx.restore();

    // Rear legs and haunches.
    if (sit < 0.85) {
      const rearAngle = Math.sin(runCycle * TAU + Math.PI) * 0.62 * running;
      leg(22, -39, 38, rearAngle, "#a95337", "#39292a");
      leg(8, -37, 36, Math.sin(runCycle * TAU + Math.PI * 0.7) * 0.5 * running, "#b75b3b", "#3b2a2a");
    }

    if (sit > 0.01) {
      ctx.save();
      ctx.globalAlpha = sit;
      ctx.fillStyle = "#bd603d";
      ctx.beginPath();
      ctx.ellipse(20, -28, 20, 23, -0.25, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#d17445";
      ctx.beginPath();
      ctx.ellipse(29, -10, 15, 9, -0.1, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#342728";
      ctx.beginPath();
      ctx.ellipse(35, -3, 8, 3.5, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    const frontAngle = Math.sin(runCycle * TAU) * 0.58 * running;
    leg(-24, -39, 38, frontAngle, "#d57443", "#3d2b29");
    leg(-10, -38, 37, Math.sin(runCycle * TAU + Math.PI) * 0.5 * running, "#c3653e", "#382829");

    // Torso rises slightly when sitting.
    ctx.save();
    ctx.translate(-3, -29 * sit);
    ctx.rotate(-0.1 * sit);
    ctx.translate(3, 29 * sit);

    const bodyGradient = ctx.createLinearGradient(-34, -72, 32, -28);
    bodyGradient.addColorStop(0, "#ed9558");
    bodyGradient.addColorStop(0.55, "#d77845");
    bodyGradient.addColorStop(1, "#b45637");
    ctx.fillStyle = bodyGradient;
    ctx.beginPath();
    ctx.moveTo(-34, -54);
    ctx.bezierCurveTo(-30, -72, 11, -77, 31, -59);
    ctx.bezierCurveTo(43, -48, 39, -33, 25, -28);
    ctx.bezierCurveTo(8, -22, -18, -28, -30, -38);
    ctx.bezierCurveTo(-38, -44, -39, -49, -34, -54);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "rgba(244, 218, 174, 0.82)";
    ctx.beginPath();
    ctx.moveTo(-34, -55);
    ctx.bezierCurveTo(-25, -52, -17, -45, -13, -33);
    ctx.bezierCurveTo(-21, -32, -29, -37, -33, -43);
    ctx.closePath();
    ctx.fill();

    // Scarf and trailing end.
    const wave = Math.sin(time * 5 + current * 2) * (2 + running * 4);
    ctx.fillStyle = "#d7b783";
    ctx.beginPath();
    ctx.moveTo(-38, -61);
    ctx.bezierCurveTo(-25, -54, -8, -53, 3, -59);
    ctx.lineTo(2, -49);
    ctx.bezierCurveTo(-13, -44, -29, -48, -39, -55);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = "#c8a574";
    ctx.lineWidth = 7;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-29, -54);
    ctx.bezierCurveTo(-12, -47 + wave, 4, -45 + wave, 17, -51 + wave * 0.5);
    ctx.stroke();
    ctx.fillStyle = "#e2c594";
    ctx.beginPath();
    ctx.arc(-30, -55, 5, 0, TAU);
    ctx.fill();

    // Head.
    const headY = -66 - sit * 12 + breath;
    ctx.save();
    ctx.translate(-34, headY);
    ctx.rotate(gaze + Math.sin(time * 1.2) * 0.012);

    ctx.fillStyle = "#b85b3a";
    ctx.beginPath();
    ctx.moveTo(5, -13);
    ctx.lineTo(12, -36);
    ctx.quadraticCurveTo(14, -42, 18, -36);
    ctx.lineTo(25, -12);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#683b36";
    ctx.beginPath();
    ctx.moveTo(11, -18);
    ctx.lineTo(14, -32);
    ctx.lineTo(20, -17);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#e68b50";
    ctx.beginPath();
    ctx.moveTo(-23, -11);
    ctx.lineTo(-29, -35);
    ctx.quadraticCurveTo(-31, -41, -25, -37);
    ctx.lineTo(-4, -20);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#875044";
    ctx.beginPath();
    ctx.moveTo(-23, -16);
    ctx.lineTo(-26, -31);
    ctx.lineTo(-11, -20);
    ctx.closePath();
    ctx.fill();

    const headGradient = ctx.createLinearGradient(-28, -22, 25, 13);
    headGradient.addColorStop(0, "#ef985a");
    headGradient.addColorStop(1, "#cd6c41");
    ctx.fillStyle = headGradient;
    ctx.beginPath();
    ctx.moveTo(-28, -6);
    ctx.bezierCurveTo(-30, -19, -17, -24, -4, -22);
    ctx.lineTo(9, -22);
    ctx.bezierCurveTo(24, -20, 29, -11, 26, -2);
    ctx.bezierCurveTo(24, 9, 12, 14, -5, 13);
    ctx.bezierCurveTo(-18, 13, -25, 8, -28, -6);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#f1d8ae";
    ctx.beginPath();
    ctx.moveTo(-28, -5);
    ctx.bezierCurveTo(-23, -9, -15, -8, -10, -3);
    ctx.bezierCurveTo(-5, 2, -7, 9, -13, 11);
    ctx.bezierCurveTo(-23, 11, -31, 5, -32, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#2d2524";
    ctx.beginPath();
    ctx.ellipse(-31, -1, 2.8, 2.1, -0.2, 0, TAU);
    ctx.fill();

    ctx.strokeStyle = "#3b2926";
    ctx.fillStyle = "#332625";
    ctx.lineWidth = 1.8;
    ctx.lineCap = "round";
    if (blinking) {
      ctx.beginPath();
      ctx.moveTo(-16, -6);
      ctx.quadraticCurveTo(-12, -3, -8, -6);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.ellipse(-12, -6, 2.5, 3.4, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "rgba(255, 246, 218, 0.9)";
      ctx.beginPath();
      ctx.arc(-12.8, -7.2, 0.85, 0, TAU);
      ctx.fill();
    }

    ctx.strokeStyle = "rgba(91, 56, 43, 0.55)";
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(-26, 3);
    ctx.quadraticCurveTo(-21, 5, -17, 3);
    ctx.stroke();

    ctx.restore(); // head
    ctx.restore(); // torso
    ctx.restore(); // fox
  }

  function drawForegroundVignette() {
    const bottomShade = ctx.createLinearGradient(0, H * 0.78, 0, H);
    bottomShade.addColorStop(0, "rgba(3, 15, 19, 0)");
    bottomShade.addColorStop(1, "rgba(3, 14, 18, 0.48)");
    ctx.fillStyle = bottomShade;
    ctx.fillRect(0, H * 0.75, W, H * 0.25);
  }

  function render(time) {
    ctx.clearRect(0, 0, W, H);
    drawSky(time);
    drawMountains();
    drawPath();
    drawGrass(time, false);
    drawFireflies(time);

    const star = starPosition();
    if (current > 5.8 && current < 28) {
      const groundLight = ctx.createRadialGradient(star.x, groundY, 2, star.x, groundY, foxScale * 1.6);
      groundLight.addColorStop(0, "rgba(255, 192, 106, 0.13)");
      groundLight.addColorStop(1, "rgba(255, 192, 106, 0)");
      ctx.fillStyle = groundLight;
      ctx.fillRect(star.x - foxScale * 1.6, groundY - foxScale * 0.5, foxScale * 3.2, foxScale);
    }

    drawShootingTrail(star);
    drawStar(time);
    drawFox(time);
    drawGrass(time, true);
    drawForegroundVignette();
  }

  const Soundscape = {
    context: null,
    master: null,
    enabled: true,

    init() {
      if (this.context) {
        if (this.context.state === "suspended") this.context.resume().catch(() => {});
        return;
      }
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;

      try {
        this.context = new AudioContextClass();
        this.master = this.context.createGain();
        this.master.gain.value = this.enabled ? 0.22 : 0;
        this.master.connect(this.context.destination);
        this.createAmbience();
      } catch (error) {
        this.context = null;
      }
    },

    createAmbience() {
      const ac = this.context;
      const droneFilter = ac.createBiquadFilter();
      droneFilter.type = "lowpass";
      droneFilter.frequency.value = 520;
      droneFilter.connect(this.master);

      [
        [110, 0.035, "sine"],
        [164.81, 0.018, "sine"],
        [220.0, 0.006, "triangle"],
      ].forEach(([frequency, volume, type]) => {
        const oscillator = ac.createOscillator();
        const gain = ac.createGain();
        oscillator.type = type;
        oscillator.frequency.value = frequency;
        gain.gain.value = volume;
        oscillator.connect(gain);
        gain.connect(droneFilter);
        oscillator.start();
      });

      const buffer = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate);
      const data = buffer.getChannelData(0);
      const noiseRandom = mulberry32(77);
      for (let i = 0; i < data.length; i += 1) data[i] = noiseRandom() * 2 - 1;

      const wind = ac.createBufferSource();
      wind.buffer = buffer;
      wind.loop = true;
      const filter = ac.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = 430;
      filter.Q.value = 0.55;
      const windGain = ac.createGain();
      windGain.gain.value = 0.018;
      wind.connect(filter);
      filter.connect(windGain);
      windGain.connect(this.master);

      const lfo = ac.createOscillator();
      const lfoGain = ac.createGain();
      lfo.frequency.value = 0.075;
      lfoGain.gain.value = 0.008;
      lfo.connect(lfoGain);
      lfoGain.connect(windGain.gain);
      lfo.start();
      wind.start();
    },

    note(frequency, delay = 0, duration = 2.8, volume = 0.075) {
      if (!this.context || !this.enabled) return;
      const ac = this.context;
      const start = ac.currentTime + delay;
      const oscillator = ac.createOscillator();
      const harmonic = ac.createOscillator();
      const gain = ac.createGain();
      const harmonicGain = ac.createGain();

      oscillator.type = "sine";
      oscillator.frequency.value = frequency;
      harmonic.type = "sine";
      harmonic.frequency.value = frequency * 2.002;
      harmonicGain.gain.value = 0.18;

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(volume, start + 0.035);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

      oscillator.connect(gain);
      harmonic.connect(harmonicGain);
      harmonicGain.connect(gain);
      gain.connect(this.master);
      oscillator.start(start);
      harmonic.start(start);
      oscillator.stop(start + duration + 0.1);
      harmonic.stop(start + duration + 0.1);
    },

    whoosh() {
      if (!this.context || !this.enabled) return;
      const ac = this.context;
      const duration = 1.8;
      const buffer = ac.createBuffer(1, ac.sampleRate * duration, ac.sampleRate);
      const data = buffer.getChannelData(0);
      const noiseRandom = mulberry32(Math.floor(performance.now()));
      for (let i = 0; i < data.length; i += 1) {
        data[i] = (noiseRandom() * 2 - 1) * (1 - i / data.length);
      }
      const source = ac.createBufferSource();
      source.buffer = buffer;
      const filter = ac.createBiquadFilter();
      filter.type = "bandpass";
      filter.Q.value = 1.2;
      filter.frequency.setValueAtTime(1400, ac.currentTime);
      filter.frequency.exponentialRampToValueAtTime(220, ac.currentTime + duration);
      const gain = ac.createGain();
      gain.gain.setValueAtTime(0.0001, ac.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.055, ac.currentTime + 0.25);
      gain.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + duration);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      source.start();
    },

    sync(previous, next) {
      if (!this.context || !this.enabled || next <= previous) return;
      const crossed = (time) => previous < time && next >= time;
      if (crossed(1.2)) this.whoosh();
      if (crossed(1.5)) this.note(523.25, 0, 3.4, 0.055);
      if (crossed(5.8)) {
        this.note(659.25, 0, 3, 0.07);
        this.note(783.99, 0.16, 3.2, 0.05);
      }
      if (crossed(8.5)) {
        this.note(392, 0, 3.2, 0.055);
        this.note(523.25, 0.22, 3.4, 0.05);
      }
      if (crossed(17)) {
        this.note(349.23, 0, 3.6, 0.055);
        this.note(440, 0.25, 3.8, 0.05);
      }
      if (crossed(22.75)) {
        [659.25, 783.99, 1046.5].forEach((frequency, index) => {
          this.note(frequency, index * 0.13, 2.8, 0.06);
        });
      }
      if (crossed(26.5)) {
        this.note(392, 0, 4.5, 0.055);
        this.note(587.33, 0.35, 4.5, 0.05);
        this.note(783.99, 0.7, 4.8, 0.045);
      }
      if (crossed(32.7)) {
        [261.63, 329.63, 392, 523.25].forEach((frequency, index) => {
          this.note(frequency, index * 0.08, 6.5, 0.045);
        });
      }
    },

    toggle() {
      this.enabled = !this.enabled;
      if (this.enabled) {
        this.init();
        if (this.context) {
          this.context.resume().catch(() => {});
          this.master.gain.cancelScheduledValues(this.context.currentTime);
          this.master.gain.linearRampToValueAtTime(0.22, this.context.currentTime + 0.3);
        }
      } else if (this.context) {
        this.master.gain.cancelScheduledValues(this.context.currentTime);
        this.master.gain.linearRampToValueAtTime(0, this.context.currentTime + 0.18);
      }
      return this.enabled;
    },
  };

  function formatTime(seconds) {
    return `00:${Math.floor(seconds).toString().padStart(2, "0")}`;
  }

  function setChapter(index) {
    if (index === lastChapter) return;
    lastChapter = index;
    const chapter = chapters[index];
    ui.chapterNumber.textContent = chapter.number;
    ui.chapterName.textContent = chapter.name;
    if (started) {
      ui.chapter.animate(
        [
          { opacity: 0.25, transform: "translateY(-4px)" },
          { opacity: 1, transform: "translateY(0)" },
        ],
        { duration: 650, easing: "ease-out" }
      );
    }
  }

  function updateSubtitle() {
    let nextText = "";
    if (current < 32.5) for (const [start, end, text] of subtitles) {
      if (current >= start && current < end) {
        nextText = text;
        break;
      }
    }
    if (nextText === activeSubtitle) return;
    activeSubtitle = nextText;
    ui.subtitle.classList.toggle("visible", Boolean(nextText));
    if (nextText) ui.subtitle.textContent = nextText;
    else ui.subtitle.textContent = "";
  }

  function updatePlayButton() {
    const replay = ended || current >= DURATION;
    ui.playIcon.setAttribute("href", replay ? "#icon-replay" : playing ? "#icon-pause" : "#icon-play");
    const label = replay ? "重新播放" : playing ? "暂停" : "播放";
    ui.play.setAttribute("aria-label", label);
    ui.play.title = `${label}（空格）`;
  }

  function updateUI() {
    const percent = (current / DURATION) * 100;
    ui.progress.value = current.toFixed(2);
    ui.progress.style.setProperty("--progress", `${percent}%`);
    ui.progress.setAttribute("aria-valuetext", `${Math.floor(current)} 秒，共 40 秒`);
    ui.currentTime.textContent = formatTime(current);

    let chapterIndex = 0;
    for (let i = 0; i < chapters.length; i += 1) {
      if (current >= chapters[i].start) chapterIndex = i;
    }
    setChapter(chapterIndex);

    const showEnding = current >= 32.5;
    ui.ending.classList.toggle("visible", showEnding);
    ui.ending.setAttribute("aria-hidden", String(!showEnding));
    ui.ending.inert = !showEnding;
    updateSubtitle();
    updatePlayButton();
  }

  function hideIntro() {
    if (started) return;
    started = true;
    film.classList.add("has-started");
    ui.intro.inert = true;
  }

  function clearEnding() {
    ui.ending.classList.remove("visible");
    ui.ending.setAttribute("aria-hidden", "true");
    ui.ending.inert = true;
  }

  function play() {
    hideIntro();
    if (current >= DURATION) current = 0;
    ended = false;
    clearEnding();
    playing = true;
    audio = Soundscape;
    audio.enabled = soundOn;
    if (soundOn) audio.init();
    updateUI();
  }

  function pause() {
    playing = false;
    updatePlayButton();
  }

  function togglePlayback() {
    if (playing) pause();
    else play();
  }

  function restart() {
    current = 0;
    ended = false;
    lastChapter = -1;
    activeSubtitle = "";
    clearEnding();
    play();
  }

  ui.start.addEventListener("click", play);
  ui.play.addEventListener("click", togglePlayback);
  ui.replay.addEventListener("click", restart);

  ui.progress.addEventListener("input", (event) => {
    const previous = current;
    current = clamp(Number(event.target.value), 0, DURATION);
    if (current > 0) hideIntro();
    if (current < DURATION) ended = false;
    if (current < 32.5) clearEnding();
    if (current === 0) {
      activeSubtitle = "";
      ui.subtitle.textContent = "";
    }
    if (audio && audio.context && playing && current > previous) audio.sync(previous, current);
    updateUI();
  });

  ui.sound.addEventListener("click", () => {
    soundOn = Soundscape.toggle();
    ui.soundIcon.setAttribute("href", soundOn ? "#icon-volume" : "#icon-muted");
    ui.sound.setAttribute("aria-label", soundOn ? "关闭声音" : "开启声音");
    ui.sound.setAttribute("aria-pressed", String(soundOn));
  });

  if (!document.fullscreenEnabled && !film.requestFullscreen && !film.webkitRequestFullscreen) {
    ui.fullscreen.hidden = true;
  }

  ui.fullscreen.addEventListener("click", async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (film.requestFullscreen) {
        await film.requestFullscreen();
      } else if (film.webkitRequestFullscreen) {
        film.webkitRequestFullscreen();
      }
    } catch (error) {
      // Fullscreen can be unavailable in embedded previews; playback continues.
    }
  });

  document.addEventListener("fullscreenchange", () => {
    const isFullscreen = Boolean(document.fullscreenElement);
    ui.fullscreen.setAttribute("aria-label", isFullscreen ? "退出全屏" : "进入全屏");
    ui.fullscreen.title = `${isFullscreen ? "退出全屏" : "全屏"}（F）`;
  });

  document.addEventListener("keydown", (event) => {
    const tag = document.activeElement ? document.activeElement.tagName : "";
    if (event.code === "Space" && tag !== "BUTTON" && tag !== "INPUT") {
      event.preventDefault();
      togglePlayback();
    } else if (event.code === "KeyM" && tag !== "INPUT") {
      ui.sound.click();
    } else if (event.code === "KeyF" && tag !== "INPUT") {
      ui.fullscreen.click();
    } else if (event.code === "ArrowRight" && tag !== "INPUT") {
      event.preventDefault();
      current = Math.min(DURATION, current + 2);
      updateUI();
    } else if (event.code === "ArrowLeft" && tag !== "INPUT") {
      event.preventDefault();
      current = Math.max(0, current - 2);
      updateUI();
    }
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden && playing) pause();
  });

  function frame(now) {
    if (lastFrame === null) lastFrame = now;
    const delta = Math.min((now - lastFrame) / 1000, 0.05);
    lastFrame = now;

    if (playing) {
      const previous = current;
      current = Math.min(DURATION, current + delta);
      if (audio && soundOn) audio.sync(previous, current);
      if (current >= DURATION) {
        current = DURATION;
        playing = false;
        ended = true;
      }
      updateUI();
    }

    const ambientTime = reducedMotion ? 1.2 : now / 1000;
    render(ambientTime);
    requestAnimationFrame(frame);
  }

  updateUI();
  requestAnimationFrame(frame);
})();
