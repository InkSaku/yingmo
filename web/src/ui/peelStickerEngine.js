/*
 * 映墨关于页专属 WebGL 2 扉页贴印相纸 / 藏书票圆柱卷角引擎（第三代 Monograph UI）：
 * - 解析矩形 SDF 生成 0px 直角 300gsm 实体相纸 / 素黑布面藏书票（零圆角塑料白边）；
 * - 透明预乘 WebGL 2 渲染（textureLod LOD=0 消除折叠线 mipmap 接缝），直接落于暖白书纸 / 炭黑夜纸；
 * - 背面双面防镜像拉丝暖银棉纸 + 斜排清瘦宋体「映墨 · Yingmo.」水印；
 * - 3 枚画册票面（作者像 / 素黑布面纯排印藏书票 / 实拍印样）与 3 种单色纸面（素纸 / 网点 / 银盐黑白）；
 * - 按需渲染休眠（静止自动停帧 0% GPU）、离屏暂停、Canvas 2D 与减少动态兜底、完整资源回收。
 */

const TEX_SIZE = 1024
const META_SIZE = 512
const HALF_EXTENT = 0.365
const BASE_TEASE = 0.048

const VERT_SRC = `#version 300 es
  precision highp float;
  in vec2 aPos;
  out vec2 vNdc;
  void main() {
    vNdc = aPos;
    gl_Position = vec4(aPos, 0.0, 1.0);
  }
`

const FRAG_SRC = `#version 300 es
  precision highp float;

  in vec2 vNdc;
  out vec4 outColor;

  uniform vec2 uResolution;
  uniform float uStickerSize;
  uniform vec2 uPointer;
  uniform vec2 uTilt;
  uniform vec2 uPeelNormal;
  uniform float uFoldPos;
  uniform float uCurlRadius;
  uniform float uPeelActive;
  uniform int uMode;
  uniform float uDark;
  uniform float uIsDarkFace;

  uniform sampler2D uFrontTex;
  uniform sampler2D uMetaTex;
  uniform sampler2D uBackTex;

  const float PI = 3.14159265359;

  float hash21(vec2 p) {
    p = fract(p * vec2(234.34, 435.345));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
  }

  float sampleAlpha(vec2 uv) {
    if (uv.x <= 0.002 || uv.x >= 0.998 || uv.y <= 0.002 || uv.y >= 0.998) return 0.0;
    return textureLod(uMetaTex, uv, 0.0).r;
  }

  float evalUpperCoverage(vec2 p, vec2 n, vec2 tVec, float L, float r) {
    float s = dot(p, n);
    float t = dot(p, tVec);
    if (s > L + r) return 0.0;
    float s0 = (s >= L)
      ? L + r * (PI - asin(clamp((s - L) / max(r, 1e-4), 0.0, 1.0)))
      : 2.0 * L + PI * r - s;
    return sampleAlpha((s0 * n + t * tVec) + 0.5);
  }

  vec4 over(vec4 src, vec4 dst) {
    return src + dst * (1.0 - src.a);
  }

  vec3 shadeFront(vec2 uv, vec2 pScreen, vec3 N, float curlShade) {
    vec4 baseSample = textureLod(uFrontTex, uv, 0.0);
    vec4 meta = textureLod(uMetaTex, uv, 0.0);
    float imageMask = meta.g;
    vec2 bevelGrad = (meta.ba - 0.5) * 2.0;
    vec3 N2 = normalize(vec3(N.xy + bevelGrad * 0.16, N.z));
    vec3 baseCol = baseSample.rgb;

    if (uDark > 0.5 && uIsDarkFace < 0.5) {
      baseCol *= mix(0.945, 0.975, imageMask);
    }

    vec3 L = normalize(vec3(
      uPointer.x * 1.45 - pScreen.x * 0.55,
      uPointer.y * 1.45 - pScreen.y * 0.55,
      0.84
    ));
    vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
    float ndoth = max(dot(N2, H), 0.0);
    float ndotl = max(dot(N2, L), 0.0);

    vec2 sweepAxis = normalize(vec2(0.74, 0.67));
    float sweepDist = dot(pScreen - uPointer * 0.70, sweepAxis) + (N2.x + N2.y) * 0.24;
    float glossBand = exp(-sweepDist * sweepDist * 19.0);
    float wideSheen = exp(-sweepDist * sweepDist * 4.4);

    float paperGrain = (hash21(floor(uv * 540.0)) - 0.5) * 0.018;
    vec3 col = baseCol * mix(0.96, 1.03, ndotl) + paperGrain;

    if (uMode == 1) {
      float spec = pow(ndoth, 42.0) * 0.16 + glossBand * 0.13 + wideSheen * 0.045;
      col += vec3(0.99, 0.985, 0.965) * spec * mix(1.0, 0.55, uIsDarkFace);
    } else if (uMode == 2) {
      float angle = 0.78539816;
      mat2 rot = mat2(cos(angle), -sin(angle), sin(angle), cos(angle));
      vec2 hGrid = rot * ((uv - 0.5) * 82.0);
      vec2 cell = fract(hGrid) - 0.5;
      float dotDist = length(cell);
      float aa = 0.055;
      float lightAmt = clamp(wideSheen * 0.72 + pow(ndoth, 6.0) * 0.42, 0.0, 1.0);
      if (imageMask > 0.08) {
        float shineRad = clamp(lightAmt * 0.34, 0.0, 0.34);
        float shineDot = (1.0 - smoothstep(shineRad - aa, shineRad + aa, dotDist)) * step(0.05, shineRad);
        float inkDots = 1.0 - smoothstep(0.28 - aa, 0.28 + aa, dotDist);
        col = mix(col, col * 0.94, inkDots * 0.22);
        col += vec3(0.99, 0.98, 0.95) * (shineDot * 0.18 + glossBand * 0.11);
      } else {
        float sRad = clamp(lightAmt * 0.24, 0.0, 0.24);
        float sDot = (1.0 - smoothstep(sRad - aa, sRad + aa, dotDist)) * step(0.04, sRad);
        col -= vec3(0.045, 0.042, 0.036) * sDot * (1.0 - uIsDarkFace);
        col += vec3(0.99, 0.98, 0.95) * glossBand * 0.12;
      }
    } else {
      if (imageMask > 0.08 && uIsDarkFace < 0.5) {
        float luma = dot(baseCol, vec3(0.299, 0.587, 0.114));
        float sCurve = mix(luma, smoothstep(0.03, 0.97, luma), 0.58);
        float filmGrain = (hash21(floor(uv * 680.0) + 11.3) - 0.5) * 0.036;
        float gVal = clamp(sCurve + filmGrain, 0.0, 1.0);
        vec3 darkTone = vec3(0.075, 0.072, 0.068);
        vec3 midTone = vec3(0.46, 0.448, 0.425);
        vec3 hiTone = vec3(0.955, 0.942, 0.912);
        vec3 silverCol = (gVal < 0.5)
          ? mix(darkTone, midTone, gVal * 2.0)
          : mix(midTone, hiTone, (gVal - 0.5) * 2.0);
        col = mix(col, silverCol * mix(0.96, 1.04, ndotl), imageMask);
      }
      float spec = pow(ndoth, 52.0) * 0.22 + glossBand * 0.16 + wideSheen * 0.05;
      col += vec3(0.98, 0.975, 0.95) * spec * mix(1.0, 0.6, uIsDarkFace);
    }

    float cutRim = clamp(dot(bevelGrad, normalize(vec2(-0.6, -0.8))), 0.0, 1.0);
    col += vec3(0.98, 0.97, 0.94) * cutRim * 0.08;
    return clamp(col * curlShade, 0.0, 1.0);
  }

  vec3 shadeBack(vec2 uvMat, vec3 N, float cylCurve, vec4 meta) {
    vec2 backUv = vec2(1.0 - uvMat.x, uvMat.y);
    float wm = textureLod(uBackTex, backUv, 0.0).a;
    vec3 L1 = normalize(vec3(uPointer.x * 1.05 - 0.35, uPointer.y * 1.05 - 0.45, 0.86));
    vec3 L2 = normalize(vec3(0.45, 0.52, 0.72));
    vec3 H1 = normalize(L1 + vec3(0.0, 0.0, 1.0));
    vec3 H2 = normalize(L2 + vec3(0.0, 0.0, 1.0));

    float brush = sin((backUv.x * 420.0 + backUv.y * 180.0)) * 0.010
                + (hash21(floor(backUv * 720.0)) - 0.5) * 0.015;
    float diff1 = max(dot(N, L1), 0.0);
    float diff2 = max(dot(N, L2), 0.0);
    float specRoll = pow(max(dot(N, H1), 0.0), 24.0) * 0.36
                   + pow(max(dot(N, H2), 0.0), 14.0) * 0.16;

    vec3 backBase = vec3(0.865, 0.855, 0.832) + brush;
    vec3 paperBack = backBase * (0.78 + 0.22 * diff1 + 0.12 * diff2);
    paperBack += vec3(0.99, 0.985, 0.968) * (pow(cylCurve, 1.6) * 0.20 + specRoll);

    vec3 watermarkInk = paperBack * 0.74 - vec3(0.035);
    paperBack = mix(paperBack, watermarkInk, wm * 0.52);

    vec2 bevelGrad = (meta.ba - 0.5) * 2.0;
    paperBack = mix(paperBack, vec3(0.96, 0.95, 0.92), clamp(length(bevelGrad) * 0.45, 0.0, 0.35));
    return clamp(paperBack, 0.0, 1.0);
  }

  void main() {
    vec2 fragPx = vec2(vNdc.x * 0.5 + 0.5, 0.5 - vNdc.y * 0.5) * uResolution;
    vec2 p = (fragPx - uResolution * 0.5) / uStickerSize;

    vec2 n = normalize(uPeelNormal);
    vec2 tVec = vec2(-n.y, n.x);
    float s = dot(p, n);
    float t = dot(p, tVec);
    float L = uFoldPos;
    float r = max(uCurlRadius, 0.008);
    float aa = max(fwidth(s), 0.0014);
    bool peeling = (uPeelActive > 0.001);

    vec4 acc = vec4(0.0);

    const vec2 taps[9] = vec2[9](
      vec2(0.0, 0.0),
      vec2(-0.011, -0.011), vec2(0.011, -0.011),
      vec2(-0.011,  0.011), vec2(0.011,  0.011),
      vec2(-0.016,  0.0),   vec2(0.016,  0.0),
      vec2(0.0,    -0.016), vec2(0.0,    0.016)
    );

    float baseShadow = 0.0;
    vec2 shadowOff = vec2(-uTilt.x * 0.045, 0.014 - uTilt.y * 0.045);
    for (int i = 0; i < 9; i++) {
      vec2 ps = p - shadowOff + taps[i];
      if (!peeling || dot(ps, n) <= L + r * 0.45) {
        baseShadow += sampleAlpha(ps + 0.5);
      }
    }
    baseShadow /= 9.0;
    float shAlpha = baseShadow * mix(0.13, 0.42, uDark);
    acc = over(vec4(0.0, 0.0, 0.0, shAlpha), acc);

    if (!peeling || s <= L) {
      vec2 uvFlat = p + 0.5;
      float aFlat = sampleAlpha(uvFlat);
      if (aFlat > 0.001) {
        float creaseOcc = peeling ? mix(0.89, 1.0, smoothstep(0.0, r * 1.4, L - s)) : 1.0;
        vec3 flatN = normalize(vec3(-uTilt.x, -uTilt.y, 1.0));
        vec3 fCol = shadeFront(uvFlat, p, flatN, creaseOcc);
        acc = over(vec4(fCol * aFlat, aFlat), acc);
      }
    }

    if (peeling) {
      vec2 flapLightOff = vec2(0.011, 0.024) * (0.45 + 6.2 * r);
      float flapShadow = 0.0;
      for (int i = 0; i < 9; i++) {
        vec2 ps = p - flapLightOff + taps[i] * (0.75 + 8.4 * r);
        flapShadow += evalUpperCoverage(ps, n, tVec, L, r);
      }
      flapShadow /= 9.0;
      float fshA = flapShadow * mix(0.22, 0.46, uDark);
      acc = over(vec4(0.0, 0.0, 0.0, fshA), acc);

      float nearCrease = exp(-pow((s - (L + r * 0.15)) / (r * 0.95 + 0.01), 2.0));
      float hasRollHere = evalUpperCoverage((L + r * 0.45) * n + t * tVec, n, tVec, L, r);
      acc = over(vec4(0.0, 0.0, 0.0, nearCrease * hasRollHere * 0.11), acc);

      if (s <= L) {
        float s0Top = 2.0 * L + PI * r - s;
        float arch = 0.16 * exp(-(L - s) * 7.5);
        vec3 normTop = normalize(vec3(-arch * n, 1.0));
        float cylCurve = 0.08 * exp(-(L - s) * 14.0);
        vec2 uvTop = (s0Top * n + t * tVec) + 0.5;
        if (uvTop.x > 0.002 && uvTop.x < 0.998 && uvTop.y > 0.002 && uvTop.y < 0.998) {
          vec4 metaTop = textureLod(uMetaTex, uvTop, 0.0);
          if (metaTop.r > 0.001) {
            vec3 backCol = shadeBack(uvTop, normTop, cylCurve, metaTop);
            acc = over(vec4(backCol * metaTop.r, metaTop.r), acc);
          }
        }
      } else if (s <= L + r + aa) {
        float apexMask = 1.0 - smoothstep(r - aa, r + aa, s - L);
        float xi = clamp((s - L) / r, 0.0, 1.0);
        float phiBot = asin(xi);
        vec2 uvBot = ((L + r * phiBot) * n + t * tVec) + 0.5;
        float rawBotA = sampleAlpha(uvBot);
        vec3 botCol = vec3(0.0);
        if (rawBotA > 0.001) {
          vec3 normBot = normalize(vec3(-sin(phiBot) * n, cos(phiBot)));
          botCol = shadeFront(uvBot, p, normBot, mix(0.80, 1.0, cos(phiBot)));
        }

        float phiTop = PI - phiBot;
        vec2 uvTop = ((L + r * phiTop) * n + t * tVec) + 0.5;
        float rawTopA = 0.0;
        vec3 backCol = vec3(0.0);
        if (uvTop.x > 0.002 && uvTop.x < 0.998 && uvTop.y > 0.002 && uvTop.y < 0.998) {
          vec4 metaTop = textureLod(uMetaTex, uvTop, 0.0);
          rawTopA = metaTop.r;
          if (rawTopA > 0.001) {
            vec3 normTop = normalize(vec3(sin(phiTop) * n, -cos(phiTop)));
            backCol = shadeBack(uvTop, normTop, sin(phiTop), metaTop);
          }
        }

        botCol *= (1.0 - rawTopA * 0.18);
        float combA = rawTopA + rawBotA * (1.0 - rawTopA);
        if (combA > 0.001) {
          vec3 combCol = (backCol * rawTopA + botCol * rawBotA * (1.0 - rawTopA)) / combA;
          float aOut = combA * apexMask;
          acc = over(vec4(combCol * aOut, aOut), acc);
        }
      }
    }

    outColor = acc;
  }
`

function sdBox(px, py, hx, hy) {
  const dx = Math.abs(px) - hx
  const dy = Math.abs(py) - hy
  const outDist = Math.hypot(Math.max(dx, 0), Math.max(dy, 0))
  const inDist = Math.min(Math.max(dx, dy), 0)
  return outDist + inDist
}

function drawCoverImage(ctx, img, dx, dy, dw, dh) {
  const iw = img.naturalWidth || img.width || 1
  const ih = img.naturalHeight || img.height || 1
  const targetRatio = dw / dh
  const imgRatio = iw / ih
  let sx = 0
  let sy = 0
  let sw = iw
  let sh = ih
  if (imgRatio > targetRatio) {
    sw = ih * targetRatio
    sx = (iw - sw) * 0.5
  } else {
    sh = iw / targetRatio
    sy = (ih - sh) * 0.5
  }
  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh)
}

function drawFleuron(ctx, cx, cy, scale, color) {
  ctx.save()
  ctx.fillStyle = color
  const pts = [
    [0, -5],
    [-5, 0],
    [5, 0],
    [0, 5],
    [0, 0],
  ]
  for (const [px, py] of pts) {
    ctx.beginPath()
    ctx.arc(cx + px * scale, cy + py * scale, 1.25 * scale, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
}

function applyAdhesiveCurve(rawDepth, maxPeel) {
  if (rawDepth <= 0) return 0
  const tack = rawDepth < 0.03 ? rawDepth * (0.72 + 0.28 * (rawDepth / 0.03)) : rawDepth - 0.004
  const knee = maxPeel * 0.72
  if (tack <= knee) return Math.max(0, tack)
  const tail = maxPeel - knee
  return knee + tail * Math.tanh((tack - knee) / Math.max(tail, 1e-4))
}

export function createPeelStickerEngine(canvas, {
  initialFace = 'avatar',
  initialMode = 1,
  initialDark = false,
  reducedMotion = false,
  avatarImg = null,
  plateImg = null,
  plateLabel = '窗外的海',
  plateDate = '',
  onPeelProgress = null,
  onPinnedChange = null,
} = {}) {
  const state = {
    face: initialFace,
    mode: initialMode,
    isDark: initialDark,
    reducedMotion,
    avatarImg,
    plateImg,
    plateLabel,
    plateDate,
    visible: true,
    destroyed: false,

    width: 360,
    height: 360,
    dpr: Math.min(window.devicePixelRatio || 1, 2),
    stickerSize: 338,

    pointerX: 0.16,
    pointerY: -0.14,
    targetPointerX: 0.16,
    targetPointerY: -0.14,
    tiltX: 0,
    tiltY: 0,
    targetTiltX: 0,
    targetTiltY: 0,

    peelNormalX: 0.72,
    peelNormalY: -0.69,
    targetNormalX: 0.72,
    targetNormalY: -0.69,

    peelDepth: reducedMotion ? 0 : BASE_TEASE,
    peelVelocity: 0,
    targetPeelDepth: reducedMotion ? 0 : BASE_TEASE,
    initialTease: !reducedMotion,
    isDragging: false,
    isPinned: false,
    pinnedDepth: 0,

    grabDownX: 0,
    grabDownY: 0,
    grabStartDepth: 0,
    grabInitNx: 0.72,
    grabInitNy: -0.69,
    grabDirectionLocked: false,
    dragAnchorX: 0.3,
    dragAnchorY: -0.3,
    dragPointerId: null,
    touchPending: null,

    perimeterLut: new Float32Array(360),
    rafId: 0,
    idleFrames: 0,
    lastReportedReveal: -1,
  }

  const initLen = Math.hypot(state.peelNormalX, state.peelNormalY) || 1
  state.peelNormalX /= initLen
  state.peelNormalY /= initLen
  state.targetNormalX = state.peelNormalX
  state.targetNormalY = state.peelNormalY

  for (let deg = 0; deg < 360; deg++) {
    const rad = deg * Math.PI / 180
    const cx = Math.abs(Math.cos(rad))
    const sy = Math.abs(Math.sin(rad))
    const tx = cx > 1e-5 ? HALF_EXTENT / cx : 1e9
    const ty = sy > 1e-5 ? HALF_EXTENT / sy : 1e9
    state.perimeterLut[deg] = Math.min(tx, ty)
  }

  const frontCanvas = document.createElement('canvas')
  frontCanvas.width = TEX_SIZE
  frontCanvas.height = TEX_SIZE
  const frontCtx = frontCanvas.getContext('2d')

  const front2dCanvas = document.createElement('canvas')
  front2dCanvas.width = TEX_SIZE
  front2dCanvas.height = TEX_SIZE
  const front2dCtx = front2dCanvas.getContext('2d')

  const metaCanvas = document.createElement('canvas')
  metaCanvas.width = META_SIZE
  metaCanvas.height = META_SIZE
  const metaCtx = metaCanvas.getContext('2d')

  const backCanvas = document.createElement('canvas')
  backCanvas.width = TEX_SIZE
  backCanvas.height = TEX_SIZE
  const backCtx = backCanvas.getContext('2d')

  const silverBackCanvas = document.createElement('canvas')
  silverBackCanvas.width = TEX_SIZE
  silverBackCanvas.height = TEX_SIZE
  const silverBackCtx = silverBackCanvas.getContext('2d')

  function buildBackWatermark() {
    backCtx.clearRect(0, 0, TEX_SIZE, TEX_SIZE)
    backCtx.save()
    backCtx.translate(TEX_SIZE * 0.5, TEX_SIZE * 0.5)
    backCtx.rotate(-26 * Math.PI / 180)
    backCtx.textAlign = 'center'
    backCtx.textBaseline = 'middle'
    backCtx.fillStyle = '#2a2824'
    backCtx.font = '300 24px "Noto Serif SC", "Songti SC", Georgia, serif'
    const stepX = 228
    const stepY = 76
    for (let row = -12; row <= 12; row++) {
      const ox = (row % 2 !== 0) ? stepX * 0.5 : 0
      for (let col = -6; col <= 6; col++) {
        backCtx.fillText('映墨 · Yingmo.', col * stepX + ox, row * stepY)
      }
    }
    backCtx.restore()
  }

  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: true,
    premultipliedAlpha: true,
  })
  const ctx2d = gl ? null : canvas.getContext('2d')

  let glProgram = null
  let vs = null
  let fs = null
  let quadBuf = null
  let vao = null
  let texFront = null
  let texMeta = null
  let texBack = null
  const uniforms = {}

  function initGL() {
    if (!gl) return false
    const compile = (type, src) => {
      const sh = gl.createShader(type)
      gl.shaderSource(sh, src)
      gl.compileShader(sh)
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh)
        return null
      }
      return sh
    }
    vs = compile(gl.VERTEX_SHADER, VERT_SRC)
    fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC)
    if (!vs || !fs) return false
    glProgram = gl.createProgram()
    gl.attachShader(glProgram, vs)
    gl.attachShader(glProgram, fs)
    gl.linkProgram(glProgram)
    if (!gl.getProgramParameter(glProgram, gl.LINK_STATUS)) return false

    vao = gl.createVertexArray()
    gl.bindVertexArray(vao)
    quadBuf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW)
    const loc = gl.getAttribLocation(glProgram, 'aPos')
    gl.enableVertexAttribArray(loc)
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)

    for (const key of [
      'uResolution', 'uStickerSize', 'uPointer', 'uTilt', 'uPeelNormal',
      'uFoldPos', 'uCurlRadius', 'uPeelActive', 'uMode', 'uDark', 'uIsDarkFace',
      'uFrontTex', 'uMetaTex', 'uBackTex',
    ]) {
      uniforms[key] = gl.getUniformLocation(glProgram, key)
    }

    const mkTex = (wrap) => {
      const tx = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, tx)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap)
      return tx
    }
    texFront = mkTex(gl.CLAMP_TO_EDGE)
    texMeta = mkTex(gl.CLAMP_TO_EDGE)
    texBack = mkTex(gl.REPEAT)
    return true
  }

  const hasGL = initGL()

  function uploadTextures() {
    if (!hasGL || !gl || state.destroyed) return
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    gl.bindTexture(gl.TEXTURE_2D, texFront)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, frontCanvas)
    gl.bindTexture(gl.TEXTURE_2D, texMeta)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, metaCanvas)
    gl.bindTexture(gl.TEXTURE_2D, texBack)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, backCanvas)
  }

  function getPhotoBounds() {
    const left = (0.5 - HALF_EXTENT) * TEX_SIZE
    const top = (0.5 - HALF_EXTENT) * TEX_SIZE
    const side = HALF_EXTENT * 2 * TEX_SIZE

    if (state.face === 'exlibris') {
      return { card: { left, top, w: side, h: side }, photo: { x: left, y: top, w: 0, h: 0 } }
    }
    if (state.face === 'plate') {
      const pad = side * 0.068
      const bottomExtra = side * 0.056
      return {
        card: { left, top, w: side, h: side },
        photo: { x: left + pad, y: top + pad, w: side - pad * 2, h: side - pad * 2 - bottomExtra },
      }
    }
    const pad = side * 0.062
    return {
      card: { left, top, w: side, h: side },
      photo: { x: left + pad, y: top + pad, w: side - pad * 2, h: side - pad * 2 },
    }
  }

  function drawFrontCard() {
    const { card, photo } = getPhotoBounds()
    frontCtx.clearRect(0, 0, TEX_SIZE, TEX_SIZE)
    frontCtx.save()

    if (state.face === 'exlibris') {
      frontCtx.fillStyle = '#0c0b09'
      frontCtx.fillRect(card.left, card.top, card.w, card.h)

      const inset = card.w * 0.055
      frontCtx.strokeStyle = 'rgba(245, 241, 232, 0.16)'
      frontCtx.lineWidth = 2
      frontCtx.strokeRect(card.left + inset, card.top + inset, card.w - inset * 2, card.h - inset * 2)

      frontCtx.fillStyle = 'rgba(245, 241, 232, 0.52)'
      frontCtx.font = '400 20px ui-monospace, "SF Mono", Consolas, monospace'
      frontCtx.textAlign = 'center'
      frontCtx.textBaseline = 'middle'
      frontCtx.fillText('EX LIBRIS  ·  NO. 01', card.left + card.w * 0.5, card.top + card.h * 0.16)

      frontCtx.fillStyle = '#f5f1e8'
      frontCtx.font = '200 132px "Noto Serif SC", "Songti SC", Georgia, serif'
      frontCtx.fillText('映墨', card.left + card.w * 0.5, card.top + card.h * 0.45)

      frontCtx.fillStyle = 'rgba(245, 241, 232, 0.68)'
      frontCtx.font = 'italic 400 44px "Instrument Serif", Georgia, serif'
      frontCtx.fillText('Yingmo.', card.left + card.w * 0.5, card.top + card.h * 0.60)

      frontCtx.strokeStyle = 'rgba(245, 241, 232, 0.20)'
      frontCtx.lineWidth = 1.5
      frontCtx.beginPath()
      frontCtx.moveTo(card.left + card.w * 0.41, card.top + card.h * 0.70)
      frontCtx.lineTo(card.left + card.w * 0.59, card.top + card.h * 0.70)
      frontCtx.stroke()

      drawFleuron(frontCtx, card.left + card.w * 0.5, card.top + card.h * 0.79, 2.2, 'rgba(245, 241, 232, 0.72)')
      frontCtx.fillStyle = 'rgba(245, 241, 232, 0.46)'
      frontCtx.font = '400 18px ui-monospace, "SF Mono", Consolas, monospace'
      frontCtx.fillText('UTC+8  ·  写文章，拍照片', card.left + card.w * 0.5, card.top + card.h * 0.875)
      frontCtx.restore()
      return
    }

    frontCtx.fillStyle = '#faf8f2'
    frontCtx.fillRect(card.left, card.top, card.w, card.h)

    frontCtx.strokeStyle = 'rgba(18, 18, 16, 0.08)'
    frontCtx.lineWidth = 2
    frontCtx.strokeRect(card.left + 1, card.top + 1, card.w - 2, card.h - 2)

    const img = state.face === 'plate' ? state.plateImg : state.avatarImg
    if (img) {
      frontCtx.save()
      frontCtx.beginPath()
      frontCtx.rect(photo.x, photo.y, photo.w, photo.h)
      frontCtx.clip()
      drawCoverImage(frontCtx, img, photo.x, photo.y, photo.w, photo.h)
      frontCtx.restore()
    } else {
      frontCtx.fillStyle = '#e8e4da'
      frontCtx.fillRect(photo.x, photo.y, photo.w, photo.h)
    }

    frontCtx.strokeStyle = 'rgba(18, 18, 16, 0.11)'
    frontCtx.lineWidth = 1.5
    frontCtx.strokeRect(photo.x, photo.y, photo.w, photo.h)

    if (state.face === 'plate') {
      const capY = photo.y + photo.h + (card.top + card.h - (photo.y + photo.h)) * 0.54
      frontCtx.fillStyle = '#5d5950'
      frontCtx.font = '400 18px ui-monospace, "SF Mono", Consolas, monospace'
      frontCtx.textAlign = 'left'
      frontCtx.textBaseline = 'middle'
      frontCtx.fillText(state.plateLabel || '窗外的海', photo.x, capY)
      if (state.plateDate) {
        frontCtx.textAlign = 'right'
        frontCtx.fillStyle = '#736e64'
        frontCtx.fillText(state.plateDate, photo.x + photo.w, capY)
      }
    }

    frontCtx.restore()
  }

  function buildMetaTexture() {
    const { photo } = getPhotoBounds()
    const px0 = photo.x / TEX_SIZE
    const py0 = photo.y / TEX_SIZE
    const px1 = (photo.x + photo.w) / TEX_SIZE
    const py1 = (photo.y + photo.h) / TEX_SIZE

    const metaImg = metaCtx.createImageData(META_SIZE, META_SIZE)
    const md = metaImg.data
    const eps = 1 / META_SIZE

    for (let y = 0; y < META_SIZE; y++) {
      const v = (y + 0.5) / META_SIZE
      const py = v - 0.5
      for (let x = 0; x < META_SIZE; x++) {
        const u = (x + 0.5) / META_SIZE
        const px = u - 0.5
        const d = sdBox(px, py, HALF_EXTENT, HALF_EXTENT)
        const alpha = Math.max(0, Math.min(1, 0.5 - (d * META_SIZE) * 0.85))
        const inPhoto = (photo.w > 0 && u >= px0 && u <= px1 && v >= py0 && v <= py1) ? 1 : 0

        const dx = (sdBox(px + eps, py, HALF_EXTENT, HALF_EXTENT) - sdBox(px - eps, py, HALF_EXTENT, HALF_EXTENT)) * 0.5 * META_SIZE
        const dy = (sdBox(px, py + eps, HALF_EXTENT, HALF_EXTENT) - sdBox(px, py - eps, HALF_EXTENT, HALF_EXTENT)) * 0.5 * META_SIZE
        const edgeW = Math.exp(-Math.pow((d * META_SIZE + 1.2) / 1.8, 2))

        const idx = (y * META_SIZE + x) * 4
        md[idx + 0] = Math.round(alpha * 255)
        md[idx + 1] = inPhoto ? 255 : 0
        md[idx + 2] = Math.round((0.5 + 0.5 * dx * edgeW) * 255)
        md[idx + 3] = Math.round((0.5 + 0.5 * dy * edgeW) * 255)
      }
    }
    metaCtx.putImageData(metaImg, 0, 0)
  }

  function rebuild2dFront() {
    front2dCtx.clearRect(0, 0, TEX_SIZE, TEX_SIZE)
    front2dCtx.save()
    front2dCtx.drawImage(frontCanvas, 0, 0)
    if (state.mode === 2) {
      front2dCtx.globalCompositeOperation = 'source-atop'
      const grad = front2dCtx.createLinearGradient(0, 0, TEX_SIZE, TEX_SIZE)
      grad.addColorStop(0, 'rgba(255,255,255,0.14)')
      grad.addColorStop(0.5, 'rgba(255,255,255,0.02)')
      grad.addColorStop(1, 'rgba(18,18,16,0.06)')
      front2dCtx.fillStyle = grad
      front2dCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE)
    } else if (state.mode === 3 && state.face !== 'exlibris') {
      const { photo } = getPhotoBounds()
      if (photo.w > 0 && photo.h > 0) {
        try {
          const imgData = front2dCtx.getImageData(Math.round(photo.x), Math.round(photo.y), Math.round(photo.w), Math.round(photo.h))
          const d = imgData.data
          for (let i = 0; i < d.length; i += 4) {
            const g = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114
            d[i] = Math.min(255, g * 1.01)
            d[i + 1] = g
            d[i + 2] = Math.max(0, g * 0.96)
          }
          front2dCtx.putImageData(imgData, Math.round(photo.x), Math.round(photo.y))
        } catch { /* ignore */ }
      }
    }
    front2dCtx.restore()
  }

  function buildSilverBack2d() {
    const { card } = getPhotoBounds()
    silverBackCtx.clearRect(0, 0, TEX_SIZE, TEX_SIZE)
    silverBackCtx.save()
    const grad = silverBackCtx.createLinearGradient(card.left, card.top, card.left + card.w, card.top + card.h)
    grad.addColorStop(0, '#ddd9cf')
    grad.addColorStop(0.35, '#efece2')
    grad.addColorStop(0.68, '#cfcabe')
    grad.addColorStop(1, '#e8e4da')
    silverBackCtx.fillStyle = grad
    silverBackCtx.fillRect(card.left, card.top, card.w, card.h)
    silverBackCtx.globalCompositeOperation = 'source-atop'
    silverBackCtx.globalAlpha = 0.24
    silverBackCtx.drawImage(backCanvas, 0, 0)
    silverBackCtx.restore()
  }

  function buildAssets() {
    drawFrontCard()
    buildMetaTexture()
    buildSilverBack2d()
    rebuild2dFront()
    uploadTextures()
    wake()
  }

  function getPerimeterRadius(nx, ny) {
    let deg = Math.round(Math.atan2(ny, nx) * 180 / Math.PI)
    deg = ((deg % 360) + 360) % 360
    return state.perimeterLut[deg] || HALF_EXTENT
  }

  function toLocal(clientX, clientY) {
    const rect = canvas.getBoundingClientRect()
    return {
      x: (clientX - (rect.left + rect.width * 0.5)) / state.stickerSize,
      y: (clientY - (rect.top + rect.height * 0.5)) / state.stickerSize,
    }
  }

  function render2dFallback(foldPos, peelActive) {
    if (!ctx2d) return
    ctx2d.save()
    ctx2d.clearRect(0, 0, canvas.width, canvas.height)
    ctx2d.scale(state.dpr, state.dpr)
    const sz = state.stickerSize
    const cx = state.width * 0.5
    const cy = state.height * 0.5
    const ox = cx - sz * 0.5
    const oy = cy - sz * 0.5

    if (!peelActive) {
      ctx2d.shadowColor = state.isDark ? 'rgba(0,0,0,0.48)' : 'rgba(18,18,16,0.14)'
      ctx2d.shadowBlur = 18
      ctx2d.shadowOffsetY = 6
      ctx2d.drawImage(front2dCanvas, ox, oy, sz, sz)
      ctx2d.restore()
      return
    }

    const angle = Math.atan2(state.peelNormalY, state.peelNormalX)
    const foldX = foldPos * sz
    const span = Math.hypot(state.width, state.height)

    ctx2d.save()
    ctx2d.translate(cx, cy)
    ctx2d.rotate(angle)
    ctx2d.beginPath()
    ctx2d.rect(-span, -span, foldX + span, span * 2)
    ctx2d.clip()
    ctx2d.rotate(-angle)
    ctx2d.translate(-cx, -cy)
    ctx2d.shadowColor = state.isDark ? 'rgba(0,0,0,0.48)' : 'rgba(18,18,16,0.14)'
    ctx2d.shadowBlur = 18
    ctx2d.shadowOffsetY = 6
    ctx2d.drawImage(front2dCanvas, ox, oy, sz, sz)
    ctx2d.restore()

    ctx2d.save()
    ctx2d.translate(cx, cy)
    ctx2d.rotate(angle)
    ctx2d.beginPath()
    ctx2d.rect(-span, -span, foldX + span, span * 2)
    ctx2d.clip()
    ctx2d.translate(foldX, 0)
    ctx2d.scale(-1, 1)
    ctx2d.translate(-foldX, 0)
    ctx2d.beginPath()
    ctx2d.rect(foldX, -span, span, span * 2)
    ctx2d.clip()
    ctx2d.rotate(-angle)
    ctx2d.translate(-cx, -cy)
    ctx2d.shadowColor = state.isDark ? 'rgba(0,0,0,0.56)' : 'rgba(18,18,16,0.22)'
    ctx2d.shadowBlur = 16
    ctx2d.shadowOffsetY = 5
    ctx2d.drawImage(silverBackCanvas, ox, oy, sz, sz)
    ctx2d.restore()

    ctx2d.save()
    ctx2d.translate(cx, cy)
    ctx2d.rotate(angle)
    ctx2d.beginPath()
    ctx2d.rect(foldX - 18, -span, 18, span * 2)
    ctx2d.clip()
    ctx2d.globalCompositeOperation = 'source-atop'
    const creaseGrad = ctx2d.createLinearGradient(foldX - 18, 0, foldX, 0)
    creaseGrad.addColorStop(0, 'rgba(18,18,16,0)')
    creaseGrad.addColorStop(0.55, 'rgba(255,253,245,0.24)')
    creaseGrad.addColorStop(1, 'rgba(18,18,16,0.14)')
    ctx2d.fillStyle = creaseGrad
    ctx2d.fillRect(foldX - 18, -span, 18, span * 2)
    ctx2d.restore()

    ctx2d.restore()
  }

  let prevTime = performance.now()

  function drawFrame(now) {
    if (state.destroyed) return
    const dt = Math.min(0.033, Math.max(0.001, (now - prevTime) * 0.001))
    prevTime = now
    const elapsed = now * 0.001

    const ptrLerp = 1 - Math.exp(-18 * dt)
    state.pointerX += (state.targetPointerX - state.pointerX) * ptrLerp
    state.pointerY += (state.targetPointerY - state.pointerY) * ptrLerp
    const tiltLerp = 1 - Math.exp(-12 * dt)
    state.tiltX += (state.targetTiltX - state.tiltX) * tiltLerp
    state.tiltY += (state.targetTiltY - state.tiltY) * tiltLerp

    const nLerp = 1 - Math.exp(-(state.isDragging ? 30 : 14) * dt)
    state.peelNormalX += (state.targetNormalX - state.peelNormalX) * nLerp
    state.peelNormalY += (state.targetNormalY - state.peelNormalY) * nLerp
    const nLen = Math.hypot(state.peelNormalX, state.peelNormalY) || 1
    state.peelNormalX /= nLen
    state.peelNormalY /= nLen

    let desired = state.targetPeelDepth
    if (state.initialTease && !state.isDragging && !state.isPinned && !state.reducedMotion) {
      desired = BASE_TEASE + 0.005 * Math.sin(elapsed * 1.8)
    }

    if (state.reducedMotion) {
      state.peelDepth = desired
      state.peelVelocity = 0
    } else if (state.isDragging) {
      const dragLerp = 1 - Math.exp(-38 * dt)
      const prev = state.peelDepth
      state.peelDepth += (desired - state.peelDepth) * dragLerp
      state.peelVelocity = ((state.peelDepth - prev) / dt) * 0.25
    } else {
      const stiffness = 135
      const airCushion = state.peelDepth < 0.07 ? 24 : 17.5
      const force = stiffness * (desired - state.peelDepth) - airCushion * state.peelVelocity
      state.peelVelocity += force * dt
      state.peelDepth += state.peelVelocity * dt
      if (state.peelDepth < 0) {
        state.peelDepth = 0
        state.peelVelocity = 0
      }
    }

    const perim = getPerimeterRadius(state.peelNormalX, state.peelNormalY)
    const depth = state.peelDepth
    const peelActive = depth > 0.0015 ? 1 : 0
    const curlRadius = Math.min(0.056, Math.max(0.003, 0.18 * depth))
    const foldPos = perim - (0.5 * depth + 0.5 * Math.PI * curlRadius)

    if (onPeelProgress) {
      const reveal = Math.max(0, Math.min(1, (depth - 0.12) / 0.24))
      if (Math.abs(reveal - state.lastReportedReveal) > 0.008) {
        state.lastReportedReveal = reveal
        onPeelProgress(reveal)
      }
    }

    if (hasGL && gl && glProgram) {
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.useProgram(glProgram)
      gl.bindVertexArray(vao)

      gl.uniform2f(uniforms.uResolution, canvas.width, canvas.height)
      gl.uniform1f(uniforms.uStickerSize, state.stickerSize * state.dpr)
      gl.uniform2f(uniforms.uPointer, state.pointerX, state.pointerY)
      gl.uniform2f(uniforms.uTilt, state.tiltX, state.tiltY)
      gl.uniform2f(uniforms.uPeelNormal, state.peelNormalX, state.peelNormalY)
      gl.uniform1f(uniforms.uFoldPos, foldPos)
      gl.uniform1f(uniforms.uCurlRadius, curlRadius)
      gl.uniform1f(uniforms.uPeelActive, peelActive)
      gl.uniform1i(uniforms.uMode, state.mode)
      gl.uniform1f(uniforms.uDark, state.isDark ? 1.0 : 0.0)
      gl.uniform1f(uniforms.uIsDarkFace, state.face === 'exlibris' ? 1.0 : 0.0)

      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, texFront)
      gl.uniform1i(uniforms.uFrontTex, 0)
      gl.activeTexture(gl.TEXTURE1)
      gl.bindTexture(gl.TEXTURE_2D, texMeta)
      gl.uniform1i(uniforms.uMetaTex, 1)
      gl.activeTexture(gl.TEXTURE2)
      gl.bindTexture(gl.TEXTURE_2D, texBack)
      gl.uniform1i(uniforms.uBackTex, 2)

      gl.drawArrays(gl.TRIANGLES, 0, 6)
    } else {
      render2dFallback(foldPos, peelActive)
    }

    if (!state.visible) {
      state.rafId = 0
      return
    }

    const settled = state.reducedMotion || (
      !state.isDragging
      && !state.initialTease
      && Math.abs(state.peelDepth - desired) < 0.0005
      && Math.abs(state.peelVelocity) < 0.002
      && Math.abs(state.pointerX - state.targetPointerX) < 0.001
      && Math.abs(state.pointerY - state.targetPointerY) < 0.001
      && Math.abs(state.tiltX - state.targetTiltX) < 0.001
    )

    if (settled) {
      state.idleFrames++
      if (state.idleFrames > (state.reducedMotion ? 1 : 18)) {
        state.rafId = 0
        return
      }
    } else {
      state.idleFrames = 0
    }
    state.rafId = window.requestAnimationFrame(drawFrame)
  }

  function wake() {
    if (state.destroyed || !state.visible) return
    state.idleFrames = 0
    if (!state.rafId) {
      prevTime = performance.now()
      state.rafId = window.requestAnimationFrame(drawFrame)
    }
  }

  function beginDrag(pointerId, p, r, nx, ny, perim) {
    state.isDragging = true
    if (state.isPinned) {
      state.isPinned = false
      onPinnedChange?.(false)
    }
    state.initialTease = false
    state.dragPointerId = pointerId
    state.grabDownX = p.x
    state.grabDownY = p.y
    state.grabStartDepth = Math.max(0.02, state.peelDepth)
    if (r > 0.08) {
      state.grabInitNx = nx
      state.grabInitNy = ny
      state.dragAnchorX = nx * perim
      state.dragAnchorY = ny * perim
      state.targetNormalX = nx
      state.targetNormalY = ny
      state.grabDirectionLocked = true
    } else {
      state.grabDirectionLocked = false
    }
    state.targetPeelDepth = state.grabStartDepth
    canvas.style.cursor = 'grabbing'
    try { canvas.setPointerCapture(pointerId) } catch { /* ignore */ }
    wake()
  }

  function handlePointerMove(e) {
    if (state.touchPending && e.pointerId === state.touchPending.pointerId) {
      const dx = Math.abs(e.clientX - state.touchPending.clientX)
      const dy = Math.abs(e.clientY - state.touchPending.clientY)
      if (dy > 8 && dy > dx * 1.15) {
        state.touchPending = null
        return
      }
      if (dx > 8 && dx >= dy) {
        const pending = state.touchPending
        state.touchPending = null
        beginDrag(e.pointerId, pending.local, pending.r, pending.nx, pending.ny, pending.perim)
      } else {
        return
      }
    }

    if (e.pointerType === 'touch' && !state.isDragging) return

    const p = toLocal(e.clientX, e.clientY)
    state.targetPointerX = Math.max(-0.85, Math.min(0.85, p.x))
    state.targetPointerY = Math.max(-0.85, Math.min(0.85, p.y))
    state.targetTiltX = Math.max(-0.45, Math.min(0.45, p.x)) * 0.11
    state.targetTiltY = Math.max(-0.45, Math.min(0.45, p.y)) * 0.11
    wake()

    if (state.isDragging && e.pointerId === state.dragPointerId) {
      const pullX = state.grabDownX - p.x
      const pullY = state.grabDownY - p.y
      const pullDist = Math.hypot(pullX, pullY)
      if (!state.grabDirectionLocked && pullDist > 0.012) {
        state.grabInitNx = pullX / pullDist
        state.grabInitNy = pullY / pullDist
        const pInit = getPerimeterRadius(state.grabInitNx, state.grabInitNy)
        state.dragAnchorX = state.grabInitNx * pInit
        state.dragAnchorY = state.grabInitNy * pInit
        state.grabDirectionLocked = true
      }
      if (pullDist > 0.003) {
        const steerMix = Math.min(1, Math.max(0, (pullDist - 0.018) / 0.12))
        const toCornerX = state.dragAnchorX - p.x
        const toCornerY = state.dragAnchorY - p.y
        const tcLen = Math.hypot(toCornerX, toCornerY) || 1
        let nx = state.grabInitNx * (1 - steerMix) + (toCornerX / tcLen) * steerMix
        let ny = state.grabInitNy * (1 - steerMix) + (toCornerY / tcLen) * steerMix
        const nLen = Math.hypot(nx, ny) || 1
        nx /= nLen
        ny /= nLen
        state.targetNormalX = nx
        state.targetNormalY = ny
        const perim = getPerimeterRadius(nx, ny)
        const perimOpp = getPerimeterRadius(-nx, -ny)
        const maxPeel = Math.max(0.24, 2.0 * (perim + perimOpp - 0.052 - 0.5 * Math.PI * 0.056))
        const deltaAlongN = (state.grabDownX - p.x) * nx + (state.grabDownY - p.y) * ny
        const exactTipDepth = perim - (p.x * nx + p.y * ny)
        const converge = Math.min(1, pullDist / 0.14)
        const rawDepth = (state.grabStartDepth + Math.max(0, deltaAlongN)) * (1 - converge) + exactTipDepth * converge
        state.targetPeelDepth = applyAdhesiveCurve(rawDepth, maxPeel)
      }
      return
    }

    if (state.isPinned || state.reducedMotion) return
    const r = Math.hypot(p.x, p.y)
    if (r > 0.02) {
      const nx = p.x / r
      const ny = p.y / r
      const perim = getPerimeterRadius(nx, ny)
      const distToEdge = Math.abs(r - perim)
      if (r <= perim + 0.09) {
        state.initialTease = false
        canvas.style.cursor = 'grab'
        if (distToEdge < 0.095 && r >= perim - 0.10) {
          state.targetNormalX = nx
          state.targetNormalY = ny
          const t = 1 - distToEdge / 0.095
          state.targetPeelDepth = 0.062 * t * t * (3 - 2 * t)
        } else {
          state.targetPeelDepth = 0
        }
      } else {
        canvas.style.cursor = 'default'
        if (!state.initialTease) state.targetPeelDepth = 0
      }
    }
  }

  function handlePointerDown(e) {
    if (e.button !== undefined && e.button !== 0) return
    const p = toLocal(e.clientX, e.clientY)
    const r = Math.hypot(p.x, p.y)
    const nx = r > 0.005 ? p.x / r : 0.72
    const ny = r > 0.005 ? p.y / r : -0.69
    const perim = getPerimeterRadius(nx, ny)
    const hitSlack = e.pointerType === 'touch' ? 0.06 : 0.16
    if (r <= perim + hitSlack) {
      if (e.pointerType === 'touch') {
        state.touchPending = {
          pointerId: e.pointerId,
          clientX: e.clientX,
          clientY: e.clientY,
          local: p,
          r,
          nx,
          ny,
          perim,
        }
        return
      }
      beginDrag(e.pointerId, p, r, nx, ny, perim)
    }
  }

  function handleDoubleClick(e) {
    const p = toLocal(e.clientX, e.clientY)
    const r = Math.hypot(p.x, p.y)
    const nx = r > 0.01 ? p.x / r : 0.72
    const ny = r > 0.01 ? p.y / r : -0.69
    const perim = getPerimeterRadius(nx, ny)
    if (r <= perim + 0.12) {
      togglePinned(nx, ny)
    }
  }

  function togglePinned(nx = 0.64, ny = -0.77) {
    state.isPinned = !state.isPinned
    state.initialTease = false
    if (state.isPinned) {
      const len = Math.hypot(nx, ny) || 1
      state.targetNormalX = nx / len
      state.targetNormalY = ny / len
      const perim = getPerimeterRadius(state.targetNormalX, state.targetNormalY)
      const perimOpp = getPerimeterRadius(-state.targetNormalX, -state.targetNormalY)
      const maxPeel = Math.max(0.28, 2.0 * (perim + perimOpp - 0.052 - 0.5 * Math.PI * 0.056))
      state.pinnedDepth = Math.min(maxPeel * 0.86, Math.max(perim * 2.06, maxPeel * 0.82))
      state.targetPeelDepth = state.pinnedDepth
    } else {
      state.targetPeelDepth = 0
    }
    onPinnedChange?.(state.isPinned)
    wake()
    return state.isPinned
  }

  function endDrag(e) {
    if (state.touchPending && e.pointerId === state.touchPending.pointerId) {
      const pending = state.touchPending
      state.touchPending = null
      if (e.type === 'pointerup') {
        const moved = Math.hypot(e.clientX - pending.clientX, e.clientY - pending.clientY)
        if (moved < 10) {
          if (pending.r > 0.14) togglePinned(pending.nx, pending.ny)
          else togglePinned()
        }
      }
      return
    }
    if (state.isDragging && (state.dragPointerId === null || e.pointerId === state.dragPointerId)) {
      state.isDragging = false
      state.dragPointerId = null
      state.targetPeelDepth = state.isPinned ? state.pinnedDepth : 0
      canvas.style.cursor = 'grab'
      try { canvas.releasePointerCapture(e.pointerId) } catch { /* ignore */ }
      wake()
    }
  }

  function handlePointerLeave() {
    state.targetTiltX = 0
    state.targetTiltY = 0
    if (!state.isDragging && !state.isPinned) state.targetPeelDepth = 0
    wake()
  }

  canvas.addEventListener('pointermove', handlePointerMove)
  canvas.addEventListener('pointerdown', handlePointerDown)
  canvas.addEventListener('dblclick', handleDoubleClick)
  canvas.addEventListener('pointerup', endDrag)
  canvas.addEventListener('pointercancel', endDrag)
  canvas.addEventListener('pointerleave', handlePointerLeave)

  buildBackWatermark()
  buildAssets()

  return {
    hasWebGL: hasGL,
    resize(width, height) {
      state.width = Math.max(220, width)
      state.height = Math.max(220, height)
      state.dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(state.width * state.dpr)
      canvas.height = Math.round(state.height * state.dpr)
      state.stickerSize = Math.min(state.width, state.height) * 0.94
      wake()
    },
    setFace(next) {
      state.face = next
      state.isPinned = false
      state.initialTease = !state.reducedMotion
      state.targetPeelDepth = state.reducedMotion ? 0 : BASE_TEASE
      onPinnedChange?.(false)
      buildAssets()
    },
    setMode(next) {
      state.mode = next
      if (!hasGL) rebuild2dFront()
      wake()
    },
    setDark(next) {
      state.isDark = Boolean(next)
      wake()
    },
    setAvatarImage(img) {
      state.avatarImg = img
      if (state.face === 'avatar') buildAssets()
    },
    setPlateAsset({ img, label, dateText }) {
      state.plateImg = img
      state.plateLabel = label || '窗外的海'
      state.plateDate = dateText || ''
      if (state.face === 'plate') buildAssets()
    },
    setVisible(vis) {
      state.visible = Boolean(vis)
      if (state.visible) wake()
    },
    rebuildFonts() {
      buildBackWatermark()
      buildAssets()
    },
    togglePinned() {
      return togglePinned()
    },
    destroy() {
      state.destroyed = true
      if (state.rafId) window.cancelAnimationFrame(state.rafId)
      canvas.removeEventListener('pointermove', handlePointerMove)
      canvas.removeEventListener('pointerdown', handlePointerDown)
      canvas.removeEventListener('dblclick', handleDoubleClick)
      canvas.removeEventListener('pointerup', endDrag)
      canvas.removeEventListener('pointercancel', endDrag)
      canvas.removeEventListener('pointerleave', handlePointerLeave)
      if (hasGL && gl) {
        if (texFront) gl.deleteTexture(texFront)
        if (texMeta) gl.deleteTexture(texMeta)
        if (texBack) gl.deleteTexture(texBack)
        if (quadBuf) gl.deleteBuffer(quadBuf)
        if (vao) gl.deleteVertexArray(vao)
        if (vs) gl.deleteShader(vs)
        if (fs) gl.deleteShader(fs)
        if (glProgram) gl.deleteProgram(glProgram)
      }
    },
  }
}
