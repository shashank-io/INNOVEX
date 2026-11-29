// ---- User & Auth ----
export type UserRole = 'PATIENT' | 'DOCTOR' | 'HOSPITAL_ADMIN' | 'SUPER_ADMIN';

export interface User {
    id: string;
    name: string;
    email: string;
    phone: string;
    role: UserRole;
    unique_id?: string;
    specialization?: string;
    license_number?: string;
    hospital_id?: string;
    created_at: string;
}

export interface AuthResponse {
    access_token: string;
    token_type: string;
    user: User;
}

// ---- Patient ----
export interface Patient {
    id: string;
    user_id?: string;
    registered_by: string;
    health_id: string;
    name: string;
    phone: string;
    dob: string;
    gender: string;
    blood_group: string;
    allergies: string[];
    emergency_contact: string;
    address: { city: string; state: string };
    created_at: string;
}

// ---- Medical Record ----
export type RecordType = 'DIAGNOSIS' | 'PRESCRIPTION' | 'LAB_REPORT' | 'SURGERY' | 'VACCINATION' | 'VITALS';

export interface Medicine {
    name: string;
    dosage: string;
    duration: string;
    notes?: string;
}

export interface MedicalRecord {
    id: string;
    patient_id: string;
    doctor_id: string;
    doctor_name: string;
    hospital_name?: string;
    type: RecordType;
    title: string;
    description: string;
    data: Record<string, unknown>;
    medicines: Medicine[];
    attachment_url?: string;
    document_hash?: string;
    blockchain_tx_hash?: string;
    blockchain_network?: string;
    block_number?: number;
    explorer_url?: string;
    is_verified_on_chain?: boolean;
    record_date: string;
    created_at: string;
}

// ---- Consent ----
export type ConsentStatus = 'PENDING' | 'APPROVED' | 'DENIED' | 'REVOKED';

export interface Consent {
    id: string;
    patient_id: string;
    patient_name: string;
    patient_health_id: string;
    requester_id: string;
    requester_name: string;
    status: ConsentStatus;
    purpose: string;
    duration: number;
    granted_at?: string;
    expires_at?: string;
    created_at: string;
}

// ---- Hospital ----
export interface Hospital {
    id: string;
    name: string;
    registration_number: string;
    address: { city: string; state: string };
    phone: string;
    is_approved: boolean;
    created_at: string;
}

// ---- Analytics ----
export interface PlatformAnalytics {
    total_users: number;
    total_patients: number;
    total_doctors: number;
    total_hospitals: number;
    approved_hospitals: number;
    total_records: number;
    total_access_events: number;
    role_breakdown: Record<string, number>;
}
