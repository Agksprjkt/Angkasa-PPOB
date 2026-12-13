'use client';

import { useId, useLayoutEffect, useRef, useState } from 'react';
import { fitProductTypeOptions } from '@/lib/product-variant';

const chip = 'min-h-10 min-w-0 max-w-full shrink-0 break-words rounded-full border px-2.5 py-1 text-[11px] font-semibold sm:min-h-11 sm:px-3 sm:py-1.5 sm:text-xs';
const toggle = `${chip} border-dashed border-slate-300 text-slate-600 tabular-nums hover:bg-slate-50`;

type Option = { label: string; count: number };

export default function ProductTypeFilters({ options, selected, onSelect }: {
  options: Option[];
  selected: string;
  onSelect: (label: string) => void;
}) {
  const id = useId();
  const row = useRef<HTMLDivElement>(null);
  const measure = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [visible, setVisible] = useState<number[] | null>(null);
  const selectedIndex = options.findIndex(({ label }) => label === selected);

  useLayoutEffect(() => {
    const container = row.current!;
    const sizing = measure.current!;
    function update() {
      const widths = Array.from(sizing.children, (item) => item.getBoundingClientRect().width);
      const toggleWidth = widths.pop() ?? 0;
      const gap = parseFloat(getComputedStyle(sizing).columnGap) || 0;
      setVisible(fitProductTypeOptions(widths, container.getBoundingClientRect().width, gap, toggleWidth, selectedIndex));
    }
    update();
    const observer = new ResizeObserver(update);
    observer.observe(container);
    observer.observe(sizing);
    for (const item of sizing.children) observer.observe(item);
    return () => observer.disconnect();
  }, [options, selectedIndex]);

  const hiddenCount = visible ? options.length - visible.length : 0;
  return (
    <div ref={row} role="group" aria-label="Tipe produk" className="relative mb-4">
      <div aria-hidden="true" className="invisible pointer-events-none absolute inset-x-0 top-0 h-0 overflow-hidden">
        <div ref={measure} className="flex w-max gap-2 whitespace-nowrap">
          {options.map(({ label, count }) => <span key={label} className={chip}>{label} ({count})</span>)}
          <span className={toggle}>+{options.length - 1} tipe</span>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div id={id} className="contents">
          {options.map(({ label, count }, index) => (
            <button
              key={label}
              type="button"
              hidden={!expanded && visible !== null && !visible.includes(index)}
              onClick={() => {
                onSelect(label);
                setExpanded(false);
              }}
              aria-pressed={selected === label}
              className={`${chip} transition-colors ${selected === label
                ? 'border-sky-600 bg-sky-600 text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}
            >
              {label} ({count})
            </button>
          ))}
        </div>
        {hiddenCount > 0 && (
          <button
            type="button"
            onClick={() => setExpanded(!expanded)}
            aria-controls={id}
            aria-expanded={expanded}
            aria-label={expanded ? 'Tutup tipe' : `Lihat semua tipe (+${hiddenCount} tipe)`}
            className={toggle}
          >
            {expanded ? 'Tutup tipe' : `+${hiddenCount} tipe`}
          </button>
        )}
      </div>
    </div>
  );
}
