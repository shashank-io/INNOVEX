import { useState, useEffect } from 'react';
import api from '../api';
import { Activity, Brain, Sparkles, CheckCircle2, AlertCircle, RefreshCw, Loader2, Save, Check } from 'lucide-react';

interface ActivePatient {
    consent_id: string;
    patient_id: string;
    patient_name: string;
    patient_health_id: string;
    expires_at?: string;
}

interface MLDiagnosticsProps {
    activePatients: ActivePatient[];
    initialPatientId?: string | null;
    onRecordSaved?: () => void;
}

interface PredictionResult {
    condition: string;
    risk_score: number;
    risk_level: string;
    badge_color: string;
    contributing_factors: string[];
    recommendations: string[];
    metrics_summary: Record<string, unknown>;
}

export default function MLDiagnostics({ activePatients, initialPatientId, onRecordSaved }: MLDiagnosticsProps) {
    const [modelType, setModelType] = useState<'diabetes' | 'heart'>('diabetes');
    const [selectedPatientId, setSelectedPatientId] = useState<string>(initialPatientId || '');
    const [prefillLoading, setPrefillLoading] = useState(false);
    const [predictLoading, setPredictLoading] = useState(false);
    const [saveLoading, setSaveLoading] = useState(false);
    const [savedSuccess, setSavedSuccess] = useState<string | null>(null);
    const [prediction, setPrediction] = useState<PredictionResult | null>(null);

    // Diabetes Form State
    const [diabetesForm, setDiabetesForm] = useState({
        age: 48,
        gender: 'Male',
        bmi: 27.8,
        fasting_blood_sugar: 118,
        hba1c_level: 6.2,
        blood_pressure_systolic: 135,
        blood_pressure_diastolic: 85,
        family_history_diabetes: true,
        physical_activity_level: 'moderate',
    });

    // Heart Disease Form State
    const [heartForm, setHeartForm] = useState({
        age: 54,
        gender: 'Male',
        chest_pain_type: 1,
        resting_bp: 138,
        cholesterol: 235,
        fasting_bs_over_120: true,
        resting_ecg: 1,
        max_heart_rate: 142,
        exercise_induced_angina: true,
        st_depression: 1.6,
    });

    useEffect(() => {
        if (initialPatientId && !selectedPatientId) {
            setSelectedPatientId(initialPatientId);
        }
    }, [initialPatientId]);

    const handleAutoFill = async (patientId: string) => {
        if (!patientId) return;
        setPrefillLoading(true);
        setSavedSuccess(null);
        try {
            const res = await api.get(`/ml/prefill/${patientId}`);
            const data = res.data;

            setDiabetesForm(prev => ({
                ...prev,
                age: data.age || prev.age,
                gender: data.gender || prev.gender,
                bmi: data.bmi ? Number(data.bmi) : prev.bmi,
                fasting_blood_sugar: data.fasting_blood_sugar ? Number(data.fasting_blood_sugar) : prev.fasting_blood_sugar,
                hba1c_level: data.hba1c_level ? Number(data.hba1c_level) : prev.hba1c_level,
                blood_pressure_systolic: data.blood_pressure_systolic ? Number(data.blood_pressure_systolic) : prev.blood_pressure_systolic,
                blood_pressure_diastolic: data.blood_pressure_diastolic ? Number(data.blood_pressure_diastolic) : prev.blood_pressure_diastolic,
            }));

            setHeartForm(prev => ({
                ...prev,
                age: data.age || prev.age,
                gender: data.gender || prev.gender,
                resting_bp: data.blood_pressure_systolic ? Number(data.blood_pressure_systolic) : prev.resting_bp,
                fasting_bs_over_120: data.fasting_blood_sugar ? Number(data.fasting_blood_sugar) > 120 : prev.fasting_bs_over_120,
            }));
        } catch {
            /* Keep current values if prefill fails */
        } finally {
            setPrefillLoading(false);
        }
    };

    const handleRunPrediction = async () => {
        setPredictLoading(true);
        setSavedSuccess(null);
        try {
            if (modelType === 'diabetes') {
                const res = await api.post('/ml/predict/diabetes', diabetesForm);
                setPrediction(res.data);
            } else {
                const res = await api.post('/ml/predict/heart-disease', heartForm);
                setPrediction(res.data);
            }
        } catch (err: unknown) {
            const error = err as { response?: { data?: { detail?: string } } };
            alert(error.response?.data?.detail || 'Prediction failed. Check input values.');
        } finally {
            setPredictLoading(false);
        }
    };

    const handleSaveToRecords = async () => {
        if (!prediction || !selectedPatientId) return;
        setSaveLoading(true);
        try {
            const res = await api.post('/ml/save-prediction-record', {
                patient_id: selectedPatientId,
                condition: prediction.condition,
                risk_score: prediction.risk_score,
                risk_level: prediction.risk_level,
                contributing_factors: prediction.contributing_factors,
                recommendations: prediction.recommendations,
                metrics_summary: prediction.metrics_summary,
            });
            setSavedSuccess(res.data.blockchain_tx_hash || 'Anchored');
            if (onRecordSaved) onRecordSaved();
        } catch (err: unknown) {
            const error = err as { response?: { data?: { detail?: string } } };
            alert(error.response?.data?.detail || 'Failed to save diagnostic record.');
        } finally {
            setSaveLoading(false);
        }
    };

    return (
        <div className="space-y-6 animate-fade-in">
            {/* Header & Model Selector */}
            <div className="bg-white rounded-3xl border border-teal-100 p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <div className="flex items-center gap-2 mb-1">
                        <span className="text-xs uppercase font-extrabold tracking-wider px-2.5 py-0.5 rounded-full bg-teal-50 text-teal-700 border border-teal-200">
                            Predictive Diagnostics
                        </span>
                        <span className="text-xs text-gray-400 font-medium">Scikit-Learn Calibrated ML</span>
                    </div>
                    <h3 className="text-xl sm:text-2xl font-bold text-gray-900 flex items-center gap-2">
                        <Activity className="w-6 h-6 text-teal-600" />
                        Clinical Risk Predictor
                    </h3>
                    <p className="text-xs text-gray-500 mt-1">
                        Calculates multi-variate statistical risk probability using patient biometrics & laboratory markers.
                    </p>
                </div>

                {/* Model Toggle Switcher */}
                <div className="flex bg-gray-100 p-1.5 rounded-2xl shrink-0 self-start md:self-auto border border-gray-200/60">
                    <button
                        type="button"
                        onClick={() => { setModelType('diabetes'); setPrediction(null); setSavedSuccess(null); }}
                        className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                            modelType === 'diabetes'
                                ? 'bg-white text-teal-800 shadow-sm'
                                : 'text-gray-500 hover:text-gray-900'
                        }`}
                    >
                        <span className="w-2.5 h-2.5 rounded-full bg-amber-500"></span>
                        🩸 Diabetes Risk (ML)
                    </button>
                    <button
                        type="button"
                        onClick={() => { setModelType('heart'); setPrediction(null); setSavedSuccess(null); }}
                        className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                            modelType === 'heart'
                                ? 'bg-white text-rose-700 shadow-sm'
                                : 'text-gray-500 hover:text-gray-900'
                        }`}
                    >
                        <span className="w-2.5 h-2.5 rounded-full bg-rose-500"></span>
                        ❤️ Heart Disease Risk (ML)
                    </button>
                </div>
            </div>

            {/* Patient Select & Autofill Bar */}
            <div className="bg-gradient-to-r from-teal-50/70 via-white to-emerald-50/70 rounded-2xl border border-teal-100/90 p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
                <div className="flex items-center gap-2 w-full sm:w-auto flex-1">
                    <span className="text-xs font-bold text-gray-700 whitespace-nowrap">Select Patient:</span>
                    <select
                        value={selectedPatientId}
                        onChange={(e) => {
                            setSelectedPatientId(e.target.value);
                            if (e.target.value) handleAutoFill(e.target.value);
                        }}
                        className="flex-1 bg-white border border-teal-200 text-xs sm:text-sm rounded-xl px-3 py-2 text-gray-700 font-medium focus:outline-none focus:ring-2 focus:ring-teal-500"
                    >
                        <option value="">Choose an active patient...</option>
                        {activePatients.map((p) => (
                            <option key={p.patient_id} value={p.patient_id}>
                                {p.patient_name} ({p.patient_health_id})
                            </option>
                        ))}
                    </select>
                </div>

                {selectedPatientId && (
                    <button
                        type="button"
                        onClick={() => handleAutoFill(selectedPatientId)}
                        disabled={prefillLoading}
                        className="px-3.5 py-2 bg-white hover:bg-teal-50 text-teal-700 border border-teal-200 text-xs font-semibold rounded-xl transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shadow-xs"
                    >
                        {prefillLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                        {prefillLoading ? 'Syncing...' : 'Auto-Fill from Vitals'}
                    </button>
                )}
            </div>

            {/* Main Form Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Form Input Column */}
                <div className="lg:col-span-7 bg-white rounded-3xl border border-teal-100 p-6 shadow-xs space-y-4">
                    <h4 className="font-bold text-gray-800 text-base flex items-center gap-2 border-b border-gray-100 pb-3">
                        <Sparkles className="w-4 h-4 text-teal-600" />
                        {modelType === 'diabetes' ? 'Diabetes Risk Biomarkers' : 'Cardiovascular Risk Parameters'}
                    </h4>

                    {modelType === 'diabetes' ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                            {/* Age */}
                            <div>
                                <label className="font-bold text-gray-700 block mb-1">Age (Years)</label>
                                <input
                                    type="number"
                                    value={diabetesForm.age}
                                    onChange={(e) => setDiabetesForm({ ...diabetesForm, age: parseInt(e.target.value) || 0 })}
                                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                                />
                            </div>

                            {/* Gender */}
                            <div>
                                <label className="font-bold text-gray-700 block mb-1">Gender</label>
                                <select
                                    value={diabetesForm.gender}
                                    onChange={(e) => setDiabetesForm({ ...diabetesForm, gender: e.target.value })}
                                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                                >
                                    <option value="Male">Male</option>
                                    <option value="Female">Female</option>
                                    <option value="Other">Other</option>
                                </select>
                            </div>

                            {/* BMI */}
                            <div>
                                <label className="font-bold text-gray-700 flex items-center justify-between mb-1">
                                    <span>BMI (kg/m²)</span>
                                    <span className="text-[10px] text-gray-400">Normal: 18.5–24.9</span>
                                </label>
                                <input
                                    type="number"
                                    step="0.1"
                                    value={diabetesForm.bmi}
                                    onChange={(e) => setDiabetesForm({ ...diabetesForm, bmi: parseFloat(e.target.value) || 0 })}
                                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                                />
                            </div>

                            {/* Fasting Glucose */}
                            <div>
                                <label className="font-bold text-gray-700 flex items-center justify-between mb-1">
                                    <span>Fasting Blood Sugar (mg/dL)</span>
                                    <span className="text-[10px] text-amber-600 font-semibold">Diabetic: ≥126</span>
                                </label>
                                <input
                                    type="number"
                                    value={diabetesForm.fasting_blood_sugar}
                                    onChange={(e) => setDiabetesForm({ ...diabetesForm, fasting_blood_sugar: parseFloat(e.target.value) || 0 })}
                                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                                />
                            </div>

                            {/* HbA1c */}
                            <div>
                                <label className="font-bold text-gray-700 flex items-center justify-between mb-1">
                                    <span>HbA1c Level (%)</span>
                                    <span className="text-[10px] text-rose-600 font-semibold">Diabetic: ≥6.5%</span>
                                </label>
                                <input
                                    type="number"
                                    step="0.1"
                                    value={diabetesForm.hba1c_level}
                                    onChange={(e) => setDiabetesForm({ ...diabetesForm, hba1c_level: parseFloat(e.target.value) || 0 })}
                                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                                />
                            </div>

                            {/* Blood Pressure Systolic */}
                            <div>
                                <label className="font-bold text-gray-700 flex items-center justify-between mb-1">
                                    <span>Systolic BP (mmHg)</span>
                                    <span className="text-[10px] text-gray-400">Optimal: &lt;120</span>
                                </label>
                                <input
                                    type="number"
                                    value={diabetesForm.blood_pressure_systolic}
                                    onChange={(e) => setDiabetesForm({ ...diabetesForm, blood_pressure_systolic: parseInt(e.target.value) || 0 })}
                                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                                />
                            </div>

                            {/* Diastolic BP */}
                            <div>
                                <label className="font-bold text-gray-700 flex items-center justify-between mb-1">
                                    <span>Diastolic BP (mmHg)</span>
                                    <span className="text-[10px] text-gray-400">Optimal: &lt;80</span>
                                </label>
                                <input
                                    type="number"
                                    value={diabetesForm.blood_pressure_diastolic}
                                    onChange={(e) => setDiabetesForm({ ...diabetesForm, blood_pressure_diastolic: parseInt(e.target.value) || 0 })}
                                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                                />
                            </div>

                            {/* Physical Activity */}
                            <div>
                                <label className="font-bold text-gray-700 block mb-1">Physical Activity</label>
                                <select
                                    value={diabetesForm.physical_activity_level}
                                    onChange={(e) => setDiabetesForm({ ...diabetesForm, physical_activity_level: e.target.value })}
                                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                                >
                                    <option value="sedentary">Sedentary (Rarely)</option>
                                    <option value="moderate">Moderate (2–3x/wk)</option>
                                    <option value="active">Active (5+x/wk)</option>
                                </select>
                            </div>

                            {/* Family History */}
                            <div className="sm:col-span-2 pt-1">
                                <label className="flex items-center gap-2.5 cursor-pointer bg-gray-50 p-3 rounded-xl border border-gray-200">
                                    <input
                                        type="checkbox"
                                        checked={diabetesForm.family_history_diabetes}
                                        onChange={(e) => setDiabetesForm({ ...diabetesForm, family_history_diabetes: e.target.checked })}
                                        className="w-4 h-4 text-teal-600 rounded border-gray-300 focus:ring-teal-500"
                                    />
                                    <span className="font-semibold text-gray-800 text-xs">
                                        Family history of diabetes (parents or siblings diagnosed)
                                    </span>
                                </label>
                            </div>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                            {/* Age */}
                            <div>
                                <label className="font-bold text-gray-700 block mb-1">Age (Years)</label>
                                <input
                                    type="number"
                                    value={heartForm.age}
                                    onChange={(e) => setHeartForm({ ...heartForm, age: parseInt(e.target.value) || 0 })}
                                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                                />
                            </div>

                            {/* Gender */}
                            <div>
                                <label className="font-bold text-gray-700 block mb-1">Gender</label>
                                <select
                                    value={heartForm.gender}
                                    onChange={(e) => setHeartForm({ ...heartForm, gender: e.target.value })}
                                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                                >
                                    <option value="Male">Male</option>
                                    <option value="Female">Female</option>
                                </select>
                            </div>

                            {/* Chest Pain Type */}
                            <div>
                                <label className="font-bold text-gray-700 block mb-1">Chest Pain Presentation</label>
                                <select
                                    value={heartForm.chest_pain_type}
                                    onChange={(e) => setHeartForm({ ...heartForm, chest_pain_type: parseInt(e.target.value) || 1 })}
                                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                                >
                                    <option value={1}>Type 1: Typical Angina</option>
                                    <option value={2}>Type 2: Atypical Angina</option>
                                    <option value={3}>Type 3: Non-Anginal Pain</option>
                                    <option value={4}>Type 4: Asymptomatic / Silent</option>
                                </select>
                            </div>

                            {/* Resting BP */}
                            <div>
                                <label className="font-bold text-gray-700 flex items-center justify-between mb-1">
                                    <span>Resting BP (mmHg)</span>
                                    <span className="text-[10px] text-gray-400">Normal: &lt;120</span>
                                </label>
                                <input
                                    type="number"
                                    value={heartForm.resting_bp}
                                    onChange={(e) => setHeartForm({ ...heartForm, resting_bp: parseInt(e.target.value) || 0 })}
                                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                                />
                            </div>

                            {/* Serum Cholesterol */}
                            <div>
                                <label className="font-bold text-gray-700 flex items-center justify-between mb-1">
                                    <span>Serum Cholesterol (mg/dL)</span>
                                    <span className="text-[10px] text-amber-600 font-semibold">High: ≥240</span>
                                </label>
                                <input
                                    type="number"
                                    value={heartForm.cholesterol}
                                    onChange={(e) => setHeartForm({ ...heartForm, cholesterol: parseInt(e.target.value) || 0 })}
                                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                                />
                            </div>

                            {/* Max Heart Rate */}
                            <div>
                                <label className="font-bold text-gray-700 flex items-center justify-between mb-1">
                                    <span>Max Achieved HR (bpm)</span>
                                    <span className="text-[10px] text-gray-400">Expected: ~{220 - heartForm.age}</span>
                                </label>
                                <input
                                    type="number"
                                    value={heartForm.max_heart_rate}
                                    onChange={(e) => setHeartForm({ ...heartForm, max_heart_rate: parseInt(e.target.value) || 0 })}
                                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                                />
                            </div>

                            {/* ST Depression */}
                            <div>
                                <label className="font-bold text-gray-700 flex items-center justify-between mb-1">
                                    <span>ST Depression (Oldpeak in mm)</span>
                                    <span className="text-[10px] text-rose-600 font-semibold">Ischemia: ≥1.0</span>
                                </label>
                                <input
                                    type="number"
                                    step="0.1"
                                    value={heartForm.st_depression}
                                    onChange={(e) => setHeartForm({ ...heartForm, st_depression: parseFloat(e.target.value) || 0 })}
                                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                                />
                            </div>

                            {/* Resting ECG */}
                            <div>
                                <label className="font-bold text-gray-700 block mb-1">Resting 12-lead ECG</label>
                                <select
                                    value={heartForm.resting_ecg}
                                    onChange={(e) => setHeartForm({ ...heartForm, resting_ecg: parseInt(e.target.value) || 0 })}
                                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                                >
                                    <option value={0}>0: Normal Sinus</option>
                                    <option value={1}>1: ST-T Wave Abnormality</option>
                                    <option value={2}>2: Left Ventricular Hypertrophy</option>
                                </select>
                            </div>

                            {/* Boolean Checks */}
                            <div className="sm:col-span-2 space-y-2 pt-1">
                                <label className="flex items-center gap-2.5 cursor-pointer bg-gray-50 p-2.5 rounded-xl border border-gray-200">
                                    <input
                                        type="checkbox"
                                        checked={heartForm.exercise_induced_angina}
                                        onChange={(e) => setHeartForm({ ...heartForm, exercise_induced_angina: e.target.checked })}
                                        className="w-4 h-4 text-teal-600 rounded border-gray-300 focus:ring-teal-500"
                                    />
                                    <span className="font-semibold text-gray-800 text-xs">
                                        Exercise-induced angina (chest discomfort during physical stress test)
                                    </span>
                                </label>
                                <label className="flex items-center gap-2.5 cursor-pointer bg-gray-50 p-2.5 rounded-xl border border-gray-200">
                                    <input
                                        type="checkbox"
                                        checked={heartForm.fasting_bs_over_120}
                                        onChange={(e) => setHeartForm({ ...heartForm, fasting_bs_over_120: e.target.checked })}
                                        className="w-4 h-4 text-teal-600 rounded border-gray-300 focus:ring-teal-500"
                                    />
                                    <span className="font-semibold text-gray-800 text-xs">
                                        Fasting blood sugar &gt; 120 mg/dL
                                    </span>
                                </label>
                            </div>
                        </div>
                    )}

                    {/* Run Prediction Button */}
                    <div className="pt-2">
                        <button
                            type="button"
                            onClick={handleRunPrediction}
                            disabled={predictLoading}
                            className="w-full py-3.5 bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-700 hover:to-emerald-700 text-white font-bold rounded-2xl shadow-md shadow-teal-600/20 transition flex items-center justify-center gap-2 text-sm cursor-pointer disabled:opacity-60"
                        >
                            {predictLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Brain className="w-4 h-4" />}
                            {predictLoading ? 'Evaluating Statistical Model...' : `Execute ${modelType === 'diabetes' ? 'Diabetes' : 'Heart Disease'} ML Diagnostic`}
                        </button>
                    </div>
                </div>

                {/* Prediction Result Column */}
                <div className="lg:col-span-5 flex flex-col">
                    {prediction ? (
                        <div className="bg-white rounded-3xl border border-teal-100 p-6 shadow-xs flex-1 flex flex-col justify-between space-y-5 animate-fade-in">
                            <div>
                                <div className="flex items-center justify-between border-b border-gray-100 pb-3 mb-4">
                                    <div>
                                        <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider">Diagnostic Result</span>
                                        <h4 className="text-base font-bold text-gray-900">{prediction.condition}</h4>
                                    </div>
                                    <span
                                        className={`px-3 py-1 rounded-full text-xs font-extrabold uppercase tracking-wide border ${
                                            prediction.badge_color === 'rose'
                                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                                : prediction.badge_color === 'amber'
                                                ? 'bg-amber-50 text-amber-700 border-amber-200'
                                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                        }`}
                                    >
                                        {prediction.risk_level}
                                    </span>
                                </div>

                                {/* Risk Gauge Bar */}
                                <div className="p-4 bg-gray-50 rounded-2xl border border-gray-100 mb-4">
                                    <div className="flex items-center justify-between mb-1.5">
                                        <span className="text-xs font-bold text-gray-600">Calculated Risk Probability:</span>
                                        <span className="text-2xl font-black text-gray-900 font-mono">
                                            {prediction.risk_score}%
                                        </span>
                                    </div>
                                    <div className="w-full bg-gray-200 h-3 rounded-full overflow-hidden">
                                        <div
                                            className={`h-full transition-all duration-700 rounded-full ${
                                                prediction.badge_color === 'rose'
                                                    ? 'bg-gradient-to-r from-amber-500 to-rose-600'
                                                    : prediction.badge_color === 'amber'
                                                    ? 'bg-gradient-to-r from-teal-500 to-amber-500'
                                                    : 'bg-gradient-to-r from-teal-500 to-emerald-500'
                                            }`}
                                            style={{ width: `${Math.min(prediction.risk_score, 100)}%` }}
                                        ></div>
                                    </div>
                                </div>

                                {/* Key Contributing Factors */}
                                <div className="space-y-2 mb-4">
                                    <h5 className="text-xs font-bold text-gray-700 uppercase tracking-wider flex items-center gap-1.5">
                                        <AlertCircle className="w-3.5 h-3.5 text-amber-500" /> Key Clinical Factors
                                    </h5>
                                    <ul className="space-y-1.5 text-xs text-gray-600 bg-gray-50 p-3 rounded-xl border border-gray-100">
                                        {prediction.contributing_factors.map((f, i) => (
                                            <li key={i} className="flex items-start gap-1.5">
                                                <span className="text-teal-600 font-bold">•</span>
                                                <span>{f}</span>
                                            </li>
                                        ))}
                                    </ul>
                                </div>

                                {/* Clinical Recommendations */}
                                <div className="space-y-2">
                                    <h5 className="text-xs font-bold text-gray-700 uppercase tracking-wider flex items-center gap-1.5">
                                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Evidence-Based Guidelines
                                    </h5>
                                    <ul className="space-y-1.5 text-xs text-gray-600 bg-emerald-50/50 p-3 rounded-xl border border-emerald-100">
                                        {prediction.recommendations.map((r, i) => (
                                            <li key={i} className="flex items-start gap-1.5">
                                                <span className="text-emerald-600 font-bold">✓</span>
                                                <span>{r}</span>
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            </div>

                            {/* Save to Records Action */}
                            <div className="pt-3 border-t border-gray-100">
                                {savedSuccess ? (
                                    <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center gap-2">
                                        <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                                        <div>
                                            <p className="font-bold">Record Saved & Anchored to Blockchain!</p>
                                            <p className="font-mono text-[10px] text-emerald-600 truncate">
                                                Tx: {savedSuccess}
                                            </p>
                                        </div>
                                    </div>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={handleSaveToRecords}
                                        disabled={saveLoading || !selectedPatientId}
                                        className="w-full py-2.5 px-4 bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 text-xs font-bold rounded-xl transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                                    >
                                        {saveLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                                        {selectedPatientId
                                            ? 'Save to Patient Records (Anchored on Blockchain)'
                                            : 'Select an Active Patient to Save Record'}
                                    </button>
                                )}
                            </div>
                        </div>
                    ) : (
                        <div className="bg-white rounded-3xl border border-dashed border-gray-200 p-8 h-full flex flex-col items-center justify-center text-center text-gray-400">
                            <Activity className="w-12 h-12 mb-3 text-teal-300 animate-pulse" />
                            <h4 className="font-bold text-gray-700 text-sm">Awaiting Diagnostic Input</h4>
                            <p className="text-xs text-gray-400 mt-1 max-w-xs">
                                Adjust the biometric indicators on the left and click <strong>"Execute ML Diagnostic"</strong> to compute risk probabilities.
                            </p>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
