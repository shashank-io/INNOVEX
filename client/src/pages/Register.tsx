import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Heart, Loader2, Stethoscope, User, CheckCircle, ShieldCheck, Phone } from 'lucide-react';
import api from '../api';

type Role = 'PATIENT' | 'DOCTOR';

const roles: { value: Role; label: string; icon: React.ReactNode; desc: string }[] = [
    { value: 'PATIENT', label: 'Patient', icon: <User className="w-6 h-6" />, desc: 'View records & manage consent' },
    { value: 'DOCTOR', label: 'Doctor', icon: <Stethoscope className="w-6 h-6" />, desc: 'Register patients & manage records' },
];

export default function Register() {
    const { register } = useAuth();
    const navigate = useNavigate();

    const [step, setStep] = useState(1);
    const [role, setRole] = useState<Role>('PATIENT');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);

    // Verification states
    const [licenseVerified, setLicenseVerified] = useState(false);
    const [aadhaarVerified, setAadhaarVerified] = useState(false);
    const [otpSent, setOtpSent] = useState(false);
    const [otpVerified, setOtpVerified] = useState(false);
    const [otp, setOtp] = useState('');
    const [verifyLoading, setVerifyLoading] = useState(false);
    const [maskedPhone, setMaskedPhone] = useState('');

    // Doctor form
    const [docForm, setDocForm] = useState({
        license_number: '', state: '', name: '', phone: '', password: '',
    });

    // Patient form
    const [patForm, setPatForm] = useState({
        aadhaar_number: '', name: '', phone: '', gender: 'Male', blood_group: 'Unknown', password: '',
    });

    // --- Verification Handlers ---

    const verifyLicense = async () => {
        setError('');
        setVerifyLoading(true);
        try {
            await api.post('/verify/license', {
                license_number: docForm.license_number,
                state: docForm.state,
            });
            setLicenseVerified(true);
        } catch (err: unknown) {
            const e = err as { response?: { data?: { detail?: string } } };
            setError(e.response?.data?.detail || 'License verification failed');
        } finally {
            setVerifyLoading(false);
        }
    };

    const verifyAadhaar = async () => {
        setError('');
        if (patForm.aadhaar_number.length !== 12 || !/^\d{12}$/.test(patForm.aadhaar_number)) {
            setError('Aadhaar number must be exactly 12 digits');
            return;
        }
        setVerifyLoading(true);
        try {
            const res = await api.post('/verify/aadhaar', { aadhaar_number: patForm.aadhaar_number });
            setAadhaarVerified(true);
            setMaskedPhone(res.data.masked_phone || '');
        } catch (err: unknown) {
            const e = err as { response?: { data?: { detail?: string } } };
            setError(e.response?.data?.detail || 'Aadhaar verification failed');
        } finally {
            setVerifyLoading(false);
        }
    };

    const sendOtp = async (identifier: string) => {
        setError('');
        setVerifyLoading(true);
        try {
            await api.post('/verify/send-otp', { identifier });
            setOtpSent(true);
        } catch (err: unknown) {
            const e = err as { response?: { data?: { detail?: string } } };
            setError(e.response?.data?.detail || 'Failed to send OTP');
        } finally {
            setVerifyLoading(false);
        }
    };

    const checkOtp = async (identifier: string) => {
        setError('');
        setVerifyLoading(true);
        try {
            await api.post('/verify/check-otp', { identifier, otp });
            setOtpVerified(true);
        } catch (err: unknown) {
            const e = err as { response?: { data?: { detail?: string } } };
            setError(e.response?.data?.detail || 'Invalid OTP');
        } finally {
            setVerifyLoading(false);
        }
    };

    // --- Submit Handlers ---

    const handleDoctorSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!licenseVerified) { setError('Please verify your license first'); return; }
        if (!otpVerified) { setError('Please verify your phone number with OTP'); return; }
        setError('');
        setLoading(true);
        try {
            await register({
                role: 'DOCTOR',
                name: docForm.name,
                phone: docForm.phone,
                password: docForm.password,
                license_number: docForm.license_number,
                state: docForm.state,
            });
            navigate('/dashboard');
        } catch (err: unknown) {
            const e = err as { response?: { data?: { detail?: string } } };
            setError(e.response?.data?.detail || 'Registration failed');
        } finally {
            setLoading(false);
        }
    };

    const handlePatientSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!aadhaarVerified) { setError('Please verify your Aadhaar first'); return; }
        if (!otpVerified) { setError('Please verify with OTP first'); return; }
        setError('');
        setLoading(true);
        try {
            await register({
                role: 'PATIENT',
                name: patForm.name,
                phone: patForm.phone,
                password: patForm.password,
                aadhaar_number: patForm.aadhaar_number,
                gender: patForm.gender,
                blood_group: patForm.blood_group,
            });
            navigate('/dashboard');
        } catch (err: unknown) {
            const e = err as { response?: { data?: { detail?: string } } };
            setError(e.response?.data?.detail || 'Registration failed');
        } finally {
            setLoading(false);
        }
    };

    const inputClass = "w-full px-4 py-3 rounded-xl border border-gray-200 focus:border-teal-400 focus:ring-2 focus:ring-teal-100 outline-none transition-all";
    const btnClass = "py-3 bg-gradient-to-r from-teal-500 to-emerald-600 text-white rounded-xl font-semibold hover:shadow-lg transition-all disabled:opacity-50 flex items-center justify-center gap-2";

    const resetAll = () => {
        setStep(1);
        setLicenseVerified(false);
        setAadhaarVerified(false);
        setOtpSent(false);
        setOtpVerified(false);
        setOtp('');
        setMaskedPhone('');
        setError('');
        setDocForm({ license_number: '', state: '', name: '', phone: '', password: '' });
        setPatForm({ aadhaar_number: '', name: '', phone: '', gender: 'Male', blood_group: 'Unknown', password: '' });
    };

    return (
        <div className="min-h-screen bg-gradient-to-br from-teal-50 via-white to-emerald-50 flex items-center justify-center px-4 py-8">
            <div className="w-full max-w-lg">
                <div className="text-center mb-8">
                    <Link to="/" className="inline-flex items-center gap-2 mb-4">
                        <div className="w-10 h-10 bg-gradient-to-br from-teal-500 to-emerald-600 rounded-xl flex items-center justify-center">
                            <Heart className="w-6 h-6 text-white" />
                        </div>
                        <span className="text-2xl font-bold bg-gradient-to-r from-teal-600 to-emerald-600 bg-clip-text text-transparent">MedLedger</span>
                    </Link>
                    <h1 className="text-2xl font-bold text-gray-900">Create Account</h1>
                    <p className="text-gray-500 mt-1">
                        {step === 1 ? 'Choose your role' : step === 2 ? 'Verify your identity' : 'Complete registration'}
                    </p>
                </div>

                <div className="bg-white rounded-2xl border border-teal-100 p-8 shadow-xl shadow-teal-50">
                    {error && <div className="bg-red-50 text-red-600 px-4 py-3 rounded-xl text-sm mb-4">{error}</div>}

                    {/* Step 1: Role Selection */}
                    {step === 1 && (
                        <>
                            <p className="text-sm font-medium text-gray-700 mb-4">Select your role</p>
                            <div className="grid grid-cols-2 gap-3 mb-6">
                                {roles.map((r) => (
                                    <button key={r.value} type="button" onClick={() => { setRole(r.value); resetAll(); setRole(r.value); }}
                                        className={`p-4 rounded-xl border-2 text-left transition-all ${role === r.value ? 'border-teal-500 bg-teal-50 shadow-md' : 'border-gray-200 hover:border-teal-200'}`}>
                                        <div className={`mb-2 ${role === r.value ? 'text-teal-600' : 'text-gray-400'}`}>{r.icon}</div>
                                        <div className="font-semibold text-sm text-gray-900">{r.label}</div>
                                        <div className="text-xs text-gray-500 mt-0.5">{r.desc}</div>
                                    </button>
                                ))}
                            </div>
                            <button onClick={() => setStep(2)}
                                className={`w-full ${btnClass}`}>
                                Continue
                            </button>
                        </>
                    )}

                    {/* Step 2: Verification */}
                    {step === 2 && role === 'DOCTOR' && (
                        <div className="space-y-4">
                            <h3 className="font-semibold text-gray-900 flex items-center gap-2">
                                <ShieldCheck className="w-5 h-5 text-teal-600" /> Verify Your Medical License
                            </h3>

                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1.5">License Number</label>
                                <input type="text" value={docForm.license_number} disabled={licenseVerified}
                                    onChange={(e) => setDocForm({ ...docForm, license_number: e.target.value })}
                                    placeholder="e.g., MH-12345" className={inputClass} />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1.5">State</label>
                                <select value={docForm.state} disabled={licenseVerified}
                                    onChange={(e) => setDocForm({ ...docForm, state: e.target.value })}
                                    className={inputClass}>
                                    <option value="">Select State</option>
                                    {['Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal', 'Delhi', 'Chandigarh'].map(s => (
                                        <option key={s} value={s}>{s}</option>
                                    ))}
                                </select>
                            </div>

                            {!licenseVerified ? (
                                <button type="button" onClick={verifyLicense} disabled={verifyLoading || !docForm.license_number || !docForm.state}
                                    className={`w-full ${btnClass}`}>
                                    {verifyLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : <ShieldCheck className="w-5 h-5" />}
                                    Verify License
                                </button>
                            ) : (
                                <div className="flex items-center gap-2 text-green-600 bg-green-50 px-4 py-3 rounded-xl border border-green-200">
                                    <CheckCircle className="w-5 h-5" /> License verified successfully!
                                </div>
                            )}

                            {licenseVerified && (
                                <>
                                    <hr className="border-gray-100" />
                                    <h3 className="font-semibold text-gray-900 flex items-center gap-2">
                                        <Phone className="w-5 h-5 text-teal-600" /> Verify Phone Number
                                    </h3>
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1.5">Phone Number</label>
                                        <input type="tel" value={docForm.phone} disabled={otpVerified}
                                            onChange={(e) => setDocForm({ ...docForm, phone: e.target.value })}
                                            placeholder="Enter 10-digit mobile number" className={inputClass} />
                                    </div>
                                    {!otpSent ? (
                                        <button type="button" onClick={() => sendOtp(docForm.phone)} disabled={verifyLoading || docForm.phone.length < 10}
                                            className={`w-full ${btnClass}`}>
                                            {verifyLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Send OTP'}
                                        </button>
                                    ) : !otpVerified ? (
                                        <div className="space-y-3">
                                            <p className="text-sm text-gray-500">OTP sent! Enter the 6-digit code:</p>
                                            <input type="text" value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                                placeholder="Enter OTP" maxLength={6} className={inputClass} />
                                            <button type="button" onClick={() => checkOtp(docForm.phone)} disabled={verifyLoading || otp.length !== 6}
                                                className={`w-full ${btnClass}`}>
                                                {verifyLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Verify OTP'}
                                            </button>
                                        </div>
                                    ) : (
                                        <div className="flex items-center gap-2 text-green-600 bg-green-50 px-4 py-3 rounded-xl border border-green-200">
                                            <CheckCircle className="w-5 h-5" /> Phone verified successfully!
                                        </div>
                                    )}
                                </>
                            )}

                            <div className="flex gap-3 pt-2">
                                <button type="button" onClick={() => { resetAll(); setStep(1); }}
                                    className="flex-1 py-3 border-2 border-gray-200 text-gray-700 rounded-xl font-semibold hover:bg-gray-50 transition-colors">Back</button>
                                {otpVerified && (
                                    <button type="button" onClick={() => setStep(3)}
                                        className={`flex-1 ${btnClass}`}>Continue</button>
                                )}
                            </div>
                        </div>
                    )}

                    {step === 2 && role === 'PATIENT' && (
                        <div className="space-y-4">
                            <h3 className="font-semibold text-gray-900 flex items-center gap-2">
                                <ShieldCheck className="w-5 h-5 text-teal-600" /> Verify Your Aadhaar
                            </h3>

                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1.5">Aadhaar Number</label>
                                <input type="text" value={patForm.aadhaar_number} disabled={aadhaarVerified}
                                    onChange={(e) => setPatForm({ ...patForm, aadhaar_number: e.target.value.replace(/\D/g, '').slice(0, 12) })}
                                    placeholder="Enter 12-digit Aadhaar number" maxLength={12} className={inputClass} />
                                <p className="text-xs text-gray-400 mt-1">
                                    {patForm.aadhaar_number.length}/12 digits
                                </p>
                            </div>

                            {!aadhaarVerified ? (
                                <button type="button" onClick={verifyAadhaar} disabled={verifyLoading || patForm.aadhaar_number.length !== 12}
                                    className={`w-full ${btnClass}`}>
                                    {verifyLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : <ShieldCheck className="w-5 h-5" />}
                                    Verify Aadhaar
                                </button>
                            ) : (
                                <>
                                    <div className="flex items-center gap-2 text-green-600 bg-green-50 px-4 py-3 rounded-xl border border-green-200">
                                        <CheckCircle className="w-5 h-5" /> Aadhaar verified! Linked phone: {maskedPhone}
                                    </div>

                                    <hr className="border-gray-100" />
                                    <p className="text-sm text-gray-600">An OTP will be sent to your Aadhaar-linked mobile number for verification.</p>

                                    {!otpSent ? (
                                        <button type="button" onClick={() => sendOtp(patForm.aadhaar_number)} disabled={verifyLoading}
                                            className={`w-full ${btnClass}`}>
                                            {verifyLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Send OTP'}
                                        </button>
                                    ) : !otpVerified ? (
                                        <div className="space-y-3">
                                            <p className="text-sm text-gray-500">OTP sent! Enter the 6-digit code:</p>
                                            <input type="text" value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                                placeholder="Enter OTP" maxLength={6} className={inputClass} />
                                            <button type="button" onClick={() => checkOtp(patForm.aadhaar_number)} disabled={verifyLoading || otp.length !== 6}
                                                className={`w-full ${btnClass}`}>
                                                {verifyLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Verify OTP'}
                                            </button>
                                        </div>
                                    ) : (
                                        <div className="flex items-center gap-2 text-green-600 bg-green-50 px-4 py-3 rounded-xl border border-green-200">
                                            <CheckCircle className="w-5 h-5" /> OTP verified successfully!
                                        </div>
                                    )}
                                </>
                            )}

                            <div className="flex gap-3 pt-2">
                                <button type="button" onClick={() => { resetAll(); setStep(1); }}
                                    className="flex-1 py-3 border-2 border-gray-200 text-gray-700 rounded-xl font-semibold hover:bg-gray-50 transition-colors">Back</button>
                                {otpVerified && (
                                    <button type="button" onClick={() => setStep(3)}
                                        className={`flex-1 ${btnClass}`}>Continue</button>
                                )}
                            </div>
                        </div>
                    )}

                    {/* Step 3: Complete Registration */}
                    {step === 3 && role === 'DOCTOR' && (
                        <form onSubmit={handleDoctorSubmit} className="space-y-4">
                            <div className="flex items-center gap-2 text-teal-700 bg-teal-50 px-3 py-2 rounded-lg text-sm mb-2 border border-teal-200">
                                <CheckCircle className="w-4 h-4" /> License & Phone verified
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1.5">Full Name (as on License)</label>
                                <input type="text" value={docForm.name} onChange={(e) => setDocForm({ ...docForm, name: e.target.value })} required
                                    placeholder="Dr. Full Name" className={inputClass} />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1.5">Password</label>
                                <input type="password" value={docForm.password} onChange={(e) => setDocForm({ ...docForm, password: e.target.value })} required minLength={6}
                                    placeholder="Min 6 characters" className={inputClass} />
                            </div>

                            <div className="flex gap-3 pt-2">
                                <button type="button" onClick={() => setStep(2)}
                                    className="flex-1 py-3 border-2 border-gray-200 text-gray-700 rounded-xl font-semibold hover:bg-gray-50 transition-colors">Back</button>
                                <button type="submit" disabled={loading}
                                    className={`flex-1 ${btnClass}`}>
                                    {loading ? <><Loader2 className="w-5 h-5 animate-spin" /> Creating...</> : 'Create Account'}
                                </button>
                            </div>
                        </form>
                    )}

                    {step === 3 && role === 'PATIENT' && (
                        <form onSubmit={handlePatientSubmit} className="space-y-4">
                            <div className="flex items-center gap-2 text-teal-700 bg-teal-50 px-3 py-2 rounded-lg text-sm mb-2 border border-teal-200">
                                <CheckCircle className="w-4 h-4" /> Aadhaar verified
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1.5">Full Name (as on Aadhaar)</label>
                                <input type="text" value={patForm.name} onChange={(e) => setPatForm({ ...patForm, name: e.target.value })} required className={inputClass} />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1.5">Phone Number (optional)</label>
                                <input type="tel" value={patForm.phone} onChange={(e) => setPatForm({ ...patForm, phone: e.target.value })}
                                    placeholder="Optional" className={inputClass} />
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1.5">Gender</label>
                                    <select value={patForm.gender} onChange={(e) => setPatForm({ ...patForm, gender: e.target.value })} className={inputClass}>
                                        <option value="Male">Male</option>
                                        <option value="Female">Female</option>
                                        <option value="Other">Other</option>
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1.5">Blood Group</label>
                                    <select value={patForm.blood_group} onChange={(e) => setPatForm({ ...patForm, blood_group: e.target.value })} className={inputClass}>
                                        <option value="Unknown">Unknown</option>
                                        {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map(bg => <option key={bg} value={bg}>{bg}</option>)}
                                    </select>
                                </div>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1.5">Password</label>
                                <input type="password" value={patForm.password} onChange={(e) => setPatForm({ ...patForm, password: e.target.value })} required minLength={6}
                                    placeholder="Min 6 characters" className={inputClass} />
                            </div>

                            <div className="flex gap-3 pt-2">
                                <button type="button" onClick={() => setStep(2)}
                                    className="flex-1 py-3 border-2 border-gray-200 text-gray-700 rounded-xl font-semibold hover:bg-gray-50 transition-colors">Back</button>
                                <button type="submit" disabled={loading}
                                    className={`flex-1 ${btnClass}`}>
                                    {loading ? <><Loader2 className="w-5 h-5 animate-spin" /> Creating...</> : 'Create Account'}
                                </button>
                            </div>
                        </form>
                    )}

                    <p className="text-center text-gray-500 text-sm mt-4">
                        Already have an account? <Link to="/login" className="text-teal-600 font-medium hover:underline">Sign In</Link>
                    </p>
                </div>
            </div>
        </div>
    );
}
