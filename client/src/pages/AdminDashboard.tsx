import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../api';
import { Heart, LogOut, Users, FileText, Clock, CreditCard, Download, Search, Plus, X, ChevronDown, ChevronUp, ShieldCheck, Building2, Activity } from 'lucide-react';
import { downloadIdCard } from '../utils/downloadIdCard';
import { QRCodeSVG } from 'qrcode.react';
import LogoutModal from '../components/LogoutModal';
import { useLiveUpdates, type LiveEvent } from '../hooks/useLiveUpdates';
import LiveToast, { type ToastData } from '../components/LiveToast';

interface Doctor { id: string; name: string; email: string; specialization: string; license_number: string; }
interface LogEntry { id: string; accessor_role: string; action: string; resource_type: string; details: string; timestamp: string; }

export default function AdminDashboard() {
    const { user, logout } = useAuth();
    const [showLogoutModal, setShowLogoutModal] = useState(false);
    const [showIdCard, setShowIdCard] = useState(false);
    const [liveToast, setLiveToast] = useState<ToastData | null>(null);
    const [tab, setTab] = useState<'doctors' | 'logs' | 'stats'>(
        (localStorage.getItem('adminTab') as any) || 'doctors'
    );
    useEffect(() => { localStorage.setItem('adminTab', tab); }, [tab]);
    const [doctors, setDoctors] = useState<Doctor[]>([]);
    const [logs, setLogs] = useState<LogEntry[]>([]);
    const [analytics, setAnalytics] = useState<Record<string, number>>({});
    const [doctorSearch, setDoctorSearch] = useState('');
    const [doctorSearchResults, setDoctorSearchResults] = useState<{ id: string; name: string; license_number: string; unique_id: string; phone: string; already_affiliated: boolean }[]>([]);
    const [addingDoctor, setAddingDoctor] = useState<string | null>(null);

    // Live push updates without polling
    useLiveUpdates({
        onEvent: (event: LiveEvent) => {
            loadAll();
            setLiveToast({
                id: Date.now().toString(),
                type: event.type,
                title: 'Hospital Audit Update',
                message: event.message || 'Hospital data synchronized live.',
            });
        },
    });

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

    const searchDoctors = async () => {
        if (!doctorSearch.trim()) return;
        try {
            const res = await api.get(`/admin/doctors/search?q=${encodeURIComponent(doctorSearch)}`);
            setDoctorSearchResults(res.data);
        } catch { /* silent */ }
    };

    const addDoctor = async (doctorId: string) => {
        setAddingDoctor(doctorId);
        try {
            await api.post('/admin/doctors/add', { doctor_id: doctorId });
            alert('Doctor added to hospital!');
            setDoctorSearchResults([]);
            setDoctorSearch('');
            loadAll();
        } catch (err: unknown) {
            const error = err as { response?: { data?: { detail?: string } } };
            alert(error.response?.data?.detail || 'Failed to add doctor');
        } finally {
            setAddingDoctor(null);
        }
    };

    const removeDoctor = async (doctorId: string) => {
        if (!confirm('Remove this doctor from your hospital?')) return;
        try {
            await api.delete(`/admin/doctors/${doctorId}`);
            loadAll();
        } catch { alert('Failed to remove'); }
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
                        <span className="hidden sm:inline-block text-[10px] uppercase font-bold tracking-widest text-teal-700 ml-2.5 px-2 py-0.5 rounded-full bg-teal-50 border border-teal-200/60">Hospital</span>
                    </div>
                </div>
                <div className="flex items-center gap-2 sm:gap-3">
                    <div className="flex items-center gap-2 px-3 py-1.5 bg-teal-50/80 border border-teal-100/80 rounded-full">
                        <span className="text-xs sm:text-sm font-semibold text-teal-900 truncate max-w-[130px] sm:max-w-none">
                            🏥 {user?.name}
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
                {/* Header & Hospital Info */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
                    <div>
                        <div className="flex items-center gap-2.5 mb-1">
                            <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900 tracking-tight">Hospital Admin</h1>
                            <span className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" /> Active
                            </span>
                        </div>
                        <p className="text-sm text-gray-500">
                            Manage medical staff and monitor blockchain-logged access events
                        </p>
                    </div>

                    {/* Quick Stats Pill on Header */}
                    <div className="flex items-center gap-2 self-start sm:self-auto bg-white/80 backdrop-blur-sm border border-teal-100 rounded-2xl p-1.5 px-3.5 shadow-xs">
                        <div className="flex items-center gap-2.5 text-xs font-medium text-gray-600">
                            <span className="flex items-center justify-center min-w-[24px] h-6 px-1.5 rounded-lg bg-teal-50 text-teal-700 font-bold">
                                {doctors.length}
                            </span>
                            <span>Doctors</span>
                            <span className="text-gray-300">|</span>
                            <span className="flex items-center justify-center min-w-[24px] h-6 px-1.5 rounded-lg bg-emerald-50 text-emerald-700 font-bold">
                                {logs.length}
                            </span>
                            <span>Logs</span>
                        </div>
                    </div>
                </div>

                {/* Admin ID Card (Collapsible, Modern Glassmorphic) */}
                {user?.unique_id && (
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
                                        My Hospital Admin ID Card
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
                                    <QRCodeSVG value={`MEDLEDGER|ADM|${user.unique_id}|${user.name}`} size={120} />
                                </div>
                                <div className="text-center sm:text-left flex-1 min-w-0">
                                    <p className="text-teal-100 text-xs font-semibold tracking-wider uppercase mb-0.5">Admin ID</p>
                                    <p className="text-2xl sm:text-3xl font-extrabold tracking-wider mb-1 font-mono">{user.unique_id}</p>
                                    <p className="text-teal-50 text-sm sm:text-base font-semibold">{user.name} · <span className="text-teal-200 font-normal">Hospital Administrator</span></p>
                                    <div className="mt-3.5 flex justify-center sm:justify-start">
                                        <button
                                            onClick={() => downloadIdCard({
                                                name: user.name,
                                                roleLabel: 'Hospital Admin',
                                                uniqueId: user.unique_id!,
                                                subtitle: 'Hospital Administrator',
                                                qrData: `MEDLEDGER|ADM|${user.unique_id}|${user.name}`,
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

                {/* Tabs Bar (Mobile Responsive & Scrollable) */}
                <div className="w-full max-w-full overflow-x-auto no-scrollbar pb-1 mb-6">
                    <div className="inline-flex items-center gap-1.5 bg-white/90 backdrop-blur-sm rounded-2xl p-1.5 border border-teal-100 shadow-xs">
                        {([
                            { key: 'doctors', label: 'Affiliated Doctors', icon: <Users className="w-4 h-4" /> },
                            { key: 'logs', label: 'Audit Access Logs', icon: <Clock className="w-4 h-4" /> },
                            { key: 'stats', label: 'Hospital Analytics', icon: <Activity className="w-4 h-4" /> },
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

                {tab === 'doctors' && (
                    <div className="space-y-5">
                        {/* Search & Add Doctor */}
                        <div className="bg-white rounded-2xl border border-teal-100/80 p-4 sm:p-5 shadow-xs">
                            <div className="flex items-center gap-2 mb-3">
                                <Users className="w-4 h-4 text-teal-600" />
                                <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wide">Search & Add Doctor to Hospital</h3>
                            </div>
                            <div className="flex flex-col sm:flex-row gap-2">
                                <div className="relative flex-1">
                                    <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                                    <input 
                                        value={doctorSearch} 
                                        onChange={(e) => setDoctorSearch(e.target.value)}
                                        onKeyDown={(e) => e.key === 'Enter' && searchDoctors()}
                                        placeholder="Search by License No, Doctor ID, or Name..."
                                        className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500" 
                                    />
                                </div>
                                <button 
                                    onClick={searchDoctors}
                                    className="px-5 py-2.5 bg-gradient-to-r from-teal-500 to-emerald-600 text-white rounded-xl text-sm font-semibold hover:from-teal-600 hover:to-emerald-700 transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer shrink-0"
                                >
                                    <Search className="w-4 h-4" /> Search Doctor
                                </button>
                            </div>
                            {doctorSearchResults.length > 0 && (
                                <div className="mt-4 space-y-2 pt-3 border-t border-gray-100">
                                    {doctorSearchResults.map(d => (
                                        <div key={d.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50 border border-slate-200/70 rounded-xl px-4 py-3">
                                            <div>
                                                <p className="text-sm font-bold text-gray-900">{d.name}</p>
                                                <p className="text-xs text-gray-500 mt-0.5">License: {d.license_number || '—'} · Doctor ID: {d.unique_id || '—'}</p>
                                            </div>
                                            {d.already_affiliated ? (
                                                <span className="text-xs bg-emerald-100 text-emerald-800 px-3 py-1 rounded-full font-semibold self-start sm:self-auto">
                                                    ✓ Already affiliated
                                                </span>
                                            ) : (
                                                <button 
                                                    onClick={() => addDoctor(d.id)} 
                                                    disabled={addingDoctor === d.id}
                                                    className="px-4 py-1.5 bg-teal-500 text-white rounded-xl text-xs font-semibold hover:bg-teal-600 disabled:opacity-50 flex items-center gap-1.5 self-start sm:self-auto cursor-pointer transition-all shadow-xs"
                                                >
                                                    <Plus className="w-3.5 h-3.5" /> {addingDoctor === d.id ? 'Adding...' : 'Add to Hospital'}
                                                </button>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* Affiliated Doctors Table / Responsive List */}
                        <div className="bg-white rounded-2xl border border-teal-100/80 shadow-xs overflow-hidden">
                            <div className="p-4 sm:p-5 border-b border-gray-100 flex items-center justify-between">
                                <h3 className="font-bold text-gray-900 text-base flex items-center gap-2">
                                    <Building2 className="w-5 h-5 text-teal-600" />
                                    Current Hospital Medical Staff ({doctors.length})
                                </h3>
                            </div>
                            
                            <div className="w-full max-w-full overflow-x-auto no-scrollbar">
                                <table className="w-full text-sm min-w-[500px]">
                                    <thead className="bg-slate-50 border-b border-gray-200 text-xs font-semibold text-gray-500 uppercase tracking-wider">
                                        <tr>
                                            <th className="text-left px-5 py-3.5">Doctor Name</th>
                                            <th className="text-left px-5 py-3.5">License Number</th>
                                            <th className="text-left px-5 py-3.5">Specialization / Phone</th>
                                            <th className="text-right px-5 py-3.5">Action</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-100">
                                        {doctors.map((d) => (
                                            <tr key={d.id} className="hover:bg-teal-50/40 transition-colors">
                                                <td className="px-5 py-4 font-semibold text-gray-900">{d.name}</td>
                                                <td className="px-5 py-4 text-gray-600 font-mono text-xs">{d.license_number || '—'}</td>
                                                <td className="px-5 py-4 text-gray-600 text-xs">
                                                    {d.specialization ? <span className="bg-teal-50 text-teal-700 px-2 py-0.5 rounded font-medium mr-2">{d.specialization}</span> : null}
                                                    {(d as any).phone || '—'}
                                                </td>
                                                <td className="px-5 py-4 text-right">
                                                    <button 
                                                        onClick={() => removeDoctor(d.id)}
                                                        className="px-3 py-1.5 text-red-600 bg-red-50 hover:bg-red-100 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                                                    >
                                                        <X className="w-3.5 h-3.5" /> Remove
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}
                                        {doctors.length === 0 && (
                                            <tr>
                                                <td colSpan={4} className="px-6 py-12 text-center text-gray-400">
                                                    No doctors affiliated with this hospital yet. Use the search tool above to add staff.
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                )}

                {tab === 'logs' && (
                    <div className="space-y-3">
                        {logs.map((l) => (
                            <div key={l.id} className="bg-white rounded-2xl border border-teal-100/80 p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
                                <div className="flex items-start gap-3.5 min-w-0">
                                    <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center shrink-0 mt-0.5">
                                        <Clock className="w-4 h-4" />
                                    </div>
                                    <div className="min-w-0">
                                        <div className="flex items-center gap-2 mb-1 flex-wrap">
                                            <span className="text-xs font-bold px-2.5 py-0.5 rounded-lg bg-teal-100 text-teal-800">{l.action}</span>
                                            <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-gray-100 text-gray-600">{l.accessor_role}</span>
                                        </div>
                                        <p className="text-sm font-medium text-gray-800 break-words">{l.details}</p>
                                    </div>
                                </div>
                                <span className="text-xs text-gray-400 font-medium shrink-0 self-end sm:self-center pl-12 sm:pl-0">
                                    🕒 {new Date(l.timestamp).toLocaleString()}
                                </span>
                            </div>
                        ))}
                        {logs.length === 0 && (
                            <div className="bg-white rounded-2xl border border-teal-100 p-12 text-center">
                                <Clock className="w-8 h-8 text-gray-300 mx-auto mb-2" />
                                <p className="text-gray-500 font-medium">No access logs recorded yet</p>
                            </div>
                        )}
                    </div>
                )}

                {tab === 'stats' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div className="bg-white rounded-2xl border border-teal-100/80 p-5 sm:p-6 shadow-xs hover:shadow-md transition-shadow">
                            <div className="flex items-center justify-between mb-3">
                                <span className="text-xs uppercase font-bold tracking-wider text-teal-600 bg-teal-50 px-2.5 py-1 rounded-lg">Staff</span>
                                <div className="w-10 h-10 rounded-xl bg-teal-50 flex items-center justify-center text-teal-600">
                                    <Users className="w-5 h-5" />
                                </div>
                            </div>
                            <p className="text-sm font-medium text-gray-500">Total Affiliated Doctors</p>
                            <p className="text-3xl sm:text-4xl font-extrabold text-teal-600 mt-1">{analytics.total_doctors || doctors.length || 0}</p>
                            <p className="text-xs text-gray-400 mt-2">Active practitioners registered</p>
                        </div>

                        <div className="bg-white rounded-2xl border border-teal-100/80 p-5 sm:p-6 shadow-xs hover:shadow-md transition-shadow">
                            <div className="flex items-center justify-between mb-3">
                                <span className="text-xs uppercase font-bold tracking-wider text-emerald-600 bg-emerald-50 px-2.5 py-1 rounded-lg">Patients</span>
                                <div className="w-10 h-10 rounded-xl bg-emerald-50 flex items-center justify-center text-emerald-600">
                                    <Heart className="w-5 h-5" />
                                </div>
                            </div>
                            <p className="text-sm font-medium text-gray-500">Total Registered Patients</p>
                            <p className="text-3xl sm:text-4xl font-extrabold text-emerald-600 mt-1">{analytics.total_patients || 0}</p>
                            <p className="text-xs text-gray-400 mt-2">Under hospital medical care</p>
                        </div>

                        <div className="bg-white rounded-2xl border border-teal-100/80 p-5 sm:p-6 shadow-xs hover:shadow-md transition-shadow">
                            <div className="flex items-center justify-between mb-3">
                                <span className="text-xs uppercase font-bold tracking-wider text-blue-600 bg-blue-50 px-2.5 py-1 rounded-lg">Audit</span>
                                <div className="w-10 h-10 rounded-xl bg-blue-50 flex items-center justify-center text-blue-600">
                                    <FileText className="w-5 h-5" />
                                </div>
                            </div>
                            <p className="text-sm font-medium text-gray-500">Access Events Logged</p>
                            <p className="text-3xl sm:text-4xl font-extrabold text-blue-600 mt-1">{analytics.total_access_events || logs.length || 0}</p>
                            <p className="text-xs text-gray-400 mt-2">Immutable security transactions</p>
                        </div>
                    </div>
                )}
            </div>
            <LogoutModal isOpen={showLogoutModal} onClose={() => setShowLogoutModal(false)} onConfirm={logout} />
            <LiveToast toast={liveToast} onClose={() => setLiveToast(null)} />
        </div>
    );
}
