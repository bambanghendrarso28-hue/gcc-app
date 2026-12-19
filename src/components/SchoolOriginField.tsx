import React, { useEffect, useState } from 'react';

export const DEFAULT_SCHOOL_ORIGIN = 'SMA Negeri 1 Subah';

interface SchoolOriginFieldProps {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  required?: boolean;
  labelClassName?: string;
  inputClassName?: string;
}

export const SchoolOriginField: React.FC<SchoolOriginFieldProps> = ({
  value,
  onChange,
  label = 'Asal Sekolah',
  required = true,
  labelClassName = 'block text-xs font-medium text-slate-700 mb-1',
  inputClassName = 'w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#0F2240] focus:outline-none',
}) => {
  const isCustomValue = Boolean(value && value !== DEFAULT_SCHOOL_ORIGIN);
  const [mode, setMode] = useState<'default' | 'other'>(isCustomValue ? 'other' : 'default');

  useEffect(() => {
    if (value && value !== DEFAULT_SCHOOL_ORIGIN) {
      setMode('other');
    } else if (value === DEFAULT_SCHOOL_ORIGIN) {
      setMode('default');
    }
  }, [value]);

  const handleModeChange = (next: 'default' | 'other') => {
    setMode(next);
    if (next === 'default') {
      onChange(DEFAULT_SCHOOL_ORIGIN);
    } else if (value === DEFAULT_SCHOOL_ORIGIN) {
      onChange('');
    }
  };

  return (
    <div className="space-y-2">
      <div>
        <label className={labelClassName}>
          {label}
          {required ? ' *' : ''}
        </label>
        <select
          value={mode}
          onChange={(e) => handleModeChange(e.target.value as 'default' | 'other')}
          className={`${inputClassName} bg-white`}
          required={required}
        >
          <option value="default">{DEFAULT_SCHOOL_ORIGIN}</option>
          <option value="other">Lainnya (tulis manual)</option>
        </select>
      </div>

      {mode === 'other' && (
        <div>
          <label className="block text-[11px] font-medium text-slate-600 mb-1">
            Nama Asal Sekolah (Manual){required ? ' *' : ''}
          </label>
          <input
            type="text"
            required={required}
            maxLength={120}
            value={value === DEFAULT_SCHOOL_ORIGIN ? '' : value}
            onChange={(e) => onChange(e.target.value)}
            placeholder="Contoh: SMK Negeri 1 Batang"
            className={inputClassName}
          />
        </div>
      )}
    </div>
  );
};
