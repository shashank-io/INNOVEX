import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../api';
import { Heart, LogOut, Search, Plus, Send, Brain, AlertTriangle, Loader2, Users, FileText, CreditCard, Camera, Download, Building2, ShieldCheck, Clock, Lock, Activity, ChevronDown, ChevronUp, Bookmark, BookmarkCheck, Trash2 } from 'lucide-react';
import { downloadIdCard } from '../utils/downloadIdCard';
import { QRCodeSVG } from 'qrcode.react';
import { Html5Qrcode } from 'html5-qrcode';
import LogoutModal from '../components/LogoutModal';
import BlockchainProofModal from '../components/BlockchainProofModal';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useLiveUpdates, type LiveEvent } from '../hooks/useLiveUpdates';
import LiveToast, { type ToastData } from '../components/LiveToast';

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
    is_saved?: boolean;
    is_pending?: boolean;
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

const formatVisitDate = (dateStr?: string | null): string => {
    if (!dateStr) return 'Past Visit';
    try {
        const cleanStr = dateStr.endsWith('Z') ? dateStr : `${dateStr}Z`;
        const dateObj = new Date(cleanStr);
        const validDate = isNaN(dateObj.getTime()) ? new Date(dateStr) : dateObj;
        if (isNaN(validDate.getTime())) return dateStr;
        const today = new Date();
        if (validDate.toDateString() === today.toDateString()) {
            return 'Today';
        }
        return validDate.toLocaleDateString();
    } catch {
        return 'Past Visit';
    }
};

export default function DoctorDashboard() {
    const { user, logout } = useAuth();
    const [showLogoutModal, setShowLogoutModal] = useState(false);
    const [showIdCard, setShowIdCard] = useState(false);
    const [liveToast, setLiveToast] = useState<ToastData | null>(null);
    const [tab, setTab] = useState<'active' | 'history' | 'lookup' | 'register' | 'ai'>(
        (localStorage.getItem('doctorTab') as any) || 'active'
    );
    useEffect(() => { localStorage.setItem('doctorTab', tab); }, [tab]);
    const [activePatients, setActivePatients] = useState<ActivePatient[]>([]);
    const [myPatients, setMyPatients] = useState<MyPatient[]>([]);
    const [searchTerm, setSearchTerm] = useState('');
    const [selectedPatient, setSelectedPatient] = useState<string | null>(null);
    const [patientTimeline, setPatientTimeline] = useState<{ patient: Record<string, unknown>; records: Record<string, unknown>[] } | null>(null);
    const [selectedBlockchainRecord, setSelectedBlockchainRecord] = useState<Record<string, unknown> | null>(null);
    const [tick, setTick] = useState(0);
    const [pendingRequests, setPendingRequests] = useState<Set<string>>(new Set());

    // Live real-time socket listener (instant push without polling)
    useLiveUpdates({
        onEvent: (event: LiveEvent) => {
            // Automatically sync dashboard without reloading or polling
            loadActivePatients();
            loadMyPatients();

            if (healthIdSearch.trim()) {
                lookupPatient();
            }

            if (selectedPatient && event.data?.patient_id === selectedPatient) {
                loadTimeline(selectedPatient);
            }

            const approvedPatientId = event.data?.patient_id;
            if (event.type === 'CONSENT_APPROVED' && approvedPatientId) {
                setPendingRequests(prev => {
                    const updated = new Set(prev);
                    updated.delete(approvedPatientId);
                    return updated;
                });
            }

            let title = 'Live Sync Update';
            if (event.type === 'CONSENT_APPROVED') {
                title = 'Access Request Approved!';
            } else if (event.type === 'CONSENT_DENIED') {
                title = 'Access Request Declined';
            } else if (event.type === 'CONSENT_REVOKED') {
                title = 'Consent Revoked';
            }

            setLiveToast({
                id: Date.now().toString(),
                type: event.type,
                title,
                message: event.message || 'Patient access status updated live.',
            });
        },
    });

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
            loadMyPatients();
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

    const releaseConsent = async (patientId: string, patientName?: string) => {
        const confirmed = window.confirm(
            `Are you sure you want to end this consultation early and release record access for ${patientName || 'this patient'}?\n\nThis patient will remain in your Patient History.`
        );
        if (!confirmed) return;

        try {
            await api.post(`/consent/release/${patientId}`);
            if (selectedPatient === patientId) {
                setSelectedPatient(null);
                setPatientTimeline(null);
            }
            loadActivePatients();
            loadMyPatients();
            setLiveToast({
                id: Date.now().toString(),
                type: 'CONSENT_REVOKED',
                title: 'Session Concluded',
                message: `Record access permission for ${patientName || 'patient'} has been released.`,
            });
        } catch (err: unknown) {
            const error = err as { response?: { data?: { detail?: string } } };
            alert(error.response?.data?.detail || 'Failed to release consent');
        }
    };

    const addPatientToHistory = async (patientId: string, patientName?: string) => {
        try {
            await api.post(`/patients/my-patients/add/${patientId}`);
            loadMyPatients();
            setLiveToast({
                id: Date.now().toString(),
                type: 'RECORD_ADDED',
                title: 'Added to History',
                message: `${patientName || 'Patient'} is now saved in your Patient History.`,
            });
        } catch (err: unknown) {
            const error = err as { response?: { data?: { detail?: string } } };
            alert(error.response?.data?.detail || 'Failed to add patient to history');
        }
    };

    const removePatientFromHistory = async (patientId: string) => {
        if (!window.confirm('Remove this patient from your history list?')) return;
        try {
            await api.delete(`/patients/my-patients/remove/${patientId}`);
            loadMyPatients();
        } catch {
            alert('Failed to remove from history');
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
            loadMyPatients();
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
        <div className="min-h-screen bg-gradient-to-br from-teal-50 via-white to-emerald-50 text-gray-900 w-full max-w-full overflow-x-hidden">
            {/* Sticky Modern Navbar */}
            <nav className="sticky top-0 z-40 flex items-center justify-between px-4 sm:px-6 py-3.5 bg-white/85 backdrop-blur-md border-b border-teal-100/80 shadow-xs">
                <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 bg-gradient-to-br from-teal-500 to-emerald-600 rounded-xl flex items-center justify-center shadow-sm shadow-teal-500/20 shrink-0">
                        <Heart className="w-5 h-5 text-white" />
                    </div>
                    <div className="flex items-center">
                        <span className="text-lg sm:text-xl font-extrabold bg-gradient-to-r from-teal-600 to-emerald-600 bg-clip-text text-transparent">MedLedger</span>
                        <span className="hidden sm:inline-block text-[10px] uppercase font-bold tracking-widest text-teal-700 ml-2.5 px-2 py-0.5 rounded-full bg-teal-50 border border-teal-200/60">Doctor</span>
                    </div>
                </div>
                <div className="flex items-center gap-2 sm:gap-3">
                    <div className="flex items-center gap-2 px-3 py-1.5 bg-teal-50/80 border border-teal-100/80 rounded-full">
                        <span className="text-xs sm:text-sm font-semibold text-teal-900 truncate max-w-[130px] sm:max-w-none">
                            🩺 {drName(user?.name || '')}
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

            <div className="max-w-6xl mx-auto px-3 sm:px-6 py-6 sm:py-8">
                {/* Header & Doctor Info */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
                    <div>
                        <div className="flex items-center gap-2.5 mb-1">
                            <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900 tracking-tight">Doctor Dashboard</h1>
                            <span className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" /> Active
                            </span>
                        </div>
                        <p className="text-sm text-gray-500">
                            {user?.specialization || 'General Practitioner'}
                            {affiliations.filter(a => a.status === 'APPROVED').length > 0 && (
                                <span className="text-teal-600 font-medium"> · {affiliations.filter(a => a.status === 'APPROVED').map(a => a.hospital_name).join(', ')}</span>
                            )}
                        </p>
                    </div>

                    {/* Quick Stats Pill on header */}
                    {hasAccess && (
                        <div className="flex items-center gap-2 self-start sm:self-auto bg-white/80 backdrop-blur-sm border border-teal-100 rounded-2xl p-1.5 px-3.5 shadow-xs">
                            <div className="flex items-center gap-2.5 text-xs font-medium text-gray-600">
                                <span className="flex items-center justify-center min-w-[24px] h-6 px-1.5 rounded-lg bg-teal-50 text-teal-700 font-bold">
                                    {activePatients.filter(p => !p.expires_at || getTimeRemaining(p.expires_at) !== 'Expired').length}
                                </span>
                                <span>Active Patients</span>
                            </div>
                        </div>
                    )}
                </div>

                {/* Doctor ID Card (Collapsible, Modern Glassmorphic) */}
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
                                        My Doctor ID Card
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
                                    <QRCodeSVG value={`MEDLEDGER|DOC|${user.unique_id}|${user.name}`} size={120} />
                                </div>
                                <div className="text-center sm:text-left flex-1 min-w-0">
                                    <p className="text-teal-100 text-xs font-semibold tracking-wider uppercase mb-0.5">Doctor ID</p>
                                    <p className="text-2xl sm:text-3xl font-extrabold tracking-wider mb-1 font-mono">{user.unique_id}</p>
                                    <p className="text-teal-50 text-sm sm:text-base font-semibold">{drName(user.name)} · <span className="text-teal-200 font-normal">{user.specialization || 'General Practitioner'}</span></p>
                                    {affiliations.filter(a => a.status === 'APPROVED').length > 0 && (
                                        <p className="text-teal-200 text-xs sm:text-sm mt-1">
                                            {affiliations.filter(a => a.status === 'APPROVED').map(a => a.hospital_name).join(' · ')}
                                        </p>
                                    )}
                                    <div className="mt-3.5 flex justify-center sm:justify-start">
                                        <button
                                            onClick={() => downloadIdCard({
                                                name: drName(user.name),
                                                roleLabel: 'Doctor',
                                                uniqueId: user.unique_id!,
                                                subtitle: user.specialization || 'General Practitioner',
                                                qrData: `MEDLEDGER|DOC|${user.unique_id}|${user.name}`,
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
                        {/* Tabs Bar (Mobile Responsive & Scrollable) */}
                        <div className="w-full max-w-full overflow-x-auto no-scrollbar pb-1 mb-6">
                            <div className="inline-flex items-center gap-1.5 bg-white/90 backdrop-blur-sm rounded-2xl p-1.5 border border-teal-100 shadow-xs">
                                {([
                                    { key: 'active', label: 'Active Patients', icon: <Users className="w-4 h-4" /> },
                                    { key: 'history', label: 'Patient History', icon: <FileText className="w-4 h-4" /> },
                                    { key: 'lookup', label: 'Patient Lookup', icon: <Search className="w-4 h-4" /> },
                                    { key: 'register', label: 'Register Patient', icon: <Plus className="w-4 h-4" /> },
                                    { key: 'ai', label: 'AI Assistant', icon: <Brain className="w-4 h-4" /> },
                                ] as const).map((t) => (
                                    <button key={t.key} onClick={() => { setTab(t.key); setSearchTerm(''); }}
                                        className={`flex items-center gap-2 px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all whitespace-nowrap cursor-pointer ${tab === t.key ? 'bg-gradient-to-r from-teal-500 to-emerald-600 text-white shadow-sm shadow-teal-500/30' : 'text-gray-600 hover:text-gray-900 hover:bg-teal-50/60'}`}>
                                        {t.icon} <span>{t.label}</span>
                                    </button>
                                ))}
                                {/* Blocked Diabetes Analysis Button */}
                                <button
                                    type="button"
                                    disabled
                                    title="Diabetes Analysis — Currently Blocked (Feature in Development)"
                                    className="flex items-center gap-2 px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-xl text-xs sm:text-sm font-medium text-gray-400 bg-gray-50 border border-dashed border-gray-200 cursor-not-allowed select-none whitespace-nowrap opacity-85"
                                >
                                    <Activity className="w-4 h-4 text-gray-400" />
                                    <span>Diabetes Analysis</span>
                                    <span className="inline-flex items-center gap-1 text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200/70">
                                        <Lock className="w-2.5 h-2.5" /> Blocked
                                    </span>
                                </button>
                            </div>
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
                                                <div
                                                    key={p.consent_id}
                                                    role="button"
                                                    tabIndex={0}
                                                    onClick={() => loadTimeline(p.patient_id)}
                                                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') loadTimeline(p.patient_id); }}
                                                    className={`w-full text-left p-4 rounded-xl border transition-all cursor-pointer ${selectedPatient === p.patient_id ? 'border-teal-500 bg-teal-50 shadow-xs' : 'border-gray-200 bg-white hover:border-teal-200'}`}
                                                >
                                                    <div className="flex items-center justify-between">
                                                        <p className="font-semibold text-gray-900">{p.patient_name}</p>
                                                        {p.expires_at && (
                                                            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${getTimeRemaining(p.expires_at) === 'Expired' ? 'bg-red-50 text-red-600 border border-red-200' : 'bg-amber-50 text-amber-700 border border-amber-200'}`}>
                                                                ⏱ {getTimeRemaining(p.expires_at)}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="flex items-center justify-between mt-2 pt-2 border-t border-gray-100">
                                                        <p className="text-xs text-gray-500 font-mono">{p.patient_health_id}</p>
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                releaseConsent(p.patient_id, p.patient_name);
                                                            }}
                                                            title="Conclude consultation and release permissions before timer expires"
                                                            className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 transition-colors flex items-center gap-1 cursor-pointer active:scale-95"
                                                        >
                                                            <Lock className="w-3 h-3 text-rose-600" />
                                                            <span>End Access</span>
                                                        </button>
                                                    </div>
                                                </div>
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
                                            <div className="bg-white rounded-2xl border border-teal-100 p-5 mb-4 shadow-xs">
                                                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                                                    <div>
                                                        <div className="flex items-center gap-2">
                                                            <h3 className="font-bold text-gray-900 text-lg">{(patientTimeline.patient as Record<string, unknown>).name as string}</h3>
                                                            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                                                Active Consultation
                                                            </span>
                                                        </div>
                                                        <p className="text-sm text-gray-500 mt-0.5">
                                                            {(patientTimeline.patient as Record<string, unknown>).health_id as string} · {(patientTimeline.patient as Record<string, unknown>).gender as string} · {(patientTimeline.patient as Record<string, unknown>).blood_group as string}
                                                        </p>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        onClick={() => releaseConsent(selectedPatient!, (patientTimeline.patient as Record<string, unknown>).name as string)}
                                                        className="self-start sm:self-auto px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 transition-all flex items-center gap-1.5 cursor-pointer shadow-xs active:scale-95"
                                                        title="Conclude consultation and release permissions before time expires"
                                                    >
                                                        <Lock className="w-4 h-4 text-rose-600" />
                                                        <span>End Access Early</span>
                                                    </button>
                                                </div>
                                                {((patientTimeline.patient as Record<string, unknown>).allergies as string[])?.length > 0 && (
                                                    <div className="flex items-center gap-1.5 mt-3 text-amber-700 bg-amber-50/80 px-3 py-1.5 rounded-xl border border-amber-200/80 text-xs sm:text-sm">
                                                        <AlertTriangle className="w-4 h-4 shrink-0" />
                                                        <span className="font-medium">Allergies: {((patientTimeline.patient as Record<string, unknown>).allergies as string[]).join(', ')}</span>
                                                    </div>
                                                )}
                                            </div>

                                            {/* Add Record */}
                                            <details className="bg-white rounded-2xl border border-teal-100 p-5 mb-4">
                                                <summary className="cursor-pointer font-semibold text-teal-700 flex items-center gap-2">
                                                    <Plus className="w-5 h-5" /> Add New Record
                                                </summary>
                                                <form onSubmit={addRecord} className="mt-4 space-y-4">
                                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
                                                        <div>
                                                            <label className="block text-sm font-medium text-gray-700 mb-1">Type</label>
                                                            <select required className="w-full px-4 py-2.5 rounded-xl border border-gray-200 focus:ring-2 focus:ring-teal-500 outline-none text-sm"
                                                                value={recForm.type} onChange={e => setRecForm({ ...recForm, type: e.target.value })}>
                                                                <option value="DIAGNOSIS">Diagnosis</option>
                                                                <option value="PRESCRIPTION">Prescription</option>
                                                                <option value="LAB_REPORT">Lab Report</option>
                                                                <option value="VACCINATION">Vaccination</option>
                                                            </select>
                                                        </div>
                                                        <div>
                                                            <label className="block text-sm font-medium text-gray-700 mb-1">Date</label>
                                                            <input type="date" required className="w-full px-4 py-2.5 rounded-xl border border-gray-200 focus:ring-2 focus:ring-teal-500 outline-none text-sm"
                                                                value={recForm.record_date} onChange={e => setRecForm({ ...recForm, record_date: e.target.value })} />
                                                        </div>
                                                    </div>
                                                    <div>
                                                        <label className="block text-sm font-medium text-gray-700 mb-1">Title</label>
                                                        <input type="text" required placeholder="e.g. Annual Checkup" className="w-full px-4 py-2.5 rounded-xl border border-gray-200 focus:ring-2 focus:ring-teal-500 outline-none text-sm"
                                                            value={recForm.title} onChange={e => setRecForm({ ...recForm, title: e.target.value })} />
                                                    </div>
                                                    <div>
                                                        <label className="block text-sm font-medium text-gray-700 mb-1">Description / Notes</label>
                                                        <textarea required rows={3} placeholder="Detailed medical notes" className="w-full px-4 py-2.5 rounded-xl border border-gray-200 focus:ring-2 focus:ring-teal-500 outline-none text-sm"
                                                            value={recForm.description} onChange={e => setRecForm({ ...recForm, description: e.target.value })} />
                                                    </div>

                                                    {/* File Upload UI */}
                                                    <div>
                                                        <label className="block text-sm font-medium text-gray-700 mb-1">Attachments (Optional)</label>
                                                        <div className="border-2 border-dashed border-gray-300 rounded-xl p-4 sm:p-6 text-center hover:bg-gray-50 transition-colors">
                                                            <div className="flex flex-col items-center justify-center">
                                                                <Camera className="w-8 h-8 text-gray-400 mb-2" />
                                                                <p className="text-sm text-gray-600 mb-1">Upload reports, X-rays, or prescriptions</p>
                                                                <p className="text-xs text-gray-400 mb-4">PNG, JPG, PDF up to 10MB</p>
                                                                {recordFile ? (
                                                                    <div className="flex flex-col items-center gap-2">
                                                                        <span className="text-sm font-medium text-teal-800 bg-teal-50 px-3 py-1 rounded-md">{recordFile.name}</span>
                                                                        <button type="button" onClick={(e) => { e.preventDefault(); setRecordFile(null); }} className="text-red-500 hover:text-red-700 text-sm font-semibold cursor-pointer">Remove File</button>
                                                                    </div>
                                                                ) : (
                                                                    <div className="flex flex-wrap justify-center gap-3 mt-2">
                                                                        <input type="file" id="record-active-file" className="hidden" accept="image/*,.pdf" onChange={(e) => { if (e.target.files?.[0]) setRecordFile(e.target.files[0]); }} />
                                                                        <label htmlFor="record-active-file" className="px-4 py-2 bg-white border border-gray-300 rounded-xl text-sm font-medium text-gray-700 cursor-pointer hover:bg-gray-50 shadow-xs">
                                                                            Upload File
                                                                        </label>
                                                                        <input type="file" id="record-active-photo" className="hidden" accept="image/*" capture="environment" onChange={(e) => { if (e.target.files?.[0]) setRecordFile(e.target.files[0]); }} />
                                                                        <label htmlFor="record-active-photo" className="px-4 py-2 bg-teal-50 border border-teal-200 rounded-xl text-sm font-medium text-teal-700 cursor-pointer hover:bg-teal-100 shadow-xs">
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
                                                            <div key={i} className="flex flex-col sm:flex-row gap-2 mb-2 p-2 sm:p-0 bg-gray-50/70 sm:bg-transparent rounded-xl border border-gray-100 sm:border-0">
                                                                <input type="text" placeholder="Medicine Name" className="flex-1 px-3 py-2 rounded-lg border border-gray-200 text-sm outline-none w-full sm:w-1/3 bg-white"
                                                                    value={m.name} onChange={e => { const nm = [...recForm.medicines]; nm[i].name = e.target.value; setRecForm({ ...recForm, medicines: nm }); }} />
                                                                <input type="text" placeholder="Dosage (e.g. 500mg)" className="flex-1 px-3 py-2 rounded-lg border border-gray-200 text-sm outline-none w-full sm:w-1/3 bg-white"
                                                                    value={m.dosage} onChange={e => { const nm = [...recForm.medicines]; nm[i].dosage = e.target.value; setRecForm({ ...recForm, medicines: nm }); }} />
                                                                <div className="flex gap-2 w-full sm:w-1/3">
                                                                    <input type="text" placeholder="Duration (e.g. 5 days)" className="flex-1 px-3 py-2 rounded-lg border border-gray-200 text-sm outline-none bg-white"
                                                                        value={m.duration} onChange={e => { const nm = [...recForm.medicines]; nm[i].duration = e.target.value; setRecForm({ ...recForm, medicines: nm }); }} />
                                                                    {i > 0 && <button type="button" onClick={() => { const nm = recForm.medicines.filter((_, idx) => idx !== i); setRecForm({ ...recForm, medicines: nm }); }} className="text-red-500 hover:text-red-700 p-2 font-bold cursor-pointer">✕</button>}
                                                                </div>
                                                            </div>
                                                        ))}
                                                        <button type="button" onClick={() => setRecForm({ ...recForm, medicines: [...recForm.medicines, { name: '', dosage: '', duration: '' }] })} className="text-sm text-teal-600 font-medium hover:underline cursor-pointer">+ Add Medicine</button>
                                                    </div>
                                                    <button type="submit" className="w-full bg-gradient-to-r from-teal-600 to-emerald-600 text-white font-bold py-3 rounded-xl hover:shadow-md hover:shadow-teal-600/20 transition cursor-pointer">Save Medical Record</button>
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
                                                            <div className="mt-3 pt-2.5 border-t border-gray-100 flex items-center justify-between flex-wrap gap-2">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setSelectedBlockchainRecord(r)}
                                                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 transition cursor-pointer"
                                                                >
                                                                    <ShieldCheck className="w-3.5 h-3.5 text-purple-600" />
                                                                    <span>Polygon Blockchain Proof</span>
                                                                </button>
                                                                {Boolean(r.blockchain_tx_hash) && (
                                                                    <a
                                                                        href={(r.explorer_url as string) || `https://amoy.polygonscan.com/tx/${r.blockchain_tx_hash as string}`}
                                                                        target="_blank"
                                                                        rel="noreferrer"
                                                                        className="text-[11px] text-purple-600 hover:text-purple-800 font-mono underline flex items-center gap-1"
                                                                    >
                                                                        Tx: {(r.blockchain_tx_hash as string).slice(0, 8)}...{(r.blockchain_tx_hash as string).slice(-6)} ↗
                                                                    </a>
                                                                )}
                                                            </div>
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
                            <div className="space-y-6">
                                {/* Top Controls & Overview */}
                                <div className="bg-white rounded-2xl border border-teal-100 p-5 sm:p-6 shadow-xs">
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
                                        <div>
                                            <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                                                <FileText className="w-5 h-5 text-teal-600" />
                                                Patient History
                                            </h3>
                                            <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
                                                Patients previously consulted and treated by you.
                                            </p>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <span className="px-3 py-1.5 rounded-xl bg-teal-50 text-teal-700 font-semibold text-xs border border-teal-200/80">
                                                {myPatients.length} Past Patients
                                            </span>
                                            {myPatients.filter(p => p.has_active_consent && (!p.expires_at || getTimeRemaining(p.expires_at) !== 'Expired')).length > 0 && (
                                                <span className="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 font-semibold text-xs border border-emerald-200/80 flex items-center gap-1.5">
                                                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                                                    {myPatients.filter(p => p.has_active_consent && (!p.expires_at || getTimeRemaining(p.expires_at) !== 'Expired')).length} Active Now
                                                </span>
                                            )}
                                        </div>
                                    </div>

                                    {/* Search Bar */}
                                    <div className="relative">
                                        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                        <input
                                            type="text"
                                            placeholder="Search your past patients by Name or Health ID..."
                                            value={searchTerm}
                                            onChange={(e) => setSearchTerm(e.target.value)}
                                            className="w-full pl-9 pr-4 py-2.5 bg-gray-50/70 border border-gray-200 rounded-xl text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent transition-all"
                                        />
                                    </div>
                                </div>

                                {/* Patient Cards Grid */}
                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                    {myPatients
                                        .filter(p => !searchTerm || p.patient_name.toLowerCase().includes(searchTerm.toLowerCase()) || p.patient_health_id.toLowerCase().includes(searchTerm.toLowerCase()))
                                        .map((p) => {
                                            const timeRem = p.expires_at ? getTimeRemaining(p.expires_at) : null;
                                            const isAccessActive = p.has_active_consent && timeRem !== 'Expired';
                                            const isPending = p.is_pending || pendingRequests.has(p.patient_id);

                                            return (
                                                <div
                                                    key={p.patient_id}
                                                    className="bg-white rounded-2xl border border-teal-100 p-5 shadow-xs hover:border-teal-300 hover:shadow-md transition-all flex flex-col justify-between"
                                                >
                                                    <div>
                                                        {/* Patient Header */}
                                                        <div className="flex items-start justify-between gap-3 mb-3">
                                                            <div className="flex items-center gap-3">
                                                                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white font-bold flex items-center justify-center shrink-0 shadow-xs text-sm">
                                                                    {p.patient_name.charAt(0).toUpperCase()}
                                                                </div>
                                                                <div>
                                                                    <h4 className="font-bold text-gray-900 text-base leading-tight">{p.patient_name}</h4>
                                                                    <p className="text-xs font-mono text-gray-400 mt-0.5">{p.patient_health_id}</p>
                                                                </div>
                                                            </div>
                                                            {p.is_saved && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => removePatientFromHistory(p.patient_id)}
                                                                    title="Remove from history"
                                                                    className="text-gray-300 hover:text-red-500 p-1 rounded-lg hover:bg-red-50 transition-colors cursor-pointer shrink-0"
                                                                >
                                                                    <Trash2 className="w-4 h-4" />
                                                                </button>
                                                            )}
                                                        </div>

                                                        {/* Status & Visit Info (NO record count) */}
                                                        <div className="flex items-center justify-between py-2 px-3 bg-gray-50 rounded-xl text-xs text-gray-600 my-3 border border-gray-100">
                                                            <div className="flex items-center gap-1.5">
                                                                <Clock className="w-3.5 h-3.5 text-gray-400" />
                                                                <span>Last Visited:</span>
                                                                <span className="font-semibold text-gray-800">
                                                                    {formatVisitDate(p.last_visit)}
                                                                </span>
                                                            </div>
                                                            {isAccessActive ? (
                                                                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 flex items-center gap-1">
                                                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                                                    ⏱ {timeRem || 'Active'}
                                                                </span>
                                                            ) : isPending ? (
                                                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-100 text-blue-700">
                                                                    Pending
                                                                </span>
                                                            ) : (
                                                                <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-gray-200/80 text-gray-600">
                                                                    Past Patient
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>

                                                    {/* Actions Row */}
                                                    <div className="pt-2 border-t border-gray-100 flex items-center justify-between gap-2 flex-wrap">
                                                        {isAccessActive ? (
                                                            <div className="flex items-center gap-2 w-full">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        setTab('active');
                                                                        loadTimeline(p.patient_id);
                                                                    }}
                                                                    className="flex-1 px-3 py-2 bg-gradient-to-r from-teal-500 to-emerald-600 hover:from-teal-600 hover:to-emerald-700 text-white rounded-xl text-xs font-semibold transition-all shadow-xs active:scale-95 cursor-pointer text-center"
                                                                >
                                                                    View Timeline
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => releaseConsent(p.patient_id, p.patient_name)}
                                                                    title="End session early and release permissions with confirmation"
                                                                    className="px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-xs font-semibold transition-all flex items-center gap-1 cursor-pointer active:scale-95"
                                                                >
                                                                    <Lock className="w-3.5 h-3.5 text-rose-600" />
                                                                    <span>End Access</span>
                                                                </button>
                                                            </div>
                                                        ) : isPending ? (
                                                            <div className="flex items-center justify-between w-full">
                                                                <span className="text-xs px-2.5 py-1 bg-blue-50 text-blue-700 font-medium rounded-lg border border-blue-200">
                                                                    Access requested...
                                                                </span>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => cancelConsent(p.patient_id)}
                                                                    className="text-xs px-2.5 py-1 bg-red-50 hover:bg-red-100 text-red-600 font-medium rounded-lg border border-red-200 transition-colors cursor-pointer"
                                                                >
                                                                    Cancel
                                                                </button>
                                                            </div>
                                                        ) : (
                                                            <div className="flex items-center gap-2 w-full">
                                                                <select
                                                                    className="text-xs px-2 py-1.5 bg-gray-50 border border-gray-200 rounded-xl outline-none text-gray-700 focus:border-teal-500"
                                                                    value={consentDuration}
                                                                    onChange={(e) => setConsentDuration(Number(e.target.value))}
                                                                >
                                                                    <option value={15}>15 min</option>
                                                                    <option value={30}>30 min</option>
                                                                    <option value={45}>45 min</option>
                                                                    <option value={60}>1 hour</option>
                                                                </select>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => requestConsent(p.patient_id)}
                                                                    className="flex-1 px-3 py-1.5 bg-teal-50 hover:bg-teal-100 text-teal-700 border border-teal-200 rounded-xl text-xs font-semibold transition-all cursor-pointer text-center"
                                                                >
                                                                    Request Access
                                                                </button>
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            );
                                        })}
                                </div>

                                {myPatients.length === 0 && (
                                    <div className="bg-white rounded-2xl border border-teal-100 p-8 text-center max-w-xl mx-auto shadow-xs">
                                        <div className="w-12 h-12 bg-teal-50 text-teal-600 rounded-2xl flex items-center justify-center mx-auto mb-3">
                                            <FileText className="w-6 h-6" />
                                        </div>
                                        <h4 className="font-bold text-gray-900 text-lg mb-1">No Past Patients Yet</h4>
                                        <p className="text-sm text-gray-500 mb-4">
                                            Patients will appear here once you have consulted with them and recorded clinical notes or prescriptions.
                                        </p>
                                        <button
                                            type="button"
                                            onClick={() => setTab('lookup')}
                                            className="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-sm font-semibold transition-all cursor-pointer"
                                        >
                                            Lookup a Patient
                                        </button>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Lookup Tab */}
                        {tab === 'lookup' && (
                            <div className="max-w-2xl">
                                <div className="bg-white rounded-2xl border border-teal-100 p-6 shadow-xs">
                                    <h3 className="font-semibold text-gray-900 mb-4">Search Patient by Name or Health ID</h3>
                                    <div className="flex gap-2 mb-4">
                                        <input value={healthIdSearch} onChange={(e) => setHealthIdSearch(e.target.value)} placeholder="e.g., Name or MED-0000-0000" className={`${inputClass} flex-1`} />
                                        <button onClick={lookupPatient} className="px-5 py-2.5 bg-teal-500 text-white rounded-xl text-sm font-medium hover:bg-teal-600 cursor-pointer">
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
                                            className={`px-4 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer ${scanning ? 'bg-red-500 text-white hover:bg-red-600' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}>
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
                                                const patId = patient.id as string;
                                                const patName = patient.name as string;
                                                const isInHistory = myPatients.some(mp => mp.patient_id === patId);

                                                return (
                                                    <div key={patId} className="border border-teal-200 rounded-xl p-4 bg-teal-50/60">
                                                        <div className="flex items-start justify-between gap-3">
                                                            <div>
                                                                <p className="font-semibold text-gray-900 text-base">{patName}</p>
                                                                <p className="text-sm text-gray-500 font-mono mt-0.5">{patient.health_id as string} · {patient.gender as string} · {patient.blood_group as string}</p>
                                                            </div>
                                                            {isInHistory ? (
                                                                <span className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg bg-teal-100 text-teal-800 font-medium border border-teal-200">
                                                                    <BookmarkCheck className="w-3.5 h-3.5 text-teal-600" /> In History
                                                                </span>
                                                            ) : (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => addPatientToHistory(patId, patName)}
                                                                    title="Add this patient to your Patient History"
                                                                    className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg bg-white hover:bg-teal-50 text-teal-700 font-semibold border border-teal-300 transition-colors shadow-xs cursor-pointer active:scale-95"
                                                                >
                                                                    <Bookmark className="w-3.5 h-3.5 text-teal-600" /> + Add to History
                                                                </button>
                                                            )}
                                                        </div>

                                                        {(patient.allergies as string[])?.length > 0 && (
                                                            <p className="text-xs text-amber-700 bg-amber-50 px-2.5 py-1 rounded-lg border border-amber-200/60 mt-2">
                                                                ⚠️ Allergies: {(patient.allergies as string[]).join(', ')}
                                                            </p>
                                                        )}

                                                        <div className="mt-3 pt-3 border-t border-teal-200/80 flex items-center justify-between">
                                                            {cStatus === 'APPROVED' ? (
                                                                <div className="flex items-center gap-2 flex-wrap">
                                                                    <span className="text-xs px-2.5 py-1 rounded-lg bg-green-100 text-green-700 font-semibold">Access Active</span>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => { setTab('active'); loadTimeline(patId); }}
                                                                        className="px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                                                                    >
                                                                        View Timeline
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => releaseConsent(patId, patName)}
                                                                        className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1 cursor-pointer"
                                                                    >
                                                                        <Lock className="w-3.5 h-3.5 text-rose-600" /> End Access Early
                                                                    </button>
                                                                </div>
                                                            ) : cStatus === 'PENDING' || pendingRequests.has(patId) ? (
                                                                <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                                                                    <span className="text-xs px-3 py-1 bg-blue-100 text-blue-700 font-medium rounded-lg">
                                                                        Pending request...
                                                                    </span>
                                                                    <button
                                                                        onClick={() => cancelConsent(patId)}
                                                                        className="text-xs px-2 py-1 bg-red-50 hover:bg-red-100 text-red-600 font-medium rounded-lg transition-colors cursor-pointer border border-red-100"
                                                                    >
                                                                        Cancel
                                                                    </button>
                                                                </div>
                                                            ) : (
                                                                <div className="flex gap-2 w-full">
                                                                    <input value={consentPurpose} onChange={(e) => setConsentPurpose(e.target.value)} placeholder="Purpose (e.g., Medical consultation)" className={`${inputClass} !mb-0 flex-1`} />
                                                                    <button onClick={() => requestConsent(patId)}
                                                                        className="px-5 py-2 bg-teal-500 text-white rounded-xl text-sm font-medium hover:bg-teal-600 whitespace-nowrap cursor-pointer">Request Access</button>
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
                                    <div className="flex flex-col sm:flex-row gap-3 mb-3">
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
                                            }} className="px-4 py-2.5 bg-gradient-to-r from-teal-50 to-emerald-50 text-teal-700 rounded-xl text-sm font-semibold hover:from-teal-100 hover:to-emerald-100 border border-teal-200 transition-all whitespace-nowrap cursor-pointer shadow-xs">
                                                📋 Quick Medical Summary
                                            </button>
                                        )}
                                    </div>

                                    {/* Quick Prompt Suggestion Chips */}
                                    {aiPatientId && aiMessages.length === 0 && (
                                        <div className="flex flex-wrap gap-2 mb-4">
                                            {[
                                                "Summarize current health profile",
                                                "Check active medications & dosage",
                                                "Are there any drug or allergy conflicts?",
                                            ].map((prompt, idx) => (
                                                <button
                                                    key={idx}
                                                    type="button"
                                                    onClick={() => { setAiInput(prompt); }}
                                                    className="text-xs px-3 py-1.5 rounded-full bg-teal-50/80 text-teal-700 hover:bg-teal-100 border border-teal-200/60 transition-all font-medium text-left cursor-pointer"
                                                >
                                                    ✨ {prompt}
                                                </button>
                                            ))}
                                        </div>
                                    )}

                                    {/* Chat Messages */}
                                    <div ref={aiChatRef} className="bg-gray-50/80 rounded-2xl p-4 sm:p-5 mb-4 h-[420px] sm:h-[500px] overflow-y-auto space-y-4 scroll-smooth border border-gray-100">
                                        {aiMessages.length === 0 && (
                                            <div className="h-full flex flex-col items-center justify-center text-gray-400">
                                                <Brain className="w-12 h-12 mb-3 opacity-20" />
                                                <p className="text-sm font-medium">No conversation yet</p>
                                                <p className="text-xs mt-1 text-center">Select an active patient to review clinical history and ask questions</p>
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
            <BlockchainProofModal isOpen={!!selectedBlockchainRecord} onClose={() => setSelectedBlockchainRecord(null)} record={selectedBlockchainRecord} />
            <LiveToast toast={liveToast} onClose={() => setLiveToast(null)} />
        </div>
    );
}
