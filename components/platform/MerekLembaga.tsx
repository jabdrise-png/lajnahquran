// Paket 26 · pengelola platform menyalakan/mematikan baris "Lajnah Quran" (sidebar & kaki cetakan) per lembaga.
// Kolom organizations.tampilkan_merek dijaga database: hanya pengelola platform yang boleh mengubah.
import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { Checkbox } from '../ui/SaaSPrimitives';
import { NotificationStore } from '../../lib/NotificationStore';
import { tampilkanError } from '../../lib/pesanError';

interface Props {
  orgId: string;
  catatAudit?: (log: { organizationId: string; action: string; resourceType: string; resourceId: string; reason?: string; beforeState?: unknown; afterState?: unknown }) => Promise<unknown> | unknown;
}

const MerekLembaga: React.FC<Props> = ({ orgId, catatAudit }) => {
  const [nilai, setNilai] = useState<boolean | null>(null);
  const [menyimpan, setMenyimpan] = useState(false);
  useEffect(() => {
    let batal = false;
    setNilai(null);
    (supabase as any).from('organizations').select('tampilkan_merek').eq('id', orgId).maybeSingle()
      .then(({ data }: { data: { tampilkan_merek?: boolean } | null }) => { if (!batal) setNilai(data?.tampilkan_merek !== false); });
    return () => { batal = true; };
  }, [orgId]);

  const ubah = async (v: boolean) => {
    setMenyimpan(true);
    try {
      const { error } = await (supabase as any).from('organizations').update({ tampilkan_merek: v }).eq('id', orgId);
      if (error) throw error;
      setNilai(v);
      await catatAudit?.({ organizationId: orgId, action: `tenant.brand_${v ? 'shown' : 'hidden'}`, resourceType: 'organizations', resourceId: orgId,
        reason: v ? 'Tampilkan merek Lajnah Quran' : 'Sembunyikan merek Lajnah Quran (white-label)', beforeState: { tampilkan_merek: !v }, afterState: { tampilkan_merek: v } });
      NotificationStore.addNotification(v ? 'Merek Lajnah Quran ditampilkan.' : 'Merek Lajnah Quran disembunyikan.', 'success');
    } catch (e) { tampilkanError(e, 'Gagal mengubah tampilan merek'); } finally { setMenyimpan(false); }
  };

  return (
    <section className="card overflow-hidden">
      <div className="card-header"><h2 className="judul-bagian">Merek</h2></div>
      <div className="p-5">
        <Checkbox checked={nilai !== false} onChange={ubah} disabled={menyimpan || nilai === null} label="Tampilkan merek Lajnah Quran"
          description="Baris kecil di sidebar dan kaki cetakan. Matikan untuk paket white-label." />
      </div>
    </section>
  );
};

export default MerekLembaga;
