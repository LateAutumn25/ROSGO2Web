/**
 * 建议操作中的报警电话（110/119/120）高亮（告警面板与推送弹窗共用）。
 */
export function HighlightPhones({ text }: { text: string }) {
  const parts = text.split(/(110|119|120)/g);
  return (
    <>
      {parts.map((part, i) =>
        /^(110|119|120)$/.test(part) ? (
          <span key={i} className="num font-semibold text-accent">
            {part}
          </span>
        ) : (
          <span key={i}>{part}</span>
        )
      )}
    </>
  );
}
