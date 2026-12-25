# 🏥 Aarogya – Healthcare Management Platform

**Simplifying healthcare through secure and accessible digital medical records.**

Aarogya is a web-based healthcare management platform designed to improve the way patients and doctors access, manage, and share medical records. It provides separate portals for patients and doctors, along with controlled medical record sharing through secure links and QR codes.

## ✨ Features

### 👤 Patient Portal
- Patient login and dashboard.
- Access and manage medical records.
- Secure medical record sharing.
- Generate QR codes for record access.
- Control sharing permissions.
- Revoke previously shared access.

### 🩺 Doctor Portal
- Dedicated doctor login.
- Doctor dashboard.
- Access patient records through authorized sharing links.
- View permitted medical information.
- Support secure and controlled record access.

### 🔐 Security and Privacy
- Permission-based medical record sharing.
- Share-link expiration and revocation.
- Protected medical document access.
- Access verification.
- Audit logging for record access.
- Restricted access to unauthorized users.

## 🛠️ Technologies Used

| Component | Technology |
|---|---|
| Backend | Python, FastAPI |
| Frontend | HTML, CSS, JavaScript |
| Database | SQLite |
| QR Code Generation | Python QR libraries |
| API | REST API |

## 📁 Project Structure

```text
Aarogya/
│
├── app.py
├── database.py
├── qr_gen.py
├── requirements.txt
├── .gitignore
│
├── patient-login.html
├── patient-dashboard.html
├── doctor-login.html
├── doctor-dashboard.html
│
├── CSS files
├── JavaScript files
├── assets/
│
└── README.md
```

## 🚀 Getting Started

### 1. Clone the Repository

```bash
git clone https://github.com/pallerushitha-web/Aarogya.git
```

### 2. Navigate to the Project Folder

```bash
cd Aarogya
```

### 3. Create a Virtual Environment

```bash
python -m venv venv
```

### 4. Activate the Virtual Environment

**Windows:**

```bash
venv\Scripts\activate
```

### 5. Install Dependencies

```bash
pip install -r requirements.txt
```

### 6. Run the Application

```bash
uvicorn app:app --host 127.0.0.1 --port 8001 --reload
```

### 7. Open in Your Browser

```text
http://127.0.0.1:8001
```

## 🎯 Project Objective

The main objective of Aarogya is to make healthcare information more accessible while giving patients greater control over how their medical records are shared with healthcare professionals.

The platform aims to simplify patient-doctor interactions through digital record management and controlled information sharing.

## 🔮 Future Enhancements

- Improved mobile responsiveness.
- Enhanced patient dashboard.
- Advanced medical record management.
- Additional healthcare integrations.
- Improved deployment and scalability.

## ⚠️ Important Notice

Aarogya is an educational and development project. It is not currently intended for storing or processing real patient medical information in production.

Use fictional or synthetic data for demonstrations and testing. Production use requires additional security, privacy, infrastructure, and compliance reviews.

## 👩‍💻 Author

**Rushitha Palleru**

GitHub: [@pallerushitha-web](https://github.com/pallerushitha-web)

---

⭐ If you find this project interesting, consider giving the repository a star!

**Aarogya – Making healthcare information more accessible.**