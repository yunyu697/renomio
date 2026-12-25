// 伪元素几何的单点读取器（页内注入用）。
//
// 为什么必须有它：`::before` / `::after` 的位置由「宿主矩形 + left/top + transform 矩阵」三部分共同决定。
// 只读 computedStyle 的 left/top，等于默认矩阵是单位阵——一旦某层位移改由 transform 表达
// （位移走合成器、不动布局，这是本项目的硬口径），读到的就是「没挪过的位置」：
// 带病时算出「留白 2px」盖成假绿，修好后又会把对的判成错（1.9.0–1.9.3 开关滑块，见 DT-2119）。
//
// 用法（Node 侧）：import { withPseudoBox } from './lib/pseudo-box.mjs';
//                  await evaluate(withPseudoBox(`const b = pseudoBox(el, 'after'); return { l: b.l };`));
// 用法（页内）：   const b = pseudoBox(host, 'before' | 'after')
//                  → { l, t, r, b, w, h, matrix }，全部是视口坐标 / 真实像素
//
// 判据 ⑨（scripts/test-motion.mjs）静态守这条：读伪元素 left/top 而不经 pseudoBox / 不算矩阵即红。
export const PSEUDO_BOX_SRC = `
  const pseudoBox = (host, which) => {
    if (!host) return null;
    const cs = getComputedStyle(host, which === 'before' ? '::before' : '::after');
    if (cs.content === 'none' || cs.content === 'normal') return null;
    const hr = host.getBoundingClientRect();
    const px = (v) => (typeof v === 'string' && v.slice(-2) === 'px' ? parseFloat(v) : NaN);
    const mm = /matrix\\(([^)]+)\\)/.exec(cs.transform || '');
    const mat = mm ? mm[1].split(',').map(Number) : null;
    const x = px(cs.left) || 0;
    const y = px(cs.top) || 0;
    const l = hr.left + x + (mat ? mat[4] : 0);
    const t = hr.top + y + (mat ? mat[5] : 0);
    // width/height 在绝对定位 + 双 anchor 时可能仍是 auto，用 right/bottom 反解
    let w = px(cs.width);
    let h = px(cs.height);
    const right = px(cs.right);
    const bottom = px(cs.bottom);
    if (!isFinite(w) && isFinite(right)) w = hr.width - x - right;
    if (!isFinite(h) && isFinite(bottom)) h = hr.height - y - bottom;
    if (!isFinite(w)) w = 0;
    if (!isFinite(h)) h = 0;
    return { l, t, r: l + w, b: t + h, w, h, matrix: mat };
  };
`;

/** 把一段页内脚本包成 IIFE 并注入 pseudoBox（body 里直接 return 即可） */
export const withPseudoBox = (body) => `(() => {${PSEUDO_BOX_SRC}\n${body}\n})()`;
