import { useEffect } from 'react';
import { Bell, CheckCircle2, AlertTriangle, X } from 'lucide-react';

export interface ToastData {
    id: string;
    type?: 'CONSENT_REQUESTED' | 'CONSENT_APPROVED' | 'CONSENT_DENIED' | 'CONSENT_REVOKED' | 'RECORD_ADDED' | string;
    title: string;
    message: string;
}

interface LiveToastProps {
    toast: ToastData | null;
    onClose: () => void;
}

export default function LiveToast({ toast, onClose }: LiveToastProps) {
    useEffect(() => {
        if (!toast) return;
        const timer = setTimeout(() => {
            onClose();
        }, 7000);
        return () => clearTimeout(timer);
    }, [toast, onClose]);

    if (!toast) return null;

    const isSuccess = toast.type?.includes('APPROVED') || toast.type?.includes('ADDED');
    const isWarning = toast.type?.includes('DENIED') || toast.type?.includes('REVOKED') || toast.type?.includes('CANCELLED');

    return (
        <aside 
            aria-live="polite"
            className="fixed bottom-5 right-4 sm:right-6 z-50 max-w-sm sm:max-w-md w-full animate-bounce-in transition-all"
        >
            <div className={`p-4 rounded-2xl shadow-xl backdrop-blur-md border flex items-start gap-3.5 ${
                isSuccess 
                    ? 'bg-emerald-900/95 text-white border-emerald-500/40 shadow-emerald-950/20' 
                    : isWarning 
                        ? 'bg-rose-900/95 text-white border-rose-500/40 shadow-rose-950/20'
                        : 'bg-teal-900/95 text-white border-teal-500/40 shadow-teal-950/20'
            }`}>
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    isSuccess ? 'bg-emerald-500/20 text-emerald-300' : isWarning ? 'bg-rose-500/20 text-rose-300' : 'bg-teal-500/20 text-teal-300'
                }`}>
                    {isSuccess ? <CheckCircle2 className="w-5 h-5" /> : isWarning ? <AlertTriangle className="w-5 h-5" /> : <Bell className="w-5 h-5 animate-pulse" />}
                </div>

                <div className="flex-1 min-w-0 pr-1">
                    <div className="flex items-center gap-2">
                        <span className="text-xs uppercase font-extrabold tracking-wider opacity-80">Real-Time Update</span>
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                    </div>
                    <h4 className="font-bold text-sm sm:text-base mt-0.5 leading-snug">{toast.title}</h4>
                    <p className="text-xs sm:text-sm text-slate-200 mt-1 leading-relaxed break-words">{toast.message}</p>
                </div>

                <button 
                    onClick={onClose}
                    className="p-1 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
                    title="Dismiss"
                >
                    <X className="w-4 h-4" />
                </button>
            </div>
        </aside>
    );
}
