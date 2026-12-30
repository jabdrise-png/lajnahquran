// Paket 26 · pilihan "Wajibkan NIS untuk santri baru" (bawaan: mati). Lembaga yang belum memakai NIS
// tetap bisa menambah & mengimpor santri; santri dikenali lewat ID. Database ikut menjaga aturan ini.
import React, { useState } from 'react';
import { useSupabaseData } from '../hooks/useSupabaseData';
import { Checkbox } from './ui/SaaSPrimitives';
import { NotificationStore } from '../lib/NotificationStore';
import { tampilkanError } from '../lib/pesanError';
import { KUNCI_WAJIB_NIS, nisWajib } from '../lib/pengaturanNis';

export const PengaturanNis: React.FC<{ tanpaKartu?: boolean }> = ({ tanpaKartu }) => {
  const { appSettings, saveAppSetting, allSantri } = useSupabaseData();
  const [menyimpan, setMenyimpan] = useState(false);
  const wajib = nisWajib(appSettings);
  const tanpaNis = (allSantri || []).filter((s) => !s.kode).length;

  const ubah = async (v: boolean) => {
    setMenyimpan(true);
    try {
      await saveAppSetting(KUNCI_WAJIB_NIS, v ? 'true' : 'false');
      NotificationStore.addNotification(v ? 'Santri baru kini wajib punya NIS.' : 'NIS kini opsional untuk santri baru.', 'success');
    } catch (e) { tampilkanError(e, 'Gagal menyimpan pengaturan NIS'); } finally { setMenyimpan(false); }
  };

  if (tanpaKartu) return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">Santri selalu bisa dikenali lewat ID. NIS boleh diisi bertahap, misalnya lewat Ekspor → isi kolom NIS → Impor.</p>
      <Checkbox checked={wajib} onChange={ubah} disabled={menyimpan} label="Wajibkan NIS untuk santri baru"
        description={`Bila dinyalakan, santri baru (form maupun impor) harus punya NIS yang unik. Saat ini ${tanpaNis} santri belum punya NIS.`} />
    </div>
  );
  return (
    <section className="card overflow-hidden">
      <div className="card-header">
        <div>
          <h2 className="judul-bagian">Nomor Induk Santri (NIS)</h2>
          <p className="mt-1 text-xs text-slate-500">Santri selalu bisa dikenali lewat ID. NIS boleh diisi bertahap, misalnya lewat Ekspor → isi kolom NIS → Impor di Data Santri.</p>
        </div>
      </div>
      <div className="p-5">
        <Checkbox checked={wajib} onChange={ubah} disabled={menyimpan} label="Wajibkan NIS untuk santri baru"
          description={`Bila dinyalakan, santri baru (form maupun impor) harus punya NIS yang unik. Saat ini ${tanpaNis} santri belum punya NIS.`} />
      </div>
    </section>
  );
};

export default PengaturanNis;
