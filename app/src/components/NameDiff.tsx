import type { Diff } from '../lib/preview';
import { edgeSpace } from '../lib/preview';

/** 预览片段：cls 决定配色（seg 普通 / add 新增），ws 标记它是名字首/尾的空白 */
export interface PreviewPiece {
  text: string;
  cls: 'seg' | 'add';
  ws: 'lead' | 'trail' | null;
}

/**
 * 把 diff 拆成渲染片段，并把「整个新名字」的首尾空白单独切成 ws 片段。
 *
 * 只标名字的首尾，不标中间的空格：普通文件名里的空格遍地都是，全标就成了噪声；
 * 真正看不见又会真的写进磁盘的是开头/结尾那几个。文本内容一个字符都不改，
 * 标记只活在渲染层（span 的底色），所以「看到的」和「写下去的」不会分叉。
 */
export function previewPieces(diff: Diff, name: string): PreviewPiece[] {
  const plate: { text: string; cls: 'seg' | 'add' }[] = (
    [
      { text: diff.prefix, cls: 'seg' as const },
      { text: diff.added, cls: 'add' as const },
      { text: diff.suffix, cls: 'seg' as const },
    ]
  ).filter((p) => p.text.length > 0);
  const { lead, trail } = edgeSpace(name);
  // 快路径：没有首尾空白时保持原来的三段结构，一个 span 都不多
  if (lead === 0 && trail === 0) return plate.map((p) => ({ ...p, ws: null }));

  const total = Array.from(name).length;
  const out: PreviewPiece[] = [];
  let index = 0;
  for (const part of plate) {
    for (const ch of Array.from(part.text)) {
      const ws = index < lead ? 'lead' : trail > 0 && index >= total - trail ? 'trail' : null;
      const last = out[out.length - 1];
      if (last && last.cls === part.cls && last.ws === ws) last.text += ch;
      else out.push({ text: ch, cls: part.cls, ws });
      index += 1;
    }
  }
  return out;
}

export function NameDiff({ diff, name }: { diff: Diff; name: string }) {
  return (
    <>
      {previewPieces(diff, name).map((piece, i) =>
        piece.ws ? (
          <span key={i} className={`${piece.cls} ws-mark`} data-ws={piece.ws}>
            {piece.text}
          </span>
        ) : (
          <span key={i} className={piece.cls}>
            {piece.text}
          </span>
        ),
      )}
    </>
  );
}