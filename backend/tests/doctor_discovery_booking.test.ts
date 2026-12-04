process.env.NODE_ENV = 'test';
process.env.USE_IN_MEMORY_DB = 'true';

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import * as jwt from 'jsonwebtoken';
import app from '../src/app';
import prisma, { inMemoryDb } from '../src/db';
import { Role, AppointmentStatus } from '@prisma/client';

let server: http.Server;
let baseUrl: string;

const JWT_SECRET = process.env.JWT_SECRET || 'lifelink_jwt_secret_key_2026_super_secure';

function createToken(payload: { id: string; email: string; role: Role; name: string }) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '1h' });
}

const patient1 = {
  id: 'user-patient-discovery-1',
  email: 'patient.discovery1@lifelink.dev',
  name: 'Aarav Sharma',
  role: Role.PATIENT,
};

const patientToken1 = createToken(patient1);

test.before(async () => {
  inMemoryDb.clear();
  if (typeof (prisma as any).seedDefaultDevData === 'function') {
    (prisma as any).seedDefaultDevData();
  }

  // Also seed patient user in in-memory DB
  await prisma.user.create({
    data: {
      id: patient1.id,
      name: patient1.name,
      email: patient1.email,
      passwordHash: 'hash123',
      role: Role.PATIENT,
      isActive: true,
    },
  });

  await new Promise<void>((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as any;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (server) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

// Shared state across sequential booking workflow
let verifiedDoctorId = '';
let targetSlotId1 = '';
let targetSlotId2 = '';
let bookedAppointmentId = '';
let bookedTokenNumber = 0;

// ============================================================================
// 1. DOCTOR DISCOVERY & SEARCH
// ============================================================================

test('1. Search doctors by name - case-insensitive substring match', async () => {
  const res = await fetch(`${baseUrl}/api/v1/doctors?search=rajesh`);
  assert.equal(res.status, 200);
  const doctors: any = await res.json();
  assert.ok(Array.isArray(doctors), 'Expected array of doctors');
  assert.ok(doctors.length >= 1, 'Should find at least 1 doctor matching "rajesh"');
  assert.ok(
    doctors.some((d: any) => d.name.toLowerCase().includes('rajesh')),
    'Found doctor should include Dr. Rajesh Sharma'
  );
  verifiedDoctorId = doctors[0].id;
});

test('2. Filter doctors by medical specialization - Cardiology and Neurology', async () => {
  const cardioRes = await fetch(`${baseUrl}/api/v1/doctors?specialization=Cardiology`);
  assert.equal(cardioRes.status, 200);
  const cardioDoctors: any = await cardioRes.json();
  assert.ok(cardioDoctors.length >= 1, 'Should find Cardiology doctors');
  for (const doc of cardioDoctors) {
    const spec = (doc.specialization || '').toLowerCase();
    const desig = (doc.designation || '').toLowerCase();
    const inList = Array.isArray(doc.specialtiesList) && doc.specialtiesList.some((s: string) => s.toLowerCase().includes('cardio'));
    assert.ok(
      spec.includes('cardio') || desig.includes('cardio') || inList,
      `Doctor ${doc.name} should match Cardiology specialization`
    );
  }

  const neuroRes = await fetch(`${baseUrl}/api/v1/doctors?specialization=Neurology`);
  assert.equal(neuroRes.status, 200);
  const neuroDoctors: any = await neuroRes.json();
  assert.ok(neuroDoctors.length >= 1, 'Should find Neurology doctors');
  for (const doc of neuroDoctors) {
    assert.ok(
      doc.specialization?.toLowerCase().includes('neuro') || doc.designation?.toLowerCase().includes('neuro'),
      `Doctor ${doc.name} should match Neurology`
    );
  }
});

test('3. Filter doctors by hospital affiliation', async () => {
  const res = await fetch(`${baseUrl}/api/v1/doctors?hospitalId=fac-gmch-nagpur`);
  assert.equal(res.status, 200);
  const doctors: any = await res.json();
  assert.ok(doctors.length >= 1, 'Should find doctors for GMCH');
  for (const doc of doctors) {
    const isGmch = doc.hospitalId === 'fac-gmch-nagpur' || doc.hospitalId === 'hosp-gmch-nagpur';
    assert.ok(isGmch, `Doctor ${doc.name} should belong to GMCH (fac-gmch-nagpur / hosp-gmch-nagpur)`);
    assert.ok(doc.hospital, 'Should include hospital details');
  }
});

test('4. Prioritize verified doctors first in search results', async () => {
  const res = await fetch(`${baseUrl}/api/v1/doctors?paginated=true&limit=50`);
  assert.equal(res.status, 200);
  const body: any = await res.json();
  assert.ok(body.success, 'Response should indicate success');
  assert.ok(Array.isArray(body.data), 'Expected paginated data array');

  // Verify that verified partner doctors are ranked before unverified public listings
  let foundUnverified = false;
  for (const doc of body.data) {
    if (!doc.isVerified) {
      foundUnverified = true;
    } else {
      assert.ok(
        !foundUnverified,
        `Verified doctor ${doc.name} appeared after unverified doctor; priority violated`
      );
    }
  }
});

test('5. Filter by verifiedOnly=true returns exclusively verified doctors', async () => {
  const res = await fetch(`${baseUrl}/api/v1/doctors?verifiedOnly=true`);
  assert.equal(res.status, 200);
  const doctors: any = await res.json();
  assert.ok(doctors.length >= 1, 'Expected at least 1 verified doctor');
  for (const doc of doctors) {
    assert.equal(doc.isVerified, true, `Doctor ${doc.name} must be verified`);
    assert.equal(doc.verificationBadge, 'MMC_VERIFIED_PARTNER');
  }
});

test('6. Sorting options - experience_desc and fee_asc', async () => {
  // Sort by experience descending
  const expRes = await fetch(`${baseUrl}/api/v1/doctors?sortBy=experience_desc`);
  assert.equal(expRes.status, 200);
  const expDoctors: any = await expRes.json();
  for (let i = 0; i < expDoctors.length - 1; i++) {
    const currentExp = expDoctors[i].experienceYears || 0;
    const nextExp = expDoctors[i + 1].experienceYears || 0;
    assert.ok(
      currentExp >= nextExp,
      `Experience order broken: ${currentExp} < ${nextExp} at index ${i}`
    );
  }

  // Sort by consultation fee ascending
  const feeRes = await fetch(`${baseUrl}/api/v1/doctors?sortBy=fee_asc`);
  assert.equal(feeRes.status, 200);
  const feeDoctors: any = await feeRes.json();
  for (let i = 0; i < feeDoctors.length - 1; i++) {
    const currentFee = feeDoctors[i].consultationFee || 0;
    const nextFee = feeDoctors[i + 1].consultationFee || 0;
    assert.ok(
      currentFee <= nextFee,
      `Fee order broken: ${currentFee} > ${nextFee} at index ${i}`
    );
  }
});

test('7. Multi-city expansion and geospatial proximity calculation', async () => {
  // Nagpur pilot city query
  const nagpurRes = await fetch(`${baseUrl}/api/v1/doctors?city=Nagpur`);
  assert.equal(nagpurRes.status, 200);
  const nagpurDoctors: any = await nagpurRes.json();
  assert.ok(nagpurDoctors.length >= 1, 'Should find Nagpur doctors');

  // Expansion city query executes cleanly
  const mumbaiRes = await fetch(`${baseUrl}/api/v1/doctors?city=Mumbai`);
  assert.equal(mumbaiRes.status, 200);
  const mumbaiDoctors: any = await mumbaiRes.json();
  assert.ok(Array.isArray(mumbaiDoctors), 'Mumbai query should execute cleanly');

  // Proximity distance calculation (Patient in central Nagpur: 21.1458, 79.0882)
  const geoRes = await fetch(`${baseUrl}/api/v1/doctors?lat=21.1458&lng=79.0882&sortBy=distance`);
  assert.equal(geoRes.status, 200);
  const geoDoctors: any = await geoRes.json();
  assert.ok(geoDoctors.length >= 1);
  const first = geoDoctors[0];
  assert.ok(typeof first.distanceKm === 'number', 'Expected computed distanceKm');
  assert.ok(typeof first.distanceFormatted === 'string', 'Expected formatted distance string');
  assert.ok(first.distanceFormatted.includes('km') || first.distanceFormatted.includes('m away'));
});

test('8. Doctor profile details - qualifications, experience, MMC registration & live slots', async () => {
  const res = await fetch(`${baseUrl}/api/v1/doctors/${verifiedDoctorId}`);
  assert.equal(res.status, 200);
  const doc: any = await res.json();

  assert.equal(doc.id, verifiedDoctorId);
  assert.ok(doc.name, 'Doctor name required');
  assert.ok(doc.specialization, 'Doctor specialization required');
  assert.ok(doc.qualifications, 'Doctor qualifications required');
  assert.ok(doc.registrationNumber, 'MMC registration number required');
  assert.equal(doc.isVerified, true, 'Doctor should have isVerified=true');
  assert.ok(doc.hospital, 'Doctor hospital required');
  assert.ok(typeof doc.availableSlotsCount === 'number', 'Expected availableSlotsCount');
});

// ============================================================================
// 2. APPOINTMENT SLOTS & BOOKING ENGINE
// ============================================================================

test('9. View available appointment slots for verified doctor', async () => {
  const tomorrow = new Date(Date.now() + 86400000).toISOString().split('T')[0];
  const res = await fetch(`${baseUrl}/api/v1/doctors/${verifiedDoctorId}/slots?date=${tomorrow}`);
  assert.equal(res.status, 200);
  const data: any = await res.json();

  assert.equal(data.doctorId, verifiedDoctorId);
  assert.ok(Array.isArray(data.slots), 'Expected slots array');
  assert.ok(data.slots.length >= 2, 'Expected at least 2 seeded slots');

  const slot1 = data.slots[0];
  assert.ok(slot1.id);
  assert.ok(slot1.startTime);
  assert.ok(slot1.endTime);
  assert.ok(slot1.remainingCapacity > 0);
  assert.equal(slot1.isBlocked, false);
  assert.equal(slot1.isPast, false);
  assert.equal(slot1.isAvailable, true);

  targetSlotId1 = data.slots[0].id;
  targetSlotId2 = data.slots[1].id;
});

test('10. Atomic appointment booking - capacity decrement & sequential token generation', async () => {
  const res = await fetch(`${baseUrl}/api/v1/appointments`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${patientToken1}`,
    },
    body: JSON.stringify({
      slotId: targetSlotId1,
      symptoms: 'Mild chest discomfort and palpitations during exercise',
    }),
  });

  assert.equal(res.status, 201, 'Booking should succeed with HTTP 201');
  const body: any = await res.json();
  assert.ok(body.appointment);
  assert.ok(body.tokenNumber >= 1, 'Expected valid tokenNumber');
  assert.ok(body.tokenString, 'Expected formatted pass tokenString');
  assert.ok(body.tokenString.startsWith('NAG-'), 'Token pass should follow NAG-DOC-YYYYMMDD-### format');

  bookedAppointmentId = body.appointment.id;
  bookedTokenNumber = body.tokenNumber;

  // Verify slot capacity was decremented
  const slotRes = await fetch(`${baseUrl}/api/v1/doctors/${verifiedDoctorId}/slots`);
  const slotData: any = await slotRes.json();
  const updatedSlot = slotData.slots.find((s: any) => s.id === targetSlotId1);
  assert.ok(updatedSlot);
  assert.equal(updatedSlot.bookedCount, 1, 'Slot bookedCount should be incremented to 1');
});

test('11. Anti-double booking: Same patient cannot book the same slot twice', async () => {
  const res = await fetch(`${baseUrl}/api/v1/appointments`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${patientToken1}`,
    },
    body: JSON.stringify({
      slotId: targetSlotId1,
      symptoms: 'Duplicate booking attempt',
    }),
  });

  assert.equal(res.status, 409, 'Duplicate booking must be rejected with HTTP 409');
  const body: any = await res.json();
  assert.ok(body.message.toLowerCase().includes('already have an active booking'));
});

test('12. View patient appointment history - GET /api/v1/appointments/my', async () => {
  const res = await fetch(`${baseUrl}/api/v1/appointments/my`, {
    headers: {
      Authorization: `Bearer ${patientToken1}`,
    },
  });

  assert.equal(res.status, 200);
  const appointments: any = await res.json();
  assert.ok(Array.isArray(appointments));
  assert.ok(appointments.length >= 1, 'Patient should have at least 1 booked appointment');

  const myApt = appointments.find((a: any) => a.id === bookedAppointmentId);
  assert.ok(myApt, 'Booked appointment should appear in history');
  assert.equal(myApt.tokenNumber, bookedTokenNumber);
  assert.ok(myApt.doctor, 'Should include doctor information');
  assert.ok(myApt.slot, 'Should include slot information');
  assert.ok(myApt.hospital, 'Should include hospital information');
});

test('13. Reschedule appointment to targetSlotId2 - transfer capacity safely', async () => {
  const res = await fetch(`${baseUrl}/api/v1/appointments/${bookedAppointmentId}/reschedule`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${patientToken1}`,
    },
    body: JSON.stringify({
      targetSlotId: targetSlotId2,
      reason: 'Work schedule change',
    }),
  });

  assert.equal(res.status, 200, 'Reschedule should succeed');
  const body: any = await res.json();
  assert.equal(body.appointment.slotId, targetSlotId2, 'Appointment slotId should now point to targetSlotId2');

  // Verify capacity transferred: targetSlotId1 released, targetSlotId2 claimed
  const slotRes = await fetch(`${baseUrl}/api/v1/doctors/${verifiedDoctorId}/slots`);
  const slotData: any = await slotRes.json();
  const oldSlot = slotData.slots.find((s: any) => s.id === targetSlotId1);
  const newSlot = slotData.slots.find((s: any) => s.id === targetSlotId2);
  assert.equal(oldSlot.bookedCount, 0, 'Original slot capacity should be reclaimed');
  assert.equal(newSlot.bookedCount, 1, 'Target slot capacity should be incremented');
});

test('14. Cancel appointment - status CANCELLED and slot capacity recovered', async () => {
  const res = await fetch(`${baseUrl}/api/v1/appointments/${bookedAppointmentId}/cancel`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${patientToken1}`,
    },
    body: JSON.stringify({
      reason: 'Resolved symptoms',
    }),
  });

  assert.equal(res.status, 200, 'Cancellation should succeed');
  const body: any = await res.json();
  assert.equal(body.appointment.status, AppointmentStatus.CANCELLED);

  // Verify capacity on targetSlotId2 was recovered
  const slotRes = await fetch(`${baseUrl}/api/v1/doctors/${verifiedDoctorId}/slots`);
  const slotData: any = await slotRes.json();
  const targetSlot = slotData.slots.find((s: any) => s.id === targetSlotId2);
  assert.equal(targetSlot.bookedCount, 0, 'Target slot capacity should be decremented back to 0');
});
