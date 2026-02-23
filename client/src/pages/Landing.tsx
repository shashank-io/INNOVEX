import { Link } from 'react-router-dom';
import { Shield, Heart, Users, Lock, QrCode, Brain, Activity } from 'lucide-react';

export default function Landing() {
    const features = [
        { icon: <Shield className="w-8 h-8" />, title: 'Secure Health ID', desc: 'Unique digital Health ID with QR code for every patient' },
        { icon: <Lock className="w-8 h-8" />, title: 'Consent-Based Access', desc: 'Patients control who sees their data via OTP approval' },
        { icon: <Brain className="w-8 h-8" />, title: 'AI-Powered Insights', desc: 'Privacy-preserving AI helps doctors understand patient profiles faster' },
        { icon: <Heart className="w-8 h-8" />, title: 'Unified Records', desc: 'Complete medical history accessible across hospitals' },
        { icon: <Users className="w-8 h-8" />, title: 'Role-Based Access', desc: 'Doctors, admins, and patients each see only what they need' },
        { icon: <Activity className="w-8 h-8" />, title: 'Audit Trail', desc: 'Every data access is logged for complete transparency' },
    ];

    return (
        <div className="min-h-screen bg-gradient-to-br from-teal-50 via-white to-emerald-50">
            {/* Navbar */}
            <nav className="flex items-center justify-between px-8 py-4 bg-white/80 backdrop-blur-md border-b border-teal-100">
                <div className="flex items-center gap-2">
                    <div className="w-10 h-10 bg-gradient-to-br from-teal-500 to-emerald-600 rounded-xl flex items-center justify-center">
                        <Heart className="w-6 h-6 text-white" />
                    </div>
                    <span className="text-2xl font-bold bg-gradient-to-r from-teal-600 to-emerald-600 bg-clip-text text-transparent">MedLedger</span>
                </div>
                <div className="flex gap-3">
                    <Link to="/login" className="px-5 py-2.5 text-teal-700 hover:bg-teal-50 rounded-xl font-medium transition-colors">Login</Link>
                    <Link to="/register" className="px-5 py-2.5 bg-gradient-to-r from-teal-500 to-emerald-600 text-white rounded-xl font-medium hover:shadow-lg hover:shadow-teal-200 transition-all">Register</Link>
                </div>
            </nav>

            {/* Hero */}
            <section className="max-w-6xl mx-auto px-8 py-20 text-center">
                <div className="inline-flex items-center gap-2 bg-teal-100 text-teal-700 px-4 py-2 rounded-full text-sm font-medium mb-6">
                    <QrCode className="w-4 h-4" />
                    Digital Health Records Platform
                </div>
                <h1 className="text-5xl md:text-6xl font-bold text-gray-900 leading-tight mb-6">
                    Your Medical Records,
                    <br />
                    <span className="bg-gradient-to-r from-teal-500 to-emerald-500 bg-clip-text text-transparent">Unified & Secure</span>
                </h1>
                <p className="text-xl text-gray-600 max-w-2xl mx-auto mb-10">
                    MedLedger centralizes patient health records with unique Health IDs,
                    consent-based access, and AI-powered insights — all while keeping data private and secure.
                </p>
                <div className="flex justify-center gap-4">
                    <Link to="/register" className="px-8 py-3.5 bg-gradient-to-r from-teal-500 to-emerald-600 text-white rounded-xl font-semibold text-lg hover:shadow-xl hover:shadow-teal-200 transition-all hover:-translate-y-0.5">
                        Get Started
                    </Link>
                    <a href="#features" className="px-8 py-3.5 border-2 border-teal-200 text-teal-700 rounded-xl font-semibold text-lg hover:bg-teal-50 transition-colors">
                        Learn More
                    </a>
                </div>
            </section>

            {/* Features */}
            <section id="features" className="max-w-6xl mx-auto px-8 py-16">
                <h2 className="text-3xl font-bold text-center text-gray-900 mb-4">Key Features</h2>
                <p className="text-gray-500 text-center mb-12 max-w-lg mx-auto">Everything healthcare needs for secure, unified medical records</p>
                <div className="grid md:grid-cols-3 gap-6">
                    {features.map((f, i) => (
                        <div key={i} className="p-6 bg-white rounded-2xl border border-teal-100 hover:shadow-xl hover:shadow-teal-50 transition-all hover:-translate-y-1 group">
                            <div className="w-14 h-14 bg-gradient-to-br from-teal-50 to-emerald-50 rounded-xl flex items-center justify-center text-teal-600 mb-4 group-hover:from-teal-100 group-hover:to-emerald-100 transition-colors">
                                {f.icon}
                            </div>
                            <h3 className="text-lg font-semibold text-gray-900 mb-2">{f.title}</h3>
                            <p className="text-gray-500 text-sm leading-relaxed">{f.desc}</p>
                        </div>
                    ))}
                </div>
            </section>

            {/* How it works */}
            <section className="max-w-4xl mx-auto px-8 py-16">
                <h2 className="text-3xl font-bold text-center text-gray-900 mb-12">How It Works</h2>
                <div className="space-y-8">
                    {[
                        { step: '1', title: 'Doctor Registers Patient', desc: 'Doctor creates patient profile and a unique Health ID is generated with QR code' },
                        { step: '2', title: 'Records Are Added', desc: 'Doctors add diagnoses, prescriptions, lab reports, and surgeries to patient timeline' },
                        { step: '3', title: 'Consent-Based Access', desc: 'When a new doctor needs access, patient approves via OTP — full control stays with patient' },
                        { step: '4', title: 'AI Assists Doctors', desc: 'Doctors chat with AI to quickly understand patient history — all data is anonymized for privacy' },
                    ].map((s) => (
                        <div key={s.step} className="flex gap-6 items-start">
                            <div className="w-12 h-12 bg-gradient-to-br from-teal-500 to-emerald-600 rounded-xl flex items-center justify-center text-white font-bold text-lg shrink-0">
                                {s.step}
                            </div>
                            <div>
                                <h3 className="text-lg font-semibold text-gray-900">{s.title}</h3>
                                <p className="text-gray-500">{s.desc}</p>
                            </div>
                        </div>
                    ))}
                </div>
            </section>

            {/* Footer */}
            <footer className="border-t border-teal-100 py-8 text-center text-gray-400 text-sm">
                <p>MedLedger © 2026 — Built for NDHIL Hackathon</p>
            </footer>
        </div>
    );
}
