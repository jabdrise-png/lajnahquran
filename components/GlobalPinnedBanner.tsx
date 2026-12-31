import React, { useState, useEffect } from 'react';
import { supabase } from '../lib/supabaseClient';
import { X, Megaphone, ArrowRight, AlertCircle, Calendar } from 'lucide-react';
import { useSupabaseData } from '../hooks/useSupabaseData';

interface GlobalPinnedBannerProps {
    onNavigate?: (page: string) => void;
}

// Paket 35: DOMParser tidak menjalankan skrip/memuat gambar (innerHTML pada elemen bisa).
const stripHtml = (html: string) => new DOMParser().parseFromString(html || '', 'text/html').body.textContent || '';

export const GlobalPinnedBanner: React.FC<GlobalPinnedBannerProps> = ({ onNavigate }) => {
    const { activeSemesterDates, userProfile, loading } = useSupabaseData();
    const [pinnedInfo, setPinnedInfo] = useState<any[]>([]);
    const [dismissedIds, setDismissedIds] = useState<number[]>([]);
    const [dismissedMissingDates, setDismissedMissingDates] = useState(false);
    
    useEffect(() => {
        // Load dismissed IDs from localStorage
        const stored = localStorage.getItem('dismissedPinnedInfo');
        if (stored) {
            try {
                setDismissedIds(JSON.parse(stored));
            } catch (e) {}
        }

        const fetchPinned = async () => {
            try {
                const { data, error } = await supabase
                    .from('informasi')
                    .select('*')
                    .eq('is_pinned', true)
                    .order('created_at', { ascending: false });
                
                if (error) throw error;
                setPinnedInfo(data || []);
            } catch (err) {
                console.error("Failed to fetch pinned info:", err);
            }
        };

        fetchPinned();

        // Fase 7: tanpa koneksi realtime (WebSocket) — cukup muat ulang saat aplikasi dibuka kembali
        // dan tiap 5 menit. Hemat baterai/kuota di HP dan tidak ada galat WebSocket berulang.
        const onFokus = () => { if (document.visibilityState === 'visible') fetchPinned(); };
        document.addEventListener('visibilitychange', onFokus);
        const jeda = window.setInterval(onFokus, 5 * 60_000);

        return () => {
            document.removeEventListener('visibilitychange', onFokus);
            window.clearInterval(jeda);
        };
    }, []);

    // Jika penampungan data MASIH LOADING, tahan dulu, jangan tampilkan apa-apa.
    // Ini harus di bawah useEffect untuk mencegah React Hook error.
    if (loading) return null;

    // Jika sudah SELESAI LOADING, baru cek apakah tanggalnya benar-benar kosong.
    const canManageSettings = userProfile?.role === 'super_admin' || userProfile?.role === 'admin';
    // Peringatan tanggal semester hanya untuk yang bisa memperbaikinya (Admin)
    const isMissingDates = canManageSettings && (!activeSemesterDates?.startDate || !activeSemesterDates?.endDate) && !dismissedMissingDates;

    const handleDismiss = (id: number) => {
        const newDismissed = [...dismissedIds, id];
        setDismissedIds(newDismissed);
        localStorage.setItem('dismissedPinnedInfo', JSON.stringify(newDismissed));
    };

    const activeInfo = pinnedInfo.filter(info => !dismissedIds.includes(info.id));

    if (activeInfo.length === 0 && !isMissingDates) return null;

    return (
        <div className="flex flex-col w-full z-40 print:hidden">
            {isMissingDates && (
                <div className="relative flex flex-col sm:flex-row items-start sm:items-center justify-between px-4 py-2 sm:px-6 bg-amber-50 text-amber-900 border-b border-amber-200 gap-3">
                    <div className="flex items-start md:items-center min-w-0 flex-1">
                        <AlertCircle className="w-5 h-5 mr-3 mt-0.5 md:mt-0 flex-shrink-0 text-amber-600" />
                        <div className="pr-2">
                            <span className="font-semibold mr-2 text-sm">Tanggal Semester Belum Diatur</span>
                            <span className="text-amber-800 text-sm hidden md:inline">
                                Admin perlu mengatur <strong>Tanggal Mulai</strong> dan <strong>Tanggal Selesai</strong> semester agar data absensi dan laporan dapat ditampilkan.
                            </span>
                        </div>
                    </div>
                    {canManageSettings && onNavigate && (
                        <div className="flex items-center space-x-2 flex-shrink-0 w-full sm:w-auto mt-3 sm:mt-0">
                            <button 
                                onClick={() => onNavigate('TahunAjaran')}
                                className="btn btn-secondary btn-sm w-full sm:w-auto"
                            >
                                <Calendar size={14} />
                                Isi Sekarang
                                <ArrowRight size={14} />
                            </button>
                            <button 
                                onClick={() => setDismissedMissingDates(true)}
                                className="flex p-1.5 hover:bg-amber-100 rounded-lg transition-colors text-amber-700 hover:text-amber-900"
                                title="Tutup"
                            >
                                <X size={18} />
                            </button>
                        </div>
                    )}
                </div>
            )}
            {activeInfo.map(info => {
                const plainText = stripHtml(info.content);
                return (
                    <div key={info.id} className="relative flex items-center justify-between px-4 py-2 sm:px-6 bg-white text-slate-900 border-b border-slate-200 gap-3">
                        <div className="flex items-start md:items-center min-w-0 flex-1">
                            <Megaphone className="w-4 h-4 mr-2.5 mt-0.5 md:mt-0 flex-shrink-0 text-blue-600" />
                            <div className="pr-2 truncate">
                                <span className="mr-2 text-sm font-medium">{info.title}</span>
                                <span className="text-slate-500 text-sm hidden md:inline truncate">{plainText.length > 100 ? plainText.substring(0, 100) + '...' : plainText}</span>
                            </div>
                        </div>
                        <div className="flex items-center space-x-2 flex-shrink-0">
                            {onNavigate && (
                                <button 
                                    onClick={() => onNavigate('Pusat Informasi')}
                                    className="btn btn-secondary btn-sm"
                                >
                                    Lihat <ArrowRight size={14} className="ml-1" />
                                </button>
                            )}
                            <button 
                                onClick={() => handleDismiss(info.id)}
                                className="flex p-1.5 hover:bg-slate-100 rounded-lg transition-colors text-slate-500 hover:text-slate-900"
                                title="Tutup"
                            >
                                <X size={18} />
                            </button>
                        </div>
                    </div>
                );
            })}
        </div>
    );
};
