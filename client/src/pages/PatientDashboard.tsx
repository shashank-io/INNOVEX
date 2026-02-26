import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../api';
import type { Patient, MedicalRecord, Consent } from '../types';
import { QRCodeSVG } from 'qrcode.react';
import { Heart, Shield, Clock, FileText, AlertTriangle, LogOut, ChevronRight, Download } from 'lucide-react';
import LogoutModal from '../components/LogoutModal';
import { downloadIdCard } from '../utils/downloadIdCard';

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
    const [patient, setPatient] = useState<Patient | null>(null);
    const [records, setRecords] = useState<MedicalRecord[]>([]);
    const [consents, setConsents] = useState<Consent[]>([]);
    const [tab, setTab] = useState<'overview' | 'records' | 'consent'>(
        (localStorage.getItem('patientTab') as any) || 'overview'
    );
    useEffect(() => { localStorage.setItem('patientTab', tab); }, [tab]);
    const [otpInput, setOtpInput] = useState<Record<string, string>>({});
    const [processingConsent, setProcessingConsent] = useState<Set<string>>(new Set());
    const [approvalDurations, setApprovalDurations] = useState<Record<string, number>>({});
    const [, setTick] = useState(0);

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
        <div className="min-h-screen bg-gradient-to-br from-teal-50 via-white to-emerald-50">
            {/* Top Bar */}
            <nav className="flex items-center justify-between px-6 py-4 bg-white/80 backdrop-blur-md border-b border-teal-100">
                <div className="flex items-center gap-2">
                    <div className="w-9 h-9 bg-gradient-to-br from-teal-500 to-emerald-600 rounded-xl flex items-center justify-center">
                        <Heart className="w-5 h-5 text-white" />
                    </div>
                    <span className="text-xl font-bold bg-gradient-to-r from-teal-600 to-emerald-600 bg-clip-text text-transparent">MedLedger</span>
                </div>
                <div className="flex items-center gap-3">
                    <span className="text-sm text-gray-600">👤 {user?.name}</span>
                    <button onClick={() => setShowLogoutModal(true)} className="p-2 text-gray-400 hover:text-red-500 transition-colors"><LogOut className="w-5 h-5" /></button>
                </div>
            </nav>

            <div className="max-w-5xl mx-auto px-6 py-8">
                {/* Welcome */}
                <h1 className="text-2xl font-bold text-gray-900 mb-1">Welcome, {user?.name}</h1>
                <p className="text-gray-500 mb-6">Patient Dashboard</p>

                {/* Health ID Card */}
                {patient && (
                    <div className="bg-gradient-to-r from-teal-500 to-emerald-600 rounded-2xl p-6 text-white mb-8 flex flex-col md:flex-row items-center gap-6">
                        <div className="bg-white p-3 rounded-xl">
                            <QRCodeSVG value={`MEDLEDGER|${patient.health_id}|${patient.name}`} size={120} />
                        </div>
                        <div className="text-center md:text-left flex-1">
                            <p className="text-teal-100 text-sm font-medium">Health ID</p>
                            <p className="text-3xl font-bold tracking-wider mb-2">{patient.health_id}</p>
                            <p className="text-teal-100">{patient.name} · {patient.gender} · {patient.blood_group}</p>
                            {patient.allergies.length > 0 && (
                                <div className="flex items-center gap-1 mt-2 text-amber-200">
                                    <AlertTriangle className="w-4 h-4" />
                                    <span className="text-sm">Allergies: {patient.allergies.join(', ')}</span>
                                </div>
                            )}
                            <button
                                onClick={() => downloadIdCard({
                                    name: patient.name,
                                    roleLabel: 'Patient',
                                    uniqueId: patient.health_id,
                                    subtitle: `${patient.gender} · ${patient.blood_group}`,
                                    qrData: `MEDLEDGER|${patient.health_id}|${patient.name}`,
                                    filename: patient.health_id,
                                })}
                                className="mt-3 flex items-center gap-2 px-4 py-2 bg-white/20 hover:bg-white/30 rounded-xl text-sm font-medium transition-colors"
                            >
                                <Download className="w-4 h-4" /> Download ID Card
                            </button>
                        </div>
                    </div>
                )}

                {!patient && user?.unique_id && (
                    <div className="bg-gradient-to-r from-teal-500 to-emerald-600 rounded-2xl p-6 text-white mb-8 flex flex-col md:flex-row items-center gap-6">
                        <div className="bg-white p-3 rounded-xl">
                            <QRCodeSVG value={`MEDLEDGER|${user.unique_id}|${user.name}`} size={120} />
                        </div>
                        <div className="text-center md:text-left flex-1">
                            <p className="text-teal-100 text-sm font-medium">Health ID</p>
                            <p className="text-3xl font-bold tracking-wider mb-2">{user.unique_id}</p>
                            <p className="text-teal-100">{user.name}</p>
                            <p className="text-teal-200 text-sm mt-2">Complete your profile with a doctor to see full details.</p>
                            <button
                                onClick={() => downloadIdCard({
                                    name: user.name,
                                    roleLabel: 'Patient',
                                    uniqueId: user.unique_id!,
                                    qrData: `MEDLEDGER|${user.unique_id}|${user.name}`,
                                    filename: user.unique_id!,
                                })}
                                className="mt-3 flex items-center gap-2 px-4 py-2 bg-white/20 hover:bg-white/30 rounded-xl text-sm font-medium transition-colors"
                            >
                                <Download className="w-4 h-4" /> Download ID Card
                            </button>
                        </div>
                    </div>
                )}

                {!patient && !user?.unique_id && (
                    <div className="bg-amber-50 border border-amber-200 rounded-2xl p-6 mb-8 text-amber-700">
                        <AlertTriangle className="w-6 h-6 mb-2" />
                        <p className="font-semibold">No patient profile found</p>
                        <p className="text-sm">Ask your doctor to register you in the MedLedger system.</p>
                    </div>
                )}

                {/* Tabs */}
                <div className="flex gap-1 bg-white rounded-xl p-1 border border-teal-100 mb-6 w-fit">
                    {(['overview', 'records', 'consent'] as const).map((t) => (
                        <button key={t} onClick={() => setTab(t)}
                            className={`px-5 py-2 rounded-lg text-sm font-medium transition-all capitalize ${tab === t ? 'bg-teal-500 text-white shadow-md' : 'text-gray-600 hover:bg-teal-50'}`}>
                            {t}
                        </button>
                    ))}
                </div>

                {/* Overview Tab */}
                {tab === 'overview' && (
                    <div className="grid md:grid-cols-3 gap-4">
                        <div className="bg-white rounded-2xl border border-teal-100 p-6">
                            <div className="flex items-center gap-3 mb-2">
                                <FileText className="w-5 h-5 text-teal-500" />
                                <span className="font-semibold text-gray-900">Total Records</span>
                            </div>
                            <p className="text-3xl font-bold text-teal-600">{records.length}</p>
                        </div>
                        <div className="bg-white rounded-2xl border border-teal-100 p-6">
                            <div className="flex items-center gap-3 mb-2">
                                <Shield className="w-5 h-5 text-emerald-500" />
                                <span className="font-semibold text-gray-900">Active Consents</span>
                            </div>
                            <p className="text-3xl font-bold text-emerald-600">
                                {consents.filter((c) => c.status === 'APPROVED' && getTimeRemaining(c.expires_at) !== 'Expired').length}
                            </p>
                        </div>
                        <div className="bg-white rounded-2xl border border-teal-100 p-6">
                            <div className="flex items-center gap-3 mb-2">
                                <Clock className="w-5 h-5 text-amber-500" />
                                <span className="font-semibold text-gray-900">Pending Requests</span>
                            </div>
                            <p className="text-3xl font-bold text-amber-600">{consents.filter((c) => c.status === 'PENDING').length}</p>
                        </div>
                    </div>
                )}

                {/* Records Tab */}
                {tab === 'records' && (
                    <div className="space-y-3">
                        {records.length === 0 && <p className="text-gray-500 text-center py-12">No medical records yet</p>}
                        {records.map((r) => (
                            <div key={r.id} className="bg-white rounded-xl border border-teal-100 p-5 hover:shadow-md transition-shadow">
                                <div className="flex items-start justify-between">
                                    <div>
                                        <div className="flex items-center gap-2 mb-1">
                                            <span className={`text-xs font-semibold px-2.5 py-1 rounded-lg ${recordTypeColors[r.type] || 'bg-gray-100 text-gray-700'}`}>{r.type}</span>
                                            <span className="text-xs text-gray-400">{r.record_date}</span>
                                        </div>
                                        <h3 className="font-semibold text-gray-900">{r.title}</h3>
                                        {r.description && <p className="text-sm text-gray-500 mt-1">{r.description}</p>}
                                        <p className="text-xs text-gray-400 mt-2">{drName(r.doctor_name)}{r.hospital_name ? ` · ${r.hospital_name}` : ''} · {new Date(r.created_at).toLocaleString()}</p>
                                        {r.medicines.length > 0 && (
                                            <div className="mt-2 space-y-1">
                                                {r.medicines.map((m, i) => (
                                                    <p key={i} className="text-sm text-gray-600">💊 {m.name} — {m.dosage} for {m.duration}</p>
                                                ))}
                                            </div>
                                        )}
                                        {r.attachment_url && (
                                            <div className="mt-3">
                                                {(r.attachment_url as string).toLowerCase().match(/\.(jpeg|jpg|gif|png)$/) != null ? (
                                                    <a href={r.attachment_url as string} target="_blank" rel="noreferrer">
                                                        <img src={r.attachment_url as string} alt="Medical Attachment" className="max-h-32 rounded-lg border border-gray-200 object-cover hover:opacity-90 transition-opacity" />
                                                    </a>
                                                ) : (
                                                    <a href={r.attachment_url as string} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 px-3 py-1.5 bg-gray-50 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-100 transition-colors border border-gray-200">
                                                        <Download className="w-4 h-4" /> Download File
                                                    </a>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                    <ChevronRight className="w-5 h-5 text-gray-300" />
                                </div>
                            </div>
                        ))}
                    </div>
                )}

                {/* Consent Tab */}
                {tab === 'consent' && (
                    <div className="space-y-3">
                        {consents.length === 0 && <p className="text-gray-500 text-center py-12">No consent requests</p>}
                        {consents.map((c) => (
                            <div key={c.id} className="bg-white rounded-xl border border-teal-100 p-5">
                                <div className="flex items-center justify-between mb-2">
                                    <div>
                                        <p className="font-semibold text-gray-900">{drName(c.requester_name)}</p>
                                        <p className="text-sm text-gray-500">{c.purpose}</p>
                                        {c.status === 'PENDING' && (
                                            <p className="text-xs text-amber-600 mt-1 font-medium">Requested Duration: {c.duration} mins</p>
                                        )}
                                    </div>
                                    <span className={`text-xs font-semibold px-3 py-1 rounded-lg ${c.status === 'APPROVED' && getTimeRemaining(c.expires_at) !== 'Expired' ? 'bg-green-100 text-green-700' :
                                        c.status === 'PENDING' ? 'bg-amber-100 text-amber-700' :
                                            c.status === 'REVOKED' || c.status === 'DENIED' ? 'bg-red-100 text-red-700' :
                                                'bg-gray-100 text-gray-700'
                                        }`}>{c.status === 'APPROVED' && getTimeRemaining(c.expires_at) === 'Expired' ? 'EXPIRED' : c.status}</span>
                                </div>

                                {c.status === 'PENDING' && (
                                    <div className="flex items-center gap-2 mt-3 pt-3 border-t border-gray-100 flex-wrap">
                                        <input type="text" placeholder="Enter OTP (123456)"
                                            value={otpInput[c.id] || ''}
                                            onChange={(e) => setOtpInput({ ...otpInput, [c.id]: e.target.value })}
                                            disabled={processingConsent.has(c.id)}
                                            className="px-3 py-2 rounded-lg border border-gray-200 text-sm flex-1 min-w-[120px] disabled:opacity-50" />

                                        <select
                                            className="px-3 py-2 bg-white border border-gray-200 rounded-lg text-sm text-gray-700 outline-none focus:border-teal-500 disabled:opacity-50"
                                            value={approvalDurations[c.id] || c.duration}
                                            onChange={(e) => setApprovalDurations({ ...approvalDurations, [c.id]: Number(e.target.value) })}
                                            disabled={processingConsent.has(c.id)}
                                        >
                                            <option value={15}>15 min</option>
                                            <option value={30}>30 min</option>
                                            <option value={45}>45 min</option>
                                            <option value={60}>1 hour</option>
                                        </select>

                                        <button onClick={() => approveConsent(c.id, c.duration)}
                                            disabled={processingConsent.has(c.id)}
                                            className="px-4 py-2 bg-teal-500 text-white rounded-lg text-sm font-medium hover:bg-teal-600 transition-colors disabled:opacity-50">
                                            {processingConsent.has(c.id) ? '...' : 'Approve'}
                                        </button>
                                        <button onClick={() => denyConsent(c.id)}
                                            disabled={processingConsent.has(c.id)}
                                            className="px-4 py-2 bg-red-50 text-red-600 rounded-lg text-sm font-medium hover:bg-red-100 transition-colors disabled:opacity-50">
                                            {processingConsent.has(c.id) ? '...' : 'Deny'}
                                        </button>
                                    </div>
                                )}

                                {c.status === 'APPROVED' && getTimeRemaining(c.expires_at) !== 'Expired' && (
                                    <div className="flex items-center justify-between mt-3 pt-3 border-t border-gray-100">
                                        <div>
                                            <p className="text-xs text-gray-400">
                                                Granted: {c.granted_at ? new Date(c.granted_at).toLocaleDateString() : 'N/A'}
                                            </p>
                                            {c.expires_at && (
                                                <p className="text-xs font-medium mt-0.5 text-amber-600">
                                                    ⏱ Expires in: {getTimeRemaining(c.expires_at)}
                                                </p>
                                            )}
                                        </div>
                                        <button onClick={() => revokeConsent(c.id)}
                                            className="px-4 py-2 bg-red-50 text-red-600 rounded-lg text-sm font-medium hover:bg-red-100 transition-colors">Revoke Access</button>
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                )}
            </div>
            <LogoutModal isOpen={showLogoutModal} onClose={() => setShowLogoutModal(false)} onConfirm={logout} />
        </div>
    );
}
