import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../api';
import { Heart, LogOut, Users, FileText, Clock, CreditCard, Download } from 'lucide-react';
import { downloadIdCard } from '../utils/downloadIdCard';
import { QRCodeSVG } from 'qrcode.react';
import LogoutModal from '../components/LogoutModal';

interface Doctor { id: string; name: string; email: string; specialization: string; license_number: string; }
interface LogEntry { id: string; accessor_role: string; action: string; resource_type: string; details: string; timestamp: string; }

export default function AdminDashboard() {
    const { user, logout } = useAuth();
    const [showLogoutModal, setShowLogoutModal] = useState(false);
    const [tab, setTab] = useState<'doctors' | 'logs' | 'stats'>(
        (localStorage.getItem('adminTab') as any) || 'doctors'
    );
    useEffect(() => { localStorage.setItem('adminTab', tab); }, [tab]);
    const [doctors, setDoctors] = useState<Doctor[]>([]);
    const [logs, setLogs] = useState<LogEntry[]>([]);
    const [analytics, setAnalytics] = useState<Record<string, number>>({});

    useEffect(() => { loadAll(); }, []);

    const loadAll = async () => {
        try {
            const [docRes, logRes, anaRes] = await Promise.all([
                api.get('/admin/doctors').catch(() => ({ data: [] })),
                api.get('/admin/logs').catch(() => ({ data: [] })),
                api.get('/admin/analytics').catch(() => ({ data: {} })),
            ]);
            setDoctors(docRes.data);
            setLogs(logRes.data);
            setAnalytics(anaRes.data);
        } catch { /* silent */ }
    };

    return (
        <div className="min-h-screen bg-gradient-to-br from-teal-50 via-white to-emerald-50">
            <nav className="flex items-center justify-between px-6 py-4 bg-white/80 backdrop-blur-md border-b border-teal-100">
                <div className="flex items-center gap-2">
                    <div className="w-9 h-9 bg-gradient-to-br from-teal-500 to-emerald-600 rounded-xl flex items-center justify-center"><Heart className="w-5 h-5 text-white" /></div>
                    <span className="text-xl font-bold bg-gradient-to-r from-teal-600 to-emerald-600 bg-clip-text text-transparent">MedLedger</span>
                </div>
                <div className="flex items-center gap-3">
                    <span className="text-sm text-gray-600">🏥 {user?.name}</span>
                    <button onClick={() => setShowLogoutModal(true)} className="p-2 text-gray-400 hover:text-red-500"><LogOut className="w-5 h-5" /></button>
                </div>
            </nav>

            <div className="max-w-5xl mx-auto px-6 py-8">
                <h1 className="text-2xl font-bold text-gray-900 mb-1">Hospital Admin</h1>
                <p className="text-gray-500 mb-6">Manage doctors and monitor access</p>

                {/* Admin ID Card */}
                {user?.unique_id && (
                    <details className="bg-gradient-to-r from-teal-500 to-emerald-600 rounded-2xl p-6 text-white mb-8">
                        <summary className="cursor-pointer flex items-center gap-2 font-semibold">
                            <CreditCard className="w-5 h-5" /> My Admin ID Card
                        </summary>
                        <div className="flex flex-col md:flex-row items-center gap-6 mt-4">
                            <div className="bg-white p-3 rounded-xl">
                                <QRCodeSVG value={`MEDLEDGER|ADM|${user.unique_id}|${user.name}`} size={120} />
                            </div>
                            <div className="text-center md:text-left flex-1">
                                <p className="text-teal-100 text-sm font-medium">Admin ID</p>
                                <p className="text-3xl font-bold tracking-wider mb-2">{user.unique_id}</p>
                                <p className="text-teal-100">{user.name} · Hospital Admin</p>
                                <button
                                    onClick={() => downloadIdCard({
                                        name: user.name,
                                        roleLabel: 'Hospital Admin',
                                        uniqueId: user.unique_id!,
                                        subtitle: 'Hospital Administrator',
                                        qrData: `MEDLEDGER|ADM|${user.unique_id}|${user.name}`,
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
                    {(['doctors', 'logs', 'stats'] as const).map((t) => (
                        <button key={t} onClick={() => setTab(t)}
                            className={`px-5 py-2 rounded-lg text-sm font-medium capitalize transition-all ${tab === t ? 'bg-teal-500 text-white shadow-md' : 'text-gray-600 hover:bg-teal-50'}`}>
                            {t}
                        </button>
                    ))}
                </div>

                {tab === 'doctors' && (
                    <div className="bg-white rounded-2xl border border-teal-100 overflow-hidden">
                        <table className="w-full text-sm">
                            <thead className="bg-gray-50 border-b border-gray-200">
                                <tr>
                                    <th className="text-left px-6 py-3 font-semibold text-gray-700">Name</th>
                                    <th className="text-left px-6 py-3 font-semibold text-gray-700">Email</th>
                                    <th className="text-left px-6 py-3 font-semibold text-gray-700">Specialization</th>
                                    <th className="text-left px-6 py-3 font-semibold text-gray-700">License</th>
                                </tr>
                            </thead>
                            <tbody>
                                {doctors.map((d) => (
                                    <tr key={d.id} className="border-b border-gray-100 hover:bg-gray-50">
                                        <td className="px-6 py-3 font-medium text-gray-900">{d.name}</td>
                                        <td className="px-6 py-3 text-gray-500">{d.email}</td>
                                        <td className="px-6 py-3 text-gray-500">{d.specialization || '—'}</td>
                                        <td className="px-6 py-3 text-gray-400 font-mono text-xs">{d.license_number || '—'}</td>
                                    </tr>
                                ))}
                                {doctors.length === 0 && <tr><td colSpan={4} className="px-6 py-8 text-center text-gray-400">No doctors registered</td></tr>}
                            </tbody>
                        </table>
                    </div>
                )}

                {tab === 'logs' && (
                    <div className="space-y-2">
                        {logs.map((l) => (
                            <div key={l.id} className="bg-white rounded-xl border border-teal-100 p-4 flex items-center gap-4">
                                <Clock className="w-4 h-4 text-gray-400 shrink-0" />
                                <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-2">
                                        <span className="text-xs font-semibold px-2 py-0.5 rounded-lg bg-gray-100 text-gray-600">{l.action}</span>
                                        <span className="text-xs text-gray-400">{l.accessor_role}</span>
                                    </div>
                                    <p className="text-sm text-gray-600 truncate">{l.details}</p>
                                </div>
                                <span className="text-xs text-gray-400 shrink-0">{new Date(l.timestamp).toLocaleString()}</span>
                            </div>
                        ))}
                        {logs.length === 0 && <p className="text-gray-400 text-center py-12">No access logs yet</p>}
                    </div>
                )}

                {tab === 'stats' && (
                    <div className="grid md:grid-cols-3 gap-4">
                        <div className="bg-white rounded-2xl border border-teal-100 p-6">
                            <Users className="w-6 h-6 text-teal-500 mb-2" />
                            <p className="text-sm text-gray-500">Total Doctors</p>
                            <p className="text-3xl font-bold text-gray-900">{analytics.total_doctors || 0}</p>
                        </div>
                        <div className="bg-white rounded-2xl border border-teal-100 p-6">
                            <Heart className="w-6 h-6 text-emerald-500 mb-2" />
                            <p className="text-sm text-gray-500">Total Patients</p>
                            <p className="text-3xl font-bold text-gray-900">{analytics.total_patients || 0}</p>
                        </div>
                        <div className="bg-white rounded-2xl border border-teal-100 p-6">
                            <FileText className="w-6 h-6 text-blue-500 mb-2" />
                            <p className="text-sm text-gray-500">Access Events</p>
                            <p className="text-3xl font-bold text-gray-900">{analytics.total_access_events || 0}</p>
                        </div>
                    </div>
                )}
            </div>
            <LogoutModal isOpen={showLogoutModal} onClose={() => setShowLogoutModal(false)} onConfirm={logout} />
        </div>
    );
}
