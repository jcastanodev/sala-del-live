// Dibujos 8 bits del banner /simpsons: sala, sofá y personajes de relleno.
// Se usan cuando characters.json no trae imágenes propias (scene.background, scene.sofa, sprites).
// Todo se dibuja con rectángulos sobre una cuadrícula ("píxeles gordos") y contorno oscuro.
(function () {
  const OUT = '#1d1420';

  // Pinta rectángulos en unidades de píxel 8 bits. Primero todos los contornos, luego los rellenos,
  // así cada figura queda con un borde oscuro uniforme como en los juegos de 8 bits.
  function pixelPainter(g, X, Y, u) {
    const rects = [];
    const R = (x, y, w, h, c, outline = true) => rects.push([x, y, w, h, c, outline]);
    R.flush = () => {
      const box = (x, y, w, h) => {
        const x0 = Math.round(X + x * u), y0 = Math.round(Y + y * u);
        return [x0, y0, Math.round(X + (x + w) * u) - x0, Math.round(Y + (y + h) * u) - y0];
      };
      g.fillStyle = OUT;
      for (const [x, y, w, h, , o] of rects) if (o) g.fillRect(...box(x - 0.6, y - 0.6, w + 1.2, h + 1.2));
      for (const [x, y, w, h, c] of rects) { g.fillStyle = c; g.fillRect(...box(x, y, w, h)); }
      rects.length = 0;
    };
    return R;
  }

  // ---------- Personajes de relleno (originales) ----------
  // Cuerpo genérico + detalles de cada uno. Medidas en píxeles 8 bits.
  const BODIES = {
    papa: { legH: 10, torsoH: 11, torsoW: 14, headW: 10, headH: 9, hairTop: 2,
            skin: '#c68a5e', top: '#3f8f55', bottom: '#3b4a6b', shoes: '#4a2f1d' },
    mama: { legH: 9, torsoH: 11, torsoW: 11, headW: 10, headH: 9, hairTop: 3,
            skin: '#f1c7a1', top: '#8e4fb5', bottom: '#3e3a78', shoes: '#7a1f3d', skirt: true },
    hijo: { legH: 7, torsoH: 8, torsoW: 10, headW: 10, headH: 9, hairTop: 2,
            skin: '#e6b08a', top: '#d64541', bottom: '#2d6bb5', shoes: '#f4f4f4', shorts: true },
    hija: { legH: 7, torsoH: 8, torsoW: 10, headW: 10, headH: 9, hairTop: 3,
            skin: '#8d5a3b', top: '#f2c230', bottom: '#1aa39a', shoes: '#d94f8c', overalls: true },
    bebe: { legH: 3, torsoH: 6, torsoW: 9, headW: 9, headH: 8, hairTop: 2,
            skin: '#f5d2b0', top: '#8fd3ff', bottom: '#8fd3ff', shoes: '#6fb7e6' },
  };
  const unitsTall = b => 2 + b.legH + b.torsoH + 1 + b.headH + b.hairTop;

  const darken = (hex, k = 0.78) => {
    const n = parseInt(hex.slice(1), 16);
    const c = s => Math.round(((n >> s) & 255) * k).toString(16).padStart(2, '0');
    return '#' + c(16) + c(8) + c(0);
  };

  // Dibuja un personaje con los pies en (X, Y). height = alto de pie en px.
  // st: { pose: 'stand'|'walk'|'sit', frame: 0|1, blink, talk, wave, t }
  // Devuelve la Y de lo más alto de la cabeza (para colocar nombres y burbujas).
  function drawChar(g, key, X, Y, height, st = {}) {
    const b = BODIES[key] || BODIES.papa;
    const u = height / unitsTall(b);
    const P = pixelPainter(g, X, Y, u);
    const sit = st.pose === 'sit', walk = st.pose === 'walk';
    const f = st.frame || 0;
    const hw = b.torsoW / 2, lw = 3;

    // --- piernas ---
    let hipY;
    if (sit) {
      const shin = Math.max(2, b.legH - 5);
      for (const lx of [-1 - lw, 1]) {
        P(lx, -2 - shin, lw, shin, b.skirt || b.shorts ? b.skin : b.bottom);
        P(lx - 0.5, -2, lw + 1, 2, b.shoes);
      }
      P(-hw, -2 - shin - 3, b.torsoW, 3, b.bottom);            // regazo (muslos hacia delante)
      hipY = -2 - shin - 3;
    } else {
      [-1 - lw, 1].forEach((lx, i) => {
        const lift = walk && f === i ? 1 : 0;
        const top = -2 - b.legH, legLen = b.legH - lift;
        if (b.shorts) { P(lx, top, lw, 3, b.bottom); P(lx, top + 3, lw, legLen - 3, b.skin); }
        else P(lx, top, lw, legLen, b.skirt ? b.skin : b.bottom);
        P(lx - 0.5, -2 - lift, lw + 1, 2, b.shoes);
      });
      hipY = -2 - b.legH;
      if (b.skirt) P(-hw - 1, hipY, b.torsoW + 2, 4, b.bottom);
    }
    const bob = walk && f ? -0.5 : 0;
    const tTop = hipY - b.torsoH + bob;

    // --- brazos ---
    const armY = tTop + 1, armH = b.torsoH - 2;
    const swing = walk ? (f ? 1 : -1) : 0;
    P(-hw - 2, armY + swing, 2, armH, b.overalls ? b.top : b.top);
    P(-hw - 2, armY + swing + armH, 2, 2, b.skin);
    if (st.wave) {
      const w = Math.sin((st.t || 0) * 12) > 0 ? 0.5 : -0.5;
      P(hw + w, tTop - 5, 2, 6, b.top);
      P(hw + w, tTop - 7, 2, 2, b.skin);
    } else {
      P(hw, armY - swing, 2, armH, b.top);
      P(hw, armY - swing + armH, 2, 2, b.skin);
    }

    // --- torso ---
    P(-hw, tTop, b.torsoW, b.torsoH, b.top);
    if (key === 'papa') {                                       // suéter con cuello de camisa y cinturón
      P(-hw, hipY - 1 + bob, b.torsoW, 1, '#2a1d14', false);
      P(-1, hipY - 1 + bob, 2, 1, '#e5b83a', false);
      P(-3, tTop, 2, 2, '#eee8d6', false); P(1, tTop, 2, 2, '#eee8d6', false);
      P(-hw, tTop + 4, b.torsoW, 1, darken(b.top), false);
    }
    if (key === 'mama') {                                       // chaqueta abierta y blusa
      P(-2, tTop, 4, b.torsoH, '#f2e6c9', false);
      P(-0.5, tTop + 3, 1, 1, '#c98a2e', false); P(-0.5, tTop + 6, 1, 1, '#c98a2e', false);
    }
    if (key === 'hijo') {                                       // camiseta a rayas
      for (let y = tTop + 2; y < hipY - 1; y += 3) P(-hw, y + bob, b.torsoW, 1, '#f4f1e8', false);
    }
    if (key === 'hija') {                                       // overol con tirantes
      P(-hw, tTop + 4, b.torsoW, b.torsoH - 4, b.bottom, false);
      P(-3, tTop + 2, 6, 2, b.bottom, false);
      P(-hw + 1, tTop, 1, 2, b.bottom, false); P(hw - 2, tTop, 1, 2, b.bottom, false);
      P(-1, tTop + 5, 2, 1, '#0f6e68', false);
    }
    if (key === 'bebe') {                                       // babero
      P(-3, tTop, 6, 3, '#ffffff', false);
      P(-0.5, tTop + 1, 1, 1, '#ff6f91', false);
    }

    // --- cabeza ---
    const hTop = tTop - 1 - b.headH;
    const hx = -b.headW / 2;
    P(-1, tTop - 1, 2, 1, b.skin);                               // cuello
    P(hx - 1, hTop + 4, 1, 2, b.skin); P(-hx, hTop + 4, 1, 2, b.skin);   // orejas
    P(hx, hTop, b.headW, b.headH, b.skin);

    // ojos
    const ey = hTop + 3;
    if (st.blink) {
      P(-3, ey + 1, 2, 1, OUT, false); P(1, ey + 1, 2, 1, OUT, false);
    } else {
      P(-3, ey, 2, 2, '#ffffff', false); P(1, ey, 2, 2, '#ffffff', false);
      P(-2, ey + 0.5, 1, 1.5, OUT, false); P(1, ey + 0.5, 1, 1.5, OUT, false);
    }
    P(-0.5, ey + 2, 1, 1.5, darken(b.skin, 0.85), false);       // nariz
    P(-4, ey + 3, 1, 1, 'rgba(255,110,110,.45)', false); P(3, ey + 3, 1, 1, 'rgba(255,110,110,.45)', false);

    // boca
    const my = hTop + b.headH - 2;
    const lips = key === 'mama' ? '#a3243d' : OUT;
    if (st.talk) { P(-1.5, my - 0.5, 3, 2, '#3a0f17', false); P(-0.5, my + 0.5, 1.5, 1, '#e0506a', false); }
    else P(-1.5, my, 3, 1, lips, false);

    // --- pelo y accesorios ---
    if (key === 'papa') {
      P(hx - 0.5, hTop - 2, b.headW + 1, 3, '#1f1a17');
      for (let x = hx; x < -hx; x += 2) P(x, hTop - 2.6, 1.2, 1, '#1f1a17', false);   // rizos
      P(hx - 0.5, hTop, 1.5, 4, '#1f1a17'); P(-hx - 1, hTop, 1.5, 4, '#1f1a17');
      P(-3, my - 1.2, 6, 1.2, '#1f1a17', false);                                       // bigote
      P(-3, my - 0.2, 1, 0.8, '#1f1a17', false); P(2, my - 0.2, 1, 0.8, '#1f1a17', false);
    }
    if (key === 'mama') {
      P(hx - 1, hTop - 3, b.headW + 2, 4, '#c4502a');
      P(hx - 1, hTop, 2, 6, '#c4502a'); P(-hx - 1, hTop, 2, 6, '#c4502a');
      P(hx + 1, hTop + 1, 3, 1, '#c4502a', false);                                    // flequillo
      P(hx - 1, hTop + 6, 1, 1, '#ffd34d', false); P(-hx, hTop + 6, 1, 1, '#ffd34d', false);   // aretes
      for (let x = hx - 1; x < -hx + 1; x += 2.4) P(x, hTop - 3.6, 1.4, 1, '#c4502a', false);
    }
    if (key === 'hijo') {
      P(hx - 0.5, hTop - 2, b.headW + 1, 3, '#f08c1a');                               // gorra al revés
      P(-1.5, hTop - 1, 3, 1, '#b8640f', false);
      P(hx - 0.5, hTop + 1, 1.5, 2, '#6b4226'); P(-hx - 1, hTop + 1, 1.5, 2, '#6b4226');
      P(-hx - 1, hTop - 1, 3, 1.2, '#f08c1a');                                        // visera atrás
      P(2, ey + 3, 1, 0.8, '#b0703f', false); P(-3, ey + 3.5, 1, 0.8, '#b0703f', false);   // pecas
    }
    if (key === 'hija') {
      P(hx - 0.5, hTop - 1, b.headW + 1, 2.5, '#22180f');
      P(hx - 4, hTop - 3, 4, 4, '#22180f'); P(-hx, hTop - 3, 4, 4, '#22180f');        // chongos
      P(hx - 0.8, hTop - 1.5, 1, 2, '#ff6fa8'); P(-hx - 0.2, hTop - 1.5, 1, 2, '#ff6fa8');
    }
    if (key === 'bebe') {
      P(-1, hTop - 1.5, 2, 1.5, '#c8913c'); P(0.5, hTop - 2.5, 1.5, 1, '#c8913c');      // rizo
      if (!st.wave) { P(hw + 0.5, armY + armH - 1, 1, 3, '#f5e6a1'); P(hw - 0.5, armY + armH - 4, 3, 3, '#ff6f61'); }   // sonajero
    }
    P.flush();

    if (key === 'hija') {                                         // gafas: marcos huecos sobre los ojos
      g.strokeStyle = OUT; g.lineWidth = Math.max(2, Math.round(0.6 * u));
      g.strokeRect(Math.round(X - 3.5 * u), Math.round(Y + (ey - 0.5) * u), Math.round(3 * u), Math.round(3 * u));
      g.strokeRect(Math.round(X + 0.5 * u), Math.round(Y + (ey - 0.5) * u), Math.round(3 * u), Math.round(3 * u));
      g.fillStyle = OUT;
      g.fillRect(Math.round(X - 0.5 * u), Math.round(Y + (ey + 0.4) * u), Math.round(u), Math.round(0.5 * u));
    }
    return Y + (hTop - b.hairTop) * u;
  }

  // ---------- Sala ----------
  // Cuadrícula de 10 px: el banner mide 160 × 90 "píxeles gordos".
  function drawRoom(g, W, H, floorY) {
    const U = 10;
    const R = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x * U, y * U, w * U, h * U); };
    const fy = floorY / U;
    // pared con rayas
    R(0, 0, 160, fy, '#e9b872');
    for (let x = 0; x < 160; x += 8) R(x, 0, 3, fy - 12, '#e2ab62');
    R(0, fy - 13, 160, 1, '#7a4423');                            // moldura
    R(0, fy - 12, 160, 12, '#a8643a');                           // zócalo de madera
    for (let x = 2; x < 160; x += 12) { R(x, fy - 10, 9, 8, '#9a5733'); R(x, fy - 10, 9, 1, '#b97546'); }
    R(0, fy - 1, 160, 1, '#5c3018');
    // suelo de madera
    R(0, fy, 160, 90 - fy, '#8a5a34');
    for (let y = fy + 3; y < 90; y += 4) R(0, y, 160, 1, '#734827');
    for (let y = fy, i = 0; y < 90; y += 4, i++) for (let x = (i % 2) * 9; x < 160; x += 18) R(x, y, 1, 4, '#734827');
    // alfombra
    R(36, fy + 3, 88, 20, '#3d5f8f'); R(38, fy + 5, 84, 16, '#4f7cac');
    for (let x = 40; x < 120; x += 6) { R(x, fy + 6, 3, 1, '#e9d27c'); R(x + 3, fy + 19, 3, 1, '#e9d27c'); }

    // ventana (izquierda)
    R(9, 9, 26, 30, '#5c3018'); R(11, 11, 22, 26, '#7fc8f8');
    R(11, 26, 22, 11, '#a9dcf9'); R(21, 11, 2, 26, '#5c3018'); R(11, 23, 22, 2, '#5c3018');
    R(13, 14, 5, 2, '#ffffff'); R(25, 17, 6, 2, '#ffffff');
    R(6, 7, 32, 3, '#c0392b'); R(6, 10, 4, 31, '#d9534f'); R(34, 10, 4, 31, '#d9534f');   // cortinas
    // reloj (derecha)
    R(137, 12, 12, 12, '#5c3018'); R(138, 13, 10, 10, '#fff7e0'); R(142.5, 15, 1, 4, '#222'); R(142.5, 18, 3, 1, '#222');
    // cuadro sobre el sofá: montañas al atardecer (original)
    R(66, 6, 28, 20, '#c99a2e'); R(68, 8, 24, 16, '#ffcf8a');
    R(68, 16, 24, 8, '#7d5ba6'); R(71, 13, 6, 3, '#7d5ba6'); R(80, 11, 7, 5, '#5e4387'); R(78, 13, 2, 3, '#5e4387');
    R(86, 9, 3, 3, '#ff8a3d'); R(68, 21, 24, 3, '#3f7a5a');
    // lámpara de pie (derecha) y planta (izquierda)
    R(130, 26, 12, 8, '#f6e39c'); R(131, 27, 10, 6, '#fff1b8'); R(135.5, 34, 1, fy - 34, '#3b2a20'); R(132, fy - 1, 8, 2, '#3b2a20');
    R(19, fy - 7, 10, 7, '#b5552b'); R(18, fy - 8, 12, 2, '#c8663a');
    R(21, fy - 15, 3, 8, '#2e8b57'); R(24, fy - 19, 3, 12, '#3aa66a'); R(18, fy - 13, 3, 6, '#3aa66a'); R(27, fy - 14, 3, 7, '#2e8b57');
  }

  // Sofá de tres puestos, centrado en cx, con la base apoyada en floorY. Devuelve la caja.
  function drawSofa(g, cx, floorY) {
    const U = 10, w = 72, X = Math.round(cx / U - w / 2), fy = floorY / U;
    const P = pixelPainter(g, 0, 0, U);
    const main = '#2f8f83', light = '#43b3a4', dark = '#1f6159';
    P(X + 3, fy - 25, w - 6, 14, main);                         // respaldo
    for (let i = 0; i < 3; i++) {
      const cxs = X + 8 + i * 19;
      P(cxs, fy - 23, 18, 11, light);                            // cojines del respaldo
      P(cxs, fy - 23, 18, 1, '#6fd0c2', false);
    }
    P(X + 6, fy - 12, w - 12, 5, light);                         // asiento
    for (let i = 1; i < 3; i++) P(X + 7 + i * 19 - 0.5, fy - 12, 1, 5, dark, false);
    P(X + 4, fy - 7, w - 8, 6, main);                            // frente
    P(X + 4, fy - 7, w - 8, 1, dark, false);
    P(X, fy - 17, 7, 16, main); P(X + w - 7, fy - 17, 7, 16, main);   // brazos
    P(X, fy - 17, 7, 2, light, false); P(X + w - 7, fy - 17, 7, 2, light, false);
    P(X + 2, fy - 1, 3, 2, '#3b2a20'); P(X + w - 5, fy - 1, 3, 2, '#3b2a20');   // patas
    P.flush();
    return { x: X * U, y: (fy - 25) * U, w: w * U, h: 26 * U };
  }

  window.DRAW8 = { drawChar, drawRoom, drawSofa, BODIES };
})();
