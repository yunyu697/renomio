/* 动效守卫（第 12 项静态检查）：界面里每一段过渡/动画都必须可追溯到令牌，且不许动布局。
 *
 * 判据（docs/PLAN-MOTION.md 门禁层一）：
 *   ① 时长令牌化：transition / animation 里的时长只能是 var(--ds-dur-0..6)，或 0s/0ms，
 *      或已登记的项目动效变量 var(--peek-*ms, …)。唯一豁免：一次性强调动画 rule-flash 的 1.4s。
 *   ② 禁止布局动画：过渡属性与 @keyframes 里不许出现 width/height/left/right/top/bottom、
 *      各方向 margin 与 padding、flex-basis、grid-template、max-height/min-height/inset，
 *      也不许 transition-property: all（动布局必然每帧重排，reduced 档也就谈不上瞬时）。
 *   ③ 曲线白名单：缓动只能是 var(--ds-ease-standard|enter|exit) 或已登记的 var(--peek-*ease, …)；
 *      linear 只允许落在进度类选择器上（进度是线性读数，不是过渡）。
 *   ④ reduced 兜底：整个项目必须有一处全局 @media (prefers-reduced-motion: reduce) 块，
 *      选择器为 *, *::before, *::after，同时把 animation-duration 与 transition-duration 归零。
 *   ⑤ @keyframes 存在性：animation 引用到的名字必须在某个样式文件里有定义（跨文件算数）。
 *
 * 反向自证：`node scripts/test-motion.mjs --self-test` 用 10 组夹具验证规则本身会红会绿，
 * 避免「老是绿的门禁等于没有门禁」。默认扫描 src/styles 下全部 CSS。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, '..');
const CSS_DIR = path.join(APP, 'src', 'styles');

/** 纯令牌定义文件：只有自定义属性声明，没有过渡/动画 */
const SKIP_FILES = new Set(['design-system-tokens.css']);

const LAYOUT_PROPS = new Set([
  'width', 'height', 'left', 'right', 'top', 'bottom', 'inset',
  'inset-inline-start', 'inset-inline-end', 'inline-size', 'block-size',
  'margin', 'margin-left', 'margin-right', 'margin-top', 'margin-bottom',
  'padding', 'padding-left', 'padding-right', 'padding-top', 'padding-bottom',
  'flex-basis', 'flex-grow', 'grid-template-columns', 'grid-template-rows',
  'max-height', 'min-height', 'max-width', 'min-width', 'font-size', 'line-height',
]);

const EASE_KEYWORDS = new Set([
  'linear', 'ease', 'ease-in', 'ease-out', 'ease-in-out', 'step-start', 'step-end',
]);

// 强制色档覆盖层里不许出现的声明：几何与动效一律与常规档同源，这里只许换系统色关键字。
const BANNED_IN_FORCED = new Set([
  'width', 'height', 'left', 'right', 'top', 'bottom', 'inset',
  'margin', 'margin-left', 'margin-right', 'margin-top', 'margin-bottom',
  'padding', 'padding-left', 'padding-right', 'padding-top', 'padding-bottom',
  'transform', 'transition', 'transition-property', 'transition-duration',
  'transition-timing-function', 'animation', 'animation-name', 'animation-duration',
  'opacity', 'border-radius',
]);

/** animation 简写里允许出现的非名字词 */
const ANIM_WORDS = new Set([
  'none', 'both', 'forwards', 'backwards', 'infinite', 'normal', 'alternate',
  'alternate-reverse', 'reverse', 'paused', 'running', 'initial', 'inherit',
]);

const ALLOWED_EASE_VAR = /^var\(--ds-ease-(standard|enter|exit)\)$/;
const PROJ_EASE_VAR = /^var\(--peek-[a-z-]*-ease,\s*[^)]*\)$/;
const PROJ_DUR_VAR = /^var\(--peek-[a-z-]*-ms,\s*\d+ms\)$/;

/** linear 只在这些进度/读数类选择器上合法。白名单必须只列「产品里真的存在」的读数条：
 *  count-bar / meter-bar / undo-timer 从来没被任何组件用过（撤销是命令，没有时间窗也没有倒计时），
 *  留在白名单里等于给死对象开后门，判据 ⑦ 会拦。 */
const LINEAR_SELECTORS = ['hash-bar', 'progress-bar', 'update-bar'];
const LINEAR_SELECTOR = new RegExp(`(${LINEAR_SELECTORS.join('|')})`);

/** 进度填充的统一契约（判据 ⑥）：三处读数条同一套——宽度 100% + scaleX(var(--bar))、
 *  只过渡 transform、linear、时长 dur-2；--bar 的缺省值必须是 0（缺省值就是「没有数据」时的显示，
 *  写 .78 等于凭空画一条 78% 的假进度）。 */
const PROGRESS_FILL_SEL = /(?:^|[,>~ ])\.(hash-bar|progress-bar|update-bar)\s+span\s*$/;
const PROGRESS_FILL_DUR = 'var(--ds-dur-2)';

/** 进行态（进度/读数条）选择器：位移必须由数值派生，不许挂关键帧。
 *  带 bar 边界判断，`.toolbar` 这类包含 bar 三个字母的类名不算。 */
const RUNNING_SEL = /progress|indeterminate|(?:^|[^a-z])bar(?![a-z])/i;

/** 一次性强调动画豁免：rule-flash 1.4s（规则命中闪光，播完即静止） */
const FLASH_EXEMPT = /rule-flash\s+1\.4s/;

const stripComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));

/** 把 var(...) 整体抹成空格：里面的 180ms 之类兜底值由项目令牌文件登记，不参与字面量判据 */
function stripVarCalls(value) {
  let out = '';
  let depth = 0;
  for (let i = 0; i < value.length; i += 1) {
    const ch = value[i];
    if (value.startsWith('var(', i)) { depth = 1; i += 3; out += ' '; continue; }
    if (depth > 0) {
      if (ch === '(') depth += 1;
      else if (ch === ')') depth -= 1;
      continue;
    }
    out += ch;
  }
  return out;
}

/** 把函数调用的括号内容抹掉（cubic-bezier/steps 里的逗号不该被当分隔符） */
function stripFnBodies(value, fnNames) {
  let out = '';
  for (let i = 0; i < value.length; i += 1) {
    const hit = fnNames.find((n) => value.startsWith(`${n}(`, i));
    if (!hit) { out += value[i]; continue; }
    let depth = 1;
    let j = i + hit.length + 1;
    while (j < value.length && depth > 0) {
      if (value[j] === '(') depth += 1;
      else if (value[j] === ')') depth -= 1;
      j += 1;
    }
    out += `${hit}()`;
    i = j - 1;
  }
  return out;
}

/** 顶层按分隔符切（不切进括号里） */
function splitTop(value, sep) {
  const parts = [];
  let depth = 0;
  let cur = '';
  for (const ch of value) {
    if (ch === '(') depth += 1;
    else if (ch === ')') depth -= 1;
    if (ch === sep && depth === 0) { parts.push(cur); cur = ''; continue; }
    cur += ch;
  }
  parts.push(cur);
  return parts;
}

function lineIndex(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i += 1) if (text[i] === '\n') starts.push(i + 1);
  return (pos) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= pos) lo = mid; else hi = mid - 1;
    }
    return lo + 1;
  };
}

/** 括号扫描：返回叶子块（body 里不再含 {）+ @keyframes 定义 */
function parseCss(raw) {
  const text = stripComments(raw);
  const lineOf = lineIndex(text);
  const leaves = [];
  const keyframes = [];
  const stack = [];
  let buf = '';
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '{') {
      const sel = buf.trim().replace(/\s+/g, ' ');
      buf = '';
      const parents = stack.map((s) => s.sel);
      const kf = sel.match(/^@keyframes\s+([\w-]+)$/);
      if (kf) {
        let depth = 1;
        let j = i + 1;
        while (j < text.length && depth > 0) {
          if (text[j] === '{') depth += 1;
          else if (text[j] === '}') depth -= 1;
          j += 1;
        }
        const body = text.slice(i + 1, j - 1);
        const frames = [];
        const fre = /([^{}]+)\{([^{}]*)\}/g;
        let fm;
        while ((fm = fre.exec(body))) frames.push({ sel: fm[1].trim().replace(/\s+/g, ' '), body: fm[2] });
        keyframes.push({ name: kf[1], frames, line: lineOf(i) });
        i = j;
        continue;
      }
      stack.push({ sel, bodyStart: i + 1, parents });
      i += 1;
      continue;
    }
    if (ch === '}') {
      const top = stack.pop();
      if (top) leaves.push({ sel: top.sel, body: text.slice(top.bodyStart, i), line: lineOf(top.bodyStart), parents: top.parents });
      buf = '';
      i += 1;
      continue;
    }
    buf += ch;
    i += 1;
  }
  return { leaves, keyframes };
}

function declarations(body) {
  const out = [];
  for (const part of splitTop(body, ';')) {
    const idx = part.indexOf(':');
    if (idx < 0) continue;
    const name = part.slice(0, idx).trim().toLowerCase();
    const value = part.slice(idx + 1).trim();
    if (!name || !value || value.includes('{')) continue;
    out.push({ name, value });
  }
  return out;
}

const isReducedMedia = (parents) => parents.some((p) => /prefers-reduced-motion\s*:\s*reduce/i.test(p));
const normSel = (sel) => sel.replace(/\s+/g, '');

/** 单文件审计：返回违规 + 该文件定义的 keyframes + 该文件引用的动画名 + 是否含全局兜底 */
function auditCss(raw, file) {
  const { leaves, keyframes } = parseCss(raw);
  const violations = [];
  const seen = new Set();
  const push = (line, rule, msg) => {
    const key = `${rule}|${line}|${msg}`;
    if (seen.has(key)) return;
    seen.add(key);
    violations.push({ file, line, rule, msg });
  };

  const referenced = new Set();
  let globalFallback = false;

  for (const rule of leaves) {
    const sel = rule.sel;
    if (isReducedMedia(rule.parents) && normSel(sel) === '*,*::before,*::after') {
      const decls = declarations(rule.body);
      const zeroImportant = (prop) => decls.some((d) => d.name === prop
        && /^\s*0(s|ms)\s*!important\s*$/.test(d.value));
      if (zeroImportant('transition-duration') && zeroImportant('animation-duration')) globalFallback = true;
    }

    for (const { name, value } of declarations(rule.body)) {
      const isTransition = name === 'transition' || name === 'transition-property' || name === 'transition-duration';
      const isAnimation = name === 'animation' || name === 'animation-name' || name === 'animation-duration';
      if (!isTransition && !isAnimation) continue;

      const bare = stripFnBodies(stripVarCalls(value), ['cubic-bezier', 'steps']);

      // ① 时长令牌化
      if (name !== 'transition-property' && name !== 'animation-name') {
        for (const m of bare.matchAll(/-?\d*\.?\d+(ms|s)\b/g)) {
          const lit = m[0];
          if (lit === '0s' || lit === '0ms') continue;
          if (isAnimation && FLASH_EXEMPT.test(value)) continue;
          push(rule.line, 'duration-token', `${sel} 的 ${name} 用了字面量时长 ${lit}，必须换成 var(--ds-dur-N)`);
        }
        for (const m of value.matchAll(/var\((--[\w-]+)([^)]*)\)/g)) {
          const varName = m[1];
          const whole = m[0];
          if (/^--ds-dur-[0-6]$/.test(varName)) continue;
          if (PROJ_DUR_VAR.test(whole)) continue;
          if (/ease/.test(varName)) continue; // 曲线变量交给 ③
          if (/^--ds-(color|space|radius|font|shadow|border|size)/.test(varName)) continue; // 非时长变量
          if (/^--(sw|peek|cue|edge)-/.test(varName)) continue; // 组件几何/动效变量，另由组件令牌文件登记
          push(rule.line, 'duration-token', `${sel} 的 ${name} 用了未登记的时长变量 ${whole}`);
        }
      }

      // ② 禁止布局动画
      if (isTransition) {
        for (const part of splitTop(bare, ',')) {
          for (const tok of part.trim().split(/\s+/)) {
            const t = tok.toLowerCase();
            if (LAYOUT_PROPS.has(t)) push(rule.line, 'layout-prop', `${sel} 用过渡动了布局属性 ${t}（位置/尺寸只能走 transform）`);
            if (name === 'transition-property' && t === 'all') push(rule.line, 'layout-prop', `${sel} 的 transition-property: all 会把布局属性一起过渡掉`);
          }
        }
      }

      // ③ 曲线白名单
      if (isTransition || isAnimation) {
        for (const part of splitTop(bare, ',')) {
          for (const tok of part.trim().split(/\s+/)) {
            const t = tok.toLowerCase();
            if (!EASE_KEYWORDS.has(t)) continue;
            if (t === 'linear' && LINEAR_SELECTOR.test(sel)) continue;
            push(rule.line, 'ease-token', `${sel} 的 ${name} 用了关键字曲线 ${tok}，必须换成 var(--ds-ease-*)`);
          }
        }
        if (/cubic-bezier\(|steps\(/.test(bare)) {
          push(rule.line, 'ease-token', `${sel} 的 ${name} 直接写了贝塞尔/阶梯字面量，必须换成 var(--ds-ease-*)`);
        }
        for (const m of value.matchAll(/var\((--[\w-]+[^)]*)\)/g)) {
          if (/-ease$/.test(m[1].split(',')[0]) && !ALLOWED_EASE_VAR.test(m[0]) && !PROJ_EASE_VAR.test(m[0])) {
            push(rule.line, 'ease-token', `${sel} 的 ${name} 用了未登记的曲线变量 ${m[0]}`);
          }
        }
      }

      // ⑤ 动画名存在性（跨文件汇总后判定）
      if ((name === 'animation' || name === 'animation-name') && !/^\s*none\b/.test(bare)) {
        for (const tok of bare.trim().split(/[\s,]+/)) {
          const t = tok.trim();
          if (!t || /^-?\d/.test(t)) continue;
          if (EASE_KEYWORDS.has(t) || ANIM_WORDS.has(t)) continue;
          if (/^[a-z][\w-]*$/i.test(t)) referenced.add(t);
        }
      }
    }
  }

  for (const kf of keyframes) {
    for (const frame of kf.frames) {
      for (const { name } of declarations(frame.body)) {
        if (LAYOUT_PROPS.has(name)) push(kf.line, 'layout-prop', `@keyframes ${kf.name} 在 ${frame.sel} 动了布局属性 ${name}`);
      }
    }
  }

  // ⑥ 进度填充契约：进度条是读数，不是过渡——必须只动 transform、线性、时长 dur-2，
  //    且 --bar 缺省值只能是 0。三处（哈希 / 批量执行 / 更新下载）不许各写一套。
  //    作用面就是 ③ 的 linear 白名单：想新开一套进度条，必须先进白名单（那里拒绝死对象），
  //    进来就自动受本条约束——不给新类名留「自己写一套」的口子。
  for (const rule of leaves) {
    const sel = rule.sel.replace(/\s+/g, ' ').trim();
    if (!PROGRESS_FILL_SEL.test(sel)) continue;
    // 强制色档覆盖层只许换系统色，不许重写几何：那条 `html[data-ui] .progress-bar span { background: CanvasText }`
    // 是 1.9.8 给高对比度补的「非底色通道」，它不该带 transform/过渡（带了就等于在 UA 覆盖层里
    // 动进度几何），所以豁免本条契约，反过来禁止它声明几何与动效。
    if (rule.parents.some((p) => /forced-colors/.test(p))) {
      const banned = declarations(rule.body).filter((d) => BANNED_IN_FORCED.has(d.name));
      if (banned.length) {
        push(rule.line, 'progress-contract',
          `${sel} 在 @media (forced-colors) 里只许改系统色，不许声明 ${banned.map((d) => d.name).join('/')}——强制色档下的几何与动效必须与常规档同源`);
      }
      continue;
    }
    const decls = declarations(rule.body);
    const pick = (n) => decls.filter((d) => d.name === n).map((d) => d.value);
    const shorthand = pick('transition');
    const propVals = pick('transition-property');
    const durVals = pick('transition-duration');
    const easeVals = pick('transition-timing-function');
    const parts = shorthand.length ? shorthand : [propVals[0] ?? '', durVals[0] ?? '', easeVals[0] ?? ''];
    const joined = parts.join(' ');
    const hasTransform = /\btransform\b/.test(joined);
    const isLinear = /\blinear\b/.test(joined);
    const durOk = joined.includes(PROGRESS_FILL_DUR);
    if (!hasTransform || !isLinear || !durOk) {
      push(rule.line, 'progress-contract',
        `${sel} 的过渡必须是「transform … linear … ${PROGRESS_FILL_DUR}」，现在是「${joined.trim() || '没有过渡'}」`);
    }
    const tf = pick('transform');
    const m = tf.length ? tf.join(' ').match(/scaleX\(\s*var\(\s*--bar\s*,\s*([^)]*)\)\s*\)/) : null;
    if (!m) {
      push(rule.line, 'progress-contract',
        `${sel} 的宽度必须走 transform: scaleX(var(--bar, 0))（现在 ${tf.length ? `是 ${tf.join(' ')}` : '没有 transform'}）——进度只能来自真实数据`);
    } else if (!/^0(?:\.0+)?$/.test(m[1].trim())) {
      push(rule.line, 'progress-contract',
        `${sel} 的 --bar 缺省值是 ${m[1].trim()}：没有数据时就会画出一条 ${m[1].trim()} 宽的假进度，缺省只能是 0`);
    }
  }

  // ⑧ 位移双写：同一条规则里既有 left/top 的实值定位，又用 transform 平移同一根轴，
  //    两个位移会叠加。1.9.0 把开关旋钮从「过渡 left」换成「过渡 transform」时漏删 left，
  //    结果旋钮被顶到凹槽外，而当时的门禁只核对时长与曲线，四条版本一路带病（1.9.0–1.9.3）。
  //    只判同轴：left↔translateX、top↔translateY；百分比平移（居中 -50%）与撑满盒子用的
  //    0/auto 不算定位偏移，`left: 50%` 也不算。
  const isOffsetValue = (v) => {
    const s = String(v || '').trim().toLowerCase();
    if (!s || /^(auto|0|0px|0%)$/.test(s)) return false;
    return !/%$/.test(s);
  };
  const translateOn = (tf, axis) => {
    const m = new RegExp(`translate${axis}\\(\\s*([^)]*)\\)`, 'i').exec(String(tf || ''));
    if (!m) return null;
    const val = m[1].trim().toLowerCase();
    return /%$/.test(val) ? null : val;
  };
  for (const rule of leaves) {
    const decls = declarations(rule.body);
    const valueOf = (n) => (decls.find((d) => d.name === n) || {}).value;
    const tf = valueOf('transform');
    if (!tf || !/translate/i.test(tf)) continue;
    for (const [side, axis] of [['left', 'x'], ['top', 'y']]) {
      if (!isOffsetValue(valueOf(side))) continue;
      const t = translateOn(tf, axis);
      if (t === null) continue;
      push(rule.line, 'double-offset',
        `${rule.sel.replace(/\s+/g, ' ').trim()} 里 ${side}: ${String(valueOf(side)).trim()} 与 transform: translate${axis.toUpperCase()}(${t}) 同轴叠加：位置会被位移两次，位移只能留一种（一律走 transform）`);
    }
  }

  // ⑩ 进行态不重播：进行态（进度条/读数条）上的位移只能由数值派生（--bar → scaleX）。
  //    给它挂 @keyframes 等于「每次节点重挂、每次切换状态都从头播一遍」——串行批处理里
  //    「同一个进行态反复进入」恰恰是最常见路径（多目录、多批次），播一遍的位移不是读数。
  for (const rule of leaves) {
    const sel = rule.sel.replace(/\s+/g, ' ').trim();
    if (!RUNNING_SEL.test(sel)) continue;
    for (const { name, value } of declarations(rule.body)) {
      if (name !== 'animation' && name !== 'animation-name' && name !== 'animation-duration') continue;
      if (/^\s*none\b/.test(value)) continue;
      push(rule.line, 'running-replay',
        `${sel} 给进行态挂了 ${name}: ${value.trim()}：进行态每次重挂都会从头播，位移只能由 --bar 这类真实数值派生`);
    }
  }

  return { violations, keyframes, referenced, globalFallback };
}

/** 白名单里「样式里根本没出现」的选择器词（判据 ⑦ 的实现，单独抽出来好做反向自证） */
const deadLinearWords = (cssText) => LINEAR_SELECTORS.filter((w) => !new RegExp(`\\.${w}\\b`).test(cssText));

/**
 * ⑨ 伪元素几何单源（判据 ⑨ 的实现）：探针/断言里读 `::before` / `::after` 的位置时，
 * 必须把 transform 矩阵算进去。只读 left/top 会在两种情形下同时骗人——
 * 元素靠 transform 位移时读到的是「没挪过的位置」（假绿），位移挪正后又会把对的判成错（假红）。
 * 1.9.0–1.9.3 的开关滑块就是这么带病四版全绿（见 DT-2119）。
 * 判定：同一段代码里 `getComputedStyle(x, '::after')` 的结果被读 `.left/.top/.right/.bottom`，
 * 却既没有 `matrix` 也没有 `pseudoBox`（统一读取器）→ 违规。
 */
const PSEUDO_STYLE_RE = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)[^;]*?getComputedStyle\([^;]*?'::(?:before|after)'\)/;
const WINDOW = 14;
function pseudoGeomIssues(sources) {
  const out = [];
  for (const [file, text] of Object.entries(sources)) {
    const lines = text.split('\n');
    for (let i = 0; i < lines.length; i += 1) {
      const m = PSEUDO_STYLE_RE.exec(lines[i]);
      if (!m) continue;
      const name = m[1];
      const win = lines.slice(i, i + WINDOW).join('\n');
      const reads = new RegExp(`\\b${name}\\s*\\.\\s*(left|top|right|bottom)\\b`).test(win)
        || new RegExp(`parseFloat\\(\\s*${name}\\.(left|top)`).test(win);
      if (!reads) continue;
      const composed = /\bmatrix\b/.test(win) || /\bpseudoBox\b/.test(win);
      if (!composed) {
        out.push({
          file,
          line: i + 1,
          rule: 'pseudo-geom',
          msg: `读 ${name}.left/top 当绝对位置，但既没算 transform 矩阵也没走 pseudoBox()：位移一旦改由 transform 表达，这里读到的就是没挪过的位置`,
        });
      }
    }
  }
  return out;
}

/**
 * ⑬ 状态通道含金量（判据 ⑬ 的实现）：1.6.6 起的高对比度专项一直是「按已存在元素逐个补」，
 * 1.9.7 新加的进行态元素就不在清单里，于是强制色档整段自失明（1.9.8 才补上）。同一类漏法
 * 在选中/开启这一大片状态面上仍然开着口子：任何一条只靠 background / box-shadow / color 表达的
 * on / selected / active / current / armed 规则，都必须先在 app/design/forced-states.json 归属到一个面，
 * 这个面必须在 forced-colors.css 里有一条通道规则；面还要么有探针读数、要么写明只能静态约束的理由。
 * 判据只认「有没有第二条通道」和「清点表与样式是否同步」，通道好不好看交给 probe ⑪。
 */
const STATE_SEL_RE = /\.(on|selected|active|current|armed|is-error|is-warn|is-ok|invalid|disabled|tone-err|tone-warn|tone-ok)(?![a-z-])/;
const STATE_COLOR_PROPS = new Set(['background', 'background-color', 'background-image', 'box-shadow', 'color']);
/** 强制色档只许换系统色通道：这一档里出现动效声明就等于「高对比度下另一套动态」，一律红。
 *  几何不在这条里禁——伪元素画点/画圈的 inset、border-radius 是常规档同源的画法，不在此列。 */
const FORCED_MOTION_BANNED = new Set([
  'transform', 'transition', 'transition-property', 'transition-duration', 'transition-timing-function',
  'animation', 'animation-name', 'animation-duration', 'animation-timing-function',
]);
const stripUiPrefix = (sel) => sel.replace(/html\[data-ui(?:="[a-z]+")?\]\s*/g, '').replace(/\s+/g, ' ').trim();
/** 清点表里的来源写成类名即可（`switch.on`），样式里的选择器带前导点（`.switch.on`），这里补齐后再比 */
const asClassSel = (src) => {
  const s = stripUiPrefix(String(src));
  return /^[.[]/.test(s) ? s : `.${s}`;
};

/** 选择器比较前统一空白与引号：样式里惯用单引号（[data-active='1']），清点表用双引号，两者是同一个选择器 */
const normQuotes = (s) => String(s || '').replace(/\s+/g, ' ').replace(/'/g, '"').trim();

function forcedStateIssues(cssMap, registry, forcedCss) {
  const out = [];
  const surfaces = (registry && registry.surfaces) || [];
  const ignored = ((registry && registry.ignored) || []).map((i) => asClassSel(i.source || ''));
  const index = [];
  for (const s of surfaces) for (const src of s.sources || []) index.push({ id: s.id, src: asClassSel(src) });
  index.sort((a, b) => b.src.length - a.src.length);
  const match = (sel) => index.find((e) => sel === e.src || sel.startsWith(`${e.src} `)
    || sel.startsWith(`${e.src}[`) || sel.startsWith(`${e.src}.`));
  const seen = new Map();
  for (const [file, text] of Object.entries(cssMap)) {
    if (file === 'forced-colors.css') continue;
    for (const rule of parseCss(text).leaves) {
      const decls = declarations(rule.body);
      if (!decls.some((d) => STATE_COLOR_PROPS.has(d.name))) continue;
      for (const part of splitTop(rule.sel, ',')) {
        const sel = part.replace(/\s+/g, ' ').trim();
        if (!sel || !STATE_SEL_RE.test(sel)) continue;
        if (/:hover|:focus|::/.test(sel)) continue;
        const norm = stripUiPrefix(sel);
        if (ignored.some((i) => norm === i || norm.startsWith(`${i} `))) continue;
        const hit = match(norm);
        if (!hit) {
          out.push({
            file,
            line: rule.line,
            rule: 'forced-state',
            msg: `${sel} 只靠颜色表达状态，却没在 app/design/forced-states.json 归属：新加的状态面必须同时定强制色档通道`,
          });
          continue;
        }
        seen.set(hit.id, (seen.get(hit.id) || 0) + 1);
      }
    }
  }
  const forcedNorm = normQuotes(String(forcedCss || ''));
  for (const s of surfaces) {
    const label = `${s.id}（${s.meaning || ''}）`;
    if (!Array.isArray(s.forced) || !s.forced.length) {
      out.push({ file: 'design/forced-states.json', line: 0, rule: 'forced-state', msg: `${label} 没有登记 forced 通道选择器` });
    } else {
      for (const f of s.forced) {
        const fn = normQuotes(f);
        if (!forcedNorm.includes(fn)) {
          out.push({ file: 'src/styles/forced-colors.css', line: 0, rule: 'forced-state', msg: `${label} 在 forced-colors.css 里找不到通道规则 ${fn}` });
        }
      }
    }
    if (!s.probe && !s.staticOnly) {
      out.push({ file: 'design/forced-states.json', line: 0, rule: 'forced-state', msg: `${label} 既没有探针读数，也没写 staticOnly 理由：没被任何一层验过的面不许留在清点表里` });
    }
    // 1.9.10 起 staticOnly 归零：写一段「为什么这一档验不到」不算验过，新面必须自带探针站
    if (s.staticOnly) {
      out.push({ file: 'design/forced-states.json', line: 0, rule: 'forced-state', msg: `${label} 还挂着 staticOnly（${String(s.staticOnly).slice(0, 40)}…）：清点表不再接受「只写理由」，这一面必须接进 probe 拿真渲染读数` });
    }
    if (!seen.has(s.id)) {
      out.push({ file: 'design/forced-states.json', line: 0, rule: 'forced-state', msg: `${label} 在样式里没有一条来源规则（清点表里有死条目）` });
    }
  }
  for (const rule of parseCss(String(forcedCss || '')).leaves) {
    if (!rule.parents.some((p) => /forced-colors/.test(p))) continue;
    const banned = declarations(rule.body).filter((d) => FORCED_MOTION_BANNED.has(d.name));
    if (banned.length) {
      out.push({
        file: 'src/styles/forced-colors.css',
        line: rule.line,
        rule: 'forced-state',
        msg: `${rule.sel} 在强制色档里声明了 ${banned.map((d) => d.name).join('/')}：这一档只许换系统色通道，几何与动效必须与常规档同源`,
      });
    }
  }
  return out;
}

/** 判据 ⑨ 的作用面：探针与断言脚本（e2e 目录，含 lib 子目录） */
function collectE2eSources(dir) {
  const sources = {};
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { walk(p); continue; }
      if (!e.name.endsWith('.mjs')) continue;
      sources[path.relative(APP, p).split(path.sep).join('/')] = fs.readFileSync(p, 'utf8');
    }
  };
  if (fs.existsSync(dir)) walk(dir);
  return sources;
}

function scanAll(dir) {
  const files = fs.readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && e.name.endsWith('.css') && !SKIP_FILES.has(e.name))
    .map((e) => path.join(dir, e.name))
    .sort();
  const violations = [];
  const definedKf = new Set();
  const referenced = new Map(); // name -> file
  let globalFallback = false;
  const allText = [];
  const cssMap = {};
  for (const f of files) {
    const base = path.basename(f);
    const text = fs.readFileSync(f, 'utf8');
    allText.push(text);
    cssMap[base] = text;
    const r = auditCss(text, base);
    violations.push(...r.violations);
    for (const k of r.keyframes) definedKf.add(k.name);
    for (const n of r.referenced) if (!referenced.has(n)) referenced.set(n, base);
    globalFallback = globalFallback || r.globalFallback;
  }
  // ⑦ 白名单活性：给 linear 开口子的选择器必须真的存在于样式里。
  //    留着一个没人用的名字，等于给未来的假进度/假倒计时预留后门（撤销倒计时就没有对象）。
  const joined = allText.join('\n');
  const dead = deadLinearWords(joined);
  if (dead.length) {
    violations.push({
      file: 'src/styles',
      line: 0,
      rule: 'linear-whitelist',
      msg: `linear 白名单里有 ${dead.join(' / ')} 在样式里根本不存在：没有对象的读数条不许留在白名单里`,
    });
  }
  for (const [name, file] of referenced) {
    if (!definedKf.has(name)) violations.push({ file, line: 0, rule: 'keyframes', msg: `animation 引用了不存在的 @keyframes ${name}` });
  }
  if (!globalFallback) {
    violations.push({
      file: 'src/styles',
      line: 0,
      rule: 'reduced-fallback',
      msg: `整个项目没有全局 prefers-reduced-motion 兜底（*, *::before, *::after 同时归零 animation-duration 与 transition-duration 且 !important）；现有 ${definedKf.size} 条 @keyframes 与全部过渡在 reduce 档不会被统一归零`,
    });
  }
  // ⑨ 伪元素几何单源：断言侧读 ::before/::after 的位置必须算矩阵（判据见 pseudoGeomIssues）
  violations.push(...pseudoGeomIssues(collectE2eSources(path.join(APP, 'e2e'))));
  // ⑬ 状态通道清点：只靠颜色表达的状态面必须在清点表里归属，且每个面在强制色档有通道
  const registryPath = path.join(APP, 'design', 'forced-states.json');
  let registry = null;
  try {
    registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'));
  } catch (e) {
    violations.push({
      file: 'design/forced-states.json',
      line: 0,
      rule: 'forced-state',
      msg: `清点表读不出来（${e.message}）：没有清点表就等于状态面没被逐条点名`,
    });
  }
  if (registry) {
    violations.push(...forcedStateIssues(cssMap, registry, cssMap['forced-colors.css'] || fs.readFileSync(path.join(dir, 'forced-colors.css'), 'utf8')));
  }
  return { files, violations, definedKf };
}

const RULE_LABEL = {
  'duration-token': '时长必须令牌化',
  'layout-prop': '禁止布局动画',
  'ease-token': '曲线白名单',
  'reduced-fallback': 'reduced 全局兜底',
  keyframes: '@keyframes 存在性',
  'progress-contract': '进度填充契约',
  'linear-whitelist': 'linear 白名单活性',
  'double-offset': '位移双写（left/top 与 transform 叠加）',
  'pseudo-geom': '伪元素几何单源（读位置必须算矩阵）',
  'running-replay': '进行态不重播（位移只能由数值派生）',
  'forced-state': '状态通道清点（只靠颜色的状态必须在强制色档另有一条通道）',
};

const REDUCED_FIXTURE = '\n@media (prefers-reduced-motion: reduce) { *, *::before, *::after { transition-duration: 0s !important; animation-duration: 0s !important; } }';

const SELF_TEST = [
  { name: '字面量时长 + 关键字曲线', css: `.a { transition: opacity .12s ease; }${REDUCED_FIXTURE}`, expect: ['duration-token', 'ease-token'] },
  { name: '合规过渡（全令牌）', css: `.a { transition: transform var(--ds-dur-3) var(--ds-ease-standard); }${REDUCED_FIXTURE}`, expect: [] },
  { name: '过渡动 width', css: `.a { transition: width var(--ds-dur-3) var(--ds-ease-standard); }${REDUCED_FIXTURE}`, expect: ['layout-prop'] },
  { name: 'keyframes 动 left', css: `@keyframes fly { from { left: 0 } to { left: 10px } }\n.a { animation: fly var(--ds-dur-4) var(--ds-ease-enter); }${REDUCED_FIXTURE}`, expect: ['layout-prop', 'layout-prop'] },
  { name: '引用不存在的动画名', css: `.a { animation: ghost var(--ds-dur-4) var(--ds-ease-enter); }${REDUCED_FIXTURE}`, expect: ['keyframes'] },
  { name: '无全局兜底', css: '.a { transition: transform var(--ds-dur-3) var(--ds-ease-standard); }', expect: ['reduced-fallback'] },
  { name: '进度填充合规（transform + linear + dur-2 + 缺省 0）', css: `.hash-bar span { transform: scaleX(var(--bar, 0)); transition: transform var(--ds-dur-2) linear; }${REDUCED_FIXTURE}`, expect: [] },
  { name: '强制色档只换系统色 → 豁免几何契约（1.9.8）', css: `.progress-bar span { transform: scaleX(var(--bar, 0)); transition: transform var(--ds-dur-2) linear; }\n@media (forced-colors: active) { .progress-bar span { background: CanvasText; } }${REDUCED_FIXTURE}`, expect: [] },
  { name: '强制色档偷改几何 → 红（1.9.8）', css: `@media (forced-colors: active) { .progress-bar span { background: CanvasText; width: 40%; } }${REDUCED_FIXTURE}`, expect: ['progress-contract'] },
  { name: '进度填充错用 dur-4', css: `.hash-bar span { transform: scaleX(var(--bar, 0)); transition: transform var(--ds-dur-4) linear; }${REDUCED_FIXTURE}`, expect: ['progress-contract'] },
  { name: '进度填充 --bar 缺省 .78', css: `.progress-bar span { transform: scaleX(var(--bar, .78)); transition: transform var(--ds-dur-2) linear; }${REDUCED_FIXTURE}`, expect: ['progress-contract'] },
  { name: 'rule-flash 1.4s 豁免', css: `@keyframes rule-flash { from { opacity: .4 } to { opacity: 1 } }\n.rule.flash { animation: rule-flash 1.4s var(--ds-ease-enter); }${REDUCED_FIXTURE}`, expect: [] },
  { name: 'transition-property: all', css: `.a { transition-property: all; }${REDUCED_FIXTURE}`, expect: ['layout-prop'] },
  { name: '项目动效变量（peek）放行', css: `.p { transition: transform var(--peek-enter-ms, 260ms) var(--peek-enter-ease, cubic-bezier(0.22, 1, 0.36, 1)); }${REDUCED_FIXTURE}`, expect: [] },
  { name: '位移双写（left + translateX 同轴）', css: `.sw.on::after { left: calc(var(--sw-w) - 8px); transform: translateX(12px); }${REDUCED_FIXTURE}`, expect: ['double-offset'] },
  { name: '居中写法 left:50% + translateX(-50%) 放行', css: `.tip { left: 50%; transform: translateX(-50%); }${REDUCED_FIXTURE}`, expect: [] },
  { name: '撑满盒子 left:0 + 入场位移 放行', css: `.cue { left: 0; right: 0; transform: translateX(-6px); }${REDUCED_FIXTURE}`, expect: [] },
  { name: '进行态挂关键帧（重播）→ 红', css: `@keyframes sweep { from { transform: scaleX(0) } to { transform: scaleX(1) } }\n.progress-bar span { transform: scaleX(var(--bar, 0)); transition: transform var(--ds-dur-2) linear; animation: sweep var(--ds-dur-4) var(--ds-ease-standard); }${REDUCED_FIXTURE}`, expect: ['running-replay'] },
  { name: '进行态只有数值派生 → 绿', css: `.progress-bar span { transform: scaleX(var(--bar, 0)); transition: transform var(--ds-dur-2) linear; }${REDUCED_FIXTURE}`, expect: [] },
  { name: '非进行态入场动画不受进行态判据影响 → 绿', css: `@keyframes pop { from { opacity: 0 } to { opacity: 1 } }\n.toast-in { animation: pop var(--ds-dur-3) var(--ds-ease-enter); }${REDUCED_FIXTURE}`, expect: [] },
  { name: '进度容器（非填充）带颜色过渡 → 绿', css: `.plan-run-dir[data-active='1'] { background: var(--ds-color-surface-3); transition: background-color var(--ds-dur-2) var(--ds-ease-standard); }${REDUCED_FIXTURE}`, expect: [] },
];
function selfTest() {
  let failed = 0;
  // 判据 ⑦ 的反向自证：白名单里的词在给定样式里缺席时必须被点名
  const WHITELIST_FIXTURES = [
    { name: '白名单词全都在场', css: '.hash-bar span{} .progress-bar span{} .update-bar span{}', expect: [] },
    { name: '白名单词缺席被点名', css: '.hash-bar span{} .progress-bar span{}', expect: ['update-bar'] },
  ];
  for (const t of WHITELIST_FIXTURES) {
    const got = deadLinearWords(t.css);
    const ok = got.length === t.expect.length && got.every((w, i) => w === t.expect[i]);
    if (!ok) {
      failed += 1;
      console.log(`  ✗ ${t.name}：期望 [${t.expect.join(', ')}]，实际 [${got.join(', ')}]`);
    }
  }
  // 判据 ⑨ 的反向自证：同一个伪元素读取，算不算矩阵必须能分出红绿
  const PSEUDO_FIXTURES = [
    {
      name: '伪元素只读 left（不算矩阵）→ 红',
      src: "const ps = getComputedStyle(el, '::after');\nconst l = parseFloat(ps.left);\nconst w = parseFloat(ps.width);",
      expect: 1,
    },
    {
      name: '伪元素读 left + 矩阵平移 → 绿',
      src: "const ps = getComputedStyle(el, '::after');\nconst m = /matrix\\(([^)]+)\\)/.exec(ps.transform);\nconst l = parseFloat(ps.left) + Number(m[1].split(',')[4]);",
      expect: 0,
    },
    {
      name: '伪元素只读颜色/宽度（不碰位置）→ 绿',
      src: "const bg = getComputedStyle(row, '::before');\nconst c = bg.backgroundColor;\nconst r = bg.borderRadius;",
      expect: 0,
    },
    {
      name: '挂到 pseudoBox() 统一读取器 → 绿',
      src: "const ps = getComputedStyle(el, '::before');\nconst b = pseudoBox(el, 'before');",
      expect: 0,
    },
  ];
  for (const t of PSEUDO_FIXTURES) {
    const got = pseudoGeomIssues({ 'fixture.mjs': t.src }).length;
    if (got !== t.expect) {
      failed += 1;
      console.log(`  ✗ ${t.name}：期望 ${t.expect} 处，实际 ${got} 处`);
    }
  }
  // 判据 ⑬ 的反向自证：清点表与样式不同步、通道缺失、覆盖层偷改几何，都必须能判红
  const FS_REG = {
    surfaces: [{ id: 'row-on', meaning: '行选中', sources: ['trow.selected'], forced: ['html[data-ui] .trow.selected'], probe: '⑪' }],
    ignored: [{ source: 'ctx-item.disabled', reason: 'opacity 仍在' }],
  };
  const FS_FIXTURES = [
    {
      name: '状态面在清点表里且通道存在 → 绿',
      css: { 'app.css': '.trow.selected { background: #eee; }', 'forced-colors.css': '@media (forced-colors: active) { html[data-ui] .trow.selected { outline: 2px solid Highlight; } }' },
      expect: 0,
    },
    {
      name: '状态面没归属清点表 → 红',
      css: { 'app.css': '.trow.selected { background: #eee; }\n.badge.on { color: red; }', 'forced-colors.css': '@media (forced-colors: active) { html[data-ui] .trow.selected { outline: 2px solid Highlight; } }' },
      expect: 1,
    },
    {
      name: '清点表登记了却没有通道规则 → 红',
      css: { 'app.css': '.trow.selected { background: #eee; }', 'forced-colors.css': '@media (forced-colors: active) { .x { color: CanvasText; } }' },
      expect: 1,
    },
    {
      name: '强制色档偷改动效 → 红',
      css: { 'app.css': '.trow.selected { background: #eee; }', 'forced-colors.css': '@media (forced-colors: active) { html[data-ui] .trow.selected { outline: 2px solid Highlight; transition: opacity 120ms; } }' },
      expect: 1,
    },
    {
      name: '登记为豁免（禁用靠 opacity）→ 绿',
      css: { 'app.css': '.trow.selected { background: #eee; }\n.ctx-item.disabled { color: red; opacity: .55; }', 'forced-colors.css': '@media (forced-colors: active) { html[data-ui] .trow.selected { outline: 2px solid Highlight; } }' },
      expect: 0,
    },
    {
      name: '只写 staticOnly 理由、没有探针站（1.9.10 起） → 红',
      reg: {
        surfaces: [{ id: 'row-on', meaning: '行选中', sources: ['trow.selected'], forced: ['html[data-ui] .trow.selected'], staticOnly: '探针没有这一站，下批补' }],
        ignored: [],
      },
      css: { 'app.css': '.trow.selected { background: #eee; }', 'forced-colors.css': '@media (forced-colors: active) { html[data-ui] .trow.selected { outline: 2px solid Highlight; } }' },
      expect: 1,
    },
  ];
  for (const t of FS_FIXTURES) {
    const got = forcedStateIssues(t.css, t.reg || FS_REG, t.css['forced-colors.css']).length;
    if (got !== t.expect) {
      failed += 1;
      console.log(`  ✗ ${t.name}：期望 ${t.expect} 处，实际 ${got} 处`);
    }
  }
  for (const t of SELF_TEST) {
    const raw = auditCss(t.css, 'fixture.css');
    const defined = new Set(raw.keyframes.map((k) => k.name));
    const missing = [...raw.referenced].filter((n) => !defined.has(n)).map(() => 'keyframes');
    const got = [...raw.violations.map((v) => v.rule), ...missing].filter((r) => r !== 'reduced-fallback');
    const withFallback = t.expect.includes('reduced-fallback');
    const expect = t.expect.filter((r) => r !== 'reduced-fallback');
    const ok = got.length === expect.length && got.every((r, i) => r === expect[i])
      && (!withFallback || !raw.globalFallback);
    if (!ok) {
      failed += 1;
      console.log(`  ✗ ${t.name}：期望 [${t.expect.join(', ')}]，实际 [${[...raw.violations.map((v) => v.rule), ...missing].join(', ')}]`);
    }
  }
  const total = SELF_TEST.length + WHITELIST_FIXTURES.length + PSEUDO_FIXTURES.length + FS_FIXTURES.length;
  console.log(`夹具有效性 ${total - failed}/${total}`);
  console.log(failed ? 'RESULT motion-selftest 规则本身失真' : 'RESULT motion-selftest 规则本身可红可绿');
  process.exit(failed ? 1 : 0);
}

if (process.argv.includes('--self-test')) selfTest();

const { files, violations, definedKf } = scanAll(CSS_DIR);
console.log(`扫描 ${files.length} 个样式文件：${files.map((f) => path.basename(f)).join(' / ')}；@keyframes ${definedKf.size} 条`);
if (!violations.length) {
  console.log(`RESULT motion 0 违规（${Object.keys(RULE_LABEL).length} 条判据全过）`);
  process.exit(0);
}
const grouped = new Map();
for (const v of violations) {
  if (!grouped.has(v.rule)) grouped.set(v.rule, []);
  grouped.get(v.rule).push(v);
}
for (const [rule, list] of grouped) {
  console.log(`\n[${RULE_LABEL[rule] || rule}] ${list.length} 处`);
  for (const v of list) console.log(`  - ${v.file}${v.line ? `:${v.line}` : ''}  ${v.msg}`);
}
console.log(`\nRESULT motion ${violations.length} 处违规`);
process.exit(1);
