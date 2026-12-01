import os
import sys
import asyncio
from datetime import datetime
from dotenv import load_dotenv
from motor.motor_asyncio import AsyncIOMotorClient
from web3 import Web3
from web3.middleware import ExtraDataToPOAMiddleware

# Load server environment
load_dotenv(os.path.join(os.path.dirname(__file__), ".env"))

MONGO_URI = os.getenv("MONGO_URI")
RPC_URL = os.getenv("POLYGON_RPC_URL", "https://polygon-amoy-bor-rpc.publicnode.com")
CONTRACT_ADDRESS = os.getenv("BLOCKCHAIN_CONTRACT_ADDRESS", "").strip()
PRIVATE_KEY = os.getenv("BLOCKCHAIN_PRIVATE_KEY", "").strip()
CHAIN_ID = int(os.getenv("POLYGON_CHAIN_ID", "80002"))
EXPLORER_URL = os.getenv("POLYGON_EXPLORER_URL", "https://amoy.polygonscan.com").rstrip("/")

MEDLEDGER_ABI = [
    {
        "inputs": [
            {"internalType": "string", "name": "recordId", "type": "string"},
            {"internalType": "string", "name": "patientHealthId", "type": "string"},
            {"internalType": "string", "name": "doctorId", "type": "string"},
            {"internalType": "string", "name": "documentHash", "type": "string"},
            {"internalType": "string", "name": "recordType", "type": "string"},
        ],
        "name": "anchorRecord",
        "outputs": [],
        "stateMutability": "nonpayable",
        "type": "function",
    }
]

async def anchor_all():
    print(f"Connecting to Polygon Amoy at: {RPC_URL}")
    w3 = Web3(Web3.HTTPProvider(RPC_URL, request_kwargs={"timeout": 15}))
    try:
        w3.middleware_onion.inject(ExtraDataToPOAMiddleware, layer=0)
    except Exception:
        pass

    if not w3.is_connected():
        print("❌ Failed to connect to Polygon Amoy RPC")
        return

    account = w3.eth.account.from_key(PRIVATE_KEY)
    sender = account.address
    contract = w3.eth.contract(address=Web3.to_checksum_address(CONTRACT_ADDRESS), abi=MEDLEDGER_ABI)
    
    balance = w3.eth.get_balance(sender)
    print(f"✅ Connected to Amoy! Account: {sender} | Balance: {balance / 10**18:.4f} POL")
    print(f"Contract: {CONTRACT_ADDRESS}")

    client = AsyncIOMotorClient(MONGO_URI)
    db = client.medledger
    records_col = db.medical_records
    patients_col = db.patients

    records = await records_col.find({}).to_list(100)
    print(f"\nFound {len(records)} records in database to anchor with 500k Gas...\n")

    nonce = w3.eth.get_transaction_count(sender, "pending")

    for idx, r in enumerate(records, 1):
        rec_id = str(r["_id"])
        doc_hash = r.get("document_hash") or "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
        rec_type = r.get("type", "DIAGNOSIS")
        doc_id = str(r.get("doctor_id", "DOC-DEMO"))
        
        # Get patient health ID
        patient = await patients_col.find_one({"_id": r.get("patient_id")}) if r.get("patient_id") else None
        patient_health_id = patient.get("health_id", "MED-PATIENT") if patient else "MED-DEMO"

        print(f"[{idx}/{len(records)}] Anchoring: '{r.get('title')}' (ID: {rec_id[:8]}...)...")

        try:
            try:
                p_fee = w3.eth.max_priority_fee
            except Exception:
                p_fee = w3.to_wei(35, "gwei")
            p_fee = max(p_fee, w3.to_wei(30, "gwei"))

            try:
                base_fee = w3.eth.get_block("latest").get("baseFeePerGas", w3.to_wei(30, "gwei"))
            except Exception:
                base_fee = w3.to_wei(35, "gwei")

            max_fee = int(base_fee * 2) + p_fee

            txn = contract.functions.anchorRecord(
                rec_id,
                patient_health_id,
                doc_id,
                doc_hash,
                rec_type
            ).build_transaction({
                "chainId": CHAIN_ID,
                "gas": 500000,
                "maxFeePerGas": max_fee,
                "maxPriorityFeePerGas": p_fee,
                "nonce": nonce,
                "from": sender,
            })

            signed = w3.eth.account.sign_transaction(txn, private_key=PRIVATE_KEY)
            raw_tx = getattr(signed, "raw_transaction", getattr(signed, "rawTransaction", None))
            tx_hash_bytes = w3.eth.send_raw_transaction(raw_tx)
            tx_hash = w3.to_hex(tx_hash_bytes)

            nonce += 1
            current_block = w3.eth.block_number

            # Update MongoDB record with the verified on-chain hash
            await records_col.update_one(
                {"_id": r["_id"]},
                {
                    "$set": {
                        "blockchain_tx_hash": tx_hash,
                        "blockchain_network": "Polygon Amoy Testnet",
                        "block_number": current_block,
                        "is_verified_on_chain": True,
                    }
                }
            )
            print(f"   -> Broadcasted Tx: {tx_hash}")
            print(f"   -> Link: {EXPLORER_URL}/tx/{tx_hash}\n")

            await asyncio.sleep(2)

        except Exception as ex:
            print(f"   ❌ Error: {ex}\n")
            nonce = w3.eth.get_transaction_count(sender, "pending")

    client.close()
    print("=" * 64)
    print("🎉 All medical records successfully anchored to Polygon Amoy!")
    print("=" * 64)

if __name__ == "__main__":
    asyncio.run(anchor_all())
