// Personaje de frente y de pie (el mismo sprite de la sala), para el panel y el banner.
// g = contexto 2D, L = apariencia, (X, Y) = posición de los pies, S = tamaño de cada "pixel".
const DEFAULT_LOOK = { skin: '#e8b48f', hair: '#2b1d14', shirt: '#5d6d7e', pants: '#2c3e50', style: 0 };

function drawFrontSprite(g, L, X, Y, S, blink) {
  L = L && L.skin ? L : DEFAULT_LOOK;
  const P = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(X + x * S, Y + y * S, w * S, h * S); };
  P(-3, -7, 3, 5, L.pants); P(1, -7, 3, 5, L.pants); P(-3, -2, 3, 2, '#222'); P(1, -2, 3, 2, '#222');
  P(-4, -14, 8, 7, L.shirt); P(-4, -8, 8, 1, 'rgba(0,0,0,0.18)');
  P(-6, -13, 2, 5, L.shirt); P(4, -13, 2, 5, L.shirt); P(-6, -8, 2, 1, L.skin); P(4, -8, 2, 1, L.skin);
  P(-4, -22, 8, 8, L.skin); P(-4, -23, 8, 3, L.hair);
  if (L.style === 0) { P(-4, -20, 1, 3, L.hair); P(3, -20, 1, 3, L.hair); }
  if (L.style === 1) { P(-5, -21, 1, 6, L.hair); P(4, -21, 1, 6, L.hair); }
  if (L.style === 2) { P(-5, -21, 1, 9, L.hair); P(4, -21, 1, 9, L.hair); }
  if (L.style === 3) { P(-2, -25, 4, 2, L.hair); }
  P(-2, -18, 1, blink ? 1 : 2, '#1b1b1b'); P(1, -18, 1, blink ? 1 : 2, '#1b1b1b');
  P(-3, -16, 1, 1, 'rgba(255,120,120,0.5)'); P(2, -16, 1, 1, 'rgba(255,120,120,0.5)');
}
