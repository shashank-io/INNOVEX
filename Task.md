Task:
1. there is regestration page for patient but it is not working properly: ERR password can not be longer than 72 bytes path: server/app/routers/auth.py line 33
2. On patient dashboard, there is no option to view patient ID and QR code
3. There is mistake in your understanding, when a petirnt register he should get a health id and qr code, when doctor register he should get a doctor id and qr code, when hospital admin register he should get a hospital id and qr code, when super admin register he should get a super admin id and qr code, and all these id should be unique and should be stored in the database, and when a user login he should be redirected to the dashboard according to his role, and the dashboard should be different for each role, there should be option to view Id and qr code in dashboard, 
4. User should not be able to upload any records, only the doctors can upload a patients record. User can just view the added records and give consent to requested records.
5. Doctors can search a patient all over the database according to health id(there should be option to scan QR code), doctors can add a patients record, for each doctor there should be history for My Patients which will show the patients that a doctor has attended.
6. The uploaded record should mention the doctor and hospital details, and the date and time of upload.
7. 