'use client';

import { SwitchRow, Field, type SystemSnapshot } from './shared';
import type { HourWindow, SystemConfig } from '@/lib/system-config-core';
import { timezoneOptions } from '@/lib/operational-hours';

/**
 * Edit one window: a start hour, an end hour, and its own switch. Hours are
 * integers 0-23; an end equal to the start is rejected by the parser, so the
 * inputs are guided range pickers rather than free text.
 */
function WindowEditor({
  title,
  description,
  window,
  enabledHint,
  onChange,
}: {
  title: string;
  description: string;
  window: HourWindow;
  enabledHint: string;
  onChange: (next: HourWindow) => void;
}) {
  const hourOptions = Array.from({ length: 24 }, (_, hour) => hour);
  const label = (hour: number) => `${String(hour).padStart(2, '0')}:00`;
  return (
    <div className="space-y-3 rounded-xl border border-slate-200 p-3.5">
      <div>
        <p className="text-sm font-semibold text-slate-800">{title}</p>
        <p className="text-[11px] text-slate-500">{description}</p>
      </div>
      <SwitchRow
        title="Aktifkan"
        description={enabledHint}
        checked={window.enabled}
        onChange={(enabled) => onChange({ ...window, enabled })}
      />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Mulai">
          <select
            className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm"
            value={window.startHour}
            onChange={(event) => onChange({ ...window, startHour: Number(event.target.value) })}
          >
            {hourOptions.map((hour) => (
              <option key={hour} value={hour}>{label(hour)}</option>
            ))}
          </select>
        </Field>
        <Field label="Selesai" hint="Berlaku sampai jam ini, tanpa menyertakannya.">
          <select
            className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm"
            value={window.endHour}
            onChange={(event) => onChange({ ...window, endHour: Number(event.target.value) })}
          >
            {hourOptions.map((hour) => (
              <option key={hour} value={hour}>{label(hour)}</option>
            ))}
          </select>
        </Field>
      </div>
      {window.endHour < window.startHour ? (
        <p className="text-[11px] font-medium text-sky-700">
          Jendela melewati tengah malam: {label(window.startHour)}–{label(window.endHour)}.
        </p>
      ) : null}
    </div>
  );
}

export default function OperationalHoursCard({
  draft,
  snapshot,
  onChange,
}: {
  draft: SystemConfig;
  snapshot: SystemSnapshot;
  onChange: (next: SystemConfig) => void;
}) {
  const { operations } = draft;

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-base font-semibold text-slate-900">Jam Operasional H2H</h3>
        <p className="text-xs text-slate-500">
          Mengatur kapan sinkronisasi produk terjadwal berjalan dan kapan pesanan baru ditutup.
          Semua jam dalam {timezoneOptions.find((option) => option.value === operations.timezone)?.label ?? 'WIB (Jakarta)'}. Kode zona: {operations.timezone}.
        </p>
      </div>

      <WindowEditor
        title="Jendela sinkronisasi produk"
        description={`Sinkronisasi terjadwal hanya berjalan di dalam jendela ini. Sinkronisasi manual dari dashboard tetap bisa dilakukan kapan saja (${timezoneOptions.find((option) => option.value === operations.timezone)?.label.split(' ')[0] ?? 'WIB'}).`}
        window={operations.syncWindow}
        enabledHint="Nonaktif berarti sinkronisasi terjadwal berjalan 24 jam."
        onChange={(next) => onChange({ ...draft, operations: { ...operations, syncWindow: next } })}
      />

      <WindowEditor
        title="CUT OFF pesanan"
        description={`Pesanan produk baru ditolak selama jendela ini, dan pembeli melihat notifikasi CUT OFF beserta jam buka. Deposit saldo tetap menerima permintaan (${timezoneOptions.find((option) => option.value === operations.timezone)?.label.split(' ')[0] ?? 'WIB'}).`}
        window={operations.orderCutoff}
        enabledHint="Nonaktif berarti pesanan selalu terbuka."
        onChange={(next) => onChange({ ...draft, operations: { ...operations, orderCutoff: next } })}
      />

      <div className="space-y-3 rounded-xl border border-slate-200 p-3.5">
        <div>
          <p className="text-sm font-semibold text-slate-800">Timezone</p>
          <p className="text-[11px] text-slate-500">Jam operasional dihitung dalam zona ini.</p>
        </div>
        <Field label="Zona Waktu">
          <select
            className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm"
            value={operations.timezone}
            onChange={(event) => onChange({ ...draft, operations: { ...operations, timezone: event.target.value } })}
          >
            {timezoneOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </Field>
      </div>

      {snapshot.config.operations.syncWindow.startHour !== operations.syncWindow.startHour ||
      snapshot.config.operations.orderCutoff.startHour !== operations.orderCutoff.startHour ||
      snapshot.config.operations.syncWindow.enabled !== operations.syncWindow.enabled ||
      snapshot.config.operations.orderCutoff.enabled !== operations.orderCutoff.enabled ||
      snapshot.config.operations.timezone !== operations.timezone ? (
        <p className="text-xs font-medium text-amber-700">
          Simpan Jam Operasional untuk menerapkan jadwal baru.
        </p>
      ) : null}
    </div>
  );
}
