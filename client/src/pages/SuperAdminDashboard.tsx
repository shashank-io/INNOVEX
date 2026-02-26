import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../api';
import type { Hospital, PlatformAnalytics } from '../types';
import { Heart, LogOut, Building2, Users, FileText, Shield, Check, CreditCard, Download } from 'lucide-react';
import { downloadIdCard } from '../utils/downloadIdCard';
import { QRCodeSVG } from 'qrcode.react';
import LogoutModal from '../components/LogoutModal';

export default function SuperAdminDashboard() {
    const { user, logout } = useAuth();
    const [showLogoutModal, setShowLogoutModal] = useState(false);
    const [tab, setTab] = useState<'analytics' | 'hospitals' | 'audit'>(
        (localStorage.getItem('superAdminTab') as any) || 'analytics'
    );
    useEffect(() => { localStorage.setItem('superAdminTab', tab); }, [tab]);
    const [analytics, setAnalytics] = useState<PlatformAnalytics | null>(null);
    const [hospitals, setHospitals] = useState<Hospital[]>([]);
    const [logs, setLogs] = useState<Record<string, unknown>[]>([]);

    useEffect(() => { loadAll(); }, []);

    const loadAll = async () => {
        try {
            const [anaRes, hosRes, logRes] = await Promise.all([
                api.get('/super/analytics').catch(() => ({ data: null })),
                api.get('/super/hospitals').catch(() => ({ data: [] })),
                api.get('/super/audit-logs').catch(() => ({ data: [] })),
            ]);
            setAnalytics(anaRes.data);
            setHospitals(hosRes.data);
            setLogs(logRes.data);
        } catch { /* silent */ }
    };

    const approveHospital = async (id: string) => {
        try {
            await api.post(`/super/hospitals/${id}/approve`);
            loadAll();
        } catch { alert('Failed'); }
    };

    return (
        <div className="min-h-screen bg-gradient-to-br from-teal-50 via-white to-emerald-50">
            <nav className="flex items-center justify-between px-6 py-4 bg-white/80 backdrop-blur-md border-b border-teal-100">
                <div className="flex items-center gap-2">
                    <div className="w-9 h-9 bg-gradient-to-br from-teal-500 to-emerald-600 rounded-xl flex items-center justify-center"><Heart className="w-5 h-5 text-white" /></div>
                    <span className="text-xl font-bold bg-gradient-to-r from-teal-600 to-emerald-600 bg-clip-text text-transparent">MedLedger</span>
                </div>
                <div className="flex items-center gap-3">
                    <span className="text-sm text-gray-600">🏛 {user?.name}</span>
                    <button onClick={() => setShowLogoutModal(true)} className="p-2 text-gray-400 hover:text-red-500"><LogOut className="w-5 h-5" /></button>
                </div>
            </nav>

            <div className="max-w-5xl mx-auto px-6 py-8">
                <h1 className="text-2xl font-bold text-gray-900 mb-1">Super Admin</h1>
                <p className="text-gray-500 mb-6">Platform-wide management</p>

                {/* Super Admin ID Card */}
                {user?.unique_id && (
                    <details className="bg-gradient-to-r from-teal-500 to-emerald-600 rounded-2xl p-6 text-white mb-8">
                        <summary className="cursor-pointer flex items-center gap-2 font-semibold">
                            <CreditCard className="w-5 h-5" /> My Super Admin ID Card
                        </summary>
                        <div className="flex flex-col md:flex-row items-center gap-6 mt-4">
                            <div className="bg-white p-3 rounded-xl">
                                <QRCodeSVG value={`MEDLEDGER|SUP|${user.unique_id}|${user.name}`} size={120} />
                            </div>
                            <div className="text-center md:text-left flex-1">
                                <p className="text-teal-100 text-sm font-medium">Super Admin ID</p>
                                <p className="text-3xl font-bold tracking-wider mb-2">{user.unique_id}</p>
                                <p className="text-teal-100">{user.name} · Platform Administrator</p>
                                <button
                                    onClick={() => downloadIdCard({
                                        name: user.name,
                                        roleLabel: 'Super Admin',
                                        uniqueId: user.unique_id!,
                                        subtitle: 'Platform Administrator',
                                        qrData: `MEDLEDGER|SUP|${user.unique_id}|${user.name}`,
                                        filename: user.unique_id!,
                                    })}
                                    className="mt-3 flex items-center gap-2 px-4 py-2 bg-white/20 hover:bg-white/30 rounded-xl text-sm font-medium transition-colors"
                                >
                                    <Download className="w-4 h-4" /> Download ID Card
                                </button>
                            </div>
                        </div>
                    </details>
                )}

                <div className="flex gap-1 bg-white rounded-xl p-1 border border-teal-100 mb-6 w-fit">
                    {(['analytics', 'hospitals', 'audit'] as const).map((t) => (
                        <button key={t} onClick={() => setTab(t)}
                            className={`px-5 py-2 rounded-lg text-sm font-medium capitalize transition-all ${tab === t ? 'bg-teal-500 text-white shadow-md' : 'text-gray-600 hover:bg-teal-50'}`}>
                            {t}
                        </button>
                    ))}
                </div>

                {tab === 'analytics' && analytics && (
                    <div>
                        <div className="grid md:grid-cols-4 gap-4 mb-6">
                            {[
                                { icon: <Users className="w-6 h-6 text-teal-500" />, label: 'Total Users', value: analytics.total_users },
                                { icon: <Heart className="w-6 h-6 text-emerald-500" />, label: 'Patients', value: analytics.total_patients },
                                { icon: <Building2 className="w-6 h-6 text-blue-500" />, label: 'Hospitals', value: analytics.total_hospitals },
                                { icon: <FileText className="w-6 h-6 text-purple-500" />, label: 'Records', value: analytics.total_records },
                            ].map((s, i) => (
                                <div key={i} className="bg-white rounded-2xl border border-teal-100 p-6">
                                    {s.icon}
                                    <p className="text-sm text-gray-500 mt-2">{s.label}</p>
                                    <p className="text-3xl font-bold text-gray-900">{s.value}</p>
                                </div>
                            ))}
                        </div>

                        <div className="bg-white rounded-2xl border border-teal-100 p-6">
                            <h3 className="font-semibold text-gray-900 mb-4">Role Breakdown</h3>
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                                {Object.entries(analytics.role_breakdown || {}).map(([role, count]) => (
                                    <div key={role} className="bg-gray-50 rounded-xl p-4 text-center">
                                        <p className="text-2xl font-bold text-teal-600">{count}</p>
                                        <p className="text-xs text-gray-500 mt-1">{role.replace('_', ' ')}</p>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                )}

                {tab === 'hospitals' && (
                    <div className="space-y-3">
                        {hospitals.map((h) => (
                            <div key={h.id} className="bg-white rounded-xl border border-teal-100 p-5 flex items-center justify-between">
                                <div>
                                    <div className="flex items-center gap-2">
                                        <Building2 className="w-5 h-5 text-gray-400" />
                                        <span className="font-semibold text-gray-900">{h.name}</span>
                                        {h.is_approved ? (
                                            <span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full flex items-center gap-1"><Check className="w-3 h-3" /> Approved</span>
                                        ) : (
                                            <span className="text-xs bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full">Pending</span>
                                        )}
                                    </div>
                                    <p className="text-sm text-gray-500 mt-1">Reg: {h.registration_number} · {h.address?.city || 'N/A'}</p>
                                </div>
                                {!h.is_approved && (
                                    <button onClick={() => approveHospital(h.id)}
                                        className="px-4 py-2 bg-teal-500 text-white rounded-xl text-sm font-medium hover:bg-teal-600">Approve</button>
                                )}
                            </div>
                        ))}
                        {hospitals.length === 0 && <p className="text-gray-400 text-center py-12">No hospitals registered</p>}
                    </div>
                )}

                {tab === 'audit' && (
                    <div className="space-y-2">
                        {logs.slice(0, 50).map((l, i) => (
                            <div key={i} className="bg-white rounded-xl border border-teal-100 p-4 flex items-center gap-4">
                                <Shield className="w-4 h-4 text-gray-400 shrink-0" />
                                <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-2">
                                        <span className="text-xs font-semibold px-2 py-0.5 rounded-lg bg-gray-100 text-gray-600">{l.action as string}</span>
                                        <span className="text-xs text-gray-400">{l.accessor_role as string}</span>
                                    </div>
                                    <p className="text-sm text-gray-600 truncate">{l.details as string}</p>
                                </div>
                                <span className="text-xs text-gray-400 shrink-0">{new Date(l.timestamp as string).toLocaleString()}</span>
                            </div>
                        ))}
                        {logs.length === 0 && <p className="text-gray-400 text-center py-12">No audit logs yet</p>}
                    </div>
                )}
            </div>
            <LogoutModal isOpen={showLogoutModal} onClose={() => setShowLogoutModal(false)} onConfirm={logout} />
        </div>
    );
}
