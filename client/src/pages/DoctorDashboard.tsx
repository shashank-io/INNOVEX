import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../api';
import { Heart, LogOut, Search, Plus, Send, Brain, AlertTriangle, Loader2, Users, FileText, CreditCard, Camera } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { Html5Qrcode } from 'html5-qrcode';

const drName = (n: string) => (n?.startsWith('Dr.') || n?.startsWith('Dr ') ? n : `Dr. ${n}`);

interface ActivePatient {
    consent_id: string;
    patient_id: string;
    patient_name: string;
    patient_health_id: string;
}

interface MyPatient {
    patient_id: string;
    patient_name: string;
    patient_health_id: string;
    last_visit: string;
    record_count: number;
    has_active_consent: boolean;
}

export default function DoctorDashboard() {
    const { user, logout } = useAuth();
    const [tab, setTab] = useState<'patients' | 'lookup' | 'register' | 'ai'>('patients');
    const [activePatients, setActivePatients] = useState<ActivePatient[]>([]);
    const [myPatients, setMyPatients] = useState<MyPatient[]>([]);
    const [selectedPatient, setSelectedPatient] = useState<string | null>(null);
    const [patientTimeline, setPatientTimeline] = useState<{ patient: Record<string, unknown>; records: Record<string, unknown>[] } | null>(null);

    // Lookup
    const [healthIdSearch, setHealthIdSearch] = useState('');
    const [lookupResult, setLookupResult] = useState<Record<string, unknown> | null>(null);
    const [lookupError, setLookupError] = useState('');
    const [consentPurpose, setConsentPurpose] = useState('');
    const [scanning, setScanning] = useState(false);

    // Register patient
    const [regForm, setRegForm] = useState({ name: '', phone: '', dob: '', gender: 'Male', blood_group: 'Unknown', allergies: '', emergency_contact: '' });
    const [regResult, setRegResult] = useState<{ health_id: string; name: string } | null>(null);

    // Add Record
    const [recForm, setRecForm] = useState({ type: 'DIAGNOSIS', title: '', description: '', record_date: new Date().toISOString().split('T')[0], medicines: [{ name: '', dosage: '', duration: '' }] });

    // AI Chat
    const [aiMessages, setAiMessages] = useState<{ role: string; content: string }[]>([]);
    const [aiInput, setAiInput] = useState('');
    const [aiLoading, setAiLoading] = useState(false);
    const [aiPatientId, setAiPatientId] = useState('');

    const [loading, setLoading] = useState(false);

    useEffect(() => { loadActivePatients(); loadMyPatients(); }, []);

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
        setLookupError('');
        setLookupResult(null);
        try {
            const res = await api.get(`/patients/lookup/${healthIdSearch}`);
            setLookupResult(res.data);
        } catch (err: unknown) {
            const error = err as { response?: { data?: { detail?: string } } };
            setLookupError(error.response?.data?.detail || 'Not found');
        }
    };

    const requestConsent = async (patientId: string) => {
        try {
            await api.post('/consent/request', { patient_id: patientId, purpose: consentPurpose || 'Medical consultation' });
            alert('Consent request sent! Patient will approve with OTP.');
            setConsentPurpose('');
            loadActivePatients();
        } catch (err: unknown) {
            const error = err as { response?: { data?: { detail?: string } } };
            alert(error.response?.data?.detail || 'Failed');
        }
    };

    const registerPatient = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        try {
            const res = await api.post('/patients/', {
                ...regForm,
                allergies: regForm.allergies ? regForm.allergies.split(',').map((a) => a.trim()) : [],
            });
            setRegResult({ health_id: res.data.health_id, name: res.data.name });
            setRegForm({ name: '', phone: '', dob: '', gender: 'Male', blood_group: 'Unknown', allergies: '', emergency_contact: '' });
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
            await api.post('/records/', {
                patient_id: selectedPatient,
                type: recForm.type,
                title: recForm.title,
                description: recForm.description,
                record_date: recForm.record_date,
                medicines: meds,
                data: {},
            });
            alert('Record created!');
            loadTimeline(selectedPatient);
            setRecForm({ type: 'DIAGNOSIS', title: '', description: '', record_date: new Date().toISOString().split('T')[0], medicines: [{ name: '', dosage: '', duration: '' }] });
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
                    <button onClick={logout} className="p-2 text-gray-400 hover:text-red-500"><LogOut className="w-5 h-5" /></button>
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
                            <div className="text-center md:text-left">
                                <p className="text-teal-100 text-sm font-medium">Doctor ID</p>
                                <p className="text-3xl font-bold tracking-wider mb-2">{user.unique_id}</p>
                                <p className="text-teal-100">{drName(user.name)} · {user.specialization || 'General Practitioner'}</p>
                            </div>
                        </div>
                    </details>
                )}

                {/* Tabs */}
                <div className="flex gap-1 bg-white rounded-xl p-1 border border-teal-100 mb-6 w-fit">
                    {([
                        { key: 'patients', label: 'My Patients', icon: <Users className="w-4 h-4" /> },
                        { key: 'lookup', label: 'Patient Lookup', icon: <Search className="w-4 h-4" /> },
                        { key: 'register', label: 'Register Patient', icon: <Plus className="w-4 h-4" /> },
                        { key: 'ai', label: 'AI Assistant', icon: <Brain className="w-4 h-4" /> },
                    ] as const).map((t) => (
                        <button key={t.key} onClick={() => setTab(t.key)}
                            className={`px-4 py-2 rounded-lg text-sm font-medium transition-all flex items-center gap-1.5 ${tab === t.key ? 'bg-teal-500 text-white shadow-md' : 'text-gray-600 hover:bg-teal-50'}`}>
                            {t.icon} {t.label}
                        </button>
                    ))}
                </div>

                {/* My Patients Tab */}
                {tab === 'patients' && (
                    <div className="grid md:grid-cols-3 gap-4">
                        {/* Patient List */}
                        <div className="space-y-2">
                            <h3 className="font-semibold text-gray-700 mb-3">Active Patients ({activePatients.length})</h3>
                            {activePatients.map((p) => (
                                <button key={p.consent_id} onClick={() => loadTimeline(p.patient_id)}
                                    className={`w-full text-left p-4 rounded-xl border transition-all ${selectedPatient === p.patient_id ? 'border-teal-500 bg-teal-50' : 'border-gray-200 bg-white hover:border-teal-200'}`}>
                                    <p className="font-semibold text-gray-900">{p.patient_name}</p>
                                    <p className="text-xs text-gray-400">{p.patient_health_id}</p>
                                </button>
                            ))}
                            {activePatients.length === 0 && <p className="text-gray-400 text-sm">No active patients. Use Patient Lookup to request access.</p>}

                            {/* Patient History */}
                            {myPatients.length > 0 && (
                                <>
                                    <h3 className="font-semibold text-gray-700 mt-6 mb-3">Patient History ({myPatients.length})</h3>
                                    {myPatients.map((p) => (
                                        <button key={p.patient_id} onClick={() => p.has_active_consent && loadTimeline(p.patient_id)}
                                            className={`w-full text-left p-4 rounded-xl border transition-all ${selectedPatient === p.patient_id ? 'border-teal-500 bg-teal-50' : 'border-gray-200 bg-white hover:border-teal-200'} ${!p.has_active_consent ? 'opacity-60' : ''}`}>
                                            <div className="flex items-center justify-between">
                                                <p className="font-semibold text-gray-900">{p.patient_name}</p>
                                                <span className={`text-xs px-2 py-0.5 rounded-full ${p.has_active_consent ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                                                    {p.has_active_consent ? 'Active' : 'Expired'}
                                                </span>
                                            </div>
                                            <p className="text-xs text-gray-400">{p.patient_health_id}</p>
                                            <p className="text-xs text-gray-400 mt-1">{p.record_count} records · Last: {new Date(p.last_visit).toLocaleDateString()}</p>
                                        </button>
                                    ))}
                                </>
                            )}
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
                                        <summary className="font-semibold text-gray-900 cursor-pointer flex items-center gap-2">
                                            <Plus className="w-4 h-4 text-teal-500" /> Add Medical Record
                                        </summary>
                                        <form onSubmit={addRecord} className="mt-4 space-y-3">
                                            <select value={recForm.type} onChange={(e) => setRecForm({ ...recForm, type: e.target.value })} className={inputClass}>
                                                <option value="DIAGNOSIS">Diagnosis</option>
                                                <option value="PRESCRIPTION">Prescription</option>
                                                <option value="LAB_REPORT">Lab Report</option>
                                                <option value="SURGERY">Surgery</option>
                                                <option value="VACCINATION">Vaccination</option>
                                                <option value="VITALS">Vitals</option>
                                            </select>
                                            <input value={recForm.title} onChange={(e) => setRecForm({ ...recForm, title: e.target.value })} placeholder="Title" required className={inputClass} />
                                            <textarea value={recForm.description} onChange={(e) => setRecForm({ ...recForm, description: e.target.value })} placeholder="Description" rows={2} className={inputClass} />
                                            <input type="date" value={recForm.record_date} onChange={(e) => setRecForm({ ...recForm, record_date: e.target.value })} className={inputClass} />

                                            {recForm.type === 'PRESCRIPTION' && (
                                                <div className="space-y-2">
                                                    <p className="text-sm font-medium text-gray-700">Medicines</p>
                                                    {recForm.medicines.map((m, i) => (
                                                        <div key={i} className="grid grid-cols-3 gap-2">
                                                            <input value={m.name} onChange={(e) => { const meds = [...recForm.medicines]; meds[i].name = e.target.value; setRecForm({ ...recForm, medicines: meds }); }} placeholder="Medicine" className={inputClass} />
                                                            <input value={m.dosage} onChange={(e) => { const meds = [...recForm.medicines]; meds[i].dosage = e.target.value; setRecForm({ ...recForm, medicines: meds }); }} placeholder="Dosage" className={inputClass} />
                                                            <input value={m.duration} onChange={(e) => { const meds = [...recForm.medicines]; meds[i].duration = e.target.value; setRecForm({ ...recForm, medicines: meds }); }} placeholder="Duration" className={inputClass} />
                                                        </div>
                                                    ))}
                                                    <button type="button" onClick={() => setRecForm({ ...recForm, medicines: [...recForm.medicines, { name: '', dosage: '', duration: '' }] })}
                                                        className="text-sm text-teal-600 font-medium">+ Add Medicine</button>
                                                </div>
                                            )}

                                            <button type="submit" disabled={loading}
                                                className="px-6 py-2.5 bg-teal-500 text-white rounded-xl text-sm font-medium hover:bg-teal-600 transition-colors disabled:opacity-50">
                                                {loading ? 'Saving...' : 'Save Record'}
                                            </button>
                                        </form>
                                    </details>

                                    {/* Records Timeline */}
                                    <div className="space-y-3">
                                        {patientTimeline.records.map((r) => (
                                            <div key={r.id as string} className="bg-white rounded-xl border border-teal-100 p-4">
                                                <div className="flex items-center gap-2 mb-1">
                                                    <span className={`text-xs font-semibold px-2 py-0.5 rounded-lg ${recordTypeColors[r.type as string] || 'bg-gray-100'}`}>{r.type as string}</span>
                                                    <span className="text-xs text-gray-400">{r.record_date as string}</span>
                                                </div>
                                                <h4 className="font-semibold text-gray-900">{r.title as string}</h4>
                                                {(r.description as string) && <p className="text-sm text-gray-500">{r.description as string}</p>}
                                                <p className="text-xs text-gray-400 mt-2">{drName((r.doctor_name as string) || 'Unknown')}{r.hospital_name ? ` · ${r.hospital_name as string}` : ''} · {new Date(r.created_at as string).toLocaleString()}</p>
                                                {(r.medicines as { name: string; dosage: string; duration: string }[])?.length > 0 && (
                                                    <div className="mt-2">{(r.medicines as { name: string; dosage: string; duration: string }[]).map((m, i) => (
                                                        <p key={i} className="text-sm text-gray-600">💊 {m.name} — {m.dosage} for {m.duration}</p>
                                                    ))}</div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                </>
                            ) : (
                                <div className="flex items-center justify-center h-64 text-gray-400">
                                    <div className="text-center">
                                        <FileText className="w-12 h-12 mx-auto mb-3 opacity-50" />
                                        <p>Select a patient to view their timeline</p>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {/* Lookup Tab */}
                {tab === 'lookup' && (
                    <div className="max-w-lg">
                        <div className="bg-white rounded-2xl border border-teal-100 p-6">
                            <h3 className="font-semibold text-gray-900 mb-4">Search Patient by Health ID</h3>
                            <div className="flex gap-2 mb-4">
                                <input value={healthIdSearch} onChange={(e) => setHealthIdSearch(e.target.value)} placeholder="e.g., MED-8A3F-X9K2" className={`${inputClass} flex-1`} />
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

                            {lookupResult && (
                                <div className="border border-teal-200 rounded-xl p-4 bg-teal-50">
                                    <p className="font-semibold text-gray-900">{lookupResult.name as string}</p>
                                    <p className="text-sm text-gray-500">{lookupResult.health_id as string} · {lookupResult.gender as string} · {lookupResult.blood_group as string}</p>
                                    {(lookupResult.allergies as string[])?.length > 0 && (
                                        <p className="text-sm text-amber-600 mt-1">⚠️ Allergies: {(lookupResult.allergies as string[]).join(', ')}</p>
                                    )}
                                    <div className="mt-3 pt-3 border-t border-teal-200">
                                        <input value={consentPurpose} onChange={(e) => setConsentPurpose(e.target.value)} placeholder="Purpose (e.g., Medical consultation)" className={`${inputClass} mb-2`} />
                                        <button onClick={() => requestConsent(lookupResult.id as string)}
                                            className="px-5 py-2 bg-teal-500 text-white rounded-xl text-sm font-medium hover:bg-teal-600">Request Access</button>
                                    </div>
                                </div>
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
                                </div>
                            )}

                            <form onSubmit={registerPatient} className="space-y-3">
                                <input value={regForm.name} onChange={(e) => setRegForm({ ...regForm, name: e.target.value })} placeholder="Full Name" required className={inputClass} />
                                <input value={regForm.phone} onChange={(e) => setRegForm({ ...regForm, phone: e.target.value })} placeholder="Phone Number" required className={inputClass} />
                                <input type="date" value={regForm.dob} onChange={(e) => setRegForm({ ...regForm, dob: e.target.value })} required className={inputClass} />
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
                                <button type="submit" disabled={loading}
                                    className="w-full py-2.5 bg-gradient-to-r from-teal-500 to-emerald-600 text-white rounded-xl font-medium hover:shadow-lg transition-all disabled:opacity-50">
                                    {loading ? 'Registering...' : 'Register Patient'}
                                </button>
                            </form>
                        </div>
                    </div>
                )}

                {/* AI Tab */}
                {tab === 'ai' && (
                    <div className="max-w-2xl">
                        <div className="bg-white rounded-2xl border border-teal-100 p-6">
                            <div className="flex items-center gap-2 mb-4">
                                <Brain className="w-5 h-5 text-teal-500" />
                                <h3 className="font-semibold text-gray-900">AI Medical Assistant</h3>
                                <span className="text-xs bg-teal-100 text-teal-700 px-2 py-0.5 rounded-full">Privacy-Preserving</span>
                            </div>

                            <p className="text-xs text-gray-400 mb-4">⚠️ Patient data is anonymized before being sent to AI. Names, IDs, and contact info are never shared.</p>

                            <select value={aiPatientId} onChange={(e) => { setAiPatientId(e.target.value); setAiMessages([]); }}
                                className={`${inputClass} mb-4`}>
                                <option value="">Select a patient</option>
                                {activePatients.map((p) => <option key={p.patient_id} value={p.patient_id}>{p.patient_name} ({p.patient_health_id})</option>)}
                            </select>

                            {aiPatientId && (
                                <div className="flex gap-2 mb-4">
                                    <button onClick={async () => {
                                        setAiLoading(true);
                                        try {
                                            const res = await api.post(`/ai/summarize/${aiPatientId}`);
                                            setAiMessages([{ role: 'ai', content: res.data.summary }]);
                                        } catch { setAiMessages([{ role: 'ai', content: 'Failed to get summary' }]); }
                                        finally { setAiLoading(false); }
                                    }} className="px-3 py-1.5 bg-teal-50 text-teal-700 rounded-lg text-xs font-medium hover:bg-teal-100">
                                        📋 Quick Summary
                                    </button>
                                </div>
                            )}

                            {/* Chat Messages */}
                            <div className="bg-gray-50 rounded-xl p-4 mb-4 h-72 overflow-y-auto space-y-3">
                                {aiMessages.length === 0 && <p className="text-gray-400 text-sm text-center py-12">Select a patient and ask questions about their medical profile</p>}
                                {aiMessages.map((m, i) => (
                                    <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                                        <div className={`max-w-[80%] px-4 py-2.5 rounded-xl text-sm whitespace-pre-wrap ${m.role === 'user' ? 'bg-teal-500 text-white' : 'bg-white border border-gray-200 text-gray-700'}`}>
                                            {m.content}
                                        </div>
                                    </div>
                                ))}
                                {aiLoading && (
                                    <div className="flex items-center gap-2 text-gray-400 text-sm">
                                        <Loader2 className="w-4 h-4 animate-spin" /> AI is thinking...
                                    </div>
                                )}
                            </div>

                            <div className="flex gap-2">
                                <input value={aiInput} onChange={(e) => setAiInput(e.target.value)}
                                    onKeyDown={(e) => e.key === 'Enter' && sendAiMessage()}
                                    placeholder="Ask about this patient's history..."
                                    disabled={!aiPatientId}
                                    className={`${inputClass} flex-1`} />
                                <button onClick={sendAiMessage} disabled={!aiPatientId || aiLoading}
                                    className="px-4 py-2.5 bg-teal-500 text-white rounded-xl hover:bg-teal-600 disabled:opacity-50">
                                    <Send className="w-4 h-4" />
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
