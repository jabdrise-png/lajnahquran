import React, { useState, useRef, useEffect } from 'react';
import { Send, X, AlertCircle, RotateCcw } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { useLocation } from 'react-router-dom';
import { SAAS_ROUTE_MAP } from '../lib/rute';

// Paket 11 · percakapan disimpan selama sesi peramban (tidak hilang saat pindah halaman/muat ulang).
const KUNCI_SESI = 'lq:asisten:percakapan';
const bacaPercakapan = (): ChatMessage[] => {
    try { const v = JSON.parse(sessionStorage.getItem(KUNCI_SESI) || '[]'); return Array.isArray(v) ? v.slice(-30) : []; } catch { return []; }
};
const simpanPercakapan = (m: ChatMessage[]) => { try { sessionStorage.setItem(KUNCI_SESI, JSON.stringify(m.slice(-30))); } catch { /* penuh/diblokir */ } };

/** Nama halaman yang sedang dibuka (dikirim ke asisten agar jawabannya sesuai halaman). */
const namaHalaman = (path: string): string => {
    const cocok = SAAS_ROUTE_MAP.filter((r) => path === r.path || path.startsWith(`${r.path}/`))
        .sort((a, b) => b.path.length - a.path.length)[0];
    return cocok ? `${cocok.label} (${cocok.path})` : path;
};

interface ChatMessage {
    id: string;
    content: string;
    role: 'user' | 'model';
    created_at: string;
}

const ChatMessageContent: React.FC<{ content: string; isUser: boolean }> = ({ content, isUser }) => {
    // Helper to render bold, italic, and inline code
    const renderInline = (text: string) => {
        // Match `inline code`, **bold**, and *italic*
        const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g);
        return parts.map((part, index) => {
            if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
                return (
                    <code
                        key={index}
                        className={`px-1 py-0.5 rounded text-xs font-mono ${
                            isUser ? 'bg-white/25 text-white' : 'bg-slate-200/80 text-slate-800'
                        }`}
                    >
                        {part.slice(1, -1)}
                    </code>
                );
            }
            if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
                return (
                    <strong
                        key={index}
                        className={`font-semibold ${isUser ? 'text-white' : 'text-slate-900'}`}
                    >
                        {part.slice(2, -2)}
                    </strong>
                );
            }
            if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
                return (
                    <em key={index} className="italic">
                        {part.slice(1, -1)}
                    </em>
                );
            }
            return <React.Fragment key={index}>{part}</React.Fragment>;
        });
    };

    const lines = content.split('\n');

    return (
        <div className="space-y-1 text-sm leading-relaxed break-words">
            {lines.map((line, idx) => {
                const trimmed = line.trim();
                if (!trimmed) {
                    return <div key={idx} className="h-1" />;
                }

                // Subheaders (### or ##)
                if (trimmed.startsWith('### ')) {
                    return (
                        <h4
                            key={idx}
                            className={`font-semibold text-xs mt-2 pt-1 border-t ${
                                isUser ? 'border-white/20 text-white' : 'border-slate-200 text-slate-900'
                            }`}
                        >
                            {renderInline(trimmed.replace(/^###\s+/, ''))}
                        </h4>
                    );
                }
                if (trimmed.startsWith('## ')) {
                    return (
                        <h3
                            key={idx}
                            className={`font-semibold text-sm mt-2 ${
                                isUser ? 'text-white' : 'text-slate-900'
                            }`}
                        >
                            {renderInline(trimmed.replace(/^##\s+/, ''))}
                        </h3>
                    );
                }

                // Numbered list items (e.g. "1. ", "2. ")
                const numMatch = trimmed.match(/^(\d+)\.\s+(.*)$/);
                if (numMatch) {
                    return (
                        <div key={idx} className="flex items-start gap-1.5 ml-0.5 my-1">
                            <span
                                className={`inline-flex items-center justify-center w-4 h-4 rounded-full text-xs font-semibold shrink-0 mt-0.5 ${
                                    isUser ? 'bg-white/25 text-white' : 'bg-blue-100 text-blue-700'
                                }`}
                            >
                                {numMatch[1]}
                            </span>
                            <div className="flex-1">{renderInline(numMatch[2])}</div>
                        </div>
                    );
                }

                // Bullet list items (e.g. "- ", "* ", "• ")
                if (trimmed.startsWith('- ') || trimmed.startsWith('* ') || trimmed.startsWith('• ')) {
                    return (
                        <div key={idx} className="flex items-start gap-1.5 ml-1 my-0.5">
                            <span
                                className={`inline-block w-1.5 h-1.5 rounded-full mt-1.5 shrink-0 ${
                                    isUser ? 'bg-white' : 'bg-blue-600'
                                }`}
                            />
                            <div className="flex-1">{renderInline(trimmed.replace(/^[-*•]\s+/, ''))}</div>
                        </div>
                    );
                }

                // Regular paragraph line
                return <p key={idx}>{renderInline(line)}</p>;
            })}
        </div>
    );
};

const INITIAL_MESSAGE: ChatMessage = {
    id: 'init',
    content: "Assalamu'alaikum warahmatullahi wabarakatuh!\n\nAna **Asisten Lajnah Quran**. Ana bisa menjelaskan cara memakai aplikasi ini: absensi, setoran, evaluasi, ujian, impor data, Telegram, dan lainnya.\n\nCatatan: Ana tidak bisa melihat data santri atau lembaga Antum.",
    role: 'model',
    created_at: new Date().toISOString()
};

/** Paket 38: asisten dibuka dari bilah atas / menu, tidak lagi dari tombol mengambang yang menutupi isi halaman. */
const ACARA_BUKA = 'lq:buka-asisten';
export const bukaAsisten = () => window.dispatchEvent(new Event(ACARA_BUKA));

const ChatWidget: React.FC = () => {
    const [isOpen, setIsOpen] = useState(false);
    const [messages, setMessages] = useState<ChatMessage[]>(bacaPercakapan);
    const location = useLocation();
    useEffect(() => {
        const alihkan = () => setIsOpen((v) => !v);
        const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setIsOpen(false); };
        window.addEventListener(ACARA_BUKA, alihkan);
        window.addEventListener('keydown', esc);
        return () => { window.removeEventListener(ACARA_BUKA, alihkan); window.removeEventListener('keydown', esc); };
    }, []);
    useEffect(() => { if (messages.length) simpanPercakapan(messages); }, [messages]);
    const [newMessage, setNewMessage] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const messagesEndRef = useRef<HTMLDivElement>(null);

    const scrollToBottom = () => {
        setTimeout(() => {
            messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
        }, 100);
    };

    useEffect(() => {
        if (isOpen) {
            scrollToBottom();
            if (messages.length === 0) {
                setMessages([INITIAL_MESSAGE]);
            }
        }
    }, [isOpen]);

    const handleClearChat = () => {
        setMessages([INITIAL_MESSAGE]);
        try { sessionStorage.removeItem(KUNCI_SESI); } catch { /* abaikan */ }
        setError(null);
        setNewMessage('');
    };

    const sendMessageText = async (textToSend: string) => {
        const contentToSend = textToSend.trim();
        if (!contentToSend || loading) return;

        const userMsgId = Date.now().toString();
        const newHistory: ChatMessage[] = [...messages, {
            id: userMsgId,
            content: contentToSend,
            role: 'user' as const,
            created_at: new Date().toISOString()
        }];

        setMessages(newHistory);
        setNewMessage('');
        setLoading(true);
        setError(null);
        scrollToBottom();

        try {
            const { data: sessionData } = await supabase.auth.getSession();
            const accessToken = sessionData?.session?.access_token;

            const response = await fetch('/api/chat', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
                },
                body: JSON.stringify({
                    message: contentToSend,
                    history: newHistory.slice(-8),
                    halaman: namaHalaman(location.pathname),
                })
            });

            const data = await response.json().catch(() => null);

            if (!response.ok) {
                const errMsg = data?.error || `Terjadi kendala server (${response.status}: ${response.statusText})`;
                throw new Error(errMsg);
            }
            
            if (data?.error) {
                throw new Error(data.error);
            }

            setMessages(prev => [...prev, {
                id: (Date.now() + 1).toString(),
                content: data?.text || 'Afwan, tidak ada balasan dari server.',
                role: 'model',
                created_at: new Date().toISOString()
            }]);
        } catch (err: any) {
            setError(err.message || 'Terjadi kesalahan saat memproses pesan.');
            setNewMessage(contentToSend); // Restore to input on failure
        } finally {
            setLoading(false);
            scrollToBottom();
        }
    };

    const handleSendMessage = (e: React.FormEvent) => {
        e.preventDefault();
        sendMessageText(newMessage);
    };

    if (!isOpen) return null;
    return (
        <div role="dialog" aria-label="Asisten Lajnah Quran"
            className="fixed inset-x-0 bottom-0 z-[90] flex h-[80vh] flex-col overflow-hidden rounded-t-xl border border-slate-200 bg-white shadow-xl sm:inset-x-auto sm:bottom-auto sm:right-6 sm:top-16 sm:h-[560px] sm:max-h-[calc(100vh-5rem)] sm:w-[400px] sm:rounded-xl">
                    <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 px-4 py-2">
                        <h3 className="judul-bagian">Asisten</h3>
                        <div className="flex items-center">
                            <button type="button" onClick={handleClearChat} className="btn-icon" aria-label="Mulai percakapan baru" title="Mulai percakapan baru">
                                <RotateCcw size={16} />
                            </button>
                            <button type="button" onClick={() => setIsOpen(false)} className="btn-icon -mr-2" aria-label="Tutup asisten" title="Tutup">
                                <X size={18} />
                            </button>
                        </div>
                    </div>

                    {/* Messages Body */}
                    <div className="flex-1 overflow-y-auto p-4 space-y-3">
                        {messages.map((msg) => {
                            const isMe = msg.role === 'user';
                            return (
                                <div key={msg.id} className={`flex w-full ${isMe ? 'justify-end' : 'justify-start'}`}>
                                    <div className={`flex max-w-[88%] flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                                        <div className={`relative px-3.5 py-2.5 rounded-xl ${
                                            isMe 
                                            ? 'bg-blue-600 text-white' 
                                            : 'bg-slate-100 text-slate-900'
                                        }`}>
                                            <ChatMessageContent content={msg.content} isUser={isMe} />
                                        </div>
                                    </div>
                                </div>
                            );
                        })}

                        {/* Loading Indicator */}
                        {loading && (
                            <div className="flex w-full justify-start">
                                <div className="card px-3.5 py-2.5 rounded-tl-none flex items-center space-x-1.5">
                                    <span className="text-xs text-slate-400 font-medium mr-1">Sedang merumuskan jawaban...</span>
                                    <div className="w-1.5 h-1.5 bg-blue-500 rounded-full animate-bounce"></div>
                                    <div className="w-1.5 h-1.5 bg-blue-500 rounded-full animate-bounce delay-100"></div>
                                    <div className="w-1.5 h-1.5 bg-blue-500 rounded-full animate-bounce delay-200"></div>
                                </div>
                            </div>
                        )}

                        {/* Error Message */}
                        {error && (
                            <div className="bg-red-50 border border-red-200 rounded-xl p-2.5 flex flex-col gap-1 text-xs text-red-700">
                                <div className="flex items-center gap-1.5 font-semibold">
                                    <AlertCircle size={14} className="shrink-0 text-red-500" />
                                    <span>Pemberitahuan Sistem</span>
                                </div>
                                <p className="leading-snug pl-5 text-red-600">{error}</p>
                            </div>
                        )}

                        <div ref={messagesEndRef} />
                    </div>

                    {/* Input Bar */}
                    <form onSubmit={handleSendMessage} className="flex shrink-0 items-center gap-2 border-t border-slate-200 bg-white p-3">
                        <input type="text" value={newMessage} onChange={(e) => setNewMessage(e.target.value)} disabled={loading}
                            placeholder="Tanyakan cara memakai aplikasi…" aria-label="Pertanyaan" className="field min-w-0 flex-1" />
                        <button type="submit" disabled={!newMessage.trim() || loading} className="btn btn-primary px-3" aria-label="Kirim">
                            <Send size={16} />
                        </button>
                    </form>
        </div>
    );
};

export default ChatWidget;
