# SolarCare AI

**Intelligent Solar Solutions for a Sustainable Tomorrow**

SolarCare AI is a web application that automates the customer journey and daily operations of a solar installation and service business: from the first estimate and online order to payment verification, installation, warranty and AI-assisted support on the website and WhatsApp.

University final project for Web Technologies, COMSATS University Islamabad, Lahore Campus.

## Live links

| Portal | Address |
|---|---|
| Public website, customers and technicians | [solarcares.tech](https://solarcares.tech) |
| Admin portal | [admin.solarcares.tech](https://admin.solarcares.tech) |

## Four interfaces

| Interface | What it offers |
|---|---|
| **Public** | Home page, solar packages, instant estimate, website chat, login and registration |
| **Customer** | Quotes and orders, advance payment with proof upload, order tracking, warranty, receipts, support tickets, AI assistant, ratings |
| **Technician** | Today's jobs and schedule, job details, status updates, photos and notes, availability, own ratings |
| **Admin** | Analytics dashboard, payment verification, scheduling, inventory, technicians, tickets, warranties, reviews, knowledge base, WhatsApp outbox, settings |

## AI features (Google Gemini)

- One support assistant for the customer portal, website chat and WhatsApp, in English, Roman Urdu and Urdu
- Answers based on the knowledge base (RAG) and the customer's own orders, warranties and tickets
- Safety detection: reports such as sparks or a burning smell stop self-service and go to a technician
- Complaint classification, summaries and duplicate detection
- Review sentiment, themes and a summary for each technician
- Rule-based fallback when Gemini is unavailable

## Automation features

- Payment matching with bank alert emails, with admin review as the fallback
- Technician scheduling by service area, skills, availability and workload
- WhatsApp menu, technician booking, visit confirmation and ratings
- Instant WhatsApp and email notifications for orders, payments, visits and tickets
- Scheduled n8n workflows: technician morning schedule, appointment reminders, arrival messages, overdue and low-stock alerts, rating requests, warranty reminders and a daily admin summary
- Human handoff through Chatwoot for website and WhatsApp chats
- WhatsApp protection: STOP / START opt-out, a delay between notifications and a daily cap of 60 messages

## Tech stack

| Part | Technology |
|---|---|
| Frontend | React, Vite, React Router, Tailwind CSS, Recharts |
| Backend | Node.js, Express |
| Database | MongoDB Atlas, Mongoose |
| Authentication | JWT, bcrypt, Google sign-in for customers |
| AI | Google Gemini (chat and embeddings) |
| Automation | n8n |
| WhatsApp | WAHA |
| Live chat | Chatwoot |
| Files and email | Cloudinary, Brevo |

## Hosting

| Part | Where it runs |
|---|---|
| Frontend | Vercel |
| Backend API | Railway, Singapore region (`api.solarcares.tech`) |
| Database | MongoDB Atlas |
| n8n, WAHA and Chatwoot | Docker on an Azure VM behind the Caddy reverse proxy |

## Install and run

**Requirements:** Node.js 22.22 or newer, npm, Git, a MongoDB Atlas database, and keys for Cloudinary, Brevo and Google Gemini.

### 1. Get the code

```powershell
git clone https://github.com/syedmahmed2005-cpu/solarcare-ai.git
cd solarcare-ai
```

### 2. Set the environment variables

Copy each example file to `.env` in the same folder and fill in your own values. Never commit the `.env` files.

| Example file | Used by |
|---|---|
| [`server/.env.example`](server/.env.example) | Backend API |
| [`client/.env.example`](client/.env.example) | Frontend |
| [`automation/.env.example`](automation/.env.example) | n8n, WAHA and Chatwoot (optional) |

### 3. Start the backend

```powershell
cd server
npm install
npm run seed
npm run seed:demo
npm run dev
```

`npm run seed` adds the base accounts, packages, inventory and settings. `npm run seed:demo` adds the demo customers, orders and tickets, and stops if the database already contains orders. The API runs on `http://localhost:5000`.

### 4. Start the frontend

In a second terminal, from the project folder:

```powershell
cd client
npm install
npm run dev
```

The website runs on `http://localhost:5173`.

### 5. Start the automation (optional)

This needs Docker Desktop. The local stack records WhatsApp messages without sending them.

```powershell
docker compose -f automation/docker-compose.yml up -d
```

Open n8n at `http://localhost:5678`, create an API key, save it as `N8N_API_KEY` in `automation/.env`, then load the workflows:

```powershell
node automation/n8n-api.mjs deploy
```

## Documentation

- [Project overview](docs/PROJECT_OVERVIEW.md): architecture, folder map and modules
- [Deployment](docs/DEPLOYMENT.md): hosting, settings and go-live check
- [Automation server](docs/SERVER.md): the Azure VM, Docker services and backups
- [Test report](docs/TEST_REPORT.md): results of the last full test

## Team

| Name | Registration number |
|---|---|
| Syed Muhammad Ahmed | FA24-BCS-120 |
| Sheikh Muhammad Mehdi Raza | FA24-BCS-105 |
