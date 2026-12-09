/**
 * Sakelar Ujian Bulanan ↔ Ujian Semester untuk Musammi'.
 * Musammi' tidak punya sidebar, jadi kedua halaman ujian saling ditautkan di sini.
 */
import React from 'react';
import { useNavigate } from 'react-router-dom';

const PILIHAN = [
  { id: 'bulanan', label: 'Ujian bulanan', path: '/app/exams-monthly' },
  { id: 'semester', label: 'Ujian semester', path: '/app/exams-semester' },
] as const;

const PilihJenisUjian: React.FC<{ aktif: 'bulanan' | 'semester' }> = ({ aktif }) => {
  const navigate = useNavigate();
  return (
    <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1" role="tablist" aria-label="Jenis ujian">
      {PILIHAN.map((p) => (
        <button
          key={p.id}
          type="button"
          role="tab"
          aria-selected={aktif === p.id}
          onClick={() => aktif !== p.id && navigate(p.path, { replace: true })}
          className={`min-h-[40px] rounded-lg text-sm font-medium transition-colors ${
            aktif === p.id ? 'bg-white text-slate-900 shadow' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {p.label}
        </button>
      ))}
    </div>
  );
};

export default PilihJenisUjian;
