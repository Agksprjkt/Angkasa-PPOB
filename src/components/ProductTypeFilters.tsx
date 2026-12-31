'use client';

const chip = 'min-h-10 shrink-0 whitespace-nowrap rounded-full border px-3 py-1 text-[11px] font-semibold sm:min-h-11 sm:px-3.5 sm:py-1.5 sm:text-xs';

type Option = { label: string; count: number };

export default function ProductTypeFilters({ options, selected, onSelect }: {
  options: Option[];
  selected: string;
  onSelect: (label: string) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Tipe produk"
      className="mb-4 flex gap-2 overflow-x-auto overscroll-x-contain pb-2 [scrollbar-width:thin]"
    >
      {options.map(({ label, count }) => (
        <button
          key={label}
          type="button"
          onClick={() => onSelect(label)}
          aria-pressed={selected === label}
          className={`${chip} transition-colors ${selected === label
            ? 'border-sky-600 bg-sky-600 text-white'
            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}
        >
          {label} ({count})
        </button>
      ))}
    </div>
  );
}
