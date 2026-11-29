"""
MedLedger Demo Data Seed Script
================================
Run: python seed_demo.py

Creates 10 patients (all with Aadhaar), 5 doctors (with varied hospital/clinic access across 2 hospitals), 1 hospital admin, and 1 super admin with realistic medical records.

All passwords: demo1234
"""

import asyncio
import hashlib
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

def _hash_aadhaar(aadhaar: str) -> str:
    return hashlib.sha256(aadhaar.encode()).hexdigest()

def _mask_aadhaar(aadhaar: str) -> str:
    return f"XXXX-XXXX-{aadhaar[-4:]}"

async def main():
    print("🔌 Connecting to MongoDB...")
    client = AsyncIOMotorClient(MONGO_URI)
    db = client.medledger

    users = db.users
    patients = db.patients
    records = db.medical_records
    consent = db.consent_requests
    access_logs = db.access_logs
    hospitals = db.hospitals
    doctor_affiliations = db.doctor_affiliations

    # ── Clean ─────────────────────────────────────────────────────
    demo_emails = [
        "patient@demo.com", "patient2@demo.com", "patient3@demo.com",
        "patient4@demo.com", "patient5@demo.com", "patient6@demo.com",
        "patient7@demo.com", "patient8@demo.com", "patient9@demo.com",
        "patient10@demo.com",
        "doctor@demo.com", "doctor2@demo.com", "doctor3@demo.com", "doctor4@demo.com", "doctor5@demo.com",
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
        await doctor_affiliations.delete_many({"doctor_id": {"$in": existing_ids}})
        await patients.delete_many({"user_id": {"$in": existing_ids}})
        await users.delete_many({"email": {"$in": demo_emails}})
    
    await hospitals.delete_many({"registration_number": {"$regex": "^DEMO-HOSP"}})
    print("✅ Cleaned\n")

    pw = hash_password("demo1234")
    now = datetime.utcnow()

    # ── Hospitals ──────────────────────────────────────────────────
    print("🏥 Creating 2 hospitals...")
    hospital_data = [
        {"name": "City Heart Hospital", "reg": "DEMO-HOSP-001", "phone": "022-1234567", "hfr": "HFR-12345"},
        {"name": "Wellness Multispecialty", "reg": "DEMO-HOSP-002", "phone": "020-7654321", "hfr": "HFR-67890"},
    ]
    hosp_ids = []
    for h in hospital_data:
        res = await hospitals.insert_one({
            "name": h["name"], "registration_number": h["reg"], "hfr_id": h["hfr"],
            "address": {"street": "Main Road", "city": "Metro", "state": "Maharashtra"},
            "phone": h["phone"], "is_approved": True, "created_at": now - timedelta(days=200)
        })
        hosp_ids.append(str(res.inserted_id))
        print(f"   ✅ {h['name']} ({h['reg']})")

    # ── Doctors ───────────────────────────────────────────────────
    print("\n👨‍⚕️ Creating 5 doctors with diverse access configurations...")
    doctor_data = [
        # 1. No Clinic, No Hospital
        {"name": "Arjun Mehta",    "email": "doctor@demo.com",  "phone": "9876543210", "spec": "Cardiology",        "lic": "MH-2024-00451", "state": "Maharashtra", "days": 120, "config": "No Access (New)"},
        # 2. Only Clinic
        {"name": "Priya Sharma",   "email": "doctor2@demo.com", "phone": "9876543211", "spec": "General Medicine",   "lic": "MH-2024-00789", "state": "Maharashtra", "days": 100, "config": "Clinic Only"},
        # 3. Clinic + Multiple Hospitals (Hosp 1 and Hosp 2)
        {"name": "Rohan Gupta",    "email": "doctor3@demo.com", "phone": "9876543212", "spec": "Orthopedics",        "lic": "DL-2023-01234", "state": "Delhi",       "days": 90, "config": "Clinic + 2 Hospitals"},
        # 4. Multiple Hospitals Only (Hosp 1 and Hosp 2)
        {"name": "Ananya Iyer",    "email": "doctor4@demo.com", "phone": "9876543213", "spec": "Dermatology",        "lic": "KA-2024-00567", "state": "Karnataka",   "days": 60, "config": "2 Hospitals Only"},
        # 5. Pending Everything
        {"name": "Kabir Singh",    "email": "doctor5@demo.com", "phone": "9876543214", "spec": "Neurology",          "lic": "UP-2023-08888", "state": "Uttar Pradesh","days": 10, "config": "Pending Requests"},
    ]
    doc_ids = []
    doc_uids = []
    for d in doctor_data:
        uid = generate_doctor_id()
        res = await users.insert_one({
            "name": d["name"], "email": d["email"], "phone": d["phone"],
            "password_hash": pw, "role": "DOCTOR", "unique_id": uid,
            "specialization": d["spec"], "license_number": d["lic"], "state": d["state"],
            "hospital_id": None, "created_at": now - timedelta(days=d["days"]),
            "license_verified": True, "phone_verified": True
        })
        doc_ids.append(str(res.inserted_id))
        doc_uids.append(uid)
        print(f"   ✅ {d['name']} ({d['email']}) — {uid} ({d['config']})")

    # ── Affiliations ──────────────────────────────────────────────
    print("\n🔗 Linking doctor affiliations...")
    # Doc1: Clinic Only
    await doctor_affiliations.insert_one({"doctor_id": doc_ids[1], "doctor_name": doctor_data[1]["name"], "doctor_license": doctor_data[1]["lic"], "hospital_id": None, "hospital_name": "Independent Clinic", "type": "CLINIC", "status": "APPROVED", "created_at": now - timedelta(days=90)})
    
    # Doc2: Clinic + Hosp0 + Hosp1
    await doctor_affiliations.insert_one({"doctor_id": doc_ids[2], "doctor_name": doctor_data[2]["name"], "doctor_license": doctor_data[2]["lic"], "hospital_id": None, "hospital_name": "Independent Clinic", "type": "CLINIC", "status": "APPROVED", "created_at": now - timedelta(days=80)})
    await doctor_affiliations.insert_one({"doctor_id": doc_ids[2], "doctor_name": doctor_data[2]["name"], "doctor_license": doctor_data[2]["lic"], "hospital_id": hosp_ids[0], "hospital_name": hospital_data[0]["name"], "type": "HOSPITAL", "status": "APPROVED", "created_at": now - timedelta(days=75)})
    await doctor_affiliations.insert_one({"doctor_id": doc_ids[2], "doctor_name": doctor_data[2]["name"], "doctor_license": doctor_data[2]["lic"], "hospital_id": hosp_ids[1], "hospital_name": hospital_data[1]["name"], "type": "HOSPITAL", "status": "APPROVED", "created_at": now - timedelta(days=70)})

    # Doc3: Hosp0 + Hosp1
    await doctor_affiliations.insert_one({"doctor_id": doc_ids[3], "doctor_name": doctor_data[3]["name"], "doctor_license": doctor_data[3]["lic"], "hospital_id": hosp_ids[0], "hospital_name": hospital_data[0]["name"], "type": "HOSPITAL", "status": "APPROVED", "created_at": now - timedelta(days=50)})
    await doctor_affiliations.insert_one({"doctor_id": doc_ids[3], "doctor_name": doctor_data[3]["name"], "doctor_license": doctor_data[3]["lic"], "hospital_id": hosp_ids[1], "hospital_name": hospital_data[1]["name"], "type": "HOSPITAL", "status": "APPROVED", "created_at": now - timedelta(days=45)})

    # Doc4: Pending Clinic + Pending Hosp0
    await doctor_affiliations.insert_one({"doctor_id": doc_ids[4], "doctor_name": doctor_data[4]["name"], "doctor_license": doctor_data[4]["lic"], "hospital_id": None, "hospital_name": "Independent Clinic", "type": "CLINIC", "status": "PENDING", "created_at": now - timedelta(days=5)})
    await doctor_affiliations.insert_one({"doctor_id": doc_ids[4], "doctor_name": doctor_data[4]["name"], "doctor_license": doctor_data[4]["lic"], "hospital_id": hosp_ids[0], "hospital_name": hospital_data[0]["name"], "type": "HOSPITAL", "status": "PENDING", "created_at": now - timedelta(days=2)})

    print("   ✅ Created comprehensive affiliation mappings")

    # ── Patients ──────────────────────────────────────────────────
    print("\n👤 Creating 10 patients (all with Aadhaar verified)...")
    patient_data = [
        {"name": "Rahul Desai",       "email": "patient@demo.com",   "phone": "9123456780", "aadhaar": "987654321010", "dob": "1994-06-15", "gender": "Male",   "bg": "B+",  "allergies": ["Penicillin", "Dust"],  "city": "Pune",      "state": "Maharashtra", "days": 110},
        {"name": "Sneha Patil",       "email": "patient2@demo.com",  "phone": "9123456781", "aadhaar": "987654321011", "dob": "1998-11-22", "gender": "Female", "bg": "O+",  "allergies": [],                      "city": "Mumbai",    "state": "Maharashtra", "days": 95},
        {"name": "Amit Verma",        "email": "patient3@demo.com",  "phone": "9123456782", "aadhaar": "987654321012", "dob": "1985-03-10", "gender": "Male",   "bg": "A+",  "allergies": ["Sulfa drugs"],         "city": "Delhi",     "state": "Delhi",       "days": 80},
        {"name": "Kavita Reddy",      "email": "patient4@demo.com",  "phone": "9123456783", "aadhaar": "987654321013", "dob": "1990-08-05", "gender": "Female", "bg": "AB+", "allergies": [],                      "city": "Hyderabad", "state": "Telangana",   "days": 75},
        {"name": "Vikash Kumar",      "email": "patient5@demo.com",  "phone": "9123456784", "aadhaar": "987654321014", "dob": "2001-01-30", "gender": "Male",   "bg": "O-",  "allergies": ["Aspirin"],             "city": "Patna",     "state": "Bihar",       "days": 65},
        {"name": "Nisha Jain",        "email": "patient6@demo.com",  "phone": "9123456785", "aadhaar": "987654321015", "dob": "1996-12-18", "gender": "Female", "bg": "B-",  "allergies": [],                      "city": "Jaipur",    "state": "Rajasthan",   "days": 55},
        {"name": "Sanjay Pillai",     "email": "patient7@demo.com",  "phone": "9123456786", "aadhaar": "987654321016", "dob": "1978-07-25", "gender": "Male",   "bg": "A-",  "allergies": ["Ibuprofen", "Latex"],  "city": "Kochi",     "state": "Kerala",      "days": 45},
        {"name": "Meera Bose",        "email": "patient8@demo.com",  "phone": "9123456787", "aadhaar": "987654321017", "dob": "2003-04-12", "gender": "Female", "bg": "AB-", "allergies": [],                      "city": "Kolkata",   "state": "West Bengal", "days": 35},
        {"name": "Deepak Chauhan",    "email": "patient9@demo.com",  "phone": "9123456788", "aadhaar": "987654321018", "dob": "1988-09-08", "gender": "Male",   "bg": "O+",  "allergies": ["Shellfish"],           "city": "Lucknow",   "state": "Uttar Pradesh","days": 20},
        {"name": "Pooja Nair",        "email": "patient10@demo.com", "phone": "9123456789", "aadhaar": "987654321019", "dob": "1992-02-14", "gender": "Female", "bg": "B+",  "allergies": [],                      "city": "Bangalore", "state": "Karnataka",   "days": 10},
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
            "aadhaar_verified": True, "phone_verified": True
        })
        uid = str(u.inserted_id)
        pat_user_ids.append(uid)
        pat_health_ids.append(hid)
        prof = await patients.insert_one({
            "user_id": uid, "registered_by": doc_ids[1], "health_id": hid,
            "name": p["name"], "phone": p["phone"], "dob": p["dob"],
            "gender": p["gender"], "blood_group": p["bg"],
            "aadhaar_hash": _hash_aadhaar(p["aadhaar"]),
            "aadhaar_masked": _mask_aadhaar(p["aadhaar"]),
            "allergies": p["allergies"], "emergency_contact": "9999999999",
            "address": {"city": p["city"], "state": p["state"]},
            "created_at": now - timedelta(days=p["days"]),
        })
        pat_profile_ids.append(str(prof.inserted_id))
        print(f"   ✅ {p['name']} ({p['email']}) — {hid} | Aadhaar: {_mask_aadhaar(p['aadhaar'])}")

    # ── Admin & Super Admin ───────────────────────────────────────
    print("\n🛡️ Creating admin accounts...")
    adm_uid = generate_admin_id()
    await users.insert_one({
        "name": "Suresh Joshi", "email": "admin@demo.com", "phone": "9988776655",
        "password_hash": pw, "role": "HOSPITAL_ADMIN", "unique_id": adm_uid,
        "specialization": None, "license_number": None,
        "hospital_id": hosp_ids[0], "created_at": now - timedelta(days=150),
    })
    print(f"   ✅ Hospital Admin: admin@demo.com — {adm_uid} (City Heart Hospital)")

    sup_uid = generate_super_id()
    await users.insert_one({
        "name": "Vikram Kulkarni", "email": "superadmin@demo.com", "phone": "9900112233",
        "password_hash": pw, "role": "SUPER_ADMIN", "unique_id": sup_uid,
        "specialization": None, "license_number": None,
        "hospital_id": None, "created_at": now - timedelta(days=200),
    })
    print(f"   ✅ Super Admin: superadmin@demo.com — {sup_uid}")

    # ── Consent Records ───────────────────────────────────────────
    print("\n🔐 Creating consent records...")
    consent_map = [
        # Since Doc0 has no access, won't map patients to them yet, let's use Doc1 onwards
        (1, 0, "APPROVED", "Cardiac monitoring and treatment", 15),  # Expires in 15 mins (Active)
        (1, 1, "APPROVED", "Hypertension follow-up", -5),            # Expired 5 mins ago (History)
        (1, 2, "APPROVED", "Chest pain investigation", 10),          # Expires in 10 mins (Active)
        (1, 6, "APPROVED", "Post-cardiac stent care", -10),          # Expired 10 mins ago (History)
        (1, 9, "PENDING",  "Cardiac screening referral", 0),
        (2, 1, "APPROVED", "General health checkup", 12),
        (2, 3, "APPROVED", "Thyroid management", -2),
        (2, 4, "APPROVED", "Fever and weakness evaluation", 8),
        (2, 4, "APPROVED", "Knee injury treatment", 15),
        (2, 5, "APPROVED", "Back pain management", -15),
        (2, 7, "APPROVED", "Sports injury rehab", 5),
        (3, 5, "APPROVED", "Acne treatment", 20),
        (3, 8, "APPROVED", "Eczema management", -30),
        (3, 9, "APPROVED", "Skin allergy assessment", 10),
    ]
    for di, pi, status, purpose, expire_offset_mins in consent_map:
        hospital_reference = hosp_ids[0] if (di == 2 or di == 3) else None
        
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
            "hospital_id": hospital_reference, 
        })
    print(f"   ✅ Created {len(consent_map)} consent records")

    # ── Medical Records ───────────────────────────────────────────
    print("\n📋 Creating medical records...")
    # Map explicit medical records to active doctors and their appropriate hospitals
    all_records = [
        # ─── Doc1 (Clinic Only) ────────────────────────
        {"pi": 0, "di": 1, "type": "DIAGNOSIS", "title": "Mild Hypertension", "desc": "BP consistently 145/95 mmHg. Family history positive. Starting treatment.", "days": 100, "meds": [], "h_id": None},
        {"pi": 0, "di": 1, "type": "PRESCRIPTION", "title": "Anti-Hypertensive Medication", "desc": "Starting low-dose medication.", "days": 100, "meds": [{"name": "Amlodipine", "dosage": "5mg once daily", "duration": "3 months"}, {"name": "Losartan", "dosage": "25mg daily", "duration": "3 months"}], "h_id": None},
        {"pi": 0, "di": 1, "type": "LAB_REPORT", "title": "Lipid Profile", "desc": "Total cholesterol 225, LDL 148, HDL 45.", "days": 85, "meds": [], "h_id": None},
        {"pi": 0, "di": 1, "type": "VITALS", "title": "Follow-up Vitals", "desc": "BP improving at 135/88. Heart rate 74.", "days": 60, "meds": [], "h_id": None},
        {"pi": 0, "di": 1, "type": "LAB_REPORT", "title": "ECG Report", "desc": "Normal sinus rhythm. No ST changes.", "days": 30, "meds": [], "h_id": None},
        
        # ─── Doc2 (Clinic + Multiple Hospitals) ───────────────────
        {"pi": 1, "di": 2, "type": "DIAGNOSIS", "title": "Seasonal Allergic Rhinitis", "desc": "Sneezing, nasal congestion. Worsens in monsoon.", "days": 80, "meds": [], "h_id": hosp_ids[0]},
        {"pi": 1, "di": 2, "type": "PRESCRIPTION", "title": "Allergy Management", "desc": "Antihistamine and nasal spray.", "days": 80, "meds": [{"name": "Cetirizine", "dosage": "10mg daily", "duration": "2 weeks"}, {"name": "Fluticasone Spray", "dosage": "2 sprays/nostril", "duration": "1 month"}], "h_id": hosp_ids[0]},
        {"pi": 3, "di": 2, "type": "DIAGNOSIS", "title": "Hypothyroidism", "desc": "TSH elevated at 8.5. Free T4 low-normal. Starting replacement.", "days": 60, "meds": [], "h_id": hosp_ids[1]},
        {"pi": 3, "di": 2, "type": "PRESCRIPTION", "title": "Thyroid Hormone Replacement", "desc": "Levothyroxine to normalize TSH.", "days": 60, "meds": [{"name": "Levothyroxine", "dosage": "50mcg morning empty stomach", "duration": "6 months"}], "h_id": hosp_ids[1]},
        
        # ─── Doc3 (Multiple Hospitals Only) ────────────────────────
        {"pi": 4, "di": 3, "type": "DIAGNOSIS", "title": "ACL Partial Tear - Right Knee", "desc": "MRI confirms partial ACL tear. No meniscal involvement. Conservative management.", "days": 50, "meds": [], "h_id": hosp_ids[1]},
        {"pi": 4, "di": 3, "type": "PRESCRIPTION", "title": "Knee Rehab Protocol", "desc": "Pain management and physiotherapy.", "days": 50, "meds": [{"name": "Diclofenac Gel", "dosage": "Apply 3x daily", "duration": "2 weeks"}, {"name": "Calcium + D3", "dosage": "1 tablet daily", "duration": "3 months"}], "h_id": hosp_ids[1]},
        {"pi": 5, "di": 3, "type": "DIAGNOSIS", "title": "Lumbar Disc Bulge L4-L5", "desc": "MRI shows disc bulge without nerve compression. Physio recommended.", "days": 40, "meds": [], "h_id": hosp_ids[0]},
        {"pi": 5, "di": 3, "type": "PRESCRIPTION", "title": "Back Pain Management", "desc": "Muscle relaxants and physiotherapy.", "days": 40, "meds": [{"name": "Thiocolchicoside", "dosage": "4mg twice daily", "duration": "10 days"}, {"name": "Pregabalin", "dosage": "75mg at bedtime", "duration": "2 weeks"}], "h_id": hosp_ids[0]},
    ]

    record_docs = []
    for r in all_records:
        h_name = "Independent Clinic"
        if r["h_id"] == hosp_ids[0]: h_name = hospital_data[0]["name"]
        elif r["h_id"] == hosp_ids[1]: h_name = hospital_data[1]["name"]

        doc_hash = hashlib.sha256(f"{r['title']}|{r['type']}|{pat_health_ids[r['pi']]}|{r['days']}".encode()).hexdigest()
        simulated_tx = "0x" + hashlib.sha256(f"POLYGON_AMOY_SEED|{doc_hash}".encode()).hexdigest()

        record_docs.append({
            "patient_id": pat_profile_ids[r["pi"]],
            "doctor_id": doc_ids[r["di"]],
            "doctor_name": doctor_data[r["di"]]["name"],
            "hospital_name": h_name,
            "type": r["type"],
            "title": r["title"],
            "description": r["desc"],
            "data": {},
            "medicines": r["meds"],
            "attachment_url": None,
            "document_hash": doc_hash,
            "blockchain_tx_hash": simulated_tx,
            "blockchain_network": "Polygon Amoy (Anchor Proof)",
            "block_number": 14850000 + int(r["days"] * 100),
            "is_verified_on_chain": True,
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
    print("┌──────────────────┬─────────────────────────────┬──────────────────────────┐")
    print("│ Role             │ Email                       │ Access Config            │")
    print("├──────────────────┼─────────────────────────────┼──────────────────────────┤")
    for i, d in enumerate(doctor_data):
        print(f"│ Doctor {i+1}         │ {d['email']:<27} │ {d['config']:<24} │")
    print("├──────────────────┼─────────────────────────────┼──────────────────────────┤")
    for i, p in enumerate(patient_data[:3]):
        print(f"│ Patient {i+1:<2}       │ {p['email']:<27} │ {p['aadhaar']}             │")
    print("│ ...              │ ...                         │ ...                      │")
    print("├──────────────────┼─────────────────────────────┼──────────────────────────┤")
    print(f"│ Hospital Admin   │ {'admin@demo.com':<27} │ Admin privileges         │")
    print(f"│ Super Admin      │ {'superadmin@demo.com':<27} │ Platform privileges      │")
    print("└──────────────────┴─────────────────────────────┴──────────────────────────┘")
    print()
    print("Doctor Combinations:")
    for i, d in enumerate(doctor_data):
         print(f"  • Dr. {d['name'].split()[0]} ({d['email']}): {d['config']}")
    print()

    client.close()


if __name__ == "__main__":
    asyncio.run(main())
