import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Heart, Loader2, Stethoscope, User, Building2, Shield } from 'lucide-react';
import type { UserRole } from '../types';

const roles: { value: UserRole; label: string; icon: React.ReactNode; desc: string }[] = [
    { value: 'PATIENT', label: 'Patient', icon: <User className="w-6 h-6" />, desc: 'View your records & manage consent' },
    { value: 'DOCTOR', label: 'Doctor', icon: <Stethoscope className="w-6 h-6" />, desc: 'Register patients & manage records' },
    { value: 'HOSPITAL_ADMIN', label: 'Hospital Admin', icon: <Building2 className="w-6 h-6" />, desc: 'Manage hospital doctors & logs' },
    { value: 'SUPER_ADMIN', label: 'Super Admin', icon: <Shield className="w-6 h-6" />, desc: 'Platform-wide management' },
];

export default function Register() {
    const { register } = useAuth();
    const navigate = useNavigate();
    const [step, setStep] = useState(1);
    const [role, setRole] = useState<UserRole>('PATIENT');
    const [form, setForm] = useState({ name: '', email: '', phone: '', password: '', specialization: '', license_number: '' });
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        setLoading(true);
        try {
            await register({ ...form, role });
            navigate('/dashboard');
        } catch (err: unknown) {
            const error = err as { response?: { data?: { detail?: string } } };
            setError(error.response?.data?.detail || 'Registration failed');
        } finally {
            setLoading(false);
        }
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
                    <p className="text-gray-500 mt-1">Step {step} of 2</p>
                </div>

                <div className="bg-white rounded-2xl border border-teal-100 p-8 shadow-xl shadow-teal-50">
                    {error && <div className="bg-red-50 text-red-600 px-4 py-3 rounded-xl text-sm mb-4">{error}</div>}

                    {step === 1 ? (
                        <>
                            <p className="text-sm font-medium text-gray-700 mb-4">Select your role</p>
                            <div className="grid grid-cols-2 gap-3 mb-6">
                                {roles.map((r) => (
                                    <button key={r.value} type="button" onClick={() => setRole(r.value)}
                                        className={`p-4 rounded-xl border-2 text-left transition-all ${role === r.value ? 'border-teal-500 bg-teal-50 shadow-md' : 'border-gray-200 hover:border-teal-200'}`}>
                                        <div className={`mb-2 ${role === r.value ? 'text-teal-600' : 'text-gray-400'}`}>{r.icon}</div>
                                        <div className="font-semibold text-sm text-gray-900">{r.label}</div>
                                        <div className="text-xs text-gray-500 mt-0.5">{r.desc}</div>
                                    </button>
                                ))}
                            </div>
                            <button onClick={() => setStep(2)}
                                className="w-full py-3 bg-gradient-to-r from-teal-500 to-emerald-600 text-white rounded-xl font-semibold hover:shadow-lg transition-all">
                                Continue
                            </button>
                        </>
                    ) : (
                        <form onSubmit={handleSubmit} className="space-y-4">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1.5">Full Name</label>
                                <input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required
                                    className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:border-teal-400 focus:ring-2 focus:ring-teal-100 outline-none" />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1.5">Email</label>
                                <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required
                                    className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:border-teal-400 focus:ring-2 focus:ring-teal-100 outline-none" />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1.5">Phone</label>
                                <input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required
                                    className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:border-teal-400 focus:ring-2 focus:ring-teal-100 outline-none" />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 mb-1.5">Password</label>
                                <input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required minLength={6}
                                    className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:border-teal-400 focus:ring-2 focus:ring-teal-100 outline-none" />
                            </div>

                            {role === 'DOCTOR' && (
                                <>
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1.5">Specialization</label>
                                        <input type="text" value={form.specialization} onChange={(e) => setForm({ ...form, specialization: e.target.value })}
                                            placeholder="e.g., Cardiologist"
                                            className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:border-teal-400 focus:ring-2 focus:ring-teal-100 outline-none" />
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium text-gray-700 mb-1.5">License Number</label>
                                        <input type="text" value={form.license_number} onChange={(e) => setForm({ ...form, license_number: e.target.value })}
                                            className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:border-teal-400 focus:ring-2 focus:ring-teal-100 outline-none" />
                                    </div>
                                </>
                            )}

                            <div className="flex gap-3 pt-2">
                                <button type="button" onClick={() => setStep(1)}
                                    className="flex-1 py-3 border-2 border-gray-200 text-gray-700 rounded-xl font-semibold hover:bg-gray-50 transition-colors">Back</button>
                                <button type="submit" disabled={loading}
                                    className="flex-1 py-3 bg-gradient-to-r from-teal-500 to-emerald-600 text-white rounded-xl font-semibold hover:shadow-lg transition-all disabled:opacity-50 flex items-center justify-center gap-2">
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
