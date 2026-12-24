import type { CSSProperties } from 'react';

/**
 * 只给读屏器看的常驻节点样式（屏上不占位、不参与排版）。
 *
 * 用它的都是 live region：区域必须在触发动作之前就存在，插进去的那一帧不会播报，
 * 所以「有内容才渲染整块区域」是错的，要常驻、只换文本。
 */
export const SR_ONLY: CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  margin: -1,
  padding: 0,
  border: 0,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
};
