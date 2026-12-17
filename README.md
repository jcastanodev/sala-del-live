# Sala del Live 🪑

Overlay interactivo para **TikTok LIVE**: cada persona que entra a tu live aparece como un personaje
pixel‑art, camina hasta una silla de una sala virtual y se sienta. Los comentarios salen en burbujas,
los regalos le dan un aura, y un banner muestra el último en llegar y el top de espectadores por puntos.

Funciona con **TikTok LIVE Studio** (o cualquier programa de streaming que capture una ventana)
y se controla en vivo desde un panel web.

## Qué hace

- **Sala**: el que entra se sienta en la **silla 1** (atrás a la izquierda, junto a la entrada) y empuja a
  los demás una silla hacia adelante, en "serpiente": una fila de izquierda a derecha, la siguiente de
  derecha a izquierda… La fila de adelante siempre termina junto a la salida. Si la sala está llena, el de
  la última silla se va.
- **Matriz configurable**: eliges filas (1–10) × columnas (2–8) en vivo desde el panel.
- **Comentarios**: aparecen en una burbuja debajo del personaje. Si quien comenta no está sentado, entra.
- **Regalos**: aura alrededor del personaje con el icono del regalo (y "x5" si fue un combo). Si envía
  varios, los anteriores giran a su alrededor; el aura y el icono grande son del último.
  Color del aura según los diamantes (valor × cantidad): celeste 1–9, verde 10+, morado 100+,
  rosa 500+, naranja 1000+, dorado 5000+.
- **Apariencia por usuario**: cada uno conserva su aspecto si sale y vuelve. Si comenta **`cambio`**
  (o `!cambio`) recibe uno nuevo al azar. También se puede editar desde el panel.
- **Puntos y top**: 💬 comentario +1 · ❤️ corazón (tap tap) +1 · 🎁 regalo +10 por cada diamante.
- **La sala se conserva**: si actualizas la página o reinicias el servidor, todos vuelven a su silla.
- **Ajustar a los espectadores** (opcional, desde el panel): TikTok no avisa quién sale del live, pero sí
  cuántos espectadores hay. Con esta opción, si hay más personas sentadas que espectadores, sale (de una
  en una) la que lleva más tiempo sin actividad: sin entrar, comentar, regalar ni dar corazones. Siempre
  queda al menos una persona en la sala. Si está desactivada, solo salen al llenarse la sala o cuando
  tú los sacas desde el panel.

## Requisitos

- [Node.js](https://nodejs.org/) 18 o superior.

## Instalación y uso

```bash
git clone https://github.com/jcastanodev/sala-del-live.git
cd sala-del-live
npm install

# Conectado a tu live (inícialo primero en TikTok):
node server.js TU_USUARIO_DE_TIKTOK

# Modo prueba, sin TikTok:
node server.js
```

| Ruta | Para qué |
|------|----------|
| http://localhost:3000 | **La sala** (overlay). Cuadrada; pensada para la parte inferior del live. |
| http://localhost:3000/banner | **Banner** cuadrado: cómo funciona, último en llegar y top 5. Para la parte superior. |
| http://localhost:3000/panel | **Panel de control** para manejar todo durante el live. |

El puerto se cambia con la variable de entorno `PORT`.

## Agregarlo en TikTok LIVE Studio

1. Inicia tu live y luego `node server.js TU_USUARIO` (el panel debe decir "Conectado al live").
2. Abre la sala (http://localhost:3000) en una ventana del navegador, más o menos cuadrada.
3. En LIVE Studio: **Agregar fuente → Captura de ventana** → elige esa ventana. Ubícala abajo.
4. Haz lo mismo con el banner (http://localhost:3000/banner) y ubícalo arriba.
5. Abre el panel (http://localhost:3000/panel) en otra ventana para controlar la sala.

> Usa una sola ventana de la sala a la vez: si hay varias abiertas, el panel muestra la última que reportó cambios.

## Panel

- **Sala (filas × columnas)**: controles − / + y una vista de la sala como matriz, con el número de cada silla
  (en el orden del recorrido) y quién está sentado. Si la sala se achica y no caben todos, se van los que
  llevan más tiempo. Para que se vea grande en el celular, que quede más o menos cuadrada (3×3, 4×4…).
  Debajo está el interruptor **Ajustar a los espectadores** y el número de espectadores en vivo (👀).
- **En la sala**: por persona, botones para comentar, regalar, cambiar el **aspecto** (piel, pelo, camisa,
  pantalón, peinado o aleatorio), **sacar** (se levanta y se va) o **bloquear**.
- **Top de puntos**: los 10 primeros y **Reiniciar puntos** (por ejemplo, al empezar cada live).
- **Bloqueados**: un bloqueado no vuelve a entrar ni suma puntos aunque comente. Se puede desbloquear.
- **Eventos**: entradas, comentarios y regalos en tiempo real (últimos 100), con filtros.
- **Herramientas de desarrollo**: añadir personas, comentar como un usuario, simular espectadores, corazones y regalos.

## Pruebas sin estar en vivo

- Arranca con `node server.js` y usa las secciones de desarrollo del panel.
- Teclas en la sala: **T** entra alguien · **5** entran 5 · **C** comentario · **G** regalo · **R** vaciar la sala
  (no pasan por el servidor, así que no respetan los bloqueos).
- También por URL: `/test?name=Pepito` (entrada) y `/test/chat?name=Pepito&text=hola` (comentario).

## Configuración

Los valores principales están al inicio de cada archivo:

| Dónde | Qué |
|-------|-----|
| `server.js` → `POINTS` | Puntos por comentario, corazón y diamante. |
| `server.js` → `MIN/MAX_ROWS`, `MIN/MAX_COLS` | Límites de la matriz. |
| `server.js` → `MAX_LOOKS`, `MAX_SCORES`, `MAX_EVENTS` | Cuántos usuarios/eventos se recuerdan (para no crecer sin límite). |
| `public/index.html` → `AURA_TIERS`, `BUBBLE_SIZES` | Colores del aura y tamaños de letra de las burbujas. |

### Datos guardados (se crean solos, no se suben al repo)

| Archivo | Contenido |
|---------|-----------|
| `config.json` | Filas, columnas, usuarios bloqueados y si se ajusta a los espectadores. |
| `room.json` | Quién está en cada silla (para recuperar la sala). |
| `looks.json` | Apariencia de los últimos 100 usuarios. |
| `scores.json` | Puntos (máx. 500 usuarios) y último en llegar. |

Bórralos para empezar de cero.

## Cómo está hecho

```
server.js          Servidor HTTP + WebSocket. Se conecta a TikTok LIVE, filtra bloqueados,
                   guarda apariencias/puntos y reparte los eventos a la sala, el banner y el panel.
public/index.html  La sala (canvas): sillas, personajes animados, burbujas, regalos.
public/banner.html El banner cuadrado.
public/panel.html  El panel de control.
public/sprite.js   El personaje de frente (compartido por el panel y el banner).
```

La conexión con TikTok usa [tiktok-live-connector](https://github.com/zerodytrash/TikTok-Live-Connector),
una librería **no oficial** (no requiere tu cuenta ni contraseña). Si TikTok cambia algo, puede dejar de
funcionar hasta que la librería se actualice.

## Licencia

[MIT](LICENSE)
