/*
 * 映墨关于页专属 WebGL 2 圆柱卷角模切贴纸引擎：
 * - Meijster 精确 2D 欧氏距离场（EDT）+ 内洞填充，自动生成暖白模切贴纸轮廓与斜角法线；
 * - 透明预乘 WebGL 2 渲染（textureLod LOD=0 消除折叠线 mipmap 接缝），直接落于暖纸 / 炭黑夜纸；
 * - 背面双面防镜像拉丝暖银箔 + 斜排「映墨 · yingmo」水印；
 * - 支持头像 / 墨滴 / 笔尖 / 相机 4 枚贴纸与 5 种光学质感；
 * - 按需渲染休眠（静止自动停帧 0% GPU）、离屏暂停、Canvas 2D 与减少动态兜底、完整资源回收。
 */

const TEX_SIZE = 1024
const EDT_SIZE = 512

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
  uniform float uTime;
  uniform float uDark;
  uniform float uIsPhoto;

  uniform sampler2D uFrontTex;
  uniform sampler2D uMetaTex;
  uniform sampler2D uBackTex;

  const float PI = 3.14159265359;

  float hash21(vec2 p) {
    p = fract(p * vec2(234.34, 435.345));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
  }

  vec3 hash23(vec2 p) {
    vec3 q = vec3(
      dot(p, vec2(127.1, 311.7)),
      dot(p, vec2(269.5, 183.3)),
      dot(p, vec2(419.2, 371.9))
    );
    return fract(sin(q) * 43758.5453);
  }

  vec3 prismSpectrum(float t) {
    vec3 c = 0.5 + 0.5 * cos(6.2831853 * (t + vec3(0.00, 0.33, 0.67)));
    return mix(vec3(dot(c, vec3(0.333))), c, 1.25);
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
    float inkMask = meta.g;
    vec2 bevelGrad = (meta.ba - 0.5) * 2.0;
    vec3 N2 = normalize(vec3(N.xy + bevelGrad * 0.24, N.z));
    vec3 baseCol = baseSample.rgb;

    vec3 L = normalize(vec3(
      uPointer.x * 1.55 - pScreen.x * 0.65,
      uPointer.y * 1.55 - pScreen.y * 0.65,
      0.78
    ));
    vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
    float ndoth = max(dot(N2, H), 0.0);
    float ndotl = max(dot(N2, L), 0.0);

    vec2 sweepAxis = normalize(vec2(0.76, 0.65));
    float sweepDist = dot(pScreen - uPointer * 0.72, sweepAxis) + (N2.x + N2.y) * 0.28;
    float glossBand = exp(-sweepDist * sweepDist * 22.0);
    float wideSheen = exp(-sweepDist * sweepDist * 4.8);

    vec3 col = baseCol * mix(0.95, 1.03, ndotl);

    if (uMode == 1) {
      float spec = pow(ndoth, 56.0) * 0.40 + glossBand * 0.24 + wideSheen * 0.06;
      col += vec3(1.0) * spec;
    } else if (uMode == 2) {
      vec3 sparkleTint = vec3(0.0);
      for (int layer = 0; layer < 2; layer++) {
        float scale = (layer == 0) ? 86.0 : 142.0;
        vec2 grid = uv * scale;
        vec2 cell = floor(grid);
        vec2 f = fract(grid) - 0.5;
        vec3 rnd = hash23(cell + float(layer) * 19.7);
        float d = length(f - (rnd.xy - 0.5) * 0.56);
        vec2 tilt = (hash23(cell + 7.3).xy - 0.5) * 1.45;
        vec3 flakeN = normalize(N2 + vec3(tilt, 0.0));
        float glint = pow(max(dot(flakeN, H), 0.0), 38.0);
        float spot = smoothstep(0.28, 0.04, d) * glint;
        vec3 tint = mix(vec3(1.0, 0.99, 0.96), prismSpectrum(rnd.z + sweepDist * 0.8), 0.42);
        sparkleTint += tint * spot;
      }
      col += sparkleTint * mix(1.45, 0.95, uIsPhoto) + vec3(1.0) * (pow(ndoth, 44.0) * 0.20 + glossBand * 0.14);
    } else if (uMode == 3) {
      float grating = dot(uv - 0.5, vec2(2.85, 2.05))
                    - dot(uPointer, vec2(2.35, 1.95))
                    + (N2.x * 1.85 - N2.y * 1.55)
                    + length(pScreen - uPointer * 0.55) * 1.75;
      vec3 holo = prismSpectrum(grating);
      float ptrProx = exp(-dot(pScreen - uPointer * 0.68, pScreen - uPointer * 0.68) * 5.2);
      float foilStrength = clamp(wideSheen * 0.72 + pow(ndoth, 5.0) * 0.55 + ptrProx * 0.35, 0.0, 1.0);
      float inkBoost = mix(0.32, mix(0.68, 0.36, uIsPhoto), inkMask);
      col = mix(col, col * 0.78 + holo * 0.82, foilStrength * inkBoost);
      col += holo * glossBand * 0.22 + vec3(1.0) * pow(ndoth, 64.0) * 0.26;
    } else if (uMode == 4) {
      vec2 delta = pScreen - uPointer * 0.52;
      float dist = length(delta) + 1e-4;
      float phase = dist * 52.0 - uTime * 2.6;
      float env = exp(-dist * 2.6);
      float wave = sin(phase) * env;
      float dWave = cos(phase) * env;
      vec2 dir = delta / dist;
      vec3 ripN = normalize(N2 + vec3(dir * dWave * 0.36, 0.0));
      vec2 refrOff = dir * wave * 0.0038;
      vec3 refrCol = vec3(
        textureLod(uFrontTex, clamp(uv + refrOff * 1.25, 0.0, 1.0), 0.0).r,
        textureLod(uFrontTex, clamp(uv + refrOff, 0.0, 1.0), 0.0).g,
        textureLod(uFrontTex, clamp(uv + refrOff * 0.75, 0.0, 1.0), 0.0).b
      );
      float ripSpec = pow(max(dot(ripN, H), 0.0), 28.0);
      float caustic = smoothstep(0.2, 0.95, 0.5 + 0.5 * dWave) * env;
      vec3 pearl = mix(vec3(0.92, 0.96, 1.0), vec3(1.0, 0.93, 0.98), 0.5 + 0.5 * sin(dist * 24.0));
      col = refrCol * mix(0.94, 1.04, max(dot(ripN, L), 0.0));
      col += pearl * (ripSpec * 0.48 + caustic * 0.20) + vec3(1.0) * glossBand * 0.14;
    } else {
      // 5 版画网点：对彩色头像保真且仅在扫光区浮现精致印刷网点；对粗墨徽标呈现深沉版画网点
      float angle = 0.78539816;
      mat2 rot = mat2(cos(angle), -sin(angle), sin(angle), cos(angle));
      vec2 hGrid = rot * ((uv - 0.5) * mix(68.0, 76.0, uIsPhoto));
      vec2 cell = fract(hGrid) - 0.5;
      float dotDist = length(cell);
      float aa = 0.055;
      if (inkMask > 0.06) {
        float lightAmt = clamp(wideSheen * 0.72 + pow(ndoth, 6.0) * 0.45, 0.0, 1.0);
        if (uIsPhoto > 0.5) {
          // 彩色头像：主色清晰通透，高光扫过处泛起柔和的日系胶印网点光泽
          float shineRad = clamp(lightAmt * 0.36, 0.0, 0.36);
          float shineDot = (1.0 - smoothstep(shineRad - aa, shineRad + aa, dotDist)) * step(0.06, shineRad);
          col = baseCol * mix(0.97, 1.03, ndotl);
          col += vec3(0.99, 0.98, 0.95) * (shineDot * 0.20 + glossBand * 0.16);
        } else {
          float targetRad = mix(0.56, 0.42, lightAmt);
          float dotMask = 1.0 - smoothstep(targetRad - aa, targetRad + aa, dotDist);
          vec3 richInk = clamp(baseCol * 1.04, 0.0, 1.0);
          vec3 paperGap = mix(richInk, vec3(0.46, 0.44, 0.41), 0.38);
          col = mix(paperGap, richInk, mix(0.92, dotMask, 0.72));
          float shineRad = clamp(lightAmt * 0.34, 0.0, 0.34);
          float shineDot = (1.0 - smoothstep(shineRad - aa, shineRad + aa, dotDist)) * step(0.05, shineRad);
          col += vec3(0.96, 0.95, 0.91) * shineDot * 0.24;
        }
      } else {
        float borderShine = clamp(wideSheen * 0.48 + pow(ndoth, 10.0) * 0.36, 0.0, 1.0);
        float sRad = borderShine * 0.28;
        float sDot = (1.0 - smoothstep(sRad - aa, sRad + aa, dotDist)) * step(0.04, sRad);
        col -= vec3(0.06, 0.055, 0.048) * sDot * (1.0 - glossBand * 0.5);
        col += vec3(1.0) * glossBand * 0.18;
      }
    }

    float cutRim = clamp(dot(bevelGrad, normalize(vec2(-0.6, -0.8))), 0.0, 1.0);
    col += vec3(1.0) * cutRim * 0.10;
    return clamp(col * curlShade, 0.0, 1.0);
  }

  vec3 shadeBack(vec2 uvMat, vec3 N, float cylCurve, vec4 meta) {
    vec2 backUv = vec2(1.0 - uvMat.x, uvMat.y);
    float wm = textureLod(uBackTex, backUv, 0.0).a;
    vec3 L1 = normalize(vec3(uPointer.x * 1.1 - 0.35, uPointer.y * 1.1 - 0.45, 0.85));
    vec3 L2 = normalize(vec3(0.45, 0.52, 0.72));
    vec3 H1 = normalize(L1 + vec3(0.0, 0.0, 1.0));
    vec3 H2 = normalize(L2 + vec3(0.0, 0.0, 1.0));

    float brush = sin((backUv.x * 420.0 + backUv.y * 180.0)) * 0.012
                + (hash21(floor(backUv * 720.0)) - 0.5) * 0.016;
    float diff1 = max(dot(N, L1), 0.0);
    float diff2 = max(dot(N, L2), 0.0);
    float specRoll = pow(max(dot(N, H1), 0.0), 26.0) * 0.48
                   + pow(max(dot(N, H2), 0.0), 14.0) * 0.20;

    vec3 silverBase = vec3(0.84, 0.835, 0.822) + brush;
    vec3 metal = silverBase * (0.76 + 0.24 * diff1 + 0.14 * diff2);
    metal += vec3(0.99, 0.985, 0.97) * (pow(cylCurve, 1.6) * 0.22 + specRoll);

    vec3 watermarkInk = metal * 0.72 - vec3(0.04);
    metal = mix(metal, watermarkInk, wm * 0.58);

    vec2 bevelGrad = (meta.ba - 0.5) * 2.0;
    metal = mix(metal, vec3(0.97, 0.96, 0.93), clamp(length(bevelGrad) * 0.52, 0.0, 0.42));
    return clamp(metal, 0.0, 1.0);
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
      vec2(-0.012, -0.012), vec2(0.012, -0.012),
      vec2(-0.012,  0.012), vec2(0.012,  0.012),
      vec2(-0.017,  0.0),   vec2(0.017,  0.0),
      vec2(0.0,    -0.017), vec2(0.0,    0.017)
    );

    float baseShadow = 0.0;
    vec2 shadowOff = vec2(-uTilt.x * 0.06, 0.015 - uTilt.y * 0.06);
    for (int i = 0; i < 9; i++) {
      vec2 ps = p - shadowOff + taps[i];
      if (!peeling || dot(ps, n) <= L + r * 0.45) {
        baseShadow += sampleAlpha(ps + 0.5);
      }
    }
    baseShadow /= 9.0;
    float shAlpha = baseShadow * mix(0.145, 0.42, uDark);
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
      vec2 flapLightOff = vec2(0.012, 0.026) * (0.45 + 6.5 * r);
      float flapShadow = 0.0;
      for (int i = 0; i < 9; i++) {
        vec2 ps = p - flapLightOff + taps[i] * (0.8 + 9.0 * r);
        flapShadow += evalUpperCoverage(ps, n, tVec, L, r);
      }
      flapShadow /= 9.0;
      float fshA = flapShadow * mix(0.24, 0.48, uDark);
      acc = over(vec4(0.0, 0.0, 0.0, fshA), acc);

      float nearCrease = exp(-pow((s - (L + r * 0.15)) / (r * 0.95 + 0.01), 2.0));
      float hasRollHere = evalUpperCoverage((L + r * 0.45) * n + t * tVec, n, tVec, L, r);
      acc = over(vec4(0.0, 0.0, 0.0, nearCrease * hasRollHere * 0.12), acc);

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

function computeEDT(binaryMask, w, h) {
  const INF = 1e9
  const g = new Float32Array(w * h)
  for (let x = 0; x < w; x++) {
    g[x] = binaryMask[x] ? 0 : INF
    for (let y = 1; y < h; y++) {
      const idx = y * w + x
      g[idx] = binaryMask[idx] ? 0 : 1 + g[idx - w]
    }
    for (let y = h - 2; y >= 0; y--) {
      const idx = y * w + x
      if (g[idx + w] < g[idx]) g[idx] = 1 + g[idx + w]
    }
  }
  const dist = new Float32Array(w * h)
  const s = new Int32Array(w)
  const t = new Int32Array(w)
  for (let y = 0; y < h; y++) {
    const rowOff = y * w
    let q = 0
    s[0] = 0
    t[0] = 0
    for (let u = 1; u < w; u++) {
      while (q >= 0) {
        const su = s[q]
        const tq = t[q]
        const gu = g[rowOff + u]
        const gs = g[rowOff + su]
        if ((tq - su) * (tq - su) + gs * gs <= (tq - u) * (tq - u) + gu * gu) break
        q--
      }
      if (q < 0) {
        q = 0
        s[0] = u
      } else {
        const su = s[q]
        const gu = g[rowOff + u]
        const gs = g[rowOff + su]
        const sep = Math.floor((u * u - su * su + gu * gu - gs * gs) / (2 * (u - su))) + 1
        if (sep < w) {
          q++
          s[q] = u
          t[q] = Math.max(0, sep)
        }
      }
    }
    for (let u = w - 1; u >= 0; u--) {
      const su = s[q]
      const gs = g[rowOff + su]
      dist[rowOff + u] = Math.sqrt((u - su) * (u - su) + gs * gs)
      if (u === t[q]) q--
    }
  }
  return dist
}

function fillInteriorHoles(solidMask, w, h) {
  const visited = new Uint8Array(w * h)
  const queue = new Int32Array(w * h)
  let head = 0
  let tail = 0
  function push(idx) {
    if (!visited[idx] && !solidMask[idx]) {
      visited[idx] = 1
      queue[tail++] = idx
    }
  }
  for (let x = 0; x < w; x++) {
    push(x)
    push((h - 1) * w + x)
  }
  for (let y = 0; y < h; y++) {
    push(y * w)
    push(y * w + (w - 1))
  }
  while (head < tail) {
    const cur = queue[head++]
    const cx = cur % w
    const cy = (cur - cx) / w
    if (cx > 0) push(cur - 1)
    if (cx < w - 1) push(cur + 1)
    if (cy > 0) push(cur - w)
    if (cy < h - 1) push(cur + w)
  }
  const filled = new Uint8Array(w * h)
  for (let i = 0; i < w * h; i++) filled[i] = visited[i] ? 0 : 1
  return filled
}

function roundedRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath()
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r)
    return
  }
  const rr = Math.min(r, w * 0.5, h * 0.5)
  ctx.moveTo(x + rr, y)
  ctx.arcTo(x + w, y, x + w, y + h, rr)
  ctx.arcTo(x + w, y + h, x, y + h, rr)
  ctx.arcTo(x, y + h, x, y, rr)
  ctx.arcTo(x, y, x + w, y, rr)
  ctx.closePath()
}

function drawArtwork(ctx, size, kind, avatarImg) {
  ctx.clearRect(0, 0, size, size)
  ctx.save()

  if (kind === 'avatar' && avatarImg) {
    const box = Math.round(size * 0.58)
    const offset = Math.round((size - box) * 0.5)
    const radius = Math.round(box * 0.16)
    const iw = avatarImg.naturalWidth || avatarImg.width || 1
    const ih = avatarImg.naturalHeight || avatarImg.height || 1
    const side = Math.min(iw, ih)
    const sx = Math.round((iw - side) * 0.5)
    const sy = Math.round((ih - side) * 0.5)

    roundedRectPath(ctx, offset, offset, box, box, radius)
    ctx.clip()
    ctx.drawImage(avatarImg, sx, sy, side, side, offset, offset, box, box)

    // 极细内墨边，让彩图与暖白模切贴纸边过渡利落
    ctx.restore()
    ctx.save()
    roundedRectPath(ctx, offset, offset, box, box, radius)
    ctx.strokeStyle = 'rgba(20, 20, 20, 0.78)'
    ctx.lineWidth = Math.max(2, size * 0.0042)
    ctx.stroke()
    ctx.restore()
    return
  }

  if (kind === 'nib') {
    const scale = (size * 0.62) / 124
    ctx.translate((size - 118 * scale) * 0.5, (size - 124 * scale) * 0.5)
    ctx.scale(scale, scale)
    const body = new Path2D('M59 13C50 24 32 43 22 59L33 86V108Q33 113 40 113H78Q85 113 85 108V86L96 59C86 43 68 24 59 13Z')
    ctx.fillStyle = '#181817'
    ctx.fill(body)
    ctx.strokeStyle = '#FAF8F0'
    ctx.lineWidth = 3
    ctx.lineCap = 'round'
    ctx.stroke(new Path2D('M59 15V58M35 59C39 51 45 44 50 39M42 92H76M42 98H76M46 104H72'))
    ctx.fillStyle = '#FAF8F0'
    ctx.beginPath()
    ctx.arc(59, 60, 8, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#0085FC'
    ctx.beginPath()
    ctx.arc(77, 79, 4.6, 0, Math.PI * 2)
    ctx.fill()
  } else if (kind === 'camera') {
    const scale = (size * 0.64) / 152
    ctx.translate((size - 152 * scale) * 0.5, (size - 112 * scale) * 0.5)
    ctx.scale(scale, scale)
    ctx.fillStyle = '#141414'
    roundedRectPath(ctx, 101, 14, 16, 12, 4)
    ctx.fill()
    ctx.fillStyle = '#FAF8F0'
    ctx.strokeStyle = '#141414'
    ctx.lineWidth = 2.6
    roundedRectPath(ctx, 24, 17, 22, 9, 4)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = '#181817'
    roundedRectPath(ctx, 14, 26, 124, 74, 16)
    ctx.fill()
    ctx.fillStyle = '#FAF8F0'
    roundedRectPath(ctx, 98, 35, 28, 15, 4.5)
    ctx.fill()
    ctx.strokeStyle = '#141414'
    ctx.lineWidth = 2.2
    ctx.lineCap = 'round'
    ctx.stroke(new Path2D('M103 40H112'))
    ctx.fillStyle = '#FAF8F0'
    roundedRectPath(ctx, 24, 36, 13, 9, 3)
    ctx.fill()
    ctx.fillStyle = '#FAF8F0'
    ctx.strokeStyle = '#141414'
    ctx.lineWidth = 2.8
    ctx.beginPath()
    ctx.arc(66, 66, 27, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = '#181817'
    ctx.beginPath()
    ctx.arc(66, 66, 20.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#FAF8F0'
    ctx.beginPath()
    ctx.arc(66, 66, 14, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#141414'
    ctx.beginPath()
    ctx.arc(66, 66, 10, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#0085FC'
    ctx.beginPath()
    ctx.arc(61.5, 61.5, 3.6, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = '#DF3E2D'
    ctx.beginPath()
    ctx.arc(119, 66, 4, 0, Math.PI * 2)
    ctx.fill()
  } else {
    // 默认 ink 墨滴
    const scale = (size * 0.62) / 124
    ctx.translate((size - 100 * scale) * 0.5, (size - 124 * scale) * 0.5)
    ctx.scale(scale, scale)
    const body = new Path2D('M50 14C56 23 69 40 78 55C86 69 89 79 88 88C87 104 71 114 50 114C29 114 13 104 12 88C11 79 14 69 22 55C31 40 44 23 50 14Z')
    ctx.fillStyle = '#181817'
    ctx.fill(body)
    ctx.strokeStyle = '#141414'
    ctx.lineWidth = 3.2
    ctx.stroke(body)
    ctx.strokeStyle = '#FAF8F0'
    ctx.lineWidth = 4.5
    ctx.lineCap = 'round'
    ctx.stroke(new Path2D('M29 85C29 74 34 63 41 55'))
    ctx.fillStyle = '#0085FC'
    ctx.beginPath()
    ctx.arc(63, 93, 6.2, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#FAF8F0'
    ctx.lineWidth = 2
    ctx.stroke()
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
  initialSticker = 'avatar',
  initialMode = 5,
  initialDark = false,
  reducedMotion = false,
  avatarImg = null,
  onPeelProgress = null,
  onPinnedChange = null,
} = {}) {
  const state = {
    sticker: initialSticker,
    mode: initialMode,
    isDark: initialDark,
    reducedMotion,
    avatarImg,
    visible: true,
    destroyed: false,

    width: 340,
    height: 320,
    dpr: Math.min(window.devicePixelRatio || 1, 2),
    stickerSize: 310,

    pointerX: 0.18,
    pointerY: -0.15,
    targetPointerX: 0.18,
    targetPointerY: -0.15,
    tiltX: 0,
    tiltY: 0,
    targetTiltX: 0,
    targetTiltY: 0,

    peelNormalX: 0.72,
    peelNormalY: -0.69,
    targetNormalX: 0.72,
    targetNormalY: -0.69,

    peelDepth: reducedMotion ? 0 : 0.056,
    peelVelocity: 0,
    targetPeelDepth: reducedMotion ? 0 : 0.056,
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

  const frontCanvas = document.createElement('canvas')
  frontCanvas.width = TEX_SIZE
  frontCanvas.height = TEX_SIZE
  const frontCtx = frontCanvas.getContext('2d')

  const metaCanvas = document.createElement('canvas')
  metaCanvas.width = EDT_SIZE
  metaCanvas.height = EDT_SIZE
  const metaCtx = metaCanvas.getContext('2d')

  const backCanvas = document.createElement('canvas')
  backCanvas.width = TEX_SIZE
  backCanvas.height = TEX_SIZE
  const backCtx = backCanvas.getContext('2d')

  function buildBackWatermark() {
    backCtx.clearRect(0, 0, TEX_SIZE, TEX_SIZE)
    backCtx.save()
    backCtx.translate(TEX_SIZE * 0.5, TEX_SIZE * 0.5)
    backCtx.rotate(-26 * Math.PI / 180)
    backCtx.textAlign = 'center'
    backCtx.textBaseline = 'middle'
    backCtx.fillStyle = '#ffffff'
    backCtx.font = '600 26px "Songti SC", "Noto Serif SC", Georgia, serif'
    const stepX = 216
    const stepY = 74
    for (let row = -12; row <= 12; row++) {
      const ox = (row % 2 !== 0) ? stepX * 0.5 : 0
      for (let col = -6; col <= 6; col++) {
        backCtx.fillText('映墨 · yingmo', col * stepX + ox, row * stepY)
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
      'uFoldPos', 'uCurlRadius', 'uPeelActive', 'uMode', 'uTime', 'uDark',
      'uIsPhoto', 'uFrontTex', 'uMetaTex', 'uBackTex',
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

  function buildStickerAssets() {
    const kind = state.sticker === 'avatar' && !state.avatarImg ? 'ink' : state.sticker
    const artSmall = document.createElement('canvas')
    artSmall.width = EDT_SIZE
    artSmall.height = EDT_SIZE
    const sCtx = artSmall.getContext('2d')
    drawArtwork(sCtx, EDT_SIZE, kind, state.avatarImg)

    const smallData = sCtx.getImageData(0, 0, EDT_SIZE, EDT_SIZE).data
    const inkMask = new Uint8Array(EDT_SIZE * EDT_SIZE)
    for (let i = 0; i < EDT_SIZE * EDT_SIZE; i++) {
      inkMask[i] = smallData[i * 4 + 3] > 32 ? 1 : 0
    }

    const distFromInk = computeEDT(inkMask, EDT_SIZE, EDT_SIZE)
    const borderRadius = kind === 'avatar' ? 22 : 26
    const rawCut = new Uint8Array(EDT_SIZE * EDT_SIZE)
    for (let i = 0; i < EDT_SIZE * EDT_SIZE; i++) {
      rawCut[i] = distFromInk[i] <= borderRadius ? 1 : 0
    }
    const solidMask = fillInteriorHoles(rawCut, EDT_SIZE, EDT_SIZE)
    const invMask = new Uint8Array(EDT_SIZE * EDT_SIZE)
    for (let i = 0; i < EDT_SIZE * EDT_SIZE; i++) invMask[i] = solidMask[i] ? 0 : 1

    const distOut = computeEDT(solidMask, EDT_SIZE, EDT_SIZE)
    const distIn = computeEDT(invMask, EDT_SIZE, EDT_SIZE)
    const sdf = new Float32Array(EDT_SIZE * EDT_SIZE)
    for (let i = 0; i < EDT_SIZE * EDT_SIZE; i++) {
      sdf[i] = solidMask[i] ? -(distIn[i] - 0.5) : (distOut[i] - 0.5)
    }

    const half = EDT_SIZE * 0.5
    state.perimeterLut.fill(0.32)
    for (let deg = 0; deg < 360; deg++) {
      const rad = deg * Math.PI / 180
      const cx = Math.cos(rad)
      const cy = Math.sin(rad)
      let maxR = 0.14
      for (let rPx = EDT_SIZE * 0.48; rPx >= 10; rPx -= 1) {
        const sx = Math.round(half + cx * rPx)
        const sy = Math.round(half + cy * rPx)
        if (sx >= 0 && sx < EDT_SIZE && sy >= 0 && sy < EDT_SIZE && sdf[sy * EDT_SIZE + sx] <= 0) {
          maxR = rPx / EDT_SIZE
          break
        }
      }
      state.perimeterLut[deg] = maxR
    }

    const metaImg = metaCtx.createImageData(EDT_SIZE, EDT_SIZE)
    const md = metaImg.data
    for (let y = 0; y < EDT_SIZE; y++) {
      for (let x = 0; x < EDT_SIZE; x++) {
        const idx = y * EDT_SIZE + x
        const d = sdf[idx]
        const alpha = Math.max(0, Math.min(1, 0.5 - d * 0.75))
        const inkAlpha = smallData[idx * 4 + 3] / 255
        const xm = Math.max(0, x - 1)
        const xp = Math.min(EDT_SIZE - 1, x + 1)
        const ym = Math.max(0, y - 1)
        const yp = Math.min(EDT_SIZE - 1, y + 1)
        const gx = (sdf[y * EDT_SIZE + xp] - sdf[y * EDT_SIZE + xm]) * 0.5
        const gy = (sdf[yp * EDT_SIZE + x] - sdf[ym * EDT_SIZE + x]) * 0.5
        const edgeWeight = Math.exp(-Math.pow((d + 1.4) / 2.2, 2))
        md[idx * 4 + 0] = Math.round(alpha * 255)
        md[idx * 4 + 1] = Math.round(inkAlpha * 255)
        md[idx * 4 + 2] = Math.round((0.5 + 0.5 * gx * edgeWeight) * 255)
        md[idx * 4 + 3] = Math.round((0.5 + 0.5 * gy * edgeWeight) * 255)
      }
    }
    metaCtx.putImageData(metaImg, 0, 0)

    frontCtx.clearRect(0, 0, TEX_SIZE, TEX_SIZE)
    const vinylTemp = document.createElement('canvas')
    vinylTemp.width = EDT_SIZE
    vinylTemp.height = EDT_SIZE
    const vCtx = vinylTemp.getContext('2d')
    const vImg = vCtx.createImageData(EDT_SIZE, EDT_SIZE)
    for (let i = 0; i < EDT_SIZE * EDT_SIZE; i++) {
      const d = sdf[i]
      const rim = Math.exp(-Math.pow((d + 1.1) / 1.15, 2))
      vImg.data[i * 4 + 0] = Math.round(250 - rim * 68)
      vImg.data[i * 4 + 1] = Math.round(248 - rim * 68)
      vImg.data[i * 4 + 2] = Math.round(240 - rim * 66)
      vImg.data[i * 4 + 3] = md[i * 4 + 0]
    }
    vCtx.putImageData(vImg, 0, 0)
    frontCtx.imageSmoothingEnabled = true
    frontCtx.imageSmoothingQuality = 'high'
    frontCtx.drawImage(vinylTemp, 0, 0, TEX_SIZE, TEX_SIZE)

    const artFull = document.createElement('canvas')
    artFull.width = TEX_SIZE
    artFull.height = TEX_SIZE
    drawArtwork(artFull.getContext('2d'), TEX_SIZE, kind, state.avatarImg)
    frontCtx.drawImage(artFull, 0, 0)

    uploadTextures()
    wake()
  }

  function getPerimeterRadius(nx, ny) {
    let deg = Math.round(Math.atan2(ny, nx) * 180 / Math.PI)
    deg = ((deg % 360) + 360) % 360
    return state.perimeterLut[deg] || 0.32
  }

  function toLocal(clientX, clientY) {
    const rect = canvas.getBoundingClientRect()
    return {
      x: (clientX - (rect.left + rect.width * 0.5)) / state.stickerSize,
      y: (clientY - (rect.top + rect.height * 0.5)) / state.stickerSize,
    }
  }

  function render2dFallback() {
    if (!ctx2d) return
    ctx2d.save()
    ctx2d.clearRect(0, 0, canvas.width, canvas.height)
    ctx2d.scale(state.dpr, state.dpr)
    const sz = state.stickerSize
    const ox = (state.width - sz) * 0.5
    const oy = (state.height - sz) * 0.5
    ctx2d.shadowColor = state.isDark ? 'rgba(0,0,0,0.45)' : 'rgba(20,20,20,0.16)'
    ctx2d.shadowBlur = 16
    ctx2d.shadowOffsetY = 6
    ctx2d.drawImage(frontCanvas, ox, oy, sz, sz)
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
      desired = 0.056 + 0.008 * Math.sin(elapsed * 2.0)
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
      const reveal = Math.max(0, Math.min(1, (depth - 0.10) / 0.22))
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
      gl.uniform1f(uniforms.uTime, elapsed)
      gl.uniform1f(uniforms.uDark, state.isDark ? 1.0 : 0.0)
      gl.uniform1f(uniforms.uIsPhoto, state.sticker === 'avatar' && state.avatarImg ? 1.0 : 0.0)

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
      render2dFallback()
    }

    if (!state.visible) {
      state.rafId = 0
      return
    }

    const settled = state.reducedMotion || (
      !state.isDragging
      && !state.initialTease
      && state.mode !== 4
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

  function handlePointerMove(e) {
    const p = toLocal(e.clientX, e.clientY)
    state.targetPointerX = Math.max(-0.85, Math.min(0.85, p.x))
    state.targetPointerY = Math.max(-0.85, Math.min(0.85, p.y))
    state.targetTiltX = Math.max(-0.45, Math.min(0.45, p.x)) * 0.14
    state.targetTiltY = Math.max(-0.45, Math.min(0.45, p.y)) * 0.14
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
        const maxPeel = Math.max(0.22, 2.0 * (perim + perimOpp - 0.052 - 0.5 * Math.PI * 0.056))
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
        if (distToEdge < 0.09 && r >= perim - 0.10) {
          state.targetNormalX = nx
          state.targetNormalY = ny
          const t = 1 - distToEdge / 0.09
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
    if (r <= perim + 0.16) {
      state.isDragging = true
      if (state.isPinned) {
        state.isPinned = false
        onPinnedChange?.(false)
      }
      state.initialTease = false
      state.dragPointerId = e.pointerId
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
      try { canvas.setPointerCapture(e.pointerId) } catch { /* ignore */ }
      wake()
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
      const maxPeel = Math.max(0.26, 2.0 * (perim + perimOpp - 0.052 - 0.5 * Math.PI * 0.056))
      state.pinnedDepth = Math.min(maxPeel * 0.92, Math.max(perim * 2.15, maxPeel * 0.86))
      state.targetPeelDepth = state.pinnedDepth
    } else {
      state.targetPeelDepth = 0
    }
    onPinnedChange?.(state.isPinned)
    wake()
    return state.isPinned
  }

  function endDrag(e) {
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
  buildStickerAssets()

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
    setSticker(next) {
      state.sticker = next
      state.isPinned = false
      state.initialTease = !state.reducedMotion
      state.targetPeelDepth = state.reducedMotion ? 0 : 0.058
      buildStickerAssets()
    },
    setMode(next) {
      state.mode = next
      wake()
    },
    setDark(next) {
      state.isDark = Boolean(next)
      wake()
    },
    setAvatarImage(img) {
      state.avatarImg = img
      if (state.sticker === 'avatar') buildStickerAssets()
    },
    setVisible(vis) {
      state.visible = Boolean(vis)
      if (state.visible) wake()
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
