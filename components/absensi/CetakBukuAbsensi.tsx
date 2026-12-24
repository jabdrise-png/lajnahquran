/**
 * Tampilan cetak Buku Absensi (Paket 22): matriks per halaqah, A4 mendatar, hanya tampil saat dicetak.
 * Gaya di index.css (.cetak-buku). Data disusun oleh lib/cetakBukuAbsensi.
 */
import { teksKakiMerek } from '../../lib/merek';
import React from 'react';
import { singkatWaktu, type KodeBuku, type LembarBuku, type OrangLembar } from '../../lib/cetakBukuAbsensi';

const HARI = ['Ahd', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const HARI_PANJANG = ['Ahad', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const keTgl = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const tglPanjang = (s: string) => { const d = keTgl(s); return `${HARI_PANJANG[d.getDay()]}, ${d.getDate()} ${BULAN[d.getMonth()]} ${d.getFullYear()}`; };
const KELAS_KODE: Record<string, string> = { H: 'k-h', T: 'k-t', I: 'k-i', S: 'k-s', A: 'k-a', K: 'k-k' };

const Sel: React.FC<{ k: KodeBuku | ''; awal: boolean }> = ({ k, awal }) => (
  <td className={`c ${awal ? 'awal' : ''} ${k ? KELAS_KODE[k] || 'k-k' : 'kosong'}`}>{k}</td>
);

const Rekap: React.FC<{ r: OrangLembar['rekap'] }> = ({ r }) => (
  <>
    <td className="r awal-r">{r.h || ''}</td><td className="r">{r.t || ''}</td><td className="r">{r.i || ''}</td>
    <td className="r">{r.s || ''}</td><td className="r merah">{r.a || ''}</td><td className="r pc"><b>{r.persen}%</b></td>
  </>
);

export interface CetakBukuAbsensiProps {
  lembar: LembarBuku[];
  orgName?: string | null;
  orgLogo?: string | null;
  dicetakOleh?: string | null;
  dicetakPada: Date;
}

const CetakBukuAbsensi: React.FC<CetakBukuAbsensiProps> = ({ lembar, orgName, orgLogo, dicetakOleh, dicetakPada }) => {
  const waktuCetak = `${dicetakPada.getDate()} ${BULAN[dicetakPada.getMonth()]} ${dicetakPada.getFullYear()}, ${String(dicetakPada.getHours()).padStart(2, '0')}.${String(dicetakPada.getMinutes()).padStart(2, '0')}`;
  if (!lembar.length) {
    return <div className="cetak-buku hidden print:block"><p className="kosong-cetak">Tidak ada data absensi untuk dicetak pada filter ini.</p></div>;
  }
  return (
    <div className="cetak-buku hidden print:block">
      {lembar.map((l, idx) => {
        const awal = l.tanggal[0];
        const akhir = l.tanggal[l.tanggal.length - 1];
        const info: [string, string][] = [
          ['Halaqah', `${l.halaqah}${l.jenis ? ` · ${l.jenis}` : ''}`],
          ['Marhalah', l.marhalah || '-'],
          ["Musammi'", l.musammi || '-'],
          ['Periode', awal ? (awal === akhir ? tglPanjang(awal) : `${tglPanjang(awal)} – ${tglPanjang(akhir)}`) : '-'],
          ['Waktu', l.waktu.join(', ')],
          ['Santri', `${l.santri.length} orang`],
        ];
        if (l.jumlahBagian > 1) info.push(['Bagian', `${l.bagian} dari ${l.jumlahBagian}`]);
        const nKolom = l.tanggal.length * l.waktu.length;
        return (
          <section key={`${l.halaqahId}-${l.bagian}`} className="lembar">
            <header className="kop">
              {orgLogo ? <img src={orgLogo} alt="" className="logo" /> : <div className="logo" />}
              <div className="kj">
                <div className="org">{orgName || "Lembaga Tahfidz Al-Qur'an"}</div>
                <div className="jd">BUKU ABSENSI HALAQAH</div>
              </div>
              <div className="kr"><div>Dicetak {waktuCetak}</div>{dicetakOleh && <div>oleh {dicetakOleh}</div>}</div>
            </header>
            <div className="info">{info.map(([a, b]) => <div key={a}><span>{a}</span><b>{b}</b></div>)}</div>

            <table className="mx">
              <thead>
                <tr>
                  <th rowSpan={2} className="no">No</th>
                  <th rowSpan={2} className="nm">Nama santri</th>
                  <th rowSpan={2} className="kl">Kelas</th>
                  {l.tanggal.map((t) => {
                    const d = keTgl(t);
                    return <th key={t} colSpan={l.waktu.length} className="tg">{HARI[d.getDay()]}<br /><small>{d.getDate()}/{d.getMonth() + 1}</small></th>;
                  })}
                  <th colSpan={6} className="rk">{l.jumlahBagian > 1 ? 'Rekap seluruh periode' : 'Rekap'}</th>
                </tr>
                <tr>
                  {l.tanggal.map((t) => l.waktu.map((w, i) => <th key={`${t}-${w}`} className={`ws ${i === 0 ? 'awal' : ''}`}>{singkatWaktu(w)}</th>))}
                  <th className="r awal-r">H</th><th className="r">T</th><th className="r">I</th><th className="r">S</th><th className="r">A</th><th className="r pc">%</th>
                </tr>
              </thead>
              <tbody>
                {l.santri.map((o) => (
                  <tr key={`${o.no}-${o.nama}`}>
                    <td className="no">{o.no}</td><td className="nm">{o.nama}</td><td className="kl">{o.kelas}</td>
                    {o.sel.map((k, i) => <Sel key={i} k={k} awal={i % l.waktu.length === 0} />)}
                    <Rekap r={o.rekap} />
                  </tr>
                ))}
                {l.musammiBaris && (
                  <tr className="mus">
                    <td className="no" /><td className="nm">Musammi': {l.musammiBaris.nama}</td><td className="kl">–</td>
                    {l.musammiBaris.sel.map((k, i) => <Sel key={i} k={k} awal={i % l.waktu.length === 0} />)}
                    <Rekap r={l.musammiBaris.rekap} />
                  </tr>
                )}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={3 + nKolom} className="tt">Jumlah santri · {l.total.catatan} catatan</td>
                  <td className="r awal-r">{l.total.h}</td><td className="r">{l.total.t}</td><td className="r">{l.total.i}</td>
                  <td className="r">{l.total.s}</td><td className="r merah">{l.total.a}</td><td className="r pc"><b>{l.total.persen}%</b></td>
                </tr>
              </tfoot>
            </table>

            <div className="leg">
              <b>Keterangan:</b>
              <span className="k k-h">H</span> Hadir <span className="k k-t">T</span> Terlambat <span className="k k-i">I</span> Izin
              <span className="k k-s">S</span> Sakit <span className="k k-a">A</span> Alpa <span className="k k-k">K</span> Skors
              <span className="k kosong" /> Tidak ada catatan · % hadir = (H + T) ÷ (H + T + I + S + A)
            </div>

            <div className="ttd">
              <div><div>Musammi' halaqah</div><div className="garis">{l.musammi || '( ........................................ )'}</div></div>
              <div><div>Mengetahui,<br />Koordinator Lajnah Al-Qur'an</div><div className="garis">( ........................................ )</div></div>
            </div>

            <footer className="kaki">
              <span>{teksKakiMerek() ? `${teksKakiMerek()} · ` : ''}Buku Absensi · {l.halaqah}</span>
              <span>Lembar {idx + 1} dari {lembar.length}</span>
            </footer>
          </section>
        );
      })}
    </div>
  );
};

export default CetakBukuAbsensi;
