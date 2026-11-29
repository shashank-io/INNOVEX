// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title MedLedgerRegistry
 * @dev Secure, immutable registry for anchoring patient medical record proofs on Polygon Amoy.
 * Raw medical data and PII are kept strictly off-chain for privacy compliance (HIPAA/GDPR/DISHA).
 * Only cryptographic SHA-256 digests and metadata proofs are stored on-chain.
 */
contract MedLedgerRegistry {
    address public owner;

    struct RecordProof {
        string recordId;            // Internal record UUID / ObjectId
        string patientHealthId;     // Patient unique ID (e.g. MED-XXXX-XXXX)
        string doctorId;            // Doctor unique ID or address
        string documentHash;        // SHA-256 fingerprint of the medical document
        string recordType;          // DIAGNOSIS, LAB_REPORT, PRESCRIPTION, etc.
        uint256 timestamp;          // Block timestamp when anchored
        address recordedBy;         // Address of relayer/doctor
    }

    // Mapping: recordId => RecordProof
    mapping(string => RecordProof) private _records;

    // Mapping: patientHealthId => array of recordIds
    mapping(string => string[]) private _patientRecordIndex;

    event RecordAnchored(
        string indexed recordId,
        string indexed patientHealthId,
        string doctorId,
        string documentHash,
        string recordType,
        uint256 timestamp
    );

    event RecordHashUpdated(
        string indexed recordId,
        string indexed patientHealthId,
        string newDocumentHash,
        uint256 timestamp
    );

    modifier onlyOwner() {
        require(msg.sender == owner, "Only contract owner can call this");
        _;
    }

    constructor() {
        owner = msg.sender;
    }

    /**
     * @dev Anchors a new medical record cryptographic fingerprint on-chain.
     */
    function anchorRecord(
        string memory recordId,
        string memory patientHealthId,
        string memory doctorId,
        string memory documentHash,
        string memory recordType
    ) external {
        require(bytes(recordId).length > 0, "Record ID cannot be empty");
        require(bytes(documentHash).length > 0, "Document hash cannot be empty");

        bool isUpdate = bytes(_records[recordId].recordId).length > 0;

        _records[recordId] = RecordProof({
            recordId: recordId,
            patientHealthId: patientHealthId,
            doctorId: doctorId,
            documentHash: documentHash,
            recordType: recordType,
            timestamp: block.timestamp,
            recordedBy: msg.sender
        });

        if (!isUpdate) {
            _patientRecordIndex[patientHealthId].push(recordId);
            emit RecordAnchored(recordId, patientHealthId, doctorId, documentHash, recordType, block.timestamp);
        } else {
            emit RecordHashUpdated(recordId, patientHealthId, documentHash, block.timestamp);
        }
    }

    /**
     * @dev Verifies whether a given document hash matches what is anchored on-chain.
     */
    function verifyRecord(string memory recordId, string memory documentHash) external view returns (bool) {
        if (bytes(_records[recordId].recordId).length == 0) {
            return false;
        }
        return keccak256(bytes(_records[recordId].documentHash)) == keccak256(bytes(documentHash));
    }

    /**
     * @dev Retrieves anchored record proof by recordId.
     */
    function getRecordProof(string memory recordId) external view returns (RecordProof memory) {
        require(bytes(_records[recordId].recordId).length > 0, "Record not found");
        return _records[recordId];
    }

    /**
     * @dev Returns total number of records anchored for a patient.
     */
    function getPatientRecordCount(string memory patientHealthId) external view returns (uint256) {
        return _patientRecordIndex[patientHealthId].length;
    }
}
