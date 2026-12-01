# MedLedger Blockchain Architecture & Polygon Amoy Guide

This document explains **why** MedLedger uses Polygon Amoy, **how** medical records are anchored and verified on-chain, **which `.env` variables** are required (and how we obtained them), **how POL & gas fees work**, and **how to reclaim free POL daily** so it stacks in your wallet.

---

## 1. Why We Chose Polygon Amoy Testnet

Healthcare applications require **tamper-proof integrity** without exposing sensitive patient data or paying prohibitive transaction fees. We chose **Polygon Amoy Testnet (Chain ID `80002`)** over Ethereum Mainnet, Sepolia, or private permissioned-only ledgers for five key reasons:

1. **Zero-Cost Hackathon & Demo Environment:** Polygon Amoy uses free testnet **POL** claimed from public faucets, allowing live, publicly verifiable transactions without spending real cryptocurrency.
2. **EVM Compatibility & Standard Tooling:** Amoy is 100% Ethereum Virtual Machine (EVM) compatible, meaning standard Solidity (`^0.8.20`), Remix IDE, MetaMask, and Python `web3` work out of the box.
3. **Fast Finality (~2 Seconds):** Polygon Bor produces blocks every ~2 seconds, so doctors get near-instant confirmation when creating records, uploading lab reports, or saving ML diagnostic assessments.
4. **Public Non-Repudiation via Polygonscan:** Any patient, doctor, or auditor can independently verify any anchored record on [`amoy.polygonscan.com`](https://amoy.polygonscan.com) without trusting MedLedger's internal database.
5. **Regulatory Privacy Compatibility (HIPAA / GDPR / DISHA):** Putting raw medical files or Patient Identifiable Information (PII) on a public blockchain would violate healthcare privacy laws. MedLedger keeps **all medical data and files off-chain** in MongoDB/disk storage and anchors **only cryptographic SHA-256 digests and anonymized IDs** on-chain.

---

## 2. How Blockchain Integration Works in MedLedger

### Architecture Flow

```text
Doctor Action (Create Record / Upload Report / Save ML Assessment)
        │
        ▼
[1] Off-Chain SHA-256 Fingerprint (`calculate_data_hash`)
    • For structured records/ML assessments: SHA-256 of canonical JSON payload
    • For uploaded files (PDF/scan/image): SHA-256 of raw file bytes
        │
        ▼
[2] Live On-Chain Broadcast (`BlockchainService.anchor_record`)
    • Calls `MedLedgerRegistry.anchorRecord(recordId, patientHealthId, doctorId, documentHash, recordType)`
    • Signed locally with `BLOCKCHAIN_PRIVATE_KEY` using EIP-1559 fees + 500,000 gas limit
    • Broadcasted to Polygon Amoy via `POLYGON_RPC_URL`
        │
        ├──► (Success) Returns live TxHash, Block Number, & Polygonscan link
        │
        └──► (Fallback if RPC offline / no key / 0 POL)
             Generates deterministic local SHA-256 Anchor Proof so the app never crashes
        │
        ▼
[3] Stored in MongoDB (`medical_records` collection)
    • Saves `document_hash`, `blockchain_tx_hash`, `blockchain_network`, `block_number`
        │
        ▼
[4] Live Integrity Audit (`GET /api/records/{record_id}/verify-chain`)
    • Recomputes SHA-256 hash of physical file (if attached) or stored record
    • Calls smart contract `verifyRecord(recordId, computedHash)` on-chain
    • Displays result in `BlockchainProofModal.tsx`
```

### Smart Contract: [`contracts/MedLedgerRegistry.sol`](contracts/MedLedgerRegistry.sol)

- `anchorRecord(recordId, patientHealthId, doctorId, documentHash, recordType)` — Stores the `RecordProof` struct (`recordId`, `patientHealthId`, `doctorId`, `documentHash`, `recordType`, `block.timestamp`, `msg.sender`) and emits `RecordAnchored` (or `RecordHashUpdated` if updated).
- `verifyRecord(recordId, documentHash)` — Read-only (`view`) function that hashes and compares the supplied `documentHash` against the immutable on-chain proof.
- `getRecordProof(recordId)` & `getPatientRecordCount(patientHealthId)` — View functions for auditing proofs directly from the chain.

### Automatic Triggers in the Backend

Every one of these endpoints automatically calls `blockchain_service.anchor_record(...)`:
1. **`POST /api/records`** (`server/app/routers/records.py`) — When a doctor creates a Diagnosis, Prescription, Lab Report, or Vitals record.
2. **`POST /api/records/{record_id}/upload`** (`server/app/routers/records.py`) — When a doctor attaches a file (PDF, image, scan); hashes the exact file bytes and updates the on-chain proof.
3. **`POST /api/ml/save-prediction-record`** (`server/app/routers/ml.py`) — When a doctor saves a Type 2 Diabetes or Coronary Heart Disease ML risk assessment to a patient's record.

---

## 3. Environment Variables Used & How We Got Them

In `server/.env`, blockchain connectivity is controlled by these 5 variables:

```env
# Blockchain (Polygon Amoy Testnet)
POLYGON_RPC_URL=https://polygon-amoy-bor-rpc.publicnode.com
POLYGON_CHAIN_ID=80002
BLOCKCHAIN_CONTRACT_ADDRESS=0x...
BLOCKCHAIN_PRIVATE_KEY=...
POLYGON_EXPLORER_URL=https://amoy.polygonscan.com
```

### Where Each Value Came From

| Variable | Value / Format | How We Obtained It |
|---|---|---|
| `POLYGON_RPC_URL` | `https://polygon-amoy-bor-rpc.publicnode.com` | Public Polygon Amoy JSON-RPC endpoint. *(We switched from `rpc-amoy.polygon.technology` and `polygon-amoy.drpc.org` after browser/MetaMask rate-limiting errors; PublicNode Bor RPC proved fast and reliable.)* |
| `POLYGON_CHAIN_ID` | `80002` | Official EIP-155 Chain ID for the Polygon Amoy Testnet. |
| `BLOCKCHAIN_CONTRACT_ADDRESS` | `0x...` (42-char EVM address) | Obtained after compiling `contracts/MedLedgerRegistry.sol` and deploying it to Polygon Amoy via **Remix IDE + MetaMask**. |
| `BLOCKCHAIN_PRIVATE_KEY` | 64-char hex string (no `0x` or with `0x`) | Exported from MetaMask: **Account menu (`⋮` or Account dropdown) → Account Details → Show Private Key**. Used by the backend relayer (`web3.py`) to sign `anchorRecord` transactions automatically. |
| `POLYGON_EXPLORER_URL` | `https://amoy.polygonscan.com` | Base URL for Polygonscan's Amoy explorer so the UI can generate clickable `/tx/<txHash>` links. |

> **Security Warning:** Never commit `server/.env`, your `BLOCKCHAIN_PRIVATE_KEY`, or your MetaMask Secret Recovery Phrase to Git. Keep `server/.env` listed in `.gitignore` and use a dedicated **hackathon/testnet-only wallet** with zero real mainnet funds.

---

## 4. How We Connected Everything (Step-by-Step)

### Step 1: Set Up MetaMask for Polygon Amoy
Because newer MetaMask builds may not list Amoy under built-in test networks by default, we added it as a custom network:
1. Open MetaMask → **Settings / Manage Networks → Add a custom network**.
2. Fill in:
   - **Network Name:** `Amoy`
   - **Default RPC URL:** `https://polygon-amoy-bor-rpc.publicnode.com`
   - **Chain ID:** `80002`
   - **Currency Symbol:** `POL`
   - **Block Explorer URL:** `https://amoy.polygonscan.com`
3. Save and switch MetaMask to the **Amoy** network.

### Step 2: Claim Free Test POL
1. Copy your MetaMask wallet address (`0x...`).
2. Claim `1 POL` from the [Polygon Faucet](https://faucet.polygon.technology/) (Polygon Amoy network).
3. Wait a few seconds and verify `1 POL` appears in MetaMask under **Amoy**.

### Step 3: Deploy `MedLedgerRegistry.sol` via Remix IDE
1. Open [Remix IDE](https://remix.ethereum.org/) (`app.remix.live`) and create/paste [`contracts/MedLedgerRegistry.sol`](contracts/MedLedgerRegistry.sol).
2. In **Solidity Compiler**, compile with `0.8.20+` (green checkmark).
3. In **Deploy & Run Transactions**:
   - Set **Environment** to **Browser Extension → MetaMask**.
   - Ensure the network badge reads **`Amoy (80002)`** (not `Main (1)` — if stuck on `Main (1)`, click **Reset**, or disconnect Remix inside MetaMask and refresh the Remix page).
   - Toggle **OFF** `Verify Contract on Explorers` during deployment to avoid explorer verification popups/rate limits.
   - Set **Gas limit** manually to **`3000000`** (if left at `0`, deployment fails out of gas).
   - Select `MedLedgerRegistry` and click **Deploy**, then **Confirm** in MetaMask.
4. Open the **Deployed Contracts** tab in Remix and copy the `0x...` contract address into `BLOCKCHAIN_CONTRACT_ADDRESS` in `server/.env`.

### Step 4: Backend Web3 Wiring (`server/app/services/blockchain.py`)
To make Python `web3` work reliably with Polygon Amoy, we implemented three critical pieces in `server/app/services/blockchain.py`:
1. **PoA / Bor Middleware Injection:** Polygon uses Proof-of-Authority/Bor block headers with 105-byte `extraData` fields instead of Ethereum's 32 bytes. Injecting `ExtraDataToPOAMiddleware` (at layer `0`) prevents `ExtraDataLengthError` when fetching `latest` blocks for fee estimation.
2. **Dynamic EIP-1559 Gas Pricing:** Reads `max_priority_fee` (floored at `30 Gwei`) and `baseFeePerGas` from the latest block (`maxFeePerGas = baseFee * 2 + maxPriorityFeePerGas`) so transactions aren't rejected or stuck when network base fees spike.
3. **500,000 Gas Limit & `web3` v6/v8 Compatibility:** Storing 5 dynamic strings + array index + event logs in `anchorRecord` consumes ~295k–313k gas. Setting `"gas": 500000` avoids out-of-gas reverts, and checking `getattr(signed_tx, "raw_transaction", getattr(signed_tx, "rawTransaction", None))` ensures compatibility across both `web3` v6 and v8.

### Step 5: Anchoring Existing Seeded Records
If you seeded demo records before configuring `.env` (so they initially had local proof hashes), you can batch-anchor all database records onto Polygon Amoy at once:
```bash
python server/anchor_all_records.py
```

---

## 5. How POL Works (Gas, Fees, and Record Capacity)

- **What is POL?** `POL` (formerly `MATIC`) is the native gas token of the Polygon network. Every state-changing transaction (deploying a contract or calling `anchorRecord`) pays validators a **Transaction Fee**:
  $$\text{Transaction Fee} = \text{Gas Used} \times \text{Effective Gas Price}$$
- **Reading is Free:** Calling `verifyRecord(...)` or `getRecordProof(...)` is a read-only (`view`) call and costs **0 POL**.
- **Cost per Medical Record:**
  - `anchorRecord(...)` typically consumes **`295,000` to `313,000` gas** (with a safety limit of `500,000` — unused gas is automatically refunded!).
  - On Polygon Amoy, total gas prices commonly hover around **50–85 Gwei** (`30+ Gwei` base fee + `30–50 Gwei` priority fee).
  - At `~80 Gwei` and `~310,000 gas`:
    $$310{,}000 \times 80 \times 10^{-9} \approx 0.0248\text{ POL per record}$$
  - At ~`0.02–0.025 POL` per record, **1 POL supports roughly 40–50 live on-chain medical records** (slightly fewer if contract deployment `~0.10 POL` also comes from the same wallet).
- **Important Note on Failed Transactions:** In EVM chains, if a transaction runs out of gas midway (e.g., if gas limit were set too low), validators still consume the gas limit attempted. Keeping the gas limit at `500,000` prevents wasted POL from out-of-gas failures.
- **What happens if POL reaches `0`?** MedLedger uses **Zero-Downtime Fallback**. If the wallet runs out of POL or an RPC node goes down, `BlockchainService.anchor_record` catches the error and issues a **Local Cryptographic Anchor Proof** (`Polygon Amoy (Anchor Proof)`), so doctors and patients never see an application crash.

---

## 6. How to Reclaim Free POL Every Day (and Stack It)

### Does Reclaimed POL Stack?
**Yes!** Your wallet address (`0x...`) acts like a permanent blockchain account:
- Testnet `POL` **never expires** and **never resets**.
- Claiming `1 POL` today when your balance is `0.09 POL` gives you **`1.09 POL`**; claiming again tomorrow gives **`2.09 POL`**, and so on.
- **No `.env` or contract changes needed:** Keep the exact same `BLOCKCHAIN_PRIVATE_KEY` and `BLOCKCHAIN_CONTRACT_ADDRESS` in `server/.env`. As soon as new POL lands in your MetaMask wallet, the backend automatically resumes live Polygon Amoy broadcasts.

### Daily Faucets You Can Use

1. **Official Polygon Faucet (Daily ~24h cooldown):**
   - URL: https://faucet.polygon.technology/
   - Select **Polygon PoS (Amoy)** → paste your wallet `0x...` address → submit verification → receive free POL.
2. **Alternative Faucets (if you don't want to wait 24 hours between claims):**
   - **QuickNode Amoy Faucet:** https://faucet.quicknode.com/polygon/amoy
   - **Chainlink Amoy Faucet:** https://faucets.chain.link/polygon-amoy

### Quick Balance & Contract Health Check
Run this from the project root anytime to check your remaining POL balance and verify your smart contract is reachable:

```powershell
python -c "import os; from dotenv import load_dotenv; from web3 import Web3; load_dotenv('server/.env'); w3 = Web3(Web3.HTTPProvider(os.getenv('POLYGON_RPC_URL'))); acct = w3.eth.account.from_key(os.getenv('BLOCKCHAIN_PRIVATE_KEY')); print('Connected:', w3.is_connected(), '| Wallet:', acct.address, '| Balance:', w3.from_wei(w3.eth.get_balance(acct.address), 'ether'), 'POL')"
```
