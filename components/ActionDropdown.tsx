
import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, MoreVertical } from 'lucide-react';

interface ActionDropdownProps {
    label: string;
    icon?: React.ReactNode;
    children: React.ReactNode;
    variant?: 'primary' | 'outline' | 'secondary' | 'blue';
    className?: string;
}

const ActionDropdown: React.FC<ActionDropdownProps> = ({ label, icon, children, variant = 'outline', className = '' }) => {
    const [isOpen, setIsOpen] = useState(false);
    const [kiri, setKiri] = useState(false); // Paket 38: rata kiri bila di HP menu akan keluar tepi kiri layar
    const dropdownRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
                setIsOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    // Fase 7b: semua tombol menu memakai gaya tombol standar (sekunder), primary hanya bila diminta
    let buttonClass = variant === 'primary' || variant === 'blue' ? 'btn btn-primary' : 'btn btn-secondary';
    void variant;

    if (className) {
        buttonClass = className;
    }

    return (
        <div className="relative inline-block" ref={dropdownRef}>
            <button 
                type="button"
                onClick={() => {
                    const r = dropdownRef.current?.getBoundingClientRect();
                    setKiri(Boolean(r) && r!.right - 224 < 8);
                    setIsOpen(!isOpen);
                }}
                className={buttonClass}
            >
                {icon && <span className="flex items-center">{icon}</span>}
                <span>{label}</span>
                <ChevronDown size={14} className={`transition-transform ${isOpen ? 'rotate-180' : ''}`} />
            </button>

            {isOpen && (
                <div className={`absolute ${kiri ? 'left-0' : 'right-0'} mt-1.5 w-56 bg-white rounded-xl shadow-lg border border-slate-200 z-50 overflow-hidden`}>
                    <div className="py-1" onClick={() => setIsOpen(false)}>
                        {children}
                    </div>
                </div>
            )}
        </div>
    );
};

export default ActionDropdown;

/**
 * UI v2 · menu ⋮ untuk tindakan tambahan di baris tabel (agar tombol tidak turun ke baris kedua).
 * Paket 33: menu digambar di luar tabel (portal, posisi tetap) agar tidak terpotong wadah tabel yang bisa digulir;
 * membuka ke atas bila ruang di bawah tidak cukup, dan tertutup saat halaman digulir.
 */
export interface ItemMenu { label: string; onClick: () => void; bahaya?: boolean; ikon?: React.ReactNode }
export const MenuLainnya: React.FC<{ items: ItemMenu[]; label?: string }> = ({ items, label = 'Tindakan lainnya' }) => {
    const [pos, setPos] = useState<{ top?: number; bottom?: number; right: number } | null>(null);
    const ref = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);
    const buka = pos !== null;
    useEffect(() => {
        if (!buka) return;
        const tutup = (e: MouseEvent) => {
            const t = e.target as Node;
            if (ref.current?.contains(t) || menuRef.current?.contains(t)) return;
            setPos(null);
        };
        const lepas = () => setPos(null);
        const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setPos(null); };
        document.addEventListener('mousedown', tutup);
        document.addEventListener('keydown', esc);
        window.addEventListener('scroll', lepas, true);
        window.addEventListener('resize', lepas);
        return () => {
            document.removeEventListener('mousedown', tutup); document.removeEventListener('keydown', esc);
            window.removeEventListener('scroll', lepas, true); window.removeEventListener('resize', lepas);
        };
    }, [buka]);
    if (items.length === 0) return <span className="inline-block w-10" />;
    const alihkan = () => {
        if (buka) { setPos(null); return; }
        const r = ref.current?.getBoundingClientRect();
        if (!r) return;
        const tinggi = items.length * 40 + 12;
        const kanan = Math.min(Math.max(8, window.innerWidth - r.right), Math.max(8, window.innerWidth - 224 - 8));
        setPos(window.innerHeight - r.bottom < tinggi && r.top > tinggi
            ? { bottom: window.innerHeight - r.top + 4, right: kanan }
            : { top: r.bottom + 4, right: kanan });
    };
    return (
        <div className="relative inline-block text-left">
            <button ref={ref} type="button" className="btn-icon" aria-label={label} title={label} aria-expanded={buka} aria-haspopup="menu" onClick={alihkan}>
                <MoreVertical size={16} />
            </button>
            {buka && createPortal(
                <div ref={menuRef} role="menu" style={{ position: 'fixed', ...pos }} className="z-[60] w-56 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
                    {items.map((it) => (
                        <button key={it.label} type="button" role="menuitem" className={`menu-item ${it.bahaya ? 'text-red-600 hover:bg-red-50' : ''}`}
                            onClick={() => { setPos(null); it.onClick(); }}>
                            {it.ikon}{it.label}
                        </button>
                    ))}
                </div>,
                document.body,
            )}
        </div>
    );
};
