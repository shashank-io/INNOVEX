"""
MedLedger Demo Data Seed Script
================================
Run: python seed_demo.py

Creates 10 patients, 4 doctors, 1 admin, 1 super admin with realistic medical records.

All passwords: demo1234
"""

import asyncio
from datetime import datetime, timedelta
from motor.motor_asyncio import AsyncIOMotorClient
from dotenv import load_dotenv
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
load_dotenv()

from app.utils.hashing import hash_password
from app.services.health_id import (
    generate_health_id,
    generate_doctor_id,
    generate_admin_id,
    generate_super_id,
)

MONGO_URI = os.getenv("MONGO_URI", "mongodb://localhost:27017/medledger")


async def main():
    print("🔌 Connecting to MongoDB...")
    client = AsyncIOMotorClient(MONGO_URI)
    db = client.medledger

    users = db.users
    patients = db.patients
    records = db.medical_records
    consent = db.consent_requests
    access_logs = db.access_logs

    # ── Clean ─────────────────────────────────────────────────────
    demo_emails = [
        "patient@demo.com", "patient2@demo.com", "patient3@demo.com",
        "patient4@demo.com", "patient5@demo.com", "patient6@demo.com",
        "patient7@demo.com", "patient8@demo.com", "patient9@demo.com",
        "patient10@demo.com",
        "doctor@demo.com", "doctor2@demo.com", "doctor3@demo.com", "doctor4@demo.com",
        "admin@demo.com", "superadmin@demo.com",
    ]
    print("🗑️  Cleaning existing demo data...")
    existing = await users.find({"email": {"$in": demo_emails}}).to_list(50)
    existing_ids = [str(u["_id"]) for u in existing]
    if existing_ids:
        patient_ids = [str(p["_id"]) async for p in patients.find({"user_id": {"$in": existing_ids}})]
        await records.delete_many({"$or": [{"doctor_id": {"$in": existing_ids}}, {"patient_id": {"$in": patient_ids}}]})
        await consent.delete_many({"$or": [{"requester_id": {"$in": existing_ids}}, {"patient_id": {"$in": patient_ids}}]})
        await access_logs.delete_many({"accessor_id": {"$in": existing_ids}})
        await patients.delete_many({"user_id": {"$in": existing_ids}})
        await users.delete_many({"email": {"$in": demo_emails}})
    print("✅ Cleaned\n")

    pw = hash_password("demo1234")
    now = datetime.utcnow()

    # ── Doctors ───────────────────────────────────────────────────
    print("👨‍⚕️ Creating 4 doctors...")
    doctor_data = [
        {"name": "Arjun Mehta",    "email": "doctor@demo.com",  "phone": "9876543210", "spec": "Cardiology",        "lic": "MH-2024-00451", "days": 120},
        {"name": "Priya Sharma",   "email": "doctor2@demo.com", "phone": "9876543211", "spec": "General Medicine",   "lic": "MH-2024-00789", "days": 100},
        {"name": "Rohan Gupta",    "email": "doctor3@demo.com", "phone": "9876543212", "spec": "Orthopedics",        "lic": "DL-2023-01234", "days": 90},
        {"name": "Ananya Iyer",    "email": "doctor4@demo.com", "phone": "9876543213", "spec": "Dermatology",        "lic": "KA-2024-00567", "days": 60},
    ]
    doc_ids = []
    doc_uids = []
    for d in doctor_data:
        uid = generate_doctor_id()
        res = await users.insert_one({
            "name": d["name"], "email": d["email"], "phone": d["phone"],
            "password_hash": pw, "role": "DOCTOR", "unique_id": uid,
            "specialization": d["spec"], "license_number": d["lic"],
            "hospital_id": None, "created_at": now - timedelta(days=d["days"]),
        })
        doc_ids.append(str(res.inserted_id))
        doc_uids.append(uid)
        print(f"   ✅ {d['name']} ({d['email']}) — {uid}")

    # ── Patients ──────────────────────────────────────────────────
    print("\n👤 Creating 10 patients...")
    patient_data = [
        {"name": "Rahul Desai",       "email": "patient@demo.com",   "phone": "9123456780", "dob": "1994-06-15", "gender": "Male",   "bg": "B+",  "allergies": ["Penicillin", "Dust"],  "city": "Pune",      "state": "Maharashtra", "days": 110},
        {"name": "Sneha Patil",       "email": "patient2@demo.com",  "phone": "9123456781", "dob": "1998-11-22", "gender": "Female", "bg": "O+",  "allergies": [],                      "city": "Mumbai",    "state": "Maharashtra", "days": 95},
        {"name": "Amit Verma",        "email": "patient3@demo.com",  "phone": "9123456782", "dob": "1985-03-10", "gender": "Male",   "bg": "A+",  "allergies": ["Sulfa drugs"],         "city": "Delhi",     "state": "Delhi",       "days": 80},
        {"name": "Kavita Reddy",      "email": "patient4@demo.com",  "phone": "9123456783", "dob": "1990-08-05", "gender": "Female", "bg": "AB+", "allergies": [],                      "city": "Hyderabad", "state": "Telangana",   "days": 75},
        {"name": "Vikash Kumar",      "email": "patient5@demo.com",  "phone": "9123456784", "dob": "2001-01-30", "gender": "Male",   "bg": "O-",  "allergies": ["Aspirin"],             "city": "Patna",     "state": "Bihar",       "days": 65},
        {"name": "Nisha Jain",        "email": "patient6@demo.com",  "phone": "9123456785", "dob": "1996-12-18", "gender": "Female", "bg": "B-",  "allergies": [],                      "city": "Jaipur",    "state": "Rajasthan",   "days": 55},
        {"name": "Sanjay Pillai",     "email": "patient7@demo.com",  "phone": "9123456786", "dob": "1978-07-25", "gender": "Male",   "bg": "A-",  "allergies": ["Ibuprofen", "Latex"],  "city": "Kochi",     "state": "Kerala",      "days": 45},
        {"name": "Meera Bose",        "email": "patient8@demo.com",  "phone": "9123456787", "dob": "2003-04-12", "gender": "Female", "bg": "AB-", "allergies": [],                      "city": "Kolkata",   "state": "West Bengal", "days": 35},
        {"name": "Deepak Chauhan",    "email": "patient9@demo.com",  "phone": "9123456788", "dob": "1988-09-08", "gender": "Male",   "bg": "O+",  "allergies": ["Shellfish"],           "city": "Lucknow",   "state": "Uttar Pradesh","days": 20},
        {"name": "Pooja Nair",        "email": "patient10@demo.com", "phone": "9123456789", "dob": "1992-02-14", "gender": "Female", "bg": "B+",  "allergies": [],                      "city": "Bangalore", "state": "Karnataka",   "days": 10},
    ]
    pat_user_ids = []
    pat_profile_ids = []
    pat_health_ids = []
    for p in patient_data:
        hid = generate_health_id()
        u = await users.insert_one({
            "name": p["name"], "email": p["email"], "phone": p["phone"],
            "password_hash": pw, "role": "PATIENT", "unique_id": hid,
            "specialization": None, "license_number": None,
            "hospital_id": None, "created_at": now - timedelta(days=p["days"]),
        })
        uid = str(u.inserted_id)
        pat_user_ids.append(uid)
        pat_health_ids.append(hid)
        prof = await patients.insert_one({
            "user_id": uid, "registered_by": doc_ids[0], "health_id": hid,
            "name": p["name"], "phone": p["phone"], "dob": p["dob"],
            "gender": p["gender"], "blood_group": p["bg"],
            "allergies": p["allergies"], "emergency_contact": "9999999999",
            "address": {"city": p["city"], "state": p["state"]},
            "created_at": now - timedelta(days=p["days"]),
        })
        pat_profile_ids.append(str(prof.inserted_id))
        print(f"   ✅ {p['name']} ({p['email']}) — {hid}")

    # ── Admin & Super Admin ───────────────────────────────────────
    print("\n🛡️ Creating admin accounts...")
    adm_uid = generate_admin_id()
    await users.insert_one({
        "name": "Suresh Joshi", "email": "admin@demo.com", "phone": "9988776655",
        "password_hash": pw, "role": "HOSPITAL_ADMIN", "unique_id": adm_uid,
        "specialization": None, "license_number": None,
        "hospital_id": None, "created_at": now - timedelta(days=150),
    })
    print(f"   ✅ Hospital Admin: admin@demo.com — {adm_uid}")

    sup_uid = generate_super_id()
    await users.insert_one({
        "name": "Vikram Kulkarni", "email": "superadmin@demo.com", "phone": "9900112233",
        "password_hash": pw, "role": "SUPER_ADMIN", "unique_id": sup_uid,
        "specialization": None, "license_number": None,
        "hospital_id": None, "created_at": now - timedelta(days=200),
    })
    print(f"   ✅ Super Admin: superadmin@demo.com — {sup_uid}")

    # ── Consent Records ───────────────────────────────────────────
    # Doctor assignments: each doctor handles a few patients
    # Doc0 (Arjun/Cardio):   Pat 0,1,2,6    Doc1 (Priya/General):  Pat 1,3,4
    # Doc2 (Rohan/Ortho):    Pat 4,5,7       Doc3 (Ananya/Derm):    Pat 5,8,9
    print("\n🔐 Creating consent records...")
    consent_map = [
        (0, 0, "APPROVED", "Cardiac monitoring and treatment", 15),  # Expires in 15 mins (Active)
        (0, 1, "APPROVED", "Hypertension follow-up", -5),            # Expired 5 mins ago (History)
        (0, 2, "APPROVED", "Chest pain investigation", 10),          # Expires in 10 mins (Active)
        (0, 6, "APPROVED", "Post-cardiac stent care", -10),          # Expired 10 mins ago (History)
        (0, 9, "PENDING",  "Cardiac screening referral", 0),
        (1, 1, "APPROVED", "General health checkup", 12),
        (1, 3, "APPROVED", "Thyroid management", -2),
        (1, 4, "APPROVED", "Fever and weakness evaluation", 8),
        (2, 4, "APPROVED", "Knee injury treatment", 15),
        (2, 5, "APPROVED", "Back pain management", -15),
        (2, 7, "APPROVED", "Sports injury rehab", 5),
        (3, 5, "APPROVED", "Acne treatment", 20),
        (3, 8, "APPROVED", "Eczema management", -30),
        (3, 9, "APPROVED", "Skin allergy assessment", 10),
    ]
    for di, pi, status, purpose, expire_offset_mins in consent_map:
        await consent.insert_one({
            "patient_id": pat_profile_ids[pi],
            "requester_id": doc_ids[di],
            "requester_name": doctor_data[di]["name"],
            "purpose": purpose,
            "status": status,
            "otp": "123456" if status == "PENDING" else None,
            "created_at": now - timedelta(days=50),
            "responded_at": now - timedelta(days=50) if status == "APPROVED" else None,
            "expires_at": now + timedelta(minutes=expire_offset_mins) if status == "APPROVED" else None,
        })
    print(f"   ✅ Created {len(consent_map)} consent records")

    # ── Medical Records ───────────────────────────────────────────
    print("\n📋 Creating medical records...")
    hospitals = ["City Heart Hospital", "Wellness Clinic", "OrthoCare Center", "SkinFirst Dermatology"]

    all_records = [
        # ─── Doc0 (Arjun, Cardiology) ────────────────────────
        # Pat0 - Rahul (cardiac patient)
        {"pi": 0, "di": 0, "type": "DIAGNOSIS", "title": "Mild Hypertension", "desc": "BP consistently 145/95 mmHg. Family history positive. Starting treatment.", "days": 100, "meds": []},
        {"pi": 0, "di": 0, "type": "PRESCRIPTION", "title": "Anti-Hypertensive Medication", "desc": "Starting low-dose medication.", "days": 100, "meds": [{"name": "Amlodipine", "dosage": "5mg once daily", "duration": "3 months"}, {"name": "Losartan", "dosage": "25mg daily", "duration": "3 months"}]},
        {"pi": 0, "di": 0, "type": "LAB_REPORT", "title": "Lipid Profile", "desc": "Total cholesterol 225, LDL 148, HDL 45.", "days": 85, "meds": []},
        {"pi": 0, "di": 0, "type": "VITALS", "title": "Follow-up Vitals", "desc": "BP improving at 135/88. Heart rate 74.", "days": 60, "meds": []},
        {"pi": 0, "di": 0, "type": "LAB_REPORT", "title": "ECG Report", "desc": "Normal sinus rhythm. No ST changes.", "days": 30, "meds": []},
        {"pi": 0, "di": 0, "type": "VACCINATION", "title": "Influenza Vaccine 2026", "desc": "Annual flu shot. No adverse reactions.", "days": 10, "meds": []},
        # Pat1 - Sneha (hypertension follow-up via Arjun)
        {"pi": 1, "di": 0, "type": "DIAGNOSIS", "title": "Borderline Hypertension", "desc": "BP at 138/90. Advising lifestyle changes first.", "days": 70, "meds": []},
        # Pat2 - Amit (chest pain)
        {"pi": 2, "di": 0, "type": "DIAGNOSIS", "title": "Non-Cardiac Chest Pain", "desc": "Treadmill test negative. Likely musculoskeletal origin.", "days": 65, "meds": []},
        {"pi": 2, "di": 0, "type": "LAB_REPORT", "title": "Cardiac Enzyme Panel", "desc": "Troponin normal. CK-MB normal. No MI evidence.", "days": 65, "meds": []},
        {"pi": 2, "di": 0, "type": "PRESCRIPTION", "title": "Pain Management", "desc": "For musculoskeletal chest pain.", "days": 65, "meds": [{"name": "Paracetamol", "dosage": "500mg as needed", "duration": "1 week"}]},
        # Pat6 - Sanjay (post-stent)
        {"pi": 6, "di": 0, "type": "DIAGNOSIS", "title": "Post-Angioplasty Follow-up", "desc": "Stent placed 6 months ago. Patient stable. Continuing dual antiplatelet therapy.", "days": 40, "meds": []},
        {"pi": 6, "di": 0, "type": "PRESCRIPTION", "title": "Post-Stent Medications", "desc": "Continuing critical medications.", "days": 40, "meds": [{"name": "Aspirin", "dosage": "75mg daily", "duration": "Lifelong"}, {"name": "Clopidogrel", "dosage": "75mg daily", "duration": "12 months"}, {"name": "Atorvastatin", "dosage": "40mg nightly", "duration": "Lifelong"}]},
        {"pi": 6, "di": 0, "type": "LAB_REPORT", "title": "Post-Stent Lipid Panel", "desc": "LDL reduced to 78. Good response to statin.", "days": 20, "meds": []},

        # ─── Doc1 (Priya, General Medicine) ───────────────────
        # Pat1 - Sneha (general checkup)
        {"pi": 1, "di": 1, "type": "DIAGNOSIS", "title": "Seasonal Allergic Rhinitis", "desc": "Sneezing, nasal congestion. Worsens in monsoon.", "days": 80, "meds": []},
        {"pi": 1, "di": 1, "type": "PRESCRIPTION", "title": "Allergy Management", "desc": "Antihistamine and nasal spray.", "days": 80, "meds": [{"name": "Cetirizine", "dosage": "10mg daily", "duration": "2 weeks"}, {"name": "Fluticasone Spray", "dosage": "2 sprays/nostril", "duration": "1 month"}]},
        {"pi": 1, "di": 1, "type": "LAB_REPORT", "title": "CBC Report", "desc": "Slight eosinophil elevation at 6%. Consistent with allergy.", "days": 75, "meds": []},
        # Pat3 - Kavita (thyroid)
        {"pi": 3, "di": 1, "type": "DIAGNOSIS", "title": "Hypothyroidism", "desc": "TSH elevated at 8.5. Free T4 low-normal. Starting replacement.", "days": 60, "meds": []},
        {"pi": 3, "di": 1, "type": "PRESCRIPTION", "title": "Thyroid Hormone Replacement", "desc": "Levothyroxine to normalize TSH.", "days": 60, "meds": [{"name": "Levothyroxine", "dosage": "50mcg morning empty stomach", "duration": "6 months"}]},
        {"pi": 3, "di": 1, "type": "LAB_REPORT", "title": "Thyroid Panel Recheck", "desc": "TSH improved to 4.2. Continue current dose.", "days": 25, "meds": []},
        # Pat4 - Vikash (fever)
        {"pi": 4, "di": 1, "type": "DIAGNOSIS", "title": "Viral Fever with Myalgia", "desc": "High-grade fever 102°F for 3 days. Body aches. Dengue NS1 negative.", "days": 45, "meds": []},
        {"pi": 4, "di": 1, "type": "PRESCRIPTION", "title": "Symptomatic Treatment", "desc": "Hydration and fever management.", "days": 45, "meds": [{"name": "Paracetamol", "dosage": "650mg every 6 hours", "duration": "5 days"}, {"name": "ORS Sachets", "dosage": "1 sachet in 1L water", "duration": "5 days"}]},

        # ─── Doc2 (Rohan, Orthopedics) ────────────────────────
        # Pat4 - Vikash (knee injury)
        {"pi": 4, "di": 2, "type": "DIAGNOSIS", "title": "ACL Partial Tear - Right Knee", "desc": "MRI confirms partial ACL tear. No meniscal involvement. Conservative management.", "days": 50, "meds": []},
        {"pi": 4, "di": 2, "type": "PRESCRIPTION", "title": "Knee Rehab Protocol", "desc": "Pain management and physiotherapy.", "days": 50, "meds": [{"name": "Diclofenac Gel", "dosage": "Apply 3x daily", "duration": "2 weeks"}, {"name": "Calcium + D3", "dosage": "1 tablet daily", "duration": "3 months"}]},
        {"pi": 4, "di": 2, "type": "VITALS", "title": "Knee Rehab Progress", "desc": "ROM improved to 120°. Swelling reduced. Continue physio.", "days": 20, "meds": []},
        # Pat5 - Nisha (back pain)
        {"pi": 5, "di": 2, "type": "DIAGNOSIS", "title": "Lumbar Disc Bulge L4-L5", "desc": "MRI shows disc bulge without nerve compression. Physio recommended.", "days": 40, "meds": []},
        {"pi": 5, "di": 2, "type": "PRESCRIPTION", "title": "Back Pain Management", "desc": "Muscle relaxants and physiotherapy.", "days": 40, "meds": [{"name": "Thiocolchicoside", "dosage": "4mg twice daily", "duration": "10 days"}, {"name": "Pregabalin", "dosage": "75mg at bedtime", "duration": "2 weeks"}]},
        # Pat7 - Meera (sports injury)
        {"pi": 7, "di": 2, "type": "DIAGNOSIS", "title": "Ankle Sprain Grade II", "desc": "Lateral ankle ligament partial tear. RICE protocol advised.", "days": 30, "meds": []},
        {"pi": 7, "di": 2, "type": "PRESCRIPTION", "title": "Ankle Sprain Treatment", "desc": "Anti-inflammatory and ankle support.", "days": 30, "meds": [{"name": "Ibuprofen", "dosage": "400mg thrice daily after food", "duration": "7 days"}]},
        {"pi": 7, "di": 2, "type": "VITALS", "title": "Ankle Recovery Check", "desc": "Swelling 80% resolved. Weight-bearing improving. Can resume light activity.", "days": 10, "meds": []},

        # ─── Doc3 (Ananya, Dermatology) ───────────────────────
        # Pat5 - Nisha (acne)
        {"pi": 5, "di": 3, "type": "DIAGNOSIS", "title": "Moderate Acne Vulgaris", "desc": "Comedonal and inflammatory lesions on face. No scarring yet.", "days": 35, "meds": []},
        {"pi": 5, "di": 3, "type": "PRESCRIPTION", "title": "Acne Treatment Regimen", "desc": "Topical + oral combination therapy.", "days": 35, "meds": [{"name": "Adapalene 0.1% Gel", "dosage": "Apply at night", "duration": "3 months"}, {"name": "Doxycycline", "dosage": "100mg daily", "duration": "6 weeks"}, {"name": "Clindamycin Lotion", "dosage": "Apply morning", "duration": "3 months"}]},
        # Pat8 - Deepak (eczema)
        {"pi": 8, "di": 3, "type": "DIAGNOSIS", "title": "Atopic Dermatitis - Mild", "desc": "Dry, itchy patches on elbows and behind knees. Consistent with eczema.", "days": 15, "meds": []},
        {"pi": 8, "di": 3, "type": "PRESCRIPTION", "title": "Eczema Management", "desc": "Moisturizer-based approach with mild steroid.", "days": 15, "meds": [{"name": "Mometasone Cream", "dosage": "Apply thin layer 2x daily", "duration": "2 weeks"}, {"name": "Cetaphil Moisturizer", "dosage": "Apply liberally after bathing", "duration": "Ongoing"}]},
        # Pat9 - Pooja (skin allergy)
        {"pi": 9, "di": 3, "type": "DIAGNOSIS", "title": "Contact Dermatitis", "desc": "Red, itchy rash on wrists — likely nickel allergy from jewelry.", "days": 8, "meds": []},
        {"pi": 9, "di": 3, "type": "PRESCRIPTION", "title": "Contact Dermatitis Treatment", "desc": "Avoid nickel exposure. Topical treatment.", "days": 8, "meds": [{"name": "Hydrocortisone Cream 1%", "dosage": "Apply 2x daily", "duration": "1 week"}, {"name": "Fexofenadine", "dosage": "120mg daily", "duration": "10 days"}]},
    ]

    record_docs = []
    for r in all_records:
        record_docs.append({
            "patient_id": pat_profile_ids[r["pi"]],
            "doctor_id": doc_ids[r["di"]],
            "doctor_name": doctor_data[r["di"]]["name"],
            "hospital_name": hospitals[r["di"]],
            "type": r["type"],
            "title": r["title"],
            "description": r["desc"],
            "data": {},
            "medicines": r["meds"],
            "attachment_url": None,
            "record_date": (now - timedelta(days=r["days"])).isoformat(),
            "created_at": now - timedelta(days=r["days"]),
        })
    await records.insert_many(record_docs)
    print(f"   ✅ Created {len(record_docs)} medical records")

    # ── Access Logs ───────────────────────────────────────────────
    print("\n📝 Creating access logs...")
    log_entries = []
    for r in all_records:
        log_entries.append({
            "patient_id": pat_profile_ids[r["pi"]],
            "accessor_id": doc_ids[r["di"]],
            "accessor_role": "DOCTOR",
            "action": "CREATE",
            "resource_type": "record",
            "details": f"Created {r['type']}: {r['title']}",
            "timestamp": now - timedelta(days=r["days"]),
        })
    await access_logs.insert_many(log_entries)
    print(f"   ✅ Created {len(log_entries)} access log entries")

    # ── Summary ───────────────────────────────────────────────────
    print("\n" + "=" * 64)
    print("🎉 Demo data seeded successfully!")
    print("=" * 64)
    print(f"\n   👨‍⚕️ {len(doctor_data)} Doctors  |  👤 {len(patient_data)} Patients  |  📋 {len(record_docs)} Records")
    print(f"   🔐 {len(consent_map)} Consent records  |  📝 {len(log_entries)} Audit logs\n")
    print("Login credentials (all passwords: demo1234):")
    print("┌──────────────────┬─────────────────────────────┬───────────────┐")
    print("│ Role             │ Email                       │ Unique ID     │")
    print("├──────────────────┼─────────────────────────────┼───────────────┤")
    for i, d in enumerate(doctor_data):
        print(f"│ Doctor {i+1}         │ {d['email']:<27} │ {doc_uids[i]:<13} │")
    for i, p in enumerate(patient_data):
        print(f"│ Patient {i+1:<2}       │ {p['email']:<27} │ {pat_health_ids[i]:<13} │")
    print(f"│ Hospital Admin   │ {'admin@demo.com':<27} │ {adm_uid:<13} │")
    print(f"│ Super Admin      │ {'superadmin@demo.com':<27} │ {sup_uid:<13} │")
    print("└──────────────────┴─────────────────────────────┴───────────────┘")
    print()
    print("Doctor → Patient assignments:")
    print("  • Dr. Arjun  (Cardio):    Rahul, Sneha, Amit, Sanjay")
    print("  • Dr. Priya  (General):   Sneha, Kavita, Vikash")
    print("  • Dr. Rohan  (Ortho):     Vikash, Nisha, Meera")
    print("  • Dr. Ananya (Derm):      Nisha, Deepak, Pooja")
    print(f"\n  ⏳ 1 PENDING consent: Dr. Arjun → Pooja (OTP: 123456)")
    print()

    client.close()


if __name__ == "__main__":
    asyncio.run(main())
