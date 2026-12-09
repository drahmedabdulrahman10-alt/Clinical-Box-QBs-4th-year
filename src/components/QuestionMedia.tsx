import { useEffect, useState } from 'react';
import { X, ZoomIn } from 'lucide-react';

interface QuestionMediaProps {
  questionLabel: string;
  image?: string | null;
  table?: string[][] | null;
}

export function QuestionMedia({ questionLabel, image, table }: QuestionMediaProps) {
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    if (!zoomed) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoomed(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoomed]);

  const hasImage = Boolean(image && image.trim());
  const hasTable = Boolean(table && table.length > 0 && table.some((row) => row.length > 0));

  if (!hasImage && !hasTable) return null;

  const headerRow = hasTable ? table![0] : [];
  const bodyRows = hasTable ? table!.slice(1) : [];

  return (
    <div className="mb-4 space-y-3" onClick={(e) => e.stopPropagation()}>
      {hasImage && (
        <figure className="relative overflow-hidden rounded-[10px] border border-[var(--border)] bg-[var(--bg-canvas)] p-2.5">
          <div className="flex justify-center">
            <img
              src={image!}
              alt={`Clinical figure for ${questionLabel}`}
              loading="lazy"
              onClick={() => setZoomed(true)}
              className="max-h-[320px] w-auto max-w-full cursor-zoom-in rounded-[6px] object-contain"
            />
          </div>
          <button
            type="button"
            onClick={() => setZoomed(true)}
            aria-label={`Enlarge clinical image for ${questionLabel}`}
            className="no-print absolute right-2.5 top-2.5 inline-flex h-7 items-center gap-1 rounded-[7px] border border-[var(--border-strong)] bg-[var(--bg-surface)]/92 px-2 text-[11px] font-semibold text-[var(--ink-heading)] shadow-[var(--shadow-sm)] transition-colors hover:border-[var(--blue)] hover:text-[var(--blue)] cursor-pointer"
          >
            <ZoomIn className="h-3.5 w-3.5" />
            <span>Zoom</span>
          </button>
        </figure>
      )}

      {hasTable && (
        <div className="overflow-x-auto rounded-[10px] border border-[var(--border)] bg-[var(--bg-canvas)]">
          <table className="w-full border-collapse text-left text-[13px]">
            {headerRow.length > 0 && (
              <thead>
                <tr className="border-b border-[var(--border-strong)] bg-[var(--bg-subtle)]">
                  {headerRow.map((cell, idx) => (
                    <th
                      key={idx}
                      scope="col"
                      className="px-3.5 py-2 text-[11.5px] font-bold uppercase tracking-[0.35px] text-[var(--ink-heading)]"
                    >
                      {cell}
                    </th>
                  ))}
                </tr>
              </thead>
            )}
            {bodyRows.length > 0 && (
              <tbody className="divide-y divide-[var(--border)]">
                {bodyRows.map((row, rIdx) => (
                  <tr key={rIdx} className="bg-[var(--bg-surface)]/65">
                    {row.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        className={`px-3.5 py-2 text-[13px] tabular-nums ${
                          cIdx === 0
                            ? 'font-semibold text-[var(--ink-strong)]'
                            : 'text-[var(--ink-heading)]'
                        }`}
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            )}
          </table>
        </div>
      )}

      {zoomed && hasImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Expanded clinical figure for ${questionLabel}`}
          onClick={() => setZoomed(false)}
          className="no-print fixed inset-0 z-[95] flex items-center justify-center bg-[#092A4E]/80 p-4 backdrop-blur-[2px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-h-[90vh] max-w-[92vw] overflow-auto rounded-[14px] border border-[var(--border)] bg-[var(--bg-surface)] p-3 shadow-[var(--shadow-lg)]"
          >
            <button
              type="button"
              onClick={() => setZoomed(false)}
              aria-label="Close enlarged image"
              className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-strong)] shadow-[var(--shadow-sm)] hover:bg-[var(--bg-hover)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
            <img
              src={image!}
              alt={`Expanded clinical figure for ${questionLabel}`}
              className="max-h-[82vh] w-auto max-w-full rounded-lg object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
