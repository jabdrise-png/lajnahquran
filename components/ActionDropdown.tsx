
import React, { useState, useRef, useEffect } from 'react';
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
                onClick={() => setIsOpen(!isOpen)} 
                className={buttonClass}
            >
                {icon && <span className="flex items-center">{icon}</span>}
                <span>{label}</span>
                <ChevronDown size={14} className={`transition-transform ${isOpen ? 'rotate-180' : ''}`} />
            </button>

            {isOpen && (
                <div className="absolute right-0 mt-1.5 w-56 bg-white rounded-xl shadow-lg border border-slate-200 z-50 overflow-hidden">
                    <div className="py-1" onClick={() => setIsOpen(false)}>
                        {children}
                    </div>
                </div>
            )}
        </div>
    );
};

export default ActionDropdown;

/** UI v2 · menu ⋮ untuk tindakan tambahan di baris tabel (agar tombol tidak turun ke baris kedua). */
export interface ItemMenu { label: string; onClick: () => void; bahaya?: boolean; ikon?: React.ReactNode }
export const MenuLainnya: React.FC<{ items: ItemMenu[]; label?: string }> = ({ items, label = 'Tindakan lainnya' }) => {
    const [buka, setBuka] = useState(false);
    const ref = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (!buka) return;
        const tutup = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setBuka(false); };
        document.addEventListener('mousedown', tutup);
        return () => document.removeEventListener('mousedown', tutup);
    }, [buka]);
    if (items.length === 0) return <span className="inline-block w-10" />;
    return (
        <div className="relative inline-block text-left" ref={ref}>
            <button type="button" className="btn-icon" aria-label={label} title={label} aria-expanded={buka} onClick={() => setBuka((b) => !b)}>
                <MoreVertical size={16} />
            </button>
            {buka && (
                <div className="absolute right-0 z-50 mt-1 w-56 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
                    {items.map((it) => (
                        <button key={it.label} type="button" className={`menu-item ${it.bahaya ? 'text-red-600 hover:bg-red-50' : ''}`}
                            onClick={() => { setBuka(false); it.onClick(); }}>
                            {it.ikon}{it.label}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
};
