import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../api';
import { Heart, LogOut, Search, Plus, Send, Brain, AlertTriangle, Loader2, Users, FileText, CreditCard, Camera, Download, Building2, ShieldCheck, Clock, Lock, Activity } from 'lucide-react';
import { downloadIdCard } from '../utils/downloadIdCard';
import { QRCodeSVG } from 'qrcode.react';
import { Html5Qrcode } from 'html5-qrcode';
import LogoutModal from '../components/LogoutModal';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

const drName = (n: string) => (n?.startsWith('Dr.') || n?.startsWith('Dr ') ? n : `Dr. ${n}`);

interface ActivePatient {
    consent_id: string;
    patient_id: string;
    patient_name: string;
    patient_health_id: string;
    expires_at?: string;
}

interface MyPatient {
    patient_id: string;
    patient_name: string;
    patient_health_id: string;
    last_visit: string;
    record_count: number;
    has_active_consent: boolean;
    expires_at?: string;
}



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

export default function DoctorDashboard() {
    const { user, logout } = useAuth();
    const [showLogoutModal, setShowLogoutModal] = useState(false);
    const [tab, setTab] = useState<'active' | 'history' | 'lookup' | 'register' | 'ai'>(
        (localStorage.getItem('doctorTab') as any) || 'active'
    );
    useEffect(() => { localStorage.setItem('doctorTab', tab); }, [tab]);
    const [activePatients, setActivePatients] = useState<ActivePatient[]>([]);
    const [myPatients, setMyPatients] = useState<MyPatient[]>([]);
    const [searchTerm, setSearchTerm] = useState('');
    const [selectedPatient, setSelectedPatient] = useState<string | null>(null);
    const [patientTimeline, setPatientTimeline] = useState<{ patient: Record<string, unknown>; records: Record<string, unknown>[] } | null>(null);
    const [tick, setTick] = useState(0);
    const [pendingRequests, setPendingRequests] = useState<Set<string>>(new Set());

    // Lookup
    const [healthIdSearch, setHealthIdSearch] = useState('');
    const [lookupResult, setLookupResult] = useState<Record<string, unknown>[] | null>(null);
    const [lookupError, setLookupError] = useState('');
    const [consentPurpose, setConsentPurpose] = useState('');
    const [consentDuration, setConsentDuration] = useState<number>(30);
    const [scanning, setScanning] = useState(false);

    // Register patient
    const [regForm, setRegForm] = useState({ name: '', aadhaar_number: '', dob: '', gender: 'Male', blood_group: 'Unknown', allergies: '', emergency_contact: '', password: '' });
    const [regResult, setRegResult] = useState<{ health_id: string; name: string } | null>(null);
    const [regAadhaarVerified, setRegAadhaarVerified] = useState(false);
    const [regOtpSent, setRegOtpSent] = useState(false);
    const [regOtpVerified, setRegOtpVerified] = useState(false);
    const [regOtp, setRegOtp] = useState('');
    const [regMaskedPhone, setRegMaskedPhone] = useState('');

    // Add Record
    const [recForm, setRecForm] = useState({ type: 'DIAGNOSIS', title: '', description: '', record_date: new Date().toISOString().split('T')[0], medicines: [{ name: '', dosage: '', duration: '' }] });
    const [recordFile, setRecordFile] = useState<File | null>(null);

    // AI Chat
    const [aiMessages, setAiMessages] = useState<{ role: string; content: string }[]>([]);
    const [aiInput, setAiInput] = useState('');
    const [aiLoading, setAiLoading] = useState(false);
    const [aiPatientId, setAiPatientId] = useState('');
    const aiChatRef = useRef<HTMLDivElement>(null);

    // Auto-scroll chat on new messages
    useEffect(() => {
        if (aiChatRef.current) {
            aiChatRef.current.scrollTop = aiChatRef.current.scrollHeight;
        }
    }, [aiMessages, aiLoading]);

    const [loading, setLoading] = useState(false);

    // Access control
    const [hasAccess, setHasAccess] = useState<boolean | null>(null);
    const [affiliations, setAffiliations] = useState<{ id: string; type: string; status: string; hospital_id?: string; hospital_name: string }[]>([]);
    const [hospitalSearch, setHospitalSearch] = useState('');
    const [hospitalResults, setHospitalResults] = useState<{ id: string; name: string; city: string; state: string }[]>([]);
    const [clinicRequesting, setClinicRequesting] = useState(false);

    const checkAccess = async () => {
        try {
            const res = await api.get('/doctor/has-access');
            setHasAccess(res.data.has_access);
        } catch { setHasAccess(false); }
    };

    const loadAffiliations = async () => {
        try {
            const res = await api.get('/doctor/affiliations');
            setAffiliations(res.data);
        } catch { /* silent */ }
    };

    const searchHospitals = async (q: string) => {
        try {
            const res = await api.get(`/doctor/search-hospitals?q=${encodeURIComponent(q)}`);
            setHospitalResults(res.data);
        } catch { /* silent */ }
    };

    const requestClinicAccess = async () => {
        setClinicRequesting(true);
        try {
            await api.post('/doctor/request-clinic');
            alert('Clinic access request submitted! Awaiting Super Admin approval.');
            loadAffiliations();
            checkAccess();
        } catch (err: unknown) {
            const error = err as { response?: { data?: { detail?: string } } };
            alert(error.response?.data?.detail || 'Request failed');
        } finally {
            setClinicRequesting(false);
        }
    };

    useEffect(() => {
        checkAccess();
        loadAffiliations();
    }, []);

    useEffect(() => {
        if (hasAccess) {
            loadActivePatients();
            loadMyPatients();
        }
        const interval = setInterval(() => setTick((t) => t + 1), 1000);
        return () => clearInterval(interval);
    }, [hasAccess]);

    // Auto-lock feature: if viewing an active patient and time runs out
    useEffect(() => {
        if (selectedPatient && tab === 'active') {
            const pat = activePatients.find(p => p.patient_id === selectedPatient);
            if (pat && pat.expires_at && getTimeRemaining(pat.expires_at) === 'Expired') {
                alert(`Access to ${pat.patient_name}'s records has expired. Your session has been automatically closed.`);
                setSelectedPatient(null);
                setPatientTimeline(null);
                loadActivePatients(); // Refresh to move them to history
            }
        }
    }, [tick, selectedPatient, tab, activePatients]);

    const loadActivePatients = async () => {
        try {
            const res = await api.get('/consent/active');
            setActivePatients(res.data);
        } catch { /* silent */ }
    };

    const loadMyPatients = async () => {
        try {
            const res = await api.get('/patients/my-patients');
            setMyPatients(res.data);

            // Rehydrate pending requests state
            const pendingIds = res.data.filter((p: any) => p.is_pending).map((p: any) => p.patient_id);
            if (pendingIds.length > 0) {
                setPendingRequests(prev => new Set([...prev, ...pendingIds]));
            }
        } catch { /* silent */ }
    };

    const loadTimeline = async (patientId: string) => {
        try {
            const res = await api.get(`/patients/${patientId}/timeline`);
            setPatientTimeline(res.data);
            setSelectedPatient(patientId);
        } catch (err: unknown) {
            const error = err as { response?: { data?: { detail?: string } } };
            alert(error.response?.data?.detail || 'Failed to load');
        }
    };

    const lookupPatient = async () => {
        if (!healthIdSearch.trim()) {
            setLookupResult(null);
            setLookupError('');
            return;
        }
        setLookupError('');
        setLookupResult(null);
        try {
            const res = await api.get(`/patients/lookup/${healthIdSearch.trim()}`);
            setLookupResult(res.data);
        } catch (err: unknown) {
            const error = err as { response?: { data?: { detail?: string } } };
            setLookupError(error.response?.data?.detail || 'Not found');
            setLookupResult([]);
        }
    };

    // Live search - triggers automatically as user types
    useEffect(() => {
        if (!healthIdSearch.trim()) {
            setLookupResult(null);
            setLookupError('');
            return;
        }

        const delayDebounceFn = setTimeout(() => {
            lookupPatient();
        }, 400);

        return () => clearTimeout(delayDebounceFn);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [healthIdSearch]);

    const requestConsent = async (patientId: string) => {
        setPendingRequests(prev => new Set(prev).add(patientId));
        try {
            await api.post('/consent/request', { patient_id: patientId, purpose: consentPurpose || 'Medical consultation', duration: consentDuration });
            setConsentPurpose('');
            loadActivePatients();
            // Don't alert, the button changing state handles the UX
        } catch (err: unknown) {
            setPendingRequests(prev => {
                const newSet = new Set(prev);
                newSet.delete(patientId);
                return newSet;
            });
            const error = err as { response?: { data?: { detail?: string } } };
            alert(error.response?.data?.detail || 'Failed to request');
        }
    };

    const cancelConsent = async (patientId: string) => {
        try {
            await api.post(`/consent/cancel/${patientId}`);
            setPendingRequests(prev => {
                const newSet = new Set(prev);
                newSet.delete(patientId);
                return newSet;
            });
            loadActivePatients();
            loadMyPatients();
        } catch (err: unknown) {
            const error = err as { response?: { data?: { detail?: string } } };
            alert(error.response?.data?.detail || 'Failed to cancel');
        }
    };

    const verifyRegAadhaar = async () => {
        if (regForm.aadhaar_number.length !== 12 || !/^\d{12}$/.test(regForm.aadhaar_number)) {
            alert('Aadhaar number must be exactly 12 digits'); return;
        }
        try {
            const res = await api.post('/verify/aadhaar', { aadhaar_number: regForm.aadhaar_number });
            setRegAadhaarVerified(true);
            setRegMaskedPhone(res.data.masked_phone || '');
        } catch (err: unknown) {
            const error = err as { response?: { data?: { detail?: string } } };
            alert(error.response?.data?.detail || 'Aadhaar verification failed');
        }
    };

    const sendRegOtp = async () => {
        try {
            await api.post('/verify/send-otp', { identifier: regForm.aadhaar_number });
            setRegOtpSent(true);
        } catch { alert('Failed to send OTP'); }
    };

    const checkRegOtp = async () => {
        try {
            await api.post('/verify/check-otp', { identifier: regForm.aadhaar_number, otp: regOtp });
            setRegOtpVerified(true);
        } catch { alert('Invalid OTP'); }
    };

    const registerPatient = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!regAadhaarVerified || !regOtpVerified) { alert('Please verify Aadhaar and OTP first'); return; }
        setLoading(true);
        try {
            const res = await api.post('/patients/', {
                ...regForm,
                allergies: regForm.allergies ? regForm.allergies.split(',').map((a) => a.trim()) : [],
            });
            setRegResult({ health_id: res.data.health_id, name: res.data.name });
            setRegForm({ name: '', aadhaar_number: '', dob: '', gender: 'Male', blood_group: 'Unknown', allergies: '', emergency_contact: '', password: '' });
            setRegAadhaarVerified(false); setRegOtpSent(false); setRegOtpVerified(false); setRegOtp('');
        } catch (err: unknown) {
            const error = err as { response?: { data?: { detail?: string } } };
            alert(error.response?.data?.detail || 'Failed');
        } finally {
            setLoading(false);
        }
    };

    const addRecord = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedPatient) return;
        setLoading(true);
        try {
            const meds = recForm.medicines.filter((m) => m.name);
            const res = await api.post('/records/', {
                patient_id: selectedPatient,
                type: recForm.type,
                title: recForm.title,
                description: recForm.description,
                record_date: recForm.record_date,
                medicines: meds,
                data: {},
            });

            // Handle file upload if present
            if (recordFile && res.data.id) {
                const formData = new FormData();
                formData.append('file', recordFile);
                await api.post(`/records/${res.data.id}/upload`, formData, {
                    headers: { 'Content-Type': 'multipart/form-data' }
                });
            }

            alert('Record created!');
            loadTimeline(selectedPatient);
            setRecForm({ type: 'DIAGNOSIS', title: '', description: '', record_date: new Date().toISOString().split('T')[0], medicines: [{ name: '', dosage: '', duration: '' }] });
            setRecordFile(null);
        } catch (err: unknown) {
            const error = err as { response?: { data?: { detail?: string } } };
            alert(error.response?.data?.detail || 'Failed');
        } finally {
            setLoading(false);
        }
    };

    const sendAiMessage = async () => {
        if (!aiInput.trim() || !aiPatientId) return;
        const question = aiInput;
        setAiMessages((prev) => [...prev, { role: 'user', content: question }]);
        setAiInput('');
        setAiLoading(true);
        try {
            const res = await api.post('/ai/chat', { patient_id: aiPatientId, question });
            setAiMessages((prev) => [...prev, { role: 'ai', content: res.data.response }]);
        } catch (err: unknown) {
            const error = err as { response?: { data?: { detail?: string } } };
            setAiMessages((prev) => [...prev, { role: 'ai', content: `Error: ${error.response?.data?.detail || 'Failed'}` }]);
        } finally {
            setAiLoading(false);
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

    const inputClass = 'w-full px-4 py-2.5 rounded-xl border border-gray-200 focus:border-teal-400 focus:ring-2 focus:ring-teal-100 outline-none text-sm';

    return (
        <div className="min-h-screen bg-gradient-to-br from-teal-50 via-white to-emerald-50">
            <nav className="flex items-center justify-between px-6 py-4 bg-white/80 backdrop-blur-md border-b border-teal-100">
                <div className="flex items-center gap-2">
                    <div className="w-9 h-9 bg-gradient-to-br from-teal-500 to-emerald-600 rounded-xl flex items-center justify-center">
                        <Heart className="w-5 h-5 text-white" />
                    </div>
                    <span className="text-xl font-bold bg-gradient-to-r from-teal-600 to-emerald-600 bg-clip-text text-transparent">MedLedger</span>
                </div>
                <div className="flex items-center gap-3">
                    <span className="text-sm text-gray-600">🩺 {drName(user?.name || '')}</span>
                    <button onClick={() => setShowLogoutModal(true)} className="p-2 text-gray-400 hover:text-red-500"><LogOut className="w-5 h-5" /></button>
                </div>
            </nav>

            <div className="max-w-6xl mx-auto px-6 py-8">
                <h1 className="text-2xl font-bold text-gray-900 mb-1">Doctor Dashboard</h1>
                <p className="text-gray-500 mb-6">{user?.specialization || 'General Practitioner'}</p>

                {/* Doctor ID Card */}
                {user?.unique_id && (
                    <details className="bg-gradient-to-r from-teal-500 to-emerald-600 rounded-2xl p-6 text-white mb-8">
                        <summary className="cursor-pointer flex items-center gap-2 font-semibold">
                            <CreditCard className="w-5 h-5" /> My Doctor ID Card
                        </summary>
                        <div className="flex flex-col md:flex-row items-center gap-6 mt-4">
                            <div className="bg-white p-3 rounded-xl">
                                <QRCodeSVG value={`MEDLEDGER|DOC|${user.unique_id}|${user.name}`} size={120} />
                            </div>
                            <div className="text-center md:text-left flex-1">
                                <p className="text-teal-100 text-sm font-medium">Doctor ID</p>
                                <p className="text-3xl font-bold tracking-wider mb-2">{user.unique_id}</p>
                                <p className="text-teal-100">{drName(user.name)} · {user.specialization || 'General Practitioner'}</p>
                                {affiliations.filter(a => a.status === 'APPROVED').length > 0 && (
                                    <p className="text-teal-200 text-sm mt-1">
                                        {affiliations.filter(a => a.status === 'APPROVED').map(a => a.hospital_name).join(' · ')}
                                    </p>
                                )}
                                <button
                                    onClick={() => downloadIdCard({
                                        name: drName(user.name),
                                        roleLabel: 'Doctor',
                                        uniqueId: user.unique_id!,
                                        subtitle: user.specialization || 'General Practitioner',
                                        qrData: `MEDLEDGER|DOC|${user.unique_id}|${user.name}`,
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

                {/* LOCKED STATE: No access yet */}
                {hasAccess === false && (
                    <div className="max-w-2xl mx-auto">
                        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-6 mb-6">
                            <div className="flex items-center gap-3 mb-3">
                                <AlertTriangle className="w-6 h-6 text-amber-500" />
                                <h3 className="font-semibold text-amber-800 text-lg">Dashboard Locked</h3>
                            </div>
                            <p className="text-amber-700 text-sm">
                                Your account is registered but you need to join a hospital or get clinic access before you can use the dashboard.
                            </p>
                        </div>

                        {/* Current Affiliations */}
                        {affiliations.length > 0 && (
                            <div className="bg-white rounded-2xl border border-teal-100 p-6 mb-6">
                                <h3 className="font-semibold text-gray-900 mb-3 flex items-center gap-2">
                                    <Clock className="w-5 h-5 text-gray-400" /> Your Requests
                                </h3>
                                <div className="space-y-2">
                                    {affiliations.map(a => (
                                        <div key={a.id} className="flex items-center justify-between bg-gray-50 rounded-xl px-4 py-3">
                                            <div className="flex items-center gap-3">
                                                {a.type === 'HOSPITAL' ? <Building2 className="w-4 h-4 text-blue-500" /> : <ShieldCheck className="w-4 h-4 text-purple-500" />}
                                                <span className="text-sm font-medium text-gray-700">{a.hospital_name}</span>
                                            </div>
                                            <span className={`text-xs px-2 py-1 rounded-full font-medium ${a.status === 'APPROVED' ? 'bg-green-100 text-green-700'
                                                : a.status === 'PENDING' ? 'bg-amber-100 text-amber-700'
                                                    : 'bg-red-100 text-red-700'
                                                }`}>{a.status}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* Option 1: Request Clinic Access */}
                        <div className="bg-white rounded-2xl border border-teal-100 p-6 mb-4">
                            <h3 className="font-semibold text-gray-900 mb-2 flex items-center gap-2">
                                <ShieldCheck className="w-5 h-5 text-purple-500" /> Independent Clinic Access
                            </h3>
                            <p className="text-sm text-gray-500 mb-4">Request access to operate as an independent clinic doctor. Requires Super Admin approval.</p>
                            {affiliations.some(a => a.type === 'CLINIC' && a.status === 'PENDING') ? (
                                <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-sm text-amber-700">
                                    ⏳ Your clinic access request is pending Super Admin approval.
                                </div>
                            ) : affiliations.some(a => a.type === 'CLINIC' && a.status === 'APPROVED') ? (
                                <div className="bg-green-50 border border-green-200 rounded-xl px-4 py-3 text-sm text-green-700">
                                    ✅ Clinic access approved!
                                </div>
                            ) : (
                                <button onClick={requestClinicAccess} disabled={clinicRequesting}
                                    className="px-6 py-2.5 bg-gradient-to-r from-purple-500 to-indigo-600 text-white rounded-xl font-medium hover:shadow-lg transition-all disabled:opacity-50">
                                    {clinicRequesting ? 'Requesting...' : 'Request Clinic Access'}
                                </button>
                            )}
                        </div>

                        {/* Option 2: View Hospitals */}
                        <div className="bg-white rounded-2xl border border-teal-100 p-6">
                            <h3 className="font-semibold text-gray-900 mb-2 flex items-center gap-2">
                                <Building2 className="w-5 h-5 text-blue-500" /> Join a Hospital
                            </h3>
                            <p className="text-sm text-gray-500 mb-4">Contact a hospital admin and share your Doctor ID or License Number so they can add you.</p>
                            <div className="bg-gray-50 rounded-xl p-4">
                                <p className="text-sm font-medium text-gray-700 mb-2">Share these with the hospital admin:</p>
                                <div className="space-y-1 text-sm">
                                    <p className="text-gray-600">Doctor ID: <span className="font-mono font-bold text-teal-700">{user?.unique_id}</span></p>
                                    {(user as any)?.license_number && (
                                        <p className="text-gray-600">License No: <span className="font-mono font-bold text-teal-700">{(user as any).license_number}</span></p>
                                    )}
                                </div>
                            </div>
                            <div className="mt-4">
                                <p className="text-sm font-medium text-gray-700 mb-2">Browse approved hospitals:</p>
                                <div className="flex gap-2 mb-3">
                                    <input value={hospitalSearch} onChange={(e) => { setHospitalSearch(e.target.value); if (e.target.value.length >= 2) searchHospitals(e.target.value); }}
                                        placeholder="Search hospitals..." className="flex-1 px-3 py-2 rounded-xl border border-gray-200 text-sm focus:border-teal-400 outline-none" />
                                    <button onClick={() => searchHospitals(hospitalSearch)} className="px-4 py-2 bg-teal-500 text-white rounded-xl text-sm font-medium hover:bg-teal-600">
                                        <Search className="w-4 h-4" />
                                    </button>
                                </div>
                                {hospitalResults.length > 0 && (
                                    <div className="space-y-2">
                                        {hospitalResults.map(h => (
                                            <div key={h.id} className="bg-white border border-gray-100 rounded-xl px-4 py-3 flex items-center gap-3">
                                                <Building2 className="w-4 h-4 text-gray-400" />
                                                <div className="flex-1">
                                                    <p className="text-sm font-medium text-gray-900">{h.name}</p>
                                                    <p className="text-xs text-gray-500">{h.city}{h.state ? `, ${h.state}` : ''}</p>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                )}

                {/* UNLOCKED: Full dashboard */}
                {hasAccess && (
                    <>
                        {/* Tabs */}
                        <div className="flex gap-1 bg-white rounded-xl p-1 border border-teal-100 mb-6 w-fit">
                            {([
                                { key: 'active', label: 'Active Patients', icon: <Users className="w-4 h-4" /> },
                                { key: 'history', label: 'Patient History', icon: <FileText className="w-4 h-4" /> },
                                { key: 'lookup', label: 'Patient Lookup', icon: <Search className="w-4 h-4" /> },
                                { key: 'register', label: 'Register Patient', icon: <Plus className="w-4 h-4" /> },
                                { key: 'ai', label: 'AI Assistant', icon: <Brain className="w-4 h-4" /> },
                            ] as const).map((t) => (
                                <button key={t.key} onClick={() => { setTab(t.key); setSearchTerm(''); }}
                                    className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${tab === t.key ? 'bg-teal-50 text-teal-700' : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50'}`}>
                                    {t.icon} {t.label}
                                </button>
                            ))}
                            {/* Blocked Diabetes Analysis Button */}
                            <button
                                type="button"
                                disabled
                                title="Diabetes Analysis — Currently Blocked (Feature in Development)"
                                className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-gray-400 bg-gray-50/80 border border-dashed border-gray-200 cursor-not-allowed select-none transition-all"
                            >
                                <Activity className="w-4 h-4 text-gray-400" />
                                <span>Diabetes Analysis</span>
                                <span className="inline-flex items-center gap-1 text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200/70">
                                    <Lock className="w-2.5 h-2.5" /> Blocked
                                </span>
                            </button>
                        </div>

                        {/* Active Patients Tab */}
                        {tab === 'active' && (
                            <div className="grid md:grid-cols-3 gap-4">
                                <div className="space-y-3 col-span-1">
                                    {/* Search Bar */}
                                    <div className="relative">
                                        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                        <input
                                            type="text"
                                            placeholder="Search by Name or Health ID..."
                                            value={searchTerm}
                                            onChange={(e) => setSearchTerm(e.target.value)}
                                            className="w-full pl-9 pr-4 py-2 bg-white border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                                        />
                                    </div>

                                    {/* Patient List */}
                                    <div className="space-y-2">
                                        {activePatients
                                            .filter(p => !p.expires_at || getTimeRemaining(p.expires_at) !== 'Expired')
                                            .filter(p => p.patient_name.toLowerCase().includes(searchTerm.toLowerCase()) || p.patient_health_id.toLowerCase().includes(searchTerm.toLowerCase()))
                                            .map((p) => (
                                                <button key={p.consent_id} onClick={() => loadTimeline(p.patient_id)}
                                                    className={`w-full text-left p-4 rounded-xl border transition-all ${selectedPatient === p.patient_id ? 'border-teal-500 bg-teal-50' : 'border-gray-200 bg-white hover:border-teal-200'}`}>
                                                    <div className="flex items-center justify-between">
                                                        <p className="font-semibold text-gray-900">{p.patient_name}</p>
                                                        {p.expires_at && (
                                                            <span className={`text-xs font-medium ${getTimeRemaining(p.expires_at) === 'Expired' ? 'text-red-500' : 'text-amber-600'}`}>
                                                                ⏱ {getTimeRemaining(p.expires_at)}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <p className="text-xs text-gray-400">{p.patient_health_id}</p>
                                                </button>
                                            ))}
                                        {activePatients
                                            .filter(p => !p.expires_at || getTimeRemaining(p.expires_at) !== 'Expired')
                                            .filter(p => p.patient_name.toLowerCase().includes(searchTerm.toLowerCase()) || p.patient_health_id.toLowerCase().includes(searchTerm.toLowerCase()))
                                            .length === 0 && (
                                                <p className="text-gray-400 text-sm py-4 text-center">No active patients found.</p>
                                            )}
                                    </div>
                                </div>

                                {/* Timeline */}
                                <div className="md:col-span-2">
                                    {patientTimeline ? (
                                        <>
                                            <div className="bg-white rounded-2xl border border-teal-100 p-5 mb-4">
                                                <h3 className="font-bold text-gray-900 text-lg">{(patientTimeline.patient as Record<string, unknown>).name as string}</h3>
                                                <p className="text-sm text-gray-500">{(patientTimeline.patient as Record<string, unknown>).health_id as string} · {(patientTimeline.patient as Record<string, unknown>).gender as string} · {(patientTimeline.patient as Record<string, unknown>).blood_group as string}</p>
                                                {((patientTimeline.patient as Record<string, unknown>).allergies as string[])?.length > 0 && (
                                                    <div className="flex items-center gap-1 mt-2 text-amber-600">
                                                        <AlertTriangle className="w-4 h-4" />
                                                        <span className="text-sm font-medium">Allergies: {((patientTimeline.patient as Record<string, unknown>).allergies as string[]).join(', ')}</span>
                                                    </div>
                                                )}
                                            </div>

                                            {/* Add Record */}
                                            <details className="bg-white rounded-2xl border border-teal-100 p-5 mb-4">
                                                <summary className="cursor-pointer font-semibold text-teal-700 flex items-center gap-2">
                                                    <Plus className="w-5 h-5" /> Add New Record
                                                </summary>
                                                <form onSubmit={addRecord} className="mt-4 space-y-4">
                                                    <div className="grid grid-cols-2 gap-4">
                                                        <div>
                                                            <label className="block text-sm font-medium text-gray-700 mb-1">Type</label>
                                                            <select required className="w-full px-4 py-2 rounded-xl border border-gray-200 focus:ring-2 focus:ring-teal-500 outline-none"
                                                                value={recForm.type} onChange={e => setRecForm({ ...recForm, type: e.target.value })}>
                                                                <option value="DIAGNOSIS">Diagnosis</option>
                                                                <option value="PRESCRIPTION">Prescription</option>
                                                                <option value="LAB_REPORT">Lab Report</option>
                                                                <option value="VACCINATION">Vaccination</option>
                                                            </select>
                                                        </div>
                                                        <div>
                                                            <label className="block text-sm font-medium text-gray-700 mb-1">Date</label>
                                                            <input type="date" required className="w-full px-4 py-2 rounded-xl border border-gray-200 focus:ring-2 focus:ring-teal-500 outline-none"
                                                                value={recForm.record_date} onChange={e => setRecForm({ ...recForm, record_date: e.target.value })} />
                                                        </div>
                                                    </div>
                                                    <div>
                                                        <label className="block text-sm font-medium text-gray-700 mb-1">Title</label>
                                                        <input type="text" required placeholder="e.g. Annual Checkup" className="w-full px-4 py-2 rounded-xl border border-gray-200 focus:ring-2 focus:ring-teal-500 outline-none"
                                                            value={recForm.title} onChange={e => setRecForm({ ...recForm, title: e.target.value })} />
                                                    </div>
                                                    <div>
                                                        <label className="block text-sm font-medium text-gray-700 mb-1">Description / Notes</label>
                                                        <textarea required rows={3} placeholder="Detailed medical notes" className="w-full px-4 py-2 rounded-xl border border-gray-200 focus:ring-2 focus:ring-teal-500 outline-none"
                                                            value={recForm.description} onChange={e => setRecForm({ ...recForm, description: e.target.value })} />
                                                    </div>

                                                    {/* File Upload UI */}
                                                    <div>
                                                        <label className="block text-sm font-medium text-gray-700 mb-1">Attachments (Optional)</label>
                                                        <div className="border-2 border-dashed border-gray-300 rounded-xl p-6 text-center hover:bg-gray-50 transition-colors">
                                                            <div className="flex flex-col items-center justify-center">
                                                                <Camera className="w-8 h-8 text-gray-400 mb-2" />
                                                                <p className="text-sm text-gray-600 mb-1">Upload reports, X-rays, or prescriptions</p>
                                                                <p className="text-xs text-gray-400 mb-4">PNG, JPG, PDF up to 10MB</p>
                                                                {recordFile ? (
                                                                    <div className="flex flex-col items-center gap-2">
                                                                        <span className="text-sm font-medium text-teal-800 bg-teal-50 px-3 py-1 rounded-md">{recordFile.name}</span>
                                                                        <button type="button" onClick={(e) => { e.preventDefault(); setRecordFile(null); }} className="text-red-500 hover:text-red-700 text-sm font-semibold">Remove File</button>
                                                                    </div>
                                                                ) : (
                                                                    <div className="flex gap-3 mt-2">
                                                                        <input type="file" id="record-active-file" className="hidden" accept="image/*,.pdf" onChange={(e) => { if (e.target.files?.[0]) setRecordFile(e.target.files[0]); }} />
                                                                        <label htmlFor="record-active-file" className="px-4 py-2 bg-white border border-gray-300 rounded-xl text-sm font-medium text-gray-700 cursor-pointer hover:bg-gray-50">
                                                                            Upload File
                                                                        </label>
                                                                        <input type="file" id="record-active-photo" className="hidden" accept="image/*" capture="environment" onChange={(e) => { if (e.target.files?.[0]) setRecordFile(e.target.files[0]); }} />
                                                                        <label htmlFor="record-active-photo" className="px-4 py-2 bg-teal-50 border border-teal-200 rounded-xl text-sm font-medium text-teal-700 cursor-pointer hover:bg-teal-100">
                                                                            Take Photo
                                                                        </label>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </div>

                                                    <div>
                                                        <label className="block text-sm font-medium text-gray-700 mb-2">Prescribed Medicines</label>
                                                        {recForm.medicines.map((m, i) => (
                                                            <div key={i} className="flex gap-2 mb-2">
                                                                <input type="text" placeholder="Medicine Name" className="flex-1 px-3 py-2 rounded-lg border border-gray-200 text-sm outline-none w-1/3"
                                                                    value={m.name} onChange={e => { const nm = [...recForm.medicines]; nm[i].name = e.target.value; setRecForm({ ...recForm, medicines: nm }); }} />
                                                                <input type="text" placeholder="Dosage (e.g. 500mg)" className="flex-1 px-3 py-2 rounded-lg border border-gray-200 text-sm outline-none w-1/3"
                                                                    value={m.dosage} onChange={e => { const nm = [...recForm.medicines]; nm[i].dosage = e.target.value; setRecForm({ ...recForm, medicines: nm }); }} />
                                                                <input type="text" placeholder="Duration (e.g. 5 days)" className="flex-1 px-3 py-2 rounded-lg border border-gray-200 text-sm outline-none w-1/3"
                                                                    value={m.duration} onChange={e => { const nm = [...recForm.medicines]; nm[i].duration = e.target.value; setRecForm({ ...recForm, medicines: nm }); }} />
                                                                {i > 0 && <button type="button" onClick={() => { const nm = recForm.medicines.filter((_, idx) => idx !== i); setRecForm({ ...recForm, medicines: nm }); }} className="text-red-500 p-2">✕</button>}
                                                            </div>
                                                        ))}
                                                        <button type="button" onClick={() => setRecForm({ ...recForm, medicines: [...recForm.medicines, { name: '', dosage: '', duration: '' }] })} className="text-sm text-teal-600 font-medium hover:underline">+ Add Medicine</button>
                                                    </div>
                                                    <button type="submit" className="w-full bg-teal-600 text-white font-bold py-3 rounded-xl hover:bg-teal-700 transition">Save Medical Record</button>
                                                </form>
                                            </details>

                                            {/* Timeline Records */}
                                            <div className="space-y-4 relative before:absolute before:inset-0 before:ml-5 before:-translate-x-px md:before:mx-auto md:before:translate-x-0 before:h-full before:w-0.5 before:bg-gradient-to-b before:from-teal-100 before:to-transparent">
                                                {patientTimeline.records.map((r: Record<string, unknown>) => (
                                                    <div key={r.id as string} className="relative flex items-center justify-between md:justify-normal md:odd:flex-row-reverse group is-active">
                                                        <div className="flex items-center justify-center w-10 h-10 rounded-full border-4 border-white bg-teal-500 text-white shadow shrink-0 md:order-1 md:group-odd:-translate-x-1/2 md:group-even:translate-x-1/2">
                                                            <FileText className="w-4 h-4" />
                                                        </div>
                                                        <div className="w-[calc(100%-4rem)] md:w-[calc(50%-2.5rem)] bg-white p-5 rounded-2xl border border-gray-100 shadow-sm hover:shadow-md transition-shadow">
                                                            <div className="flex items-center justify-between mb-1">
                                                                <span className={`text-xs font-semibold px-2.5 py-1 rounded-lg ${recordTypeColors[r.type as string] || 'bg-teal-50 text-teal-700'}`}>{r.type as string}</span>
                                                                <span className="text-xs text-gray-400">{r.record_date as string}</span>
                                                            </div>
                                                            <h4 className="font-semibold text-gray-900">{r.title as string}</h4>
                                                            {(r.description as string) && <p className="text-sm text-gray-500">{r.description as string}</p>}
                                                            <p className="text-xs text-gray-400 mt-2">{drName((r.doctor_name as string) || 'Unknown')}{r.hospital_name ? ` · ${r.hospital_name as string}` : ''} · {new Date(r.created_at as string).toLocaleString()}</p>
                                                            {(r.medicines as { name: string; dosage: string; duration: string }[])?.length > 0 && (
                                                                <div className="mt-2 text-sm text-gray-600 bg-gray-50 p-3 rounded-xl border border-gray-100">
                                                                    <p className="font-semibold text-gray-700 mb-1">Prescription:</p>
                                                                    <ul className="list-disc list-inside space-y-0.5">
                                                                        {(r.medicines as { name: string; dosage: string; duration: string }[]).map((m, i) => (
                                                                            <li key={i}>{m.name} — {m.dosage} for {m.duration}</li>
                                                                        ))}
                                                                    </ul>
                                                                </div>
                                                            )}
                                                            {(r.attachment_url as string) && (
                                                                <div className="mt-3">
                                                                    <p className="font-semibold text-gray-700 text-sm mb-2 flex items-center gap-1"><FileText className="w-4 h-4 text-teal-600" /> Attached File:</p>
                                                                    {(r.attachment_url as string).toLowerCase().match(/\.(jpeg|jpg|gif|png)$/) != null ? (
                                                                        <a href={r.attachment_url as string} target="_blank" rel="noreferrer">
                                                                            <img src={r.attachment_url as string} alt="Medical Attachment" className="max-h-48 rounded-lg border border-gray-200 object-cover hover:opacity-90 transition-opacity" />
                                                                        </a>
                                                                    ) : (
                                                                        <a href={r.attachment_url as string} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 px-4 py-2 bg-teal-50 text-teal-700 rounded-lg text-sm font-medium hover:bg-teal-100 transition-colors border border-teal-200">
                                                                            <Download className="w-4 h-4" /> Download PDF/Document
                                                                        </a>
                                                                    )}
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                            {patientTimeline.records.length === 0 && <p className="text-center text-gray-500 py-12">No records found for this patient.</p>}
                                        </>
                                    ) : (
                                        <div className="h-full flex flex-col items-center justify-center text-gray-400 py-12">
                                            <FileText className="w-12 h-12 mb-4 opacity-20" />
                                            <p>Select a patient to view their timeline</p>
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}

                        {/* Patient History Tab */}
                        {tab === 'history' && (
                            <div className="grid md:grid-cols-3 gap-4">
                                <div className="space-y-3 col-span-1">
                                    {/* Search Bar */}
                                    <div className="relative">
                                        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                        <input
                                            type="text"
                                            placeholder="Search by Name or Health ID..."
                                            value={searchTerm}
                                            onChange={(e) => setSearchTerm(e.target.value)}
                                            className="w-full pl-9 pr-4 py-2 bg-white border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                                        />
                                    </div>

                                    {/* Patient List */}
                                    <div className="space-y-2">
                                        {myPatients.filter(p => p.patient_name.toLowerCase().includes(searchTerm.toLowerCase()) || p.patient_health_id.toLowerCase().includes(searchTerm.toLowerCase())).length > 0 ? (
                                            myPatients.filter(p => p.patient_name.toLowerCase().includes(searchTerm.toLowerCase()) || p.patient_health_id.toLowerCase().includes(searchTerm.toLowerCase())).map((p) => {
                                                const isExpired = p.has_active_consent && p.expires_at && getTimeRemaining(p.expires_at) === 'Expired';
                                                const canAccess = p.has_active_consent && (!p.expires_at || !isExpired);
                                                return (
                                                    <div key={p.patient_id}
                                                        onClick={() => canAccess && loadTimeline(p.patient_id)}
                                                        className={`w-full text-left p-4 rounded-xl border transition-all ${canAccess ? 'cursor-pointer hover:border-teal-200' : ''} ${selectedPatient === p.patient_id ? 'border-teal-500 bg-teal-50' : 'border-gray-200 bg-white'} ${!canAccess ? 'opacity-80' : ''}`}>
                                                        <div className="flex items-center justify-between">
                                                            <p className="font-semibold text-gray-900">{p.patient_name}</p>
                                                            {canAccess ? (
                                                                <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">
                                                                    ⏱ {getTimeRemaining(p.expires_at)}
                                                                </span>
                                                            ) : pendingRequests.has(p.patient_id) || (p as any).is_pending ? (
                                                                <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                                                                    <span className="text-xs px-3 py-1 bg-blue-100 text-blue-700 font-medium rounded-lg">
                                                                        Pending request...
                                                                    </span>
                                                                    <button
                                                                        onClick={() => cancelConsent(p.patient_id)}
                                                                        className="text-xs px-2 py-1 bg-red-50 hover:bg-red-100 text-red-600 font-medium rounded-lg transition-colors cursor-pointer border border-red-100"
                                                                    >
                                                                        Cancel
                                                                    </button>
                                                                </div>
                                                            ) : (
                                                                <div className="flex flex-col sm:flex-row items-center gap-2" onClick={(e) => e.stopPropagation()}>
                                                                    <select
                                                                        className="text-xs px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg outline-none text-gray-700 focus:border-teal-500"
                                                                        value={consentDuration}
                                                                        onChange={(e) => setConsentDuration(Number(e.target.value))}
                                                                    >
                                                                        <option value={15}>15 min</option>
                                                                        <option value={30}>30 min</option>
                                                                        <option value={45}>45 min</option>
                                                                        <option value={60}>1 hour</option>
                                                                    </select>
                                                                    <button
                                                                        onClick={() => requestConsent(p.patient_id)}
                                                                        className="w-full sm:w-auto px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white text-sm font-medium rounded-xl transition-colors shadow-sm shadow-teal-200"
                                                                    >
                                                                        Request Access
                                                                    </button>
                                                                </div>
                                                            )}
                                                        </div>
                                                        <p className="text-xs text-gray-400">{p.patient_health_id}</p>
                                                        <p className="text-xs text-gray-400 mt-1">{p.record_count} records · Last: {new Date(p.last_visit).toLocaleDateString()}</p>
                                                    </div>
                                                );
                                            })
                                        ) : (
                                            <p className="text-gray-400 text-sm py-4 text-center">No historical patients found.</p>
                                        )}
                                    </div>
                                </div>

                                {/* Timeline */}
                                <div className="md:col-span-2">
                                    {patientTimeline ? (
                                        <>
                                            <div className="bg-white rounded-2xl border border-teal-100 p-5 mb-4">
                                                <h3 className="font-bold text-gray-900 text-lg">{(patientTimeline.patient as Record<string, unknown>).name as string}</h3>
                                                <p className="text-sm text-gray-500">{(patientTimeline.patient as Record<string, unknown>).health_id as string} · {(patientTimeline.patient as Record<string, unknown>).gender as string} · {(patientTimeline.patient as Record<string, unknown>).blood_group as string}</p>
                                                {((patientTimeline.patient as Record<string, unknown>).allergies as string[])?.length > 0 && (
                                                    <div className="flex items-center gap-1 mt-2 text-amber-600">
                                                        <AlertTriangle className="w-4 h-4" />
                                                        <span className="text-sm font-medium">Allergies: {((patientTimeline.patient as Record<string, unknown>).allergies as string[]).join(', ')}</span>
                                                    </div>
                                                )}
                                            </div>

                                            {/* Add Record */}
                                            <details className="bg-white rounded-2xl border border-teal-100 p-5 mb-4">
                                                <summary className="cursor-pointer font-semibold text-teal-700 flex items-center gap-2">
                                                    <Plus className="w-5 h-5" /> Add New Record
                                                </summary>
                                                <form onSubmit={addRecord} className="mt-4 space-y-4">
                                                    <div className="grid grid-cols-2 gap-4">
                                                        <div>
                                                            <label className="block text-sm font-medium text-gray-700 mb-1">Type</label>
                                                            <select required className="w-full px-4 py-2 rounded-xl border border-gray-200 focus:ring-2 focus:ring-teal-500 outline-none"
                                                                value={recForm.type} onChange={e => setRecForm({ ...recForm, type: e.target.value })}>
                                                                <option value="DIAGNOSIS">Diagnosis</option>
                                                                <option value="PRESCRIPTION">Prescription</option>
                                                                <option value="LAB_REPORT">Lab Report</option>
                                                                <option value="VACCINATION">Vaccination</option>
                                                            </select>
                                                        </div>
                                                        <div>
                                                            <label className="block text-sm font-medium text-gray-700 mb-1">Date</label>
                                                            <input type="date" required className="w-full px-4 py-2 rounded-xl border border-gray-200 focus:ring-2 focus:ring-teal-500 outline-none"
                                                                value={recForm.record_date} onChange={e => setRecForm({ ...recForm, record_date: e.target.value })} />
                                                        </div>
                                                    </div>
                                                    <div>
                                                        <label className="block text-sm font-medium text-gray-700 mb-1">Title</label>
                                                        <input type="text" required placeholder="e.g. Annual Checkup" className="w-full px-4 py-2 rounded-xl border border-gray-200 focus:ring-2 focus:ring-teal-500 outline-none"
                                                            value={recForm.title} onChange={e => setRecForm({ ...recForm, title: e.target.value })} />
                                                    </div>
                                                    <div>
                                                        <label className="block text-sm font-medium text-gray-700 mb-1">Description / Notes</label>
                                                        <textarea required rows={3} placeholder="Detailed medical notes" className="w-full px-4 py-2 rounded-xl border border-gray-200 focus:ring-2 focus:ring-teal-500 outline-none"
                                                            value={recForm.description} onChange={e => setRecForm({ ...recForm, description: e.target.value })} />
                                                    </div>

                                                    {/* File Upload UI */}
                                                    <div>
                                                        <label className="block text-sm font-medium text-gray-700 mb-1">Attachments (Optional)</label>
                                                        <div className="border-2 border-dashed border-gray-300 rounded-xl p-6 text-center hover:bg-gray-50 transition-colors">
                                                            <div className="flex flex-col items-center justify-center">
                                                                <Camera className="w-8 h-8 text-gray-400 mb-2" />
                                                                <p className="text-sm text-gray-600 mb-1">Upload reports, X-rays, or prescriptions</p>
                                                                <p className="text-xs text-gray-400 mb-4">PNG, JPG, PDF up to 10MB</p>

                                                                {recordFile ? (
                                                                    <div className="flex items-center gap-2 bg-teal-50 px-4 py-2 rounded-lg border border-teal-200 z-10 relative">
                                                                        <span className="text-sm font-medium text-teal-800 truncate max-w-[200px]">{recordFile.name}</span>
                                                                        <button type="button" onClick={(e) => { e.preventDefault(); setRecordFile(null); }} className="text-red-500 hover:text-red-700 text-sm font-semibold pl-2 border-l border-teal-200">Remove</button>
                                                                    </div>
                                                                ) : (
                                                                    <div className="flex gap-3 z-10 relative">
                                                                        <input type="file" id="record-history-file" className="hidden" accept="image/*,.pdf" onChange={(e) => { if (e.target.files?.[0]) setRecordFile(e.target.files[0]); }} />
                                                                        <label htmlFor="record-history-file" className="px-4 py-2 bg-white border border-gray-300 rounded-xl text-sm font-medium text-gray-700 cursor-pointer hover:bg-gray-50 shadow-sm transition-colors">
                                                                            Upload File
                                                                        </label>

                                                                        <input type="file" id="record-history-photo" className="hidden" accept="image/*" capture="environment" onChange={(e) => { if (e.target.files?.[0]) setRecordFile(e.target.files[0]); }} />
                                                                        <label htmlFor="record-history-photo" className="px-4 py-2 bg-teal-50 border border-teal-200 rounded-xl text-sm font-medium text-teal-700 cursor-pointer hover:bg-teal-100 shadow-sm transition-colors">
                                                                            Take Photo
                                                                        </label>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </div>

                                                    <div>
                                                        <label className="block text-sm font-medium text-gray-700 mb-2">Prescribed Medicines</label>
                                                        {recForm.medicines.map((m, i) => (
                                                            <div key={i} className="flex gap-2 mb-2">
                                                                <input type="text" placeholder="Medicine Name" className="flex-1 px-3 py-2 rounded-lg border border-gray-200 text-sm outline-none w-1/3"
                                                                    value={m.name} onChange={e => { const nm = [...recForm.medicines]; nm[i].name = e.target.value; setRecForm({ ...recForm, medicines: nm }); }} />
                                                                <input type="text" placeholder="Dosage (e.g. 500mg)" className="flex-1 px-3 py-2 rounded-lg border border-gray-200 text-sm outline-none w-1/3"
                                                                    value={m.dosage} onChange={e => { const nm = [...recForm.medicines]; nm[i].dosage = e.target.value; setRecForm({ ...recForm, medicines: nm }); }} />
                                                                <input type="text" placeholder="Duration (e.g. 5 days)" className="flex-1 px-3 py-2 rounded-lg border border-gray-200 text-sm outline-none w-1/3"
                                                                    value={m.duration} onChange={e => { const nm = [...recForm.medicines]; nm[i].duration = e.target.value; setRecForm({ ...recForm, medicines: nm }); }} />
                                                                {i > 0 && <button type="button" onClick={() => { const nm = recForm.medicines.filter((_, idx) => idx !== i); setRecForm({ ...recForm, medicines: nm }); }} className="text-red-500 p-2">✕</button>}
                                                            </div>
                                                        ))}
                                                        <button type="button" onClick={() => setRecForm({ ...recForm, medicines: [...recForm.medicines, { name: '', dosage: '', duration: '' }] })} className="text-sm text-teal-600 font-medium hover:underline">+ Add Medicine</button>
                                                    </div>
                                                    <button type="submit" className="w-full bg-teal-600 text-white font-bold py-3 rounded-xl hover:bg-teal-700 transition">Save Medical Record</button>
                                                </form>
                                            </details>

                                            {/* Timeline Records */}
                                            <div className="space-y-4 relative before:absolute before:inset-0 before:ml-5 before:-translate-x-px md:before:mx-auto md:before:translate-x-0 before:h-full before:w-0.5 before:bg-gradient-to-b before:from-teal-100 before:to-transparent">
                                                {patientTimeline.records.map((r: Record<string, unknown>) => (
                                                    <div key={r.id as string} className="relative flex items-center justify-between md:justify-normal md:odd:flex-row-reverse group is-active">
                                                        <div className="flex items-center justify-center w-10 h-10 rounded-full border-4 border-white bg-teal-500 text-white shadow shrink-0 md:order-1 md:group-odd:-translate-x-1/2 md:group-even:translate-x-1/2">
                                                            <FileText className="w-4 h-4" />
                                                        </div>
                                                        <div className="w-[calc(100%-4rem)] md:w-[calc(50%-2.5rem)] bg-white p-5 rounded-2xl border border-gray-100 shadow-sm hover:shadow-md transition-shadow">
                                                            <div className="flex items-center justify-between mb-1">
                                                                <span className={`text-xs font-semibold px-2.5 py-1 rounded-lg ${recordTypeColors[r.type as string] || 'bg-teal-50 text-teal-700'}`}>{r.type as string}</span>
                                                                <span className="text-xs text-gray-400">{r.record_date as string}</span>
                                                            </div>
                                                            <h4 className="font-semibold text-gray-900">{r.title as string}</h4>
                                                            {(r.description as string) && <p className="text-sm text-gray-500">{r.description as string}</p>}
                                                            <p className="text-xs text-gray-400 mt-2">{drName((r.doctor_name as string) || 'Unknown')}{r.hospital_name ? ` · ${r.hospital_name as string}` : ''} · {new Date(r.created_at as string).toLocaleString()}</p>
                                                            {(r.medicines as { name: string; dosage: string; duration: string }[])?.length > 0 && (
                                                                <div className="mt-2 text-sm text-gray-600 bg-gray-50 p-3 rounded-xl border border-gray-100">
                                                                    <p className="font-semibold text-gray-700 mb-1">Prescription:</p>
                                                                    <ul className="list-disc list-inside space-y-0.5">
                                                                        {(r.medicines as { name: string; dosage: string; duration: string }[]).map((m, i) => (
                                                                            <li key={i}>{m.name} — {m.dosage} for {m.duration}</li>
                                                                        ))}
                                                                    </ul>
                                                                </div>
                                                            )}
                                                            {(r.attachment_url as string) && (
                                                                <div className="mt-3">
                                                                    <p className="font-semibold text-gray-700 text-sm mb-2 flex items-center gap-1"><FileText className="w-4 h-4 text-teal-600" /> Attached File:</p>
                                                                    {(r.attachment_url as string).toLowerCase().match(/\.(jpeg|jpg|gif|png)$/) != null ? (
                                                                        <a href={r.attachment_url as string} target="_blank" rel="noreferrer">
                                                                            <img src={r.attachment_url as string} alt="Medical Attachment" className="max-h-48 rounded-lg border border-gray-200 object-cover hover:opacity-90 transition-opacity" />
                                                                        </a>
                                                                    ) : (
                                                                        <a href={r.attachment_url as string} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 px-4 py-2 bg-teal-50 text-teal-700 rounded-lg text-sm font-medium hover:bg-teal-100 transition-colors border border-teal-200">
                                                                            <Download className="w-4 h-4" /> Download PDF/Document
                                                                        </a>
                                                                    )}
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                            {patientTimeline.records.length === 0 && <p className="text-center text-gray-500 py-12">No records found for this patient.</p>}
                                        </>
                                    ) : (
                                        <div className="h-full flex flex-col items-center justify-center text-gray-400 py-12">
                                            <FileText className="w-12 h-12 mb-4 opacity-20" />
                                            <p>Select a patient to view their timeline</p>
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}
                        {/* Lookup Tab */}
                        {tab === 'lookup' && (
                            <div className="max-w-lg">
                                <div className="bg-white rounded-2xl border border-teal-100 p-6">
                                    <h3 className="font-semibold text-gray-900 mb-4">Search Patient by Name or Health ID</h3>
                                    <div className="flex gap-2 mb-4">
                                        <input value={healthIdSearch} onChange={(e) => setHealthIdSearch(e.target.value)} placeholder="e.g., Name or MED-0000-0000" className={`${inputClass} flex-1`} />
                                        <button onClick={lookupPatient} className="px-5 py-2.5 bg-teal-500 text-white rounded-xl text-sm font-medium hover:bg-teal-600">
                                            <Search className="w-4 h-4" />
                                        </button>
                                        <button
                                            onClick={() => {
                                                if (scanning) {
                                                    setScanning(false);
                                                    return;
                                                }
                                                setScanning(true);
                                                setTimeout(() => {
                                                    const scanner = new Html5Qrcode('qr-reader');
                                                    scanner.start(
                                                        { facingMode: 'environment' },
                                                        { fps: 10, qrbox: { width: 250, height: 250 } },
                                                        (decodedText) => {
                                                            // Parse MEDLEDGER|HEALTH_ID|NAME format
                                                            const parts = decodedText.split('|');
                                                            const healthId = parts.length >= 2 ? parts[1] : decodedText;
                                                            setHealthIdSearch(healthId);
                                                            scanner.stop().then(() => setScanning(false));
                                                            // Auto-search
                                                            setTimeout(() => {
                                                                setLookupError('');
                                                                setLookupResult(null);
                                                                api.get(`/patients/lookup/${healthId}`)
                                                                    .then((res) => setLookupResult(res.data))
                                                                    .catch((err: unknown) => {
                                                                        const error = err as { response?: { data?: { detail?: string } } };
                                                                        setLookupError(error.response?.data?.detail || 'Not found');
                                                                    });
                                                            }, 100);
                                                        },
                                                        () => { /* ignore scan errors */ },
                                                    ).catch(() => setScanning(false));
                                                }, 100);
                                            }}
                                            className={`px-4 py-2.5 rounded-xl text-sm font-medium transition-colors ${scanning ? 'bg-red-500 text-white hover:bg-red-600' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}>
                                            <Camera className="w-4 h-4" />
                                        </button>
                                    </div>

                                    {scanning && (
                                        <div className="mb-4 rounded-xl overflow-hidden border border-teal-200">
                                            <div id="qr-reader" style={{ width: '100%' }}></div>
                                        </div>
                                    )}

                                    {lookupError && <p className="text-red-500 text-sm">{lookupError}</p>}

                                    {lookupResult && lookupResult.length > 0 && (
                                        <div className="space-y-4">
                                            {lookupResult.map((patient: Record<string, unknown>) => {
                                                const cStatus = patient.consent_status as string | null;
                                                return (
                                                    <div key={patient.id as string} className="border border-teal-200 rounded-xl p-4 bg-teal-50">
                                                        <p className="font-semibold text-gray-900">{patient.name as string}</p>
                                                        <p className="text-sm text-gray-500">{patient.health_id as string} · {patient.gender as string} · {patient.blood_group as string}</p>
                                                        {(patient.allergies as string[])?.length > 0 && (
                                                            <p className="text-sm text-amber-600 mt-1">⚠️ Allergies: {(patient.allergies as string[]).join(', ')}</p>
                                                        )}
                                                        <div className="mt-3 pt-3 border-t border-teal-200 flex items-center justify-between">
                                                            {cStatus === 'APPROVED' ? (
                                                                <span className="text-xs px-2.5 py-1 rounded-lg bg-green-100 text-green-700 font-medium">Access Active</span>
                                                            ) : cStatus === 'PENDING' || pendingRequests.has(patient.id as string) ? (
                                                                <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                                                                    <span className="text-xs px-3 py-1 bg-blue-100 text-blue-700 font-medium rounded-lg">
                                                                        Pending request...
                                                                    </span>
                                                                    <button
                                                                        onClick={() => cancelConsent(patient.id as string)}
                                                                        className="text-xs px-2 py-1 bg-red-50 hover:bg-red-100 text-red-600 font-medium rounded-lg transition-colors cursor-pointer border border-red-100"
                                                                    >
                                                                        Cancel
                                                                    </button>
                                                                </div>
                                                            ) : (
                                                                <div className="flex gap-2 w-full">
                                                                    <input value={consentPurpose} onChange={(e) => setConsentPurpose(e.target.value)} placeholder="Purpose (e.g., Medical consultation)" className={`${inputClass} !mb-0 flex-1`} />
                                                                    <button onClick={() => requestConsent(patient.id as string)}
                                                                        className="px-5 py-2 bg-teal-500 text-white rounded-xl text-sm font-medium hover:bg-teal-600 whitespace-nowrap">Request Access</button>
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}
                                    {lookupResult && lookupResult.length === 0 && (
                                        <p className="text-gray-500 text-sm py-4 text-center">No patients found matching your search.</p>
                                    )}
                                </div>
                            </div>
                        )}

                        {/* Register Patient Tab */}
                        {tab === 'register' && (
                            <div className="max-w-lg">
                                <div className="bg-white rounded-2xl border border-teal-100 p-6">
                                    <h3 className="font-semibold text-gray-900 mb-4">Register New Patient</h3>

                                    {regResult && (
                                        <div className="bg-teal-50 border border-teal-200 rounded-xl p-4 mb-4">
                                            <p className="font-semibold text-teal-700">✅ Patient registered!</p>
                                            <p className="text-sm text-teal-600">Name: {regResult.name} · Health ID: <span className="font-mono font-bold">{regResult.health_id}</span></p>
                                            <p className="text-xs text-gray-500 mt-1">Patient can login with their Aadhaar number + the password you set.</p>
                                        </div>
                                    )}

                                    {/* Step 1: Aadhaar Verification */}
                                    <div className="space-y-3 mb-4">
                                        <label className="block text-sm font-medium text-gray-700">Aadhaar Number *</label>
                                        <div className="flex gap-2">
                                            <input value={regForm.aadhaar_number} disabled={regAadhaarVerified}
                                                onChange={(e) => setRegForm({ ...regForm, aadhaar_number: e.target.value.replace(/\D/g, '').slice(0, 12) })}
                                                placeholder="Enter 12-digit Aadhaar" maxLength={12} className={`flex-1 ${inputClass}`} />
                                            {!regAadhaarVerified ? (
                                                <button type="button" onClick={verifyRegAadhaar} disabled={regForm.aadhaar_number.length !== 12}
                                                    className="px-4 py-2 bg-teal-500 text-white rounded-xl text-sm font-medium hover:bg-teal-600 disabled:opacity-50 whitespace-nowrap">
                                                    Verify
                                                </button>
                                            ) : (
                                                <span className="px-3 py-2 bg-green-100 text-green-700 rounded-xl text-sm font-medium flex items-center gap-1">✅</span>
                                            )}
                                        </div>
                                        <p className="text-xs text-gray-400">{regForm.aadhaar_number.length}/12 digits</p>
                                    </div>

                                    {regAadhaarVerified && !regOtpVerified && (
                                        <div className="space-y-3 mb-4 bg-gray-50 rounded-xl p-4 border border-gray-100">
                                            <p className="text-sm text-gray-600">Aadhaar found! OTP will be sent on {regMaskedPhone} for verification.</p>
                                            {!regOtpSent ? (
                                                <button type="button" onClick={sendRegOtp}
                                                    className="w-full py-2.5 bg-teal-500 text-white rounded-xl text-sm font-medium hover:bg-teal-600">
                                                    Send OTP
                                                </button>
                                            ) : (
                                                <div className="flex gap-2">
                                                    <input value={regOtp} onChange={(e) => setRegOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                                        placeholder="Enter 6-digit OTP" maxLength={6} className={`flex-1 ${inputClass}`} />
                                                    <button type="button" onClick={checkRegOtp} disabled={regOtp.length !== 6}
                                                        className="px-4 py-2 bg-teal-500 text-white rounded-xl text-sm font-medium hover:bg-teal-600 disabled:opacity-50 whitespace-nowrap">
                                                        Verify OTP
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    {regOtpVerified && (
                                        <div className="flex items-center gap-2 text-green-600 bg-green-50 px-3 py-2 rounded-xl border border-green-200 text-sm mb-4">
                                            ✅ Aadhaar verified successfully!
                                        </div>
                                    )}

                                    {/* Step 2: Patient Details */}
                                    {regOtpVerified && (
                                        <form onSubmit={registerPatient} className="space-y-3">
                                            <input value={regForm.name} onChange={(e) => setRegForm({ ...regForm, name: e.target.value })} placeholder="Full Name (as on Aadhaar)" required className={inputClass} />
                                            <div>
                                                <label className="block text-sm font-medium text-gray-700 mb-1">Date of Birth *</label>
                                                <input type="date" value={regForm.dob} onChange={(e) => setRegForm({ ...regForm, dob: e.target.value })} required className={inputClass} />
                                            </div>
                                            <select value={regForm.gender} onChange={(e) => setRegForm({ ...regForm, gender: e.target.value })} className={inputClass}>
                                                <option value="Male">Male</option>
                                                <option value="Female">Female</option>
                                                <option value="Other">Other</option>
                                            </select>
                                            <select value={regForm.blood_group} onChange={(e) => setRegForm({ ...regForm, blood_group: e.target.value })} className={inputClass}>
                                                <option value="Unknown">Unknown</option>
                                                {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((bg) => <option key={bg} value={bg}>{bg}</option>)}
                                            </select>
                                            <input value={regForm.allergies} onChange={(e) => setRegForm({ ...regForm, allergies: e.target.value })} placeholder="Allergies (comma-separated)" className={inputClass} />
                                            <input value={regForm.emergency_contact} onChange={(e) => setRegForm({ ...regForm, emergency_contact: e.target.value })} placeholder="Emergency Contact" className={inputClass} />
                                            <div>
                                                <label className="block text-sm font-medium text-gray-700 mb-1">Set Password for Patient *</label>
                                                <input type="password" value={regForm.password} onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
                                                    placeholder="Min 6 characters" required minLength={6} className={inputClass} />
                                                <p className="text-xs text-gray-400 mt-1">Share this password with the patient so they can log in.</p>
                                            </div>
                                            <button type="submit" disabled={loading}
                                                className="w-full py-2.5 bg-gradient-to-r from-teal-500 to-emerald-600 text-white rounded-xl font-medium hover:shadow-lg transition-all disabled:opacity-50">
                                                {loading ? 'Registering...' : 'Register Patient'}
                                            </button>
                                        </form>
                                    )}
                                </div>
                            </div>
                        )}

                        {/* AI Tab */}
                        {tab === 'ai' && (
                            <div className="w-full">
                                <div className="bg-white rounded-2xl border border-teal-100 p-6 shadow-sm">
                                    {/* Header */}
                                    <div className="flex items-center gap-3 mb-2">
                                        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-teal-400 to-emerald-500 flex items-center justify-center shadow-sm">
                                            <Brain className="w-5 h-5 text-white" />
                                        </div>
                                        <div>
                                            <h3 className="font-bold text-gray-900 text-lg">AI Medical Assistant</h3>
                                            <p className="text-xs text-gray-400">Ask questions about your patient's medical profile</p>
                                        </div>
                                        <span className="ml-auto text-xs bg-teal-50 text-teal-700 px-3 py-1 rounded-full font-medium border border-teal-200">🔒 Privacy-Preserving</span>
                                    </div>

                                    <p className="text-xs text-gray-400 mb-4 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2">⚠️ Patient data is anonymized before being sent to AI. Names, IDs, and contact info are never shared.</p>

                                    {/* Patient selector + Quick actions row */}
                                    <div className="flex flex-col sm:flex-row gap-3 mb-4">
                                        <select value={aiPatientId} onChange={(e) => { setAiPatientId(e.target.value); setAiMessages([]); }}
                                            className={`${inputClass} flex-1 !mb-0`}>
                                            <option value="">Select a patient...</option>
                                            {activePatients.map((p) => <option key={p.patient_id} value={p.patient_id}>{p.patient_name} ({p.patient_health_id})</option>)}
                                        </select>
                                        {aiPatientId && (
                                            <button onClick={async () => {
                                                setAiLoading(true);
                                                try {
                                                    const res = await api.post(`/ai/summarize/${aiPatientId}`);
                                                    setAiMessages([{ role: 'ai', content: res.data.summary }]);
                                                } catch { setAiMessages([{ role: 'ai', content: 'Failed to get summary' }]); }
                                                finally { setAiLoading(false); }
                                            }} className="px-4 py-2.5 bg-gradient-to-r from-teal-50 to-emerald-50 text-teal-700 rounded-xl text-sm font-medium hover:from-teal-100 hover:to-emerald-100 border border-teal-200 transition-all whitespace-nowrap">
                                                📋 Quick Summary
                                            </button>
                                        )}
                                    </div>

                                    {/* Chat Messages */}
                                    <div ref={aiChatRef} className="bg-gray-50 rounded-xl p-5 mb-4 h-[500px] overflow-y-auto space-y-4 scroll-smooth">
                                        {aiMessages.length === 0 && (
                                            <div className="h-full flex flex-col items-center justify-center text-gray-400">
                                                <Brain className="w-12 h-12 mb-3 opacity-20" />
                                                <p className="text-sm font-medium">No conversation yet</p>
                                                <p className="text-xs mt-1">Select a patient and ask questions about their medical profile</p>
                                            </div>
                                        )}
                                        {aiMessages.map((m, i) => (
                                            <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                                                {m.role !== 'user' && (
                                                    <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-teal-400 to-emerald-500 flex items-center justify-center mr-2 mt-1 shrink-0">
                                                        <Brain className="w-3.5 h-3.5 text-white" />
                                                    </div>
                                                )}
                                                <div className={`max-w-[85%] rounded-2xl text-sm ${m.role === 'user'
                                                        ? 'bg-teal-500 text-white px-4 py-2.5'
                                                        : 'bg-white border border-gray-200 text-gray-700 px-5 py-4 shadow-sm'
                                                    }`}>
                                                    {m.role === 'user' ? (
                                                        <span className="whitespace-pre-wrap">{m.content}</span>
                                                    ) : (
                                                        <div className="ai-markdown-content">
                                                            <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown>
                                                        </div>
                                                    )}
                                                </div>
                                            </div>
                                        ))}
                                        {aiLoading && (
                                            <div className="flex items-center gap-3 text-gray-400 text-sm py-2">
                                                <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-teal-400 to-emerald-500 flex items-center justify-center shrink-0">
                                                    <Loader2 className="w-3.5 h-3.5 text-white animate-spin" />
                                                </div>
                                                <span className="animate-pulse">AI is analyzing patient data...</span>
                                            </div>
                                        )}
                                    </div>

                                    {/* Input area */}
                                    <div className="flex gap-2">
                                        <input value={aiInput} onChange={(e) => setAiInput(e.target.value)}
                                            onKeyDown={(e) => e.key === 'Enter' && sendAiMessage()}
                                            placeholder={aiPatientId ? "Ask about this patient's history, medications, conditions..." : 'Select a patient first...'}
                                            disabled={!aiPatientId}
                                            className={`${inputClass} flex-1 !mb-0`} />
                                        <button onClick={sendAiMessage} disabled={!aiPatientId || aiLoading}
                                            className="px-5 py-2.5 bg-gradient-to-r from-teal-500 to-emerald-600 text-white rounded-xl hover:shadow-lg hover:shadow-teal-200 transition-all disabled:opacity-50 disabled:shadow-none">
                                            <Send className="w-4 h-4" />
                                        </button>
                                    </div>
                                </div>
                            </div>
                        )}
                    </>
                )}
            </div>
            <LogoutModal isOpen={showLogoutModal} onClose={() => setShowLogoutModal(false)} onConfirm={logout} />
        </div >
    );
}
