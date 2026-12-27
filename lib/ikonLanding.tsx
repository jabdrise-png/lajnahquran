/**
 * Paket 27 (D4) · ikon halaman depan. Sebelumnya `import * as Icons from 'lucide-react'` membawa SELURUH ikon
 * (±850 kB) ke halaman publik. Kini hanya ikon yang ditawarkan editor; nama lain dimuat terpisah bila dipakai.
 */
import React, { useEffect, useState } from 'react';
import {
  FileText, MessageCircle, Clock, LineChart, BookOpen, PenLine, Send, ShieldCheck, Users, Building2, UserCog, History,
  KeyRound, Smartphone, Wallet, CalendarCheck, ClipboardList, Bell, Star, Heart, Zap, Target, Award, BarChart3, CheckCircle2,
  Globe, Lock, Layers, Sparkles, Mic, BookOpenCheck, Landmark, HeartHandshake, TrendingUp, Shield, X, Check, Square,
  type LucideIcon,
} from 'lucide-react';

export const IKON_LANDING: Record<string, LucideIcon> = {
  FileText, MessageCircle, Clock, LineChart, BookOpen, PenLine, Send, ShieldCheck, Users, Building2, UserCog, History,
  KeyRound, Smartphone, Wallet, CalendarCheck, ClipboardList, Bell, Star, Heart, Zap, Target, Award, BarChart3, CheckCircle2,
  Globe, Lock, Layers, Sparkles, Mic, BookOpenCheck, Landmark, HeartHandshake, TrendingUp, Shield, X, Check, Square,
};

type Props = { nama?: string; size?: number; color?: string; strokeWidth?: number; className?: string };

/** Ikon menurut nama; nama di luar daftar dimuat dari paket lucide lengkap (terpisah, hanya bila perlu). */
export const IkonLanding: React.FC<Props> = ({ nama, ...rest }) => {
  const dikenal = nama ? IKON_LANDING[nama] : undefined;
  const [lain, setLain] = useState<LucideIcon | null>(null);
  useEffect(() => {
    if (!nama || dikenal) return;
    let batal = false;
    import('lucide-react').then((m) => {
      const C = (m as unknown as Record<string, LucideIcon>)[nama];
      if (!batal && C) setLain(() => C);
    }).catch(() => undefined);
    return () => { batal = true; };
  }, [nama, dikenal]);
  const C = dikenal || lain || FileText;
  return <C {...rest} />;
};
