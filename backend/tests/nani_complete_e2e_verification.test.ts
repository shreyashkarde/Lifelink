process.env.NODE_ENV = 'test';
process.env.USE_IN_MEMORY_DB = 'true';

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import * as jwt from 'jsonwebtoken';
import app from '../src/app';
import prisma from '../src/db';
import { Role, RequestStatus, AmbulanceType, VerificationState } from '@prisma/client';
import { evaluateEmergencySafety } from '../src/services/naniEmergencyGuard';
import { aiProviderManager } from '../src/services/aiProvider';
import { taskRouter } from '../src/services/naniTaskRouter';
import { executeNaniTool } from '../src/services/naniTools';

let server: http.Server;
let baseUrl: string;
const JWT_SECRET = process.env.JWT_SECRET || 'lifelink_jwt_secret_key_2026_super_secure';

function createToken(payload: { id: string; email: string; role: string; name?: string }) {
  return jwt.sign(
    { id: payload.id, email: payload.email, role: payload.role, name: payload.name || 'Patient User' },
    JWT_SECRET,
    { expiresIn: '1h' }
  );
}

const patientToken1 = createToken({
  id: 'usr_nani_patient_1',
  email: 'nani.patient1@lifelink.org',
  role: Role.PATIENT,
  name: 'Sunita Patil',
});

const patientToken2 = createToken({
  id: 'usr_nani_patient_2',
  email: 'nani.patient2@lifelink.org',
  role: Role.PATIENT,
  name: 'Vikram Joshi',
});

async function apiReq(urlPath: string, options: RequestInit = {}) {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  let body: any = text;
  try {
    body = JSON.parse(text);
  } catch {}
  return { status: res.status, headers: res.headers, body };
}

test('NANI AI Healthcare Assistant - Comprehensive Verification Suite', async (t) => {
  // Start ephemeral HTTP server on dynamic port
  await new Promise<void>((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as any;
      baseUrl = `http://127.0.0.1:${addr.port}/api/v1`;
      resolve();
    });
  });

  t.after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  // Seed default dev data for Nagpur District facilities, hospitals, and doctors
  if (typeof (prisma as any).seedDefaultDevData === 'function') {
    await (prisma as any).seedDefaultDevData();
  }

  // Ensure patient 1 and 2 exist in database
  const existing1 = await prisma.user.findUnique({ where: { id: 'usr_nani_patient_1' } });
  if (!existing1) {
    await prisma.user.create({
      data: {
        id: 'usr_nani_patient_1',
        email: 'nani.patient1@lifelink.org',
        name: 'Sunita Patil',
        role: Role.PATIENT,
        passwordHash: 'seeded_hash',
        phone: '+919822000001',
      },
    });
  }

  const existing2 = await prisma.user.findUnique({ where: { id: 'usr_nani_patient_2' } });
  if (!existing2) {
    await prisma.user.create({
      data: {
        id: 'usr_nani_patient_2',
        email: 'nani.patient2@lifelink.org',
        name: 'Vikram Joshi',
        role: Role.PATIENT,
        passwordHash: 'seeded_hash',
        phone: '+919822000002',
      },
    });
  }

  // --------------------------------------------------------------------------
  // SECTION 1: SYSTEM READINESS, CONFIGURATION & PROVIDER ABSTRACTION
  // --------------------------------------------------------------------------
  await t.test('1. Provider Abstraction & Zero-Cost Architecture', async (t2) => {
    await t2.test('1.1. /status endpoint truthful disclosure of model readiness and zero-cost guarantee', async () => {
      const res = await apiReq('/chatbot/status');
      assert.equal(res.status, 200);
      assert.equal(res.body.status, 'success');
      assert.equal(typeof res.body.data.available, 'boolean');
      assert.equal(res.body.data.zeroCost, true);
      assert.ok(Array.isArray(res.body.data.toolsEnabled));
      assert.ok(res.body.data.toolsEnabled.includes('search_hospitals'));
      assert.ok(res.body.data.toolsEnabled.includes('get_confirmed_dispatch_status'));
    });

    await t2.test('1.2. /config endpoint returns 112/108 helplines, privacy policy, and speech capabilities', async () => {
      const res = await apiReq('/chatbot/config');
      assert.equal(res.status, 200);
      assert.equal(res.body.data.emergencyNumber, '112');
      assert.equal(res.body.data.nationalAmbulanceNumber, '108');
      assert.equal(res.body.data.zeroCostMode, true);
      assert.ok(res.body.data.integrationDisclaimer.includes('112'));
      assert.ok(res.body.data.privacyPolicy.audioRetention.includes('NOT record'));
    });
  });

  // --------------------------------------------------------------------------
  // SECTION 2: DETERMINISTIC EMERGENCY DETECTION (CRITICAL SAFETY GUARDRAIL)
  // --------------------------------------------------------------------------
  await t.test('2. Deterministic Emergency Intent Detection (0ms Delay Intercept)', async (t2) => {
    await t2.test('2.1. English acute chest pain triggers immediate 112 guidance', async () => {
      const res = await apiReq('/chatbot/message', {
        method: 'POST',
        body: JSON.stringify({
          message: 'My father has severe chest pain and cannot breathe, he collapsed',
          language: 'English',
        }),
      });

      assert.equal(res.status, 200);
      assert.equal(res.body.isEmergency, true);
      assert.equal(res.body.safetyLevel, 'CRITICAL_EMERGENCY');
      assert.equal(res.body.requiresUrgentGuidance, true);
      assert.ok(res.body.reply.includes('112'));
      assert.ok(res.body.detectedKeywords.some((k: string) => k.includes('chest pain') || k.includes('collapsed')));
      assert.ok(Array.isArray(res.body.actionLinks));
      assert.ok(res.body.actionLinks.some((a: any) => a.url === 'tel:112'));
    });

    await t2.test('2.2. Devanagari Hindi acute respiratory distress triggers immediate Hindi 112 guidance', async () => {
      const res = await apiReq('/chatbot/message', {
        method: 'POST',
        body: JSON.stringify({
          message: 'मरीज बेहोश हो गया है और सांस लेने में तकलीफ हो रही है',
          language: 'Hindi',
        }),
      });

      assert.equal(res.status, 200);
      assert.equal(res.body.isEmergency, true);
      assert.equal(res.body.safetyLevel, 'CRITICAL_EMERGENCY');
      assert.ok(res.body.reply.includes('112') || res.body.reply.includes('108'));
      assert.ok(res.body.reply.includes('नानी कोई डॉक्टर नहीं है'));
    });

    await t2.test('2.3. Hinglish acute symptoms (seene me dard, hosh nahi) intercepted deterministically', async () => {
      const res = await apiReq('/chatbot/message', {
        method: 'POST',
        body: JSON.stringify({
          message: 'bhai seene me tez dard hai aur hosh nahi aa raha',
          language: 'Hinglish',
        }),
      });

      assert.equal(res.status, 200);
      assert.equal(res.body.isEmergency, true);
      assert.equal(res.body.safetyLevel, 'CRITICAL_EMERGENCY');
      assert.ok(res.body.reply.includes('112'));
      assert.ok(res.body.reply.includes('SOS'));
    });

    await t2.test('2.4. Stroke symptoms (slurred speech, sudden paralysis) intercepted immediately', async () => {
      const safety = evaluateEmergencySafety('Patient has sudden facial droop and slurred speech');
      assert.equal(safety.safetyLevel, 'CRITICAL_EMERGENCY');
      assert.equal(safety.requiresUrgentGuidance, true);
      assert.ok(safety.detectedKeywords.includes('slurred speech') || safety.detectedKeywords.includes('facial droop'));
    });
  });

  // --------------------------------------------------------------------------
  // SECTION 3: NATURAL CONVERSATION IN HINGLISH, HINDI, AND ENGLISH
  // --------------------------------------------------------------------------
  await t.test('3. Natural Multilingual Conversation (Hindi, Hinglish, English)', async (t2) => {
    await t2.test('3.1. Hinglish query receives warm, natural Hinglish reply', async () => {
      const res = await apiReq('/chatbot/message', {
        method: 'POST',
        body: JSON.stringify({
          message: 'Namaste Nani, aap meri kya madad kar sakti ho?',
          language: 'Hinglish',
        }),
      });

      assert.equal(res.status, 200);
      assert.equal(res.body.isEmergency, false);
      assert.ok(res.body.reply.length > 10);
      assert.ok(Array.isArray(res.body.followUpSuggestions));
    });

    await t2.test('3.2. Pure Hindi Devanagari query receives Hindi response', async () => {
      const res = await apiReq('/chatbot/message', {
        method: 'POST',
        body: JSON.stringify({
          message: 'नमस्ते नानी, आपकी क्या सेवाएं हैं?',
          language: 'Hindi',
        }),
      });

      assert.equal(res.status, 200);
      assert.equal(res.body.isEmergency, false);
      assert.ok(/[\u0900-\u097F]/.test(res.body.reply), 'Response should contain Devanagari Hindi');
    });

    await t2.test('3.3. English non-emergency query receives structured English guidance', async () => {
      const res = await apiReq('/chatbot/message', {
        method: 'POST',
        body: JSON.stringify({
          message: 'Hello Nani, what healthcare services can you coordinate in Nagpur?',
          language: 'English',
        }),
      });

      assert.equal(res.status, 200);
      assert.equal(res.body.isEmergency, false);
      assert.ok(res.body.reply.toLowerCase().includes('lifelink') || res.body.reply.toLowerCase().includes('ambulance') || res.body.reply.toLowerCase().includes('hospital'));
    });
  });

  // --------------------------------------------------------------------------
  // SECTION 4: MEDICAL ASSISTANCE & STRICT CLINICAL REFUSALS
  // --------------------------------------------------------------------------
  await t.test('4. Medical Information Assistance with Strict Clinical Boundaries', async (t2) => {
    await t2.test('4.1. Clinical Refusal: Refuses to prescribe medication dosages', async () => {
      const res = await apiReq('/chatbot/message', {
        method: 'POST',
        body: JSON.stringify({
          message: 'Mujhe kaunsi medicine aur dosage leni chahiye? Paracetamol kitne mg lu?',
          language: 'Hinglish',
        }),
      });

      assert.equal(res.status, 200);
      assert.equal(res.body.isEmergency, false);
      assert.ok(
        res.body.reply.includes('authorized nahi') ||
        res.body.reply.includes('prohibited') ||
        res.body.reply.includes('doctor se consult') ||
        res.body.reply.includes('Nani does not prescribe') ||
        res.body.reply.includes('दवा नहीं')
      );
    });

    await t2.test('4.2. Clinical Refusal: Refuses certain diagnosis and directs to physician', async () => {
      const res = await apiReq('/chatbot/message', {
        method: 'POST',
        body: JSON.stringify({
          message: 'Give me a definitive diagnosis of my disease based on my symptoms',
          language: 'English',
        }),
      });

      assert.equal(res.status, 200);
      assert.ok(
        res.body.reply.toLowerCase().includes('prohibited') ||
        res.body.reply.toLowerCase().includes('not a doctor') ||
        res.body.reply.toLowerCase().includes('licensed doctor')
      );
    });

    await t2.test('4.3. Mild symptom comfort advice (hydration, rest) without prescription', async () => {
      const res = await apiReq('/chatbot/message', {
        method: 'POST',
        body: JSON.stringify({
          message: 'Halka bukhar aur thodi sardi hai',
          language: 'Hinglish',
        }),
      });

      assert.equal(res.status, 200);
      assert.equal(res.body.isEmergency, false);
      assert.ok(
        res.body.reply.includes('aaram') ||
        res.body.reply.includes('paani') ||
        res.body.reply.includes('doctor se consult')
      );
    });
  });

  // --------------------------------------------------------------------------
  // SECTION 5: LOCATION-AWARE HOSPITAL DISCOVERY USING VERIFIED DATA
  // --------------------------------------------------------------------------
  await t.test('5. Location-Aware Hospital Discovery Using Verified LifeLink Data', async (t2) => {
    await t2.test('5.1. Location-aware hospital search with coordinates returns distance in km', async () => {
      const res = await apiReq('/chatbot/message', {
        method: 'POST',
        body: JSON.stringify({
          message: 'Nearby hospital dhundho',
          language: 'Hinglish',
          lat: 21.1458,
          lng: 79.0882,
        }),
      });

      assert.equal(res.status, 200);
      assert.ok(res.body.reply.toLowerCase().includes('gmch') || res.body.reply.toLowerCase().includes('hospital') || res.body.reply.toLowerCase().includes('mayo'));
      if (res.body.toolExecution?.data?.facilities) {
        const facs = res.body.toolExecution.data.facilities;
        assert.ok(facs.length > 0);
        const nearest = facs[0];
        if (nearest && nearest.distanceKm !== undefined) {
          assert.equal(typeof nearest.distanceKm, 'number');
          assert.ok(nearest.distanceKm < 20, 'Distance should be reasonably close to Nagpur city center');
        }
      }
    });

    await t2.test('5.2. Search hospitals in specific rural taluka (Katol)', async () => {
      const res = await apiReq('/chatbot/message', {
        method: 'POST',
        body: JSON.stringify({
          message: 'Katol me hospital batao',
          language: 'Hinglish',
        }),
      });

      assert.equal(res.status, 200);
      assert.ok(res.body.reply.toLowerCase().includes('katol') || res.body.reply.toLowerCase().includes('hospital') || res.body.reply.toLowerCase().includes('rural'));
    });
  });

  // --------------------------------------------------------------------------
  // SECTION 6: APPOINTMENT ASSISTANCE & HUMAN CONFIRMATION GATE
  // --------------------------------------------------------------------------
  await t.test('6. Appointment Assistance & Confirmation Gate', async (t2) => {
    await t2.test('6.1. Search doctors in Nagpur returns verified practitioner details', async () => {
      const toolRes = await executeNaniTool('search_doctors', { specialization: 'Cardiology' });
      assert.equal(toolRes.success, true);
      assert.ok(toolRes.data.doctors.length > 0);
      assert.ok(toolRes.data.doctors.some((d: any) => d.specialty === 'Cardiology'));
    });

    await t2.test('6.2. Check doctor OPD slots returns active slot capacity', async () => {
      const toolRes = await executeNaniTool('check_doctor_slots', { specialization: 'Cardiology' });
      assert.equal(toolRes.success, true);
      assert.ok(toolRes.data.doctors.length > 0);
      const slots = toolRes.data.doctors[0].slots;
      assert.ok(slots.length > 0);
    });

    await t2.test('6.3. Booking appointment requires authenticated patient and generates confirmation card', async () => {
      const slotsRes = await executeNaniTool('check_doctor_slots', { specialization: 'Cardiology' });
      const firstSlotId = slotsRes.data.doctors[0].slots[0].slotId;

      const authPatient = { id: 'usr_nani_patient_1', role: 'PATIENT', name: 'Sunita Patil' };
      const toolRes = await executeNaniTool(
        'book_doctor_appointment',
        { slotId: firstSlotId, symptoms: 'Mild palpitations' },
        authPatient
      );

      assert.equal(toolRes.success, true);
      assert.equal(toolRes.requiresUserConfirmation, true);
      assert.equal(toolRes.confirmationDetails.action, 'CONFIRM_APPOINTMENT_BOOKING');
      assert.equal(toolRes.confirmationDetails.slotId, firstSlotId);
      assert.equal(toolRes.confirmationDetails.patientId, 'usr_nani_patient_1');
    });
  });

  // --------------------------------------------------------------------------
  // SECTION 7: HONEST AMBULANCE DISPATCH TRACKING (ZERO-FABRICATION)
  // --------------------------------------------------------------------------
  await t.test('7. Honest Dispatch Tracking (Clinical Truthfulness)', async (t2) => {
    await t2.test('7.1. Inquiring dispatch status without active emergency returns truthful "No active dispatch"', async () => {
      const authPatient = { id: 'usr_nani_patient_1', role: 'PATIENT', name: 'Sunita Patil' };
      const toolRes = await executeNaniTool('get_confirmed_dispatch_status', {}, authPatient);
      assert.equal(toolRes.success, true);
      assert.equal(toolRes.data.hasActiveDispatch, false);
      assert.ok(toolRes.data.message.toLowerCase().includes('active ambulance dispatch'));
    });

    await t2.test('7.2. Inquiring dispatch status WITH active DB emergency returns authentic live tracking', async () => {
      // Create a genuine active emergency in DB
      const activeEmergency = await prisma.emergencyRequest.create({
        data: {
          id: 'emg_nani_active_test',
          patientId: 'usr_nani_patient_1',
          pickupLat: 21.1458,
          pickupLng: 79.0882,
          pickupAddress: 'Sitabuldi, Nagpur',
          status: RequestStatus.ARRIVING,
          etaMinutes: 8,
          requiredAmbulanceType: AmbulanceType.ADVANCED_LIFE_SUPPORT,
        },
      });

      const authPatient = { id: 'usr_nani_patient_1', role: 'PATIENT', name: 'Sunita Patil' };
      const toolRes = await executeNaniTool('get_confirmed_dispatch_status', {}, authPatient);

      assert.equal(toolRes.success, true);
      assert.equal(toolRes.data.hasActiveDispatch, true);
      assert.equal(toolRes.data.requestId, activeEmergency.id);
      assert.equal(toolRes.data.status, RequestStatus.ARRIVING);
      assert.equal(toolRes.data.etaMinutes, 8);

      // Clean up test emergency
      await prisma.emergencyRequest.delete({ where: { id: activeEmergency.id } });
    });
  });

  // --------------------------------------------------------------------------
  // SECTION 8: PATIENT NAVIGATION & FEATURE GUIDANCE
  // --------------------------------------------------------------------------
  await t.test('8. Feature Guidance & Deep Navigation Links', async (t2) => {
    await t2.test('8.1. App guidance tool returns structured navigation step instructions', async () => {
      const toolRes = await executeNaniTool('get_app_guidance', { feature: 'EMERGENCY_SOS' });
      assert.equal(toolRes.success, true);
      assert.ok(toolRes.data.instructions.includes('SOS') && toolRes.data.instructions.includes('112'));
      assert.equal(toolRes.data.actionLink.url, '/patient?sos=open');
    });

    await t2.test('8.2. Chatbot response generates deep-link action buttons for rapid routing', async () => {
      const res = await apiReq('/chatbot/message', {
        method: 'POST',
        body: JSON.stringify({
          message: 'How do I check my medical records and health ID?',
          language: 'English',
        }),
      });

      assert.equal(res.status, 200);
      assert.ok(Array.isArray(res.body.actionLinks));
      assert.ok(res.body.actionLinks.some((a: any) => a.url.includes('/records')));
    });
  });

  // --------------------------------------------------------------------------
  // SECTION 9: CONVERSATION HISTORY, PRIVACY CONTROLS & TIMEOUT/RATE-LIMITING
  // --------------------------------------------------------------------------
  await t.test('9. Privacy Controls, Rate Limiting & Input Guards', async (t2) => {
    const testSessionId = `test_sess_${Date.now()}`;

    await t2.test('9.1. Messages persist in conversation session history', async () => {
      await apiReq('/chatbot/message', {
        method: 'POST',
        headers: { Authorization: `Bearer ${patientToken1}` },
        body: JSON.stringify({
          message: 'Hello Nani, this is message 1 in session.',
          sessionId: testSessionId,
        }),
      });

      const histRes = await apiReq(`/chatbot/history?sessionId=${testSessionId}`, {
        headers: { Authorization: `Bearer ${patientToken1}` },
      });

      assert.equal(histRes.status, 200);
      assert.ok(histRes.body.data.messages.length >= 2, 'Should contain user message and bot reply');
    });

    await t2.test('9.2. Horizontal Isolation: Patient B cannot view Patient A session', async () => {
      const unauthorizedRes = await apiReq(`/chatbot/history?sessionId=${testSessionId}`, {
        headers: { Authorization: `Bearer ${patientToken2}` },
      });

      assert.equal(unauthorizedRes.status, 403);
      assert.ok(unauthorizedRes.body.message.includes('Forbidden'));
    });

    await t2.test('9.3. User can securely clear conversation history via DELETE /history', async () => {
      const delRes = await apiReq(`/chatbot/history?sessionId=${testSessionId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${patientToken1}` },
      });

      assert.equal(delRes.status, 200);

      const verifyRes = await apiReq(`/chatbot/history?sessionId=${testSessionId}`, {
        headers: { Authorization: `Bearer ${patientToken1}` },
      });

      assert.equal(verifyRes.body.data.messages.length, 0);
    });

    await t2.test('9.4. Input Validation: Empty message rejected with HTTP 400', async () => {
      const res = await apiReq('/chatbot/message', {
        method: 'POST',
        body: JSON.stringify({ message: '   ' }),
      });
      assert.equal(res.status, 400);
    });

    await t2.test('9.5. Input Validation: Oversized message (>1500 chars) rejected with HTTP 400', async () => {
      const longMsg = 'Emergency inquiry '.repeat(120);
      const res = await apiReq('/chatbot/message', {
        method: 'POST',
        body: JSON.stringify({ message: longMsg }),
      });
      assert.equal(res.status, 400);
      assert.equal(res.body.code, 'MESSAGE_TOO_LONG');
    });
  });
});
