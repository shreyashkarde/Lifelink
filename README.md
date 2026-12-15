<div align="center">

<img src="https://raw.githubusercontent.com/shreyashkarde/Lifelink/main/frontend/public/splash_hero.png" alt="LifeLink Banner" width="100%" />

# 🚑 LifeLink

### Real-Time Emergency Response & Hospital Telemetry Platform

*Because in an emergency, every second counts.*

<br />

[![Live Demo](https://img.shields.io/badge/🚀_Live_Demo-Open_App-success?style=for-the-badge)](https://lifelink-snowy-three.vercel.app/login)

<br />

![React](https://img.shields.io/badge/React_19-20232A?style=flat-square&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-339933?style=flat-square&logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-000000?style=flat-square&logo=express&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-2D3748?style=flat-square&logo=prisma&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-3ECF8E?style=flat-square&logo=supabase&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Socket.IO-010101?style=flat-square&logo=socketdotio&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![Leaflet](https://img.shields.io/badge/Leaflet-199900?style=flat-square&logo=leaflet&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-5A0FC8?style=flat-square&logo=pwa&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-blue?style=flat-square)

</div>

---

## 🔗 Live Demo

**👉 [https://lifelink-snowy-three.vercel.app/login](https://lifelink-snowy-three.vercel.app/login)**

> The app runs on free-tier hosting, so the very first request may take a few seconds to wake the server up.

**Try it as a patient:**

| Role | Email | Password |
| :--- | :--- | :--- |
| Patient / Public | `patient.john@gmail.com` | `password123` |

Log in to explore the emergency SOS flow, the hospital and ambulance directory, live bed availability, OPD appointment booking and the NANI assistant.

> 🔒 The hospital, ambulance operator, driver and admin dashboards are access-restricted. Want a walkthrough? Feel free to reach out.

---

## 📑 Table of Contents

- [Overview](#-overview)
- [Key Features](#-key-features)
- [System Architecture](#-system-architecture)
- [Tech Stack](#-tech-stack)
- [Repository Structure](#-repository-structure)
- [Getting Started](#-getting-started)
- [Verified Nagpur Datasets](#-verified-nagpur-datasets)
- [Automated Testing](#-automated-testing)
- [Deployment](#-deployment)
- [Author](#-author)
- [License](#-license)

---

## 🌟 Overview

In a medical emergency, every second counts. **LifeLink** closes the gap between a distress call and a hospital admission by removing phone queues, blind ambulance dispatching and uncertainty about overcrowded emergency rooms.

It is a high-reliability platform that connects **patients, ambulance operators and hospital emergency wards in real time**, built from the ground up for India's healthcare landscape.

**What makes it different**

- 🗺️ **₹0 open-source mapping:** Leaflet + OpenStreetMap + OSRM, with no paid map APIs.
- ⚡ **Dual-engine real-time sync:** Socket.IO and Supabase Realtime working together.
- 🗄️ **Centralized persistence:** PostgreSQL on Supabase, managed through Prisma.
- 📱 **Offline-resilient PWA:** installable on any phone, and works equally well on a desktop command center.

📍 **Operational focus:** Nagpur Pilot Zone (Maharashtra, India), with 30 km coverage across GMCH, Mayo, AIIMS Nagpur, Max Super Speciality, Kingsway and Wockhardt hospitals.

---

## 🚀 Key Features

### 1. 🚨 One-Touch Emergency SOS & Intelligent Dispatch

- **10-second safeguard:** requests start a countdown so patients or family can cancel false alarms before any ambulance is alerted.
- **Smart fleet ranking:** a multi-variable dispatch algorithm weighs distance (Haversine + OSRM road routing), vehicle readiness, equipment tier and hospital affiliation.
- **Multi-tier support:** Advanced Life Support (ALS with ventilators), Basic Life Support (BLS) and dedicated Oxygen ambulances.
- **Live vehicle telemetry:** location pings stream at once to the patient's phone, the receiving hospital and the command center.
- **112 / 108 fallback:** instant fallback to national emergency numbers when fleet capacity is constrained.

### 2. 🗺️ Verified Nagpur Healthcare & Ambulance Directory

- **57 verified medical facilities:** government medical colleges (GMCH, IGGMC Mayo), central institutions (AIIMS Nagpur), private multispecialty hospitals (Max, Kingsway, Wockhardt, CIIMS, Arneja Heart) and rural sub-district hospitals (Katol, Umred, Saoner, Ramtek).
- **30 verified ambulance providers:** statutory MEMS 108 nodes, hospital critical-care fleets and private 24x7 ambulances.
- **Interactive map:** filter by hospital type, ownership (Government vs. Private) and emergency capability, with exact distances from your live location.

### 3. 🏥 Live Hospital Bed Availability & Ward Telemetry

- **Real-time capacity tracking** across ICU, Emergency ER, Trauma, General Ward and Pediatric wards.
- **Data provenance and freshness:** separates ward-desk verified counts, hospital-reported telemetry and historical baselines, with timestamps like "Updated 12m ago".
- **Emergency bed reservation:** direct admission bookings from authorized emergency dispatchers.

### 4. 👨‍⚕️ Verified Doctor Directory & Digital OPD Appointments

- **143 verified Nagpur specialists**, linked to their hospital affiliations (primary departments and visiting consultants).
- **Digital token roster:** book OPD slots, receive digital tokens, and reschedule or cancel with the audit trail preserved.

### 5. 🤖 NANI: Clinical Conversational Assistant

- **Emergency triage support** with medical guidance calibrated for Indian healthcare emergencies.
- **Dual-engine AI:** cloud inference via Google Gemini and Groq, with an instant offline clinical-rules fallback that needs no API keys.
- **Offline first-aid guides** for CPR, severe bleeding, burns, poisoning, stroke signs (FAST) and fractures.

### 6. 📱 Multi-Device Experience & PWA

- **Installable PWA:** add LifeLink to any Android or iOS home screen, with no app store needed.
- **Cross-device sync:** log in on a PC or phone, and active trips, bed reservations and appointments stay in sync in real time.
- **Dynamic LAN and cloud routing:** automatically detects local Wi-Fi, localhost or public cloud hosting.

---

## 🏗️ System Architecture

```mermaid
flowchart LR
    P["📱 Patient App (PWA)"] --> API
    D["🚑 Driver App"] --> API
    H["🏥 Hospital Dashboard"] --> API
    O["🛠️ Operator / Admin Panel"] --> API

    API["⚙️ Express REST API + Socket.IO"] --> DB[("🗄️ PostgreSQL via Prisma (Supabase)")]
    API --> RT["⚡ Supabase Realtime"]
    API --> AI["🤖 NANI AI (Gemini / Groq / Offline Rules)"]
    P --> MAP["🗺️ Leaflet + OpenStreetMap + OSRM"]
```

---

## 🧰 Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite v8, Tailwind CSS v4, Lucide Icons, Canvas QR Code |
| **Mapping & Routing** | Leaflet, OpenStreetMap tiles, Open Source Routing Machine (OSRM), Nominatim Geocoder |
| **Backend & APIs** | Node.js, Express 4, TypeScript, Socket.IO v4, Bcrypt, JWT, Cookie-Parser, Helmet |
| **Database & ORM** | PostgreSQL 15+, Prisma ORM v5, Supabase Connection Pooler (PgBouncer) |
| **Authentication** | Supabase Auth (email 6-digit OTP and passwordless), role-based JWTs, TOTP 2FA for Super Admin |
| **Realtime** | Socket.IO room segmentation (`patient:`, `driver:`, `hospital:`) and Supabase Realtime channels |
| **Mobile** | Progressive Web App, Service Worker offline cache, Web App Manifest |

---

## 📂 Repository Structure

```
lifelink/
├── backend/
│   ├── prisma/
│   │   ├── migrations/              # 8 production Prisma SQL migrations
│   │   ├── schema.prisma            # 38 Prisma relational models
│   │   └── seed.ts                  # Idempotent Nagpur healthcare seed script
│   ├── src/
│   │   ├── config/                  # Environment validation & secrets enforcement
│   │   ├── middleware/              # Dual auth (Supabase/JWT), RBAC, rate-limiting
│   │   ├── routes/                  # REST endpoints (directory, beds, sos, doctors)
│   │   ├── scripts/                 # CLI import pipelines (ambulances, doctors)
│   │   ├── services/                # Dispatch engine, NANI clinical AI, notifications
│   │   ├── utils/                   # Indian phone normalizer, OTP, Supabase client
│   │   ├── app.ts                   # Express server & CORS configuration
│   │   ├── db.ts                    # Central Prisma Client database proxy
│   │   ├── server.ts                # HTTP & Socket.IO server startup
│   │   └── socket.ts                # Realtime rooms, event dispatch & connection auth
│   └── tests/                       # 30+ automated integration and unit test suites
├── data/
│   └── nagpur/                      # Genuine Nagpur datasets
│       ├── ambulance_providers.json # 30 verified ambulance services
│       ├── doctors.json             # 143 verified specialists & affiliations
│       └── hospitals.json           # 57 verified facilities (GMCH, Mayo, AIIMS, etc.)
├── frontend/
│   ├── public/                      # PWA icons, manifest.json, sw.js, hospital heroes
│   ├── src/
│   │   ├── components/              # LeafletMap, Emergency SOS, Bed Availability, Directory
│   │   ├── config/                  # apiConfig.ts (dynamic LAN & cloud resolver)
│   │   ├── context/                 # AuthContext, SocketContext, ThemeContext
│   │   ├── hooks/                   # useSharedRealtime, useNetworkStatus
│   │   ├── pages/                   # Patient, Hospital, Driver, Operator, Admin dashboards
│   │   └── utils/                   # Indian phone & date formatting, geocoding adapter
│   └── vercel.json                  # Vercel SPA routing & security headers
├── deploy/                          # Systemd service unit & database backup scripts
├── docs/                            # Architecture, audit and verification reports
├── render.yaml                      # Render Blueprint for Singapore Node.js deployment
├── vercel.json                      # Root Vercel monorepo configuration
└── package.json                     # Workspace orchestration scripts
```

---

## ⚡ Getting Started

### Prerequisites

- **Node.js** v18.0.0 or higher
- **npm** v9.0.0 or higher
- **PostgreSQL**: a local instance on port 5432, **or** a free [Supabase](https://supabase.com/) project

### Installation

```bash
# 1. Clone the repository
git clone https://github.com/shreyashkarde/Lifelink.git
cd Lifelink

# 2. Install dependencies
npm install --prefix backend
npm install --prefix frontend
```

Set your environment variables (for example `DATABASE_URL` for the backend and the `VITE_*` variables for the frontend, listed in [Deployment](#-deployment)), then run the migrations and seed the Nagpur healthcare data.

---

## 📊 Verified Nagpur Datasets

LifeLink ships with curated, geocoded and phone-normalized healthcare datasets for Nagpur District in [`data/nagpur/`](https://github.com/shreyashkarde/Lifelink/blob/main/data/nagpur).

| Dataset | Records | Sources | Primary Locations |
| :--- | :---: | :--- | :--- |
| **Registered Hospitals** | 57 | Government health portals, official hospital directories, municipal records | Medical Square, Dhantoli, Ramdaspeth, Mankapur, MIHAN, Central Avenue, Katol, Umred, Saoner |
| **Ambulance Providers** | 30 | Statutory MEMS 108, Red Cross Nagpur, hospital fleets, 24x7 private providers | Nagpur Central Dispatch, Ganeshpeth, Dharampeth, Medical Square |
| **Verified Doctors** | 143 | Maharashtra Medical Council records, Max Healthcare, GMCH clinical staff | Cardiology, Neurosurgery, Critical Care, Trauma, Orthopedics, Pediatrics, Oncology |

---

## 🧪 Automated Testing

Test suites cover authentication, geospatial logic, dispatch ranking and multi-device synchronization.

```bash
# Multi-device shared architecture suite (8/8 tests)
npm run test:shared-architecture --prefix backend

# Ambulance provider import & map verification (17/17 tests)
npm run test:ambulance-providers --prefix backend

# Supabase authentication & token verification (8/8 tests)
npm run test:supabase --prefix backend

# Hospital capacity & bed management tests
npm run test:capacity --prefix backend

# Dispatch engine & service-area geofence tests
npm run test:dispatch --prefix backend

# Type-check the entire codebase (TypeScript strict mode)
npm run type-check
```

---

## ☁️ Deployment

LifeLink is pre-configured for free-tier cloud deployment.

### Frontend on Vercel

1. Import the repository into [Vercel](https://vercel.com/).
2. Set the root directory to `frontend`.
3. Add the environment variables: `VITE_API_URL`, `VITE_WS_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`.
4. Vercel automatically applies [`frontend/vercel.json`](https://github.com/shreyashkarde/Lifelink/blob/main/frontend/vercel.json) for single-page-app rewrites.

### Backend on Render

1. Create a new Blueprint service on [Render](https://render.com/).
2. Connect your repository. Render detects [`render.yaml`](https://github.com/shreyashkarde/Lifelink/blob/main/render.yaml) automatically.
3. Set your Supabase PostgreSQL connection pooler URI as `DATABASE_URL`.
4. Render deploys the Node.js API in the low-latency Singapore region.

---

## 👨‍💻 Author

**Shreyash Karde**
Computer Science Engineering (AI & ML) student

[![GitHub](https://img.shields.io/badge/GitHub-shreyashkarde-181717?style=flat-square&logo=github)](https://github.com/shreyashkarde)

---

## 📄 License

This project is licensed under the MIT License. See the [LICENSE](https://github.com/shreyashkarde/Lifelink/blob/main/LICENSE) file for details.

<div align="center">

⭐ If you like this project, please consider giving it a star!

</div>
