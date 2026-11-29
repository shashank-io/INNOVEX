import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../api';
import type { Patient, MedicalRecord, Consent } from '../types';
import { QRCodeSVG } from 'qrcode.react';
import { Heart, Shield, Clock, FileText, AlertTriangle, LogOut, ChevronRight, Download, CreditCard, ChevronDown, ChevronUp, LayoutDashboard, ShieldCheck } from 'lucide-react';
import LogoutModal from '../components/LogoutModal';
import BlockchainProofModal from '../components/BlockchainProofModal';
import { downloadIdCard } from '../utils/downloadIdCard';
import { useLiveUpdates, type LiveEvent } from '../hooks/useLiveUpdates';
import LiveToast, { type ToastData } from '../components/LiveToast';

const drName = (n: string) => (n?.startsWith('Dr.') || n?.startsWith('Dr ') ? n : `Dr. ${n}`);

const getTimeRemaining = (expiresAt: string | null | undefined): string | null => {
    if (!expiresAt) return null;
    const dateStr = expiresAt.endsWith('Z') ? expiresAt : `${expiresAt}Z`;
    const diff = new Date(dateStr).getTime() - Date.now();
    if (diff <= 0) return 'Expired';
    const mins = Math.floor(diff / 60000);
    const secs = Math.floor((diff % 60000) / 1000);
    if (mins < 60) return `${mins}m ${secs}s`;
    const hrs = Math.floor(mins / 60);
    return `${hrs}h ${mins % 60}m`;
};

export default function PatientDashboard() {
    const { user, logout } = useAuth();
    const [showLogoutModal, setShowLogoutModal] = useState(false);
    const [showIdCard, setShowIdCard] = useState(false);
    const [liveToast, setLiveToast] = useState<ToastData | null>(null);
    const [patient, setPatient] = useState<Patient | null>(null);
    const [records, setRecords] = useState<MedicalRecord[]>([]);
    const [selectedBlockchainRecord, setSelectedBlockchainRecord] = useState<MedicalRecord | null>(null);
    const [consents, setConsents] = useState<Consent[]>([]);
    const [tab, setTab] = useState<'overview' | 'records' | 'consent'>(
        (localStorage.getItem('patientTab') as any) || 'overview'
    );
    useEffect(() => { localStorage.setItem('patientTab', tab); }, [tab]);
    const [otpInput, setOtpInput] = useState<Record<string, string>>({});
    const [processingConsent, setProcessingConsent] = useState<Set<string>>(new Set());
    const [approvalDurations, setApprovalDurations] = useState<Record<string, number>>({});
    const [, setTick] = useState(0);

    // Live real-time socket listener (instant push without polling)
    useLiveUpdates({
        onEvent: (event: LiveEvent) => {
            // Instantly re-fetch data so UI updates immediately
            loadData();

            let title = 'Real-Time Update';
            if (event.type === 'CONSENT_REQUESTED') {
                title = 'New Record Access Request';
                // Switch to consent tab automatically if patient is on overview
                setTab('consent');
            } else if (event.type === 'RECORD_ADDED') {
                title = 'New Medical Record Added';
            } else if (event.type === 'CONSENT_CANCELLED') {
                title = 'Access Request Cancelled';
            }

            setLiveToast({
                id: Date.now().toString(),
                type: event.type,
                title,
                message: event.message || 'Your records and consent requests have updated live.',
            });
        },
    });

    useEffect(() => {
        loadData();
        const interval = setInterval(() => setTick((t) => t + 1), 1000);
        return () => clearInterval(interval);
    }, []);

    const loadData = async () => {
        try {
            const [patRes, recRes, conRes] = await Promise.all([
                api.get('/patients/me').catch(() => null),
                api.get('/patients/me/records').catch(() => ({ data: [] })),
                api.get('/consent/my').catch(() => ({ data: [] })),
            ]);
            if (patRes) setPatient(patRes.data);
            setRecords(recRes?.data || []);
            setConsents(conRes?.data || []);
        } catch { /* silent */ }
    };

    const approveConsent = async (id: string, requestedDuration: number) => {
        setProcessingConsent(prev => new Set(prev).add(id));
        try {
            await api.post(`/consent/approve/${id}`, {
                otp: otpInput[id] || '',
                duration: approvalDurations[id] || requestedDuration
            });
            loadData();
        } catch (err: unknown) {
            const error = err as { response?: { data?: { detail?: string } } };
            alert(error.response?.data?.detail || 'Failed');
        } finally {
            setProcessingConsent(prev => {
                const newSet = new Set(prev);
                newSet.delete(id);
                return newSet;
            });
        }
    };

    const revokeConsent = async (id: string) => {
        setProcessingConsent(prev => new Set(prev).add(id));
        try {
            await api.post(`/consent/revoke/${id}`);
            loadData();
        } catch (err: unknown) {
            const error = err as { response?: { data?: { detail?: string } } };
            alert(error.response?.data?.detail || 'Failed');
        } finally {
            setProcessingConsent(prev => {
                const newSet = new Set(prev);
                newSet.delete(id);
                return newSet;
            });
        }
    };

    const denyConsent = async (id: string) => {
        setProcessingConsent(prev => new Set(prev).add(id));
        try {
            await api.post(`/consent/deny/${id}`);
            loadData();
        } catch (err: unknown) {
            const error = err as { response?: { data?: { detail?: string } } };
            alert(error.response?.data?.detail || 'Failed');
        } finally {
            setProcessingConsent(prev => {
                const newSet = new Set(prev);
                newSet.delete(id);
                return newSet;
            });
        }
    };

    const recordTypeColors: Record<string, string> = {
        DIAGNOSIS: 'bg-blue-100 text-blue-700',
        PRESCRIPTION: 'bg-green-100 text-green-700',
        LAB_REPORT: 'bg-purple-100 text-purple-700',
        SURGERY: 'bg-red-100 text-red-700',
        VACCINATION: 'bg-amber-100 text-amber-700',
        VITALS: 'bg-cyan-100 text-cyan-700',
    };

    return (
        <div className="min-h-screen bg-gradient-to-br from-teal-50 via-white to-emerald-50 text-gray-900 w-full max-w-full overflow-x-hidden">
            {/* Sticky Modern Navbar */}
            <nav className="sticky top-0 z-40 flex items-center justify-between px-4 sm:px-6 py-3.5 bg-white/85 backdrop-blur-md border-b border-teal-100/80 shadow-xs">
                <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 bg-gradient-to-br from-teal-500 to-emerald-600 rounded-xl flex items-center justify-center shadow-sm shadow-teal-500/20 shrink-0">
                        <Heart className="w-5 h-5 text-white" />
                    </div>
                    <div className="flex items-center">
                        <span className="text-lg sm:text-xl font-extrabold bg-gradient-to-r from-teal-600 to-emerald-600 bg-clip-text text-transparent">MedLedger</span>
                        <span className="hidden sm:inline-block text-[10px] uppercase font-bold tracking-widest text-teal-700 ml-2.5 px-2 py-0.5 rounded-full bg-teal-50 border border-teal-200/60">Patient</span>
                    </div>
                </div>
                <div className="flex items-center gap-2 sm:gap-3">
                    <div className="flex items-center gap-2 px-3 py-1.5 bg-teal-50/80 border border-teal-100/80 rounded-full">
                        <span className="text-xs sm:text-sm font-semibold text-teal-900 truncate max-w-[130px] sm:max-w-none">
                            👤 {user?.name}
                        </span>
                    </div>
                    <button 
                        onClick={() => setShowLogoutModal(true)} 
                        title="Sign Out"
                        className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-xl transition-colors cursor-pointer"
                    >
                        <LogOut className="w-5 h-5" />
                    </button>
                </div>
            </nav>

            <div className="max-w-5xl mx-auto px-3 sm:px-6 py-6 sm:py-8">
                {/* Welcome & Patient Info */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
                    <div>
                        <div className="flex items-center gap-2.5 mb-1">
                            <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900 tracking-tight">Patient Dashboard</h1>
                            <span className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" /> Active
                            </span>
                        </div>
                        <p className="text-sm text-gray-500">
                            Welcome back, <span className="font-semibold text-gray-700">{user?.name}</span>
                            {patient && (
                                <span className="text-teal-600 font-medium"> · {patient.health_id}</span>
                            )}
                        </p>
                    </div>

                    {/* Quick Stats Pill on Header */}
                    <div className="flex items-center gap-2 self-start sm:self-auto bg-white/80 backdrop-blur-sm border border-teal-100 rounded-2xl p-1.5 px-3.5 shadow-xs">
                        <div className="flex items-center gap-2.5 text-xs font-medium text-gray-600">
                            <span className="flex items-center justify-center min-w-[24px] h-6 px-1.5 rounded-lg bg-teal-50 text-teal-700 font-bold">
                                {records.length}
                            </span>
                            <span>Records</span>
                            <span className="text-gray-300">|</span>
                            <span className="flex items-center justify-center min-w-[24px] h-6 px-1.5 rounded-lg bg-emerald-50 text-emerald-700 font-bold">
                                {consents.filter((c) => c.status === 'APPROVED' && getTimeRemaining(c.expires_at) !== 'Expired').length}
                            </span>
                            <span>Active Consents</span>
                        </div>
                    </div>
                </div>

                {/* Health ID Card (Collapsible, Modern Glassmorphic) */}
                {patient && (
                    <div className="bg-gradient-to-r from-teal-600 via-teal-500 to-emerald-600 rounded-2xl sm:rounded-3xl p-4 sm:p-6 text-white mb-6 sm:mb-8 shadow-lg shadow-teal-600/10 border border-teal-400/20 relative overflow-hidden transition-all duration-300">
                        {/* Background glow effects */}
                        <div className="absolute -right-16 -top-16 w-52 h-52 bg-white/10 rounded-full blur-2xl pointer-events-none" />
                        <div className="absolute -left-16 -bottom-16 w-52 h-52 bg-emerald-400/10 rounded-full blur-2xl pointer-events-none" />

                        <div 
                            onClick={() => setShowIdCard(!showIdCard)}
                            className="cursor-pointer flex items-center justify-between font-semibold select-none group"
                        >
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-xl sm:rounded-2xl bg-white/15 backdrop-blur-md flex items-center justify-center border border-white/20 group-hover:scale-105 transition-transform shrink-0">
                                    <CreditCard className="w-5 h-5 text-teal-100" />
                                </div>
                                <div className="min-w-0">
                                    <span className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
                                        My Health ID Card
                                        <span className="text-[10px] font-semibold bg-white/20 px-2 py-0.5 rounded-full text-teal-100 border border-white/20">Official</span>
                                    </span>
                                    <p className="text-xs text-teal-100/90 font-normal mt-0.5 truncate">
                                        {showIdCard ? 'Click to hide credential card' : 'Click to view & download your QR health credential'}
                                    </p>
                                </div>
                            </div>
                            <div className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center group-hover:bg-white/20 transition-colors shrink-0 ml-2">
                                {showIdCard ? <ChevronUp className="w-4 h-4 text-white" /> : <ChevronDown className="w-4 h-4 text-white" />}
                            </div>
                        </div>

                        {showIdCard && (
                            <div className="flex flex-col sm:flex-row items-center gap-5 sm:gap-6 mt-5 pt-5 border-t border-white/15">
                                <div className="bg-white p-3 rounded-2xl shadow-md shrink-0 border-2 border-teal-100">
                                    <QRCodeSVG value={`MEDLEDGER|${patient.health_id}|${patient.name}`} size={120} />
                                </div>
                                <div className="text-center sm:text-left flex-1 min-w-0">
                                    <p className="text-teal-100 text-xs font-semibold tracking-wider uppercase mb-0.5">Health ID</p>
                                    <p className="text-2xl sm:text-3xl font-extrabold tracking-wider mb-1 font-mono">{patient.health_id}</p>
                                    <p className="text-teal-50 text-sm sm:text-base font-semibold">{patient.name} · <span className="text-teal-200 font-normal">{patient.gender} · {patient.blood_group}</span></p>
                                    {patient.allergies.length > 0 && (
                                        <div className="flex items-center justify-center sm:justify-start gap-1 mt-2 text-amber-200">
                                            <AlertTriangle className="w-4 h-4 shrink-0" />
                                            <span className="text-xs sm:text-sm font-medium">Allergies: {patient.allergies.join(', ')}</span>
                                        </div>
                                    )}
                                    <div className="mt-3.5 flex justify-center sm:justify-start">
                                        <button
                                            onClick={() => downloadIdCard({
                                                name: patient.name,
                                                roleLabel: 'Patient',
                                                uniqueId: patient.health_id,
                                                subtitle: `${patient.gender} · ${patient.blood_group}`,
                                                qrData: `MEDLEDGER|${patient.health_id}|${patient.name}`,
                                                filename: patient.health_id,
                                            })}
                                            className="flex items-center gap-2 px-4 py-2 bg-white text-teal-800 hover:bg-teal-50 rounded-xl text-sm font-semibold transition-all shadow-sm active:scale-95 cursor-pointer"
                                        >
                                            <Download className="w-4 h-4 text-teal-600" /> Download ID Card
                                        </button>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {!patient && user?.unique_id && (
                    <div className="bg-gradient-to-r from-teal-600 via-teal-500 to-emerald-600 rounded-2xl sm:rounded-3xl p-4 sm:p-6 text-white mb-6 sm:mb-8 shadow-lg shadow-teal-600/10 border border-teal-400/20 relative overflow-hidden transition-all duration-300">
                        <div 
                            onClick={() => setShowIdCard(!showIdCard)}
                            className="cursor-pointer flex items-center justify-between font-semibold select-none group"
                        >
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-xl sm:rounded-2xl bg-white/15 backdrop-blur-md flex items-center justify-center border border-white/20 group-hover:scale-105 transition-transform shrink-0">
                                    <CreditCard className="w-5 h-5 text-teal-100" />
                                </div>
                                <div className="min-w-0">
                                    <span className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
                                        My Health ID Card
                                        <span className="text-[10px] font-semibold bg-white/20 px-2 py-0.5 rounded-full text-teal-100 border border-white/20">Official</span>
                                    </span>
                                    <p className="text-xs text-teal-100/90 font-normal mt-0.5 truncate">
                                        {showIdCard ? 'Click to hide credential card' : 'Click to view & download your QR health credential'}
                                    </p>
                                </div>
                            </div>
                            <div className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center group-hover:bg-white/20 transition-colors shrink-0 ml-2">
                                {showIdCard ? <ChevronUp className="w-4 h-4 text-white" /> : <ChevronDown className="w-4 h-4 text-white" />}
                            </div>
                        </div>

                        {showIdCard && (
                            <div className="flex flex-col sm:flex-row items-center gap-5 sm:gap-6 mt-5 pt-5 border-t border-white/15">
                                <div className="bg-white p-3 rounded-2xl shadow-md shrink-0 border-2 border-teal-100">
                                    <QRCodeSVG value={`MEDLEDGER|${user.unique_id}|${user.name}`} size={120} />
                                </div>
                                <div className="text-center sm:text-left flex-1 min-w-0">
                                    <p className="text-teal-100 text-xs font-semibold tracking-wider uppercase mb-0.5">Health ID</p>
                                    <p className="text-2xl sm:text-3xl font-extrabold tracking-wider mb-1 font-mono">{user.unique_id}</p>
                                    <p className="text-teal-50 text-sm sm:text-base font-semibold">{user.name}</p>
                                    <p className="text-teal-200 text-xs sm:text-sm mt-1">Complete your profile with a doctor to see full details.</p>
                                    <div className="mt-3.5 flex justify-center sm:justify-start">
                                        <button
                                            onClick={() => downloadIdCard({
                                                name: user.name,
                                                roleLabel: 'Patient',
                                                uniqueId: user.unique_id!,
                                                qrData: `MEDLEDGER|${user.unique_id}|${user.name}`,
                                                filename: user.unique_id!,
                                            })}
                                            className="flex items-center gap-2 px-4 py-2 bg-white text-teal-800 hover:bg-teal-50 rounded-xl text-sm font-semibold transition-all shadow-sm active:scale-95 cursor-pointer"
                                        >
                                            <Download className="w-4 h-4 text-teal-600" /> Download ID Card
                                        </button>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {!patient && !user?.unique_id && (
                    <div className="bg-amber-50 border border-amber-200 rounded-2xl p-6 mb-8 text-amber-700 flex items-start gap-3">
                        <AlertTriangle className="w-6 h-6 text-amber-500 shrink-0 mt-0.5" />
                        <div>
                            <p className="font-semibold text-gray-900">No patient profile found</p>
                            <p className="text-sm text-amber-700 mt-0.5">Ask your doctor or clinic to register you in the MedLedger system.</p>
                        </div>
                    </div>
                )}

                {/* Tabs Bar (Mobile Responsive & Scrollable) */}
                <div className="w-full max-w-full overflow-x-auto no-scrollbar pb-1 mb-6">
                    <div className="inline-flex items-center gap-1.5 bg-white/90 backdrop-blur-sm rounded-2xl p-1.5 border border-teal-100 shadow-xs">
                        {([
                            { key: 'overview', label: 'Overview', icon: <LayoutDashboard className="w-4 h-4" /> },
                            { key: 'records', label: 'My Records', icon: <FileText className="w-4 h-4" /> },
                            { key: 'consent', label: 'Consent Requests', icon: <ShieldCheck className="w-4 h-4" /> },
                        ] as const).map((t) => (
                            <button 
                                key={t.key} 
                                onClick={() => setTab(t.key)}
                                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all whitespace-nowrap cursor-pointer ${tab === t.key ? 'bg-gradient-to-r from-teal-500 to-emerald-600 text-white shadow-sm shadow-teal-500/30' : 'text-gray-600 hover:text-gray-900 hover:bg-teal-50/60'}`}
                            >
                                {t.icon}
                                <span>{t.label}</span>
                            </button>
                        ))}
                    </div>
                </div>

                {/* Overview Tab */}
                {tab === 'overview' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div className="bg-white rounded-2xl border border-teal-100/80 p-5 sm:p-6 shadow-xs hover:shadow-md transition-shadow">
                            <div className="flex items-center justify-between mb-3">
                                <span className="text-xs uppercase font-bold tracking-wider text-teal-600 bg-teal-50 px-2.5 py-1 rounded-lg">Clinical</span>
                                <div className="w-10 h-10 rounded-xl bg-teal-50 flex items-center justify-center text-teal-600">
                                    <FileText className="w-5 h-5" />
                                </div>
                            </div>
                            <p className="text-sm font-medium text-gray-500">Total Medical Records</p>
                            <p className="text-3xl sm:text-4xl font-extrabold text-teal-600 mt-1">{records.length}</p>
                            <p className="text-xs text-gray-400 mt-2">Diagnosis, prescriptions & lab results</p>
                        </div>

                        <div className="bg-white rounded-2xl border border-teal-100/80 p-5 sm:p-6 shadow-xs hover:shadow-md transition-shadow">
                            <div className="flex items-center justify-between mb-3">
                                <span className="text-xs uppercase font-bold tracking-wider text-emerald-600 bg-emerald-50 px-2.5 py-1 rounded-lg">Security</span>
                                <div className="w-10 h-10 rounded-xl bg-emerald-50 flex items-center justify-center text-emerald-600">
                                    <Shield className="w-5 h-5" />
                                </div>
                            </div>
                            <p className="text-sm font-medium text-gray-500">Active Consents</p>
                            <p className="text-3xl sm:text-4xl font-extrabold text-emerald-600 mt-1">
                                {consents.filter((c) => c.status === 'APPROVED' && getTimeRemaining(c.expires_at) !== 'Expired').length}
                            </p>
                            <p className="text-xs text-gray-400 mt-2">Doctors with currently approved access</p>
                        </div>

                        <div className="bg-white rounded-2xl border border-teal-100/80 p-5 sm:p-6 shadow-xs hover:shadow-md transition-shadow">
                            <div className="flex items-center justify-between mb-3">
                                <span className="text-xs uppercase font-bold tracking-wider text-amber-600 bg-amber-50 px-2.5 py-1 rounded-lg">Requests</span>
                                <div className="w-10 h-10 rounded-xl bg-amber-50 flex items-center justify-center text-amber-600">
                                    <Clock className="w-5 h-5" />
                                </div>
                            </div>
                            <p className="text-sm font-medium text-gray-500">Pending Requests</p>
                            <p className="text-3xl sm:text-4xl font-extrabold text-amber-600 mt-1">
                                {consents.filter((c) => c.status === 'PENDING').length}
                            </p>
                            <p className="text-xs text-gray-400 mt-2">Waiting for your approval with OTP</p>
                        </div>
                    </div>
                )}

                {/* Records Tab */}
                {tab === 'records' && (
                    <div className="space-y-3">
                        {records.length === 0 && (
                            <div className="bg-white rounded-2xl border border-teal-100 p-12 text-center">
                                <div className="w-12 h-12 rounded-2xl bg-teal-50 text-teal-600 flex items-center justify-center mx-auto mb-3">
                                    <FileText className="w-6 h-6" />
                                </div>
                                <h3 className="text-base font-semibold text-gray-900">No medical records yet</h3>
                                <p className="text-sm text-gray-500 mt-1 max-w-sm mx-auto">
                                    When doctors examine you or prescribe medications, your records will securely appear here.
                                </p>
                            </div>
                        )}
                        {records.map((r) => (
                            <div key={r.id} className="bg-white rounded-2xl border border-teal-100/80 p-4 sm:p-5 hover:shadow-md transition-all">
                                <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                                            <span className={`text-xs font-bold px-2.5 py-1 rounded-lg ${recordTypeColors[r.type] || 'bg-gray-100 text-gray-700'}`}>{r.type}</span>
                                            <span className="text-xs text-gray-400 font-medium">📅 {r.record_date}</span>
                                        </div>
                                        <h3 className="font-bold text-gray-900 text-base sm:text-lg">{r.title}</h3>
                                        {r.description && <p className="text-sm text-gray-600 mt-1 leading-relaxed">{r.description}</p>}
                                        <p className="text-xs text-gray-400 mt-2 font-medium">
                                            {drName(r.doctor_name)}{r.hospital_name ? ` · ${r.hospital_name}` : ''} · {new Date(r.created_at).toLocaleString()}
                                        </p>
                                        {r.medicines && r.medicines.length > 0 && (
                                            <div className="mt-3 pt-2.5 border-t border-gray-100 space-y-1.5">
                                                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Prescriptions:</p>
                                                <div className="flex flex-wrap gap-2">
                                                    {r.medicines.map((m, i) => (
                                                        <span key={i} className="inline-flex items-center gap-1.5 text-xs bg-slate-50 border border-slate-200/70 text-slate-700 px-2.5 py-1 rounded-lg">
                                                            💊 <strong className="font-semibold">{m.name}</strong> — {m.dosage} ({m.duration})
                                                        </span>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                        {r.attachment_url && (
                                            <div className="mt-3.5">
                                                {(r.attachment_url as string).toLowerCase().match(/\.(jpeg|jpg|gif|png)$/) != null ? (
                                                    <a href={r.attachment_url as string} target="_blank" rel="noreferrer" className="inline-block">
                                                        <img src={r.attachment_url as string} alt="Medical Attachment" className="max-h-36 rounded-xl border border-gray-200 object-cover hover:opacity-90 transition-opacity" />
                                                    </a>
                                                ) : (
                                                    <a href={r.attachment_url as string} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 px-3.5 py-1.5 bg-gray-50 text-gray-700 rounded-xl text-sm font-semibold hover:bg-gray-100 transition-colors border border-gray-200">
                                                        <Download className="w-4 h-4 text-gray-500" /> Download Document
                                                    </a>
                                                )}
                                            </div>
                                        )}
                                        <div className="mt-3.5 pt-2.5 border-t border-teal-50 flex items-center justify-between flex-wrap gap-2">
                                            <button
                                                type="button"
                                                onClick={() => setSelectedBlockchainRecord(r)}
                                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 transition cursor-pointer"
                                            >
                                                <ShieldCheck className="w-3.5 h-3.5 text-purple-600" />
                                                <span>Polygon Blockchain Proof</span>
                                            </button>
                                            {r.blockchain_tx_hash && (
                                                <a
                                                    href={r.explorer_url || `https://amoy.polygonscan.com/tx/${r.blockchain_tx_hash}`}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    className="text-[11px] text-purple-600 hover:text-purple-800 font-mono underline flex items-center gap-1"
                                                >
                                                    Tx: {r.blockchain_tx_hash.slice(0, 8)}...{r.blockchain_tx_hash.slice(-6)} ↗
                                                </a>
                                            )}
                                        </div>
                                    </div>
                                    <ChevronRight className="w-5 h-5 text-gray-300 shrink-0 hidden sm:block" />
                                </div>
                            </div>
                        ))}
                    </div>
                )}

                {/* Consent Tab */}
                {tab === 'consent' && (
                    <div className="space-y-3">
                        {consents.length === 0 && (
                            <div className="bg-white rounded-2xl border border-teal-100 p-12 text-center">
                                <div className="w-12 h-12 rounded-2xl bg-teal-50 text-teal-600 flex items-center justify-center mx-auto mb-3">
                                    <ShieldCheck className="w-6 h-6" />
                                </div>
                                <h3 className="text-base font-semibold text-gray-900">No consent requests</h3>
                                <p className="text-sm text-gray-500 mt-1 max-w-sm mx-auto">
                                    When a doctor searches your Health ID, they request your temporary consent to access your medical records.
                                </p>
                            </div>
                        )}
                        {consents.map((c) => (
                            <div key={c.id} className="bg-white rounded-2xl border border-teal-100/80 p-4 sm:p-5 shadow-xs">
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
                                    <div>
                                        <p className="font-bold text-gray-900 text-base">{drName(c.requester_name)}</p>
                                        <p className="text-sm text-gray-600 mt-0.5">{c.purpose}</p>
                                        {c.status === 'PENDING' && (
                                            <p className="text-xs text-amber-600 mt-1 font-semibold">Requested Duration: {c.duration} mins</p>
                                        )}
                                    </div>
                                    <span className={`text-xs font-bold px-3 py-1 rounded-xl self-start sm:self-auto ${
                                        c.status === 'APPROVED' && getTimeRemaining(c.expires_at) !== 'Expired' ? 'bg-emerald-100 text-emerald-800' :
                                        c.status === 'PENDING' ? 'bg-amber-100 text-amber-800' :
                                        c.status === 'REVOKED' || c.status === 'DENIED' ? 'bg-red-100 text-red-700' :
                                        'bg-gray-100 text-gray-700'
                                    }`}>
                                        {c.status === 'APPROVED' && getTimeRemaining(c.expires_at) === 'Expired' ? 'EXPIRED' : c.status}
                                    </span>
                                </div>

                                {c.status === 'PENDING' && (
                                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 mt-3 pt-3 border-t border-gray-100">
                                        <input 
                                            type="text" 
                                            placeholder="Enter OTP (e.g. 123456)"
                                            value={otpInput[c.id] || ''}
                                            onChange={(e) => setOtpInput({ ...otpInput, [c.id]: e.target.value })}
                                            disabled={processingConsent.has(c.id)}
                                            className="px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm flex-1 min-w-0 focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:opacity-50" 
                                        />

                                        <div className="flex items-center gap-2">
                                            <select
                                                className="px-3 py-2.5 bg-white border border-gray-200 rounded-xl text-sm text-gray-700 outline-none focus:ring-2 focus:ring-teal-500 disabled:opacity-50 flex-1 sm:flex-initial"
                                                value={approvalDurations[c.id] || c.duration}
                                                onChange={(e) => setApprovalDurations({ ...approvalDurations, [c.id]: Number(e.target.value) })}
                                                disabled={processingConsent.has(c.id)}
                                            >
                                                <option value={15}>15 min</option>
                                                <option value={30}>30 min</option>
                                                <option value={45}>45 min</option>
                                                <option value={60}>1 hour</option>
                                            </select>

                                            <button 
                                                onClick={() => approveConsent(c.id, c.duration)}
                                                disabled={processingConsent.has(c.id)}
                                                className="px-4 py-2.5 bg-gradient-to-r from-teal-500 to-emerald-600 text-white rounded-xl text-sm font-semibold hover:from-teal-600 hover:to-emerald-700 transition-all shadow-sm disabled:opacity-50 cursor-pointer flex-1 sm:flex-initial"
                                            >
                                                {processingConsent.has(c.id) ? '...' : 'Approve'}
                                            </button>
                                            <button 
                                                onClick={() => denyConsent(c.id)}
                                                disabled={processingConsent.has(c.id)}
                                                className="px-4 py-2.5 bg-red-50 text-red-600 hover:bg-red-100 rounded-xl text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                                            >
                                                {processingConsent.has(c.id) ? '...' : 'Deny'}
                                            </button>
                                        </div>
                                    </div>
                                )}

                                {c.status === 'APPROVED' && getTimeRemaining(c.expires_at) !== 'Expired' && (
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mt-3 pt-3 border-t border-gray-100">
                                        <div>
                                            <p className="text-xs text-gray-400">
                                                Granted: {c.granted_at ? new Date(c.granted_at).toLocaleDateString() : 'N/A'}
                                            </p>
                                            {c.expires_at && (
                                                <p className="text-xs font-semibold mt-0.5 text-amber-600 flex items-center gap-1">
                                                    ⏱ Expires in: {getTimeRemaining(c.expires_at)}
                                                </p>
                                            )}
                                        </div>
                                        <button 
                                            onClick={() => revokeConsent(c.id)}
                                            className="px-4 py-2 bg-red-50 text-red-600 hover:bg-red-100 rounded-xl text-sm font-semibold transition-colors self-start sm:self-auto cursor-pointer"
                                        >
                                            Revoke Access
                                        </button>
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                )}
            </div>
            <LogoutModal isOpen={showLogoutModal} onClose={() => setShowLogoutModal(false)} onConfirm={logout} />
            <BlockchainProofModal isOpen={!!selectedBlockchainRecord} onClose={() => setSelectedBlockchainRecord(null)} record={selectedBlockchainRecord} />
            <LiveToast toast={liveToast} onClose={() => setLiveToast(null)} />
        </div>
    );
}
