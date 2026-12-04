import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  Stethoscope,
  ShieldCheck,
  Building2,
  Award,
  DollarSign,
  MapPin,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useAuth } from '../context/AuthContext';
import { HeartbeatLoader } from '../components/ui/HeartbeatLoader';
import {
  PortalAlert,
  PortalBrandMark,
  PortalField,
  PortalShell,
} from '../components/ui/portal-auth-primitives';

const SPECIALIZATIONS = [
  'General Medicine',
  'Cardiology',
  'Orthopedics',
  'Pediatrics',
  'Neurology',
  'Obstetrics & Gynecology',
  'Emergency Medicine',
  'General Surgery',
  'Dermatology',
  'Pulmonology',
  'ENT',
  'Ophthalmology',
  'Psychiatry',
];

const HOSPITALS = [
  { id: 'fac-gmch-nagpur', name: 'GMCH Trauma Care Center, Nagpur' },
  { id: 'fac-iggmc-mayo-nagpur', name: 'Indira Gandhi Govt Medical College (Mayo Hospital), Nagpur' },
  { id: 'fac-aiims-nagpur', name: 'AIIMS Nagpur, MIHAN' },
  { id: 'fac-max-super-nagpur', name: 'Max Super Speciality Hospital, Nagpur' },
  { id: 'fac-alexis-nagpur', name: 'Alexis Multi-Speciality Hospital, Mankapur' },
];

const AVAILABLE_LANGUAGES = ['English', 'Hindi', 'Marathi', 'Gujarati', 'Bengali', 'Telugu', 'Tamil'];

export const DoctorRegister: React.FC = () => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Step 1: Personal & Account
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Step 2: Medical Registration & Credentials
  const [specialization, setSpecialization] = useState(SPECIALIZATIONS[0]);
  const [qualifications, setQualifications] = useState('MBBS');
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [registrationAuthority, setRegistrationAuthority] = useState('Maharashtra Medical Council (MMC)');
  const [experienceYears, setExperienceYears] = useState('5');

  // Step 3: Practice & Consultation
  const [hospitalId, setHospitalId] = useState(HOSPITALS[0].id);
  const [consultationFee, setConsultationFee] = useState('600');
  const [selectedLanguages, setSelectedLanguages] = useState<string[]>(['English', 'Hindi', 'Marathi']);
  const [clinicAddress, setClinicAddress] = useState('');
  const [bio, setBio] = useState('');

  const { login, apiFetch } = useAuth();
  const navigate = useNavigate();

  const toggleLanguage = (lang: string) => {
    if (selectedLanguages.includes(lang)) {
      if (selectedLanguages.length > 1) {
        setSelectedLanguages(selectedLanguages.filter((l) => l !== lang));
      }
    } else {
      setSelectedLanguages([...selectedLanguages, lang]);
    }
  };

  const validateStep1 = () => {
    if (!name.trim()) {
      setError('Please enter your full name with title (e.g. Dr. Rajesh Sharma)');
      return false;
    }
    if (!email.trim() || !email.includes('@')) {
      setError('Please enter a valid official medical email address');
      return false;
    }
    if (!phone.trim() || phone.replace(/\D/g, '').length < 10) {
      setError('Please enter a valid 10-digit mobile number');
      return false;
    }
    if (!password || password.length < 6) {
      setError('Password must be at least 6 characters long');
      return false;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return false;
    }
    return true;
  };

  const validateStep2 = () => {
    if (!registrationNumber.trim()) {
      setError('State/National Medical Council registration number is mandatory');
      return false;
    }
    if (!qualifications.trim()) {
      setError('Please list your medical degrees (e.g. MBBS, MD)');
      return false;
    }
    return true;
  };

  const handleNext = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (step === 1) {
      if (validateStep1()) setStep(2);
    } else if (step === 2) {
      if (validateStep2()) setStep(3);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const payload = {
        name: name.startsWith('Dr.') ? name.trim() : `Dr. ${name.trim()}`,
        email: email.trim().toLowerCase(),
        phone: phone.trim(),
        password,
        specialization,
        qualification: qualifications.trim(),
        registrationNumber: registrationNumber.trim().toUpperCase(),
        registrationAuthority: registrationAuthority.trim(),
        yearsOfExperience: parseInt(experienceYears, 10) || 5,
        hospitalId,
        consultationFee: parseFloat(consultationFee) || 500,
        languagesSpoken: selectedLanguages,
        clinicAddress: clinicAddress.trim() || undefined,
        bio: bio.trim() || undefined,
      };

      const data = await apiFetch('/api/v1/auth/doctor/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (data.status === 'success' && data.token && data.user) {
        login(data.token, data.user);
        navigate('/doctor/dashboard');
      } else {
        setError(data.message || 'Registration failed. Please check your inputs.');
      }
    } catch (err: any) {
      setError(err.message || 'Network error occurred during registration.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <PortalShell
      tone="teal"
      portalLabel="Doctor Registration"
      topRight={
        <Link
          to="/doctor/login"
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white/85 px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs backdrop-blur-sm transition-colors hover:border-teal-300 hover:text-teal-700 dark:border-slate-700/80 dark:bg-slate-900/80 dark:text-slate-200 dark:hover:border-teal-700 dark:hover:text-teal-300"
        >
          Sign In
        </Link>
      }
    >
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        className="w-full max-w-[560px] mx-auto"
      >
        <div className="relative overflow-hidden rounded-3xl border border-slate-200/90 bg-white/95 p-6 shadow-[0_24px_64px_-24px_rgba(15,23,42,0.14)] backdrop-blur-xl dark:border-slate-800/90 dark:bg-[#0D131F]/95 dark:shadow-[0_28px_72px_-24px_rgba(0,0,0,0.65)] sm:p-8">
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-teal-600 via-emerald-500 to-teal-800"
          />

          <div className="mb-6 flex items-start justify-between gap-4">
            <PortalBrandMark tone="teal" />
            <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-200/80 bg-teal-50/90 px-2.5 py-1 text-[11px] font-semibold tracking-wide text-teal-800 dark:border-teal-900/70 dark:bg-teal-950/50 dark:text-teal-300">
              <Stethoscope className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
              Practitioner Onboarding
            </span>
          </div>

          <div className="mb-6">
            <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] dark:text-slate-50">
              Register as a LifeLink Doctor
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Join Nagpur's emergency and outpatient clinical network. Verified registrations connect directly with hospitals.
            </p>
          </div>

          {/* Step Indicator */}
          <div className="mb-6 flex items-center justify-between">
            {[
              { num: 1, label: 'Identity' },
              { num: 2, label: 'Credentials' },
              { num: 3, label: 'Practice' },
            ].map((s) => (
              <div key={s.num} className="flex items-center gap-2">
                <div
                  className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold transition-colors ${
                    step === s.num
                      ? 'bg-teal-600 text-white shadow-md shadow-teal-500/30'
                      : step > s.num
                      ? 'bg-emerald-500 text-white'
                      : 'bg-slate-200 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                  }`}
                >
                  {step > s.num ? <CheckCircle2 className="h-4 w-4" /> : s.num}
                </div>
                <span
                  className={`text-xs font-medium ${
                    step === s.num
                      ? 'text-teal-700 dark:text-teal-300 font-semibold'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {s.label}
                </span>
                {s.num < 3 && <div className="h-[1px] w-6 bg-slate-300 dark:bg-slate-700 sm:w-10" />}
              </div>
            ))}
          </div>

          {error && (
            <div className="mb-5">
              <PortalAlert type="error" message={error} />
            </div>
          )}

          {step === 1 && (
            <form onSubmit={handleNext} className="space-y-4">
              <PortalField
                id="doc-name"
                label="Full Name (with Dr. prefix)"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Dr. Rajesh Sharma"
                required
                accent="teal"
                autoFocus
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <PortalField
                  id="doc-email"
                  label="Doctor Email Address"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="dr.sharma@hospital.org"
                  required
                  accent="teal"
                />
                <PortalField
                  id="doc-phone"
                  label="Mobile Number (India)"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  required
                  accent="teal"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <PortalField
                  id="doc-password"
                  label="Create Password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  required
                  accent="teal"
                />
                <PortalField
                  id="doc-confirm-password"
                  label="Confirm Password"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repeat password"
                  required
                  accent="teal"
                />
              </div>

              <button
                type="submit"
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 px-4 py-3 font-semibold text-white shadow-lg shadow-teal-500/20 transition-all hover:from-teal-700 hover:to-emerald-700 cursor-pointer mt-2"
              >
                <span>Continue to Credentials</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          )}

          {step === 2 && (
            <form onSubmit={handleNext} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1.5">
                  Medical Specialization
                </label>
                <select
                  value={specialization}
                  onChange={(e) => setSpecialization(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 text-sm text-[#0F172A] focus:border-teal-500 focus:outline-none focus:ring-4 focus:ring-teal-500/12 dark:border-white/12 dark:bg-[#0D111A] dark:text-white"
                >
                  {SPECIALIZATIONS.map((spec) => (
                    <option key={spec} value={spec}>
                      {spec}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <PortalField
                  id="doc-reg"
                  label="Medical Registration No."
                  type="text"
                  value={registrationNumber}
                  onChange={(e) => setRegistrationNumber(e.target.value)}
                  placeholder="e.g. MMC/2015/09/4412"
                  required
                  accent="teal"
                  icon={<Award className="h-4 w-4" />}
                />
                <PortalField
                  id="doc-exp"
                  label="Years of Experience"
                  type="number"
                  value={experienceYears}
                  onChange={(e) => setExperienceYears(e.target.value)}
                  placeholder="e.g. 8"
                  required
                  accent="teal"
                />
              </div>

              <PortalField
                id="doc-qual"
                label="Degrees & Medical Qualifications"
                type="text"
                value={qualifications}
                onChange={(e) => setQualifications(e.target.value)}
                placeholder="e.g. MBBS, MS Orthopedics (KEM Mumbai)"
                required
                accent="teal"
              />

              <PortalField
                id="doc-authority"
                label="Registration Authority"
                type="text"
                value={registrationAuthority}
                onChange={(e) => setRegistrationAuthority(e.target.value)}
                placeholder="Maharashtra Medical Council (MMC)"
                required
                accent="teal"
              />

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>Back</span>
                </button>
                <button
                  type="submit"
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 px-4 py-2.5 font-semibold text-white shadow-lg shadow-teal-500/20 transition-all hover:from-teal-700 hover:to-emerald-700 cursor-pointer"
                >
                  <span>Continue to Practice Info</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </form>
          )}

          {step === 3 && (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1.5">
                  Primary Hospital Affiliation (Nagpur)
                </label>
                <select
                  value={hospitalId}
                  onChange={(e) => setHospitalId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 text-sm text-[#0F172A] focus:border-teal-500 focus:outline-none focus:ring-4 focus:ring-teal-500/12 dark:border-white/12 dark:bg-[#0D111A] dark:text-white"
                >
                  {HOSPITALS.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-slate-400">
                  You can request secondary affiliations with other facilities after onboarding.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <PortalField
                  id="doc-fee"
                  label="OPD Consultation Fee (₹)"
                  type="number"
                  value={consultationFee}
                  onChange={(e) => setConsultationFee(e.target.value)}
                  placeholder="600"
                  required
                  accent="teal"
                  icon={<DollarSign className="h-4 w-4" />}
                />

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1.5">
                    Languages Spoken
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {AVAILABLE_LANGUAGES.map((lang) => (
                      <button
                        key={lang}
                        type="button"
                        onClick={() => toggleLanguage(lang)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                          selectedLanguages.includes(lang)
                            ? 'bg-teal-600 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {lang}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <PortalField
                id="doc-clinic"
                label="Clinic or Consultation Room Address"
                type="text"
                value={clinicAddress}
                onChange={(e) => setClinicAddress(e.target.value)}
                placeholder="OPD Bay 3, Medical Square, Nagpur"
                accent="teal"
                icon={<MapPin className="h-4 w-4" />}
              />

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1">
                  Professional Bio / Summary
                </label>
                <textarea
                  rows={2}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Brief clinical background, special interests, or surgical experience..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/80 p-3 text-sm text-[#0F172A] focus:border-teal-500 focus:outline-none focus:ring-4 focus:ring-teal-500/12 dark:border-white/12 dark:bg-[#0D111A] dark:text-white"
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>Back</span>
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 px-4 py-2.5 font-semibold text-white shadow-lg shadow-teal-500/20 transition-all hover:from-teal-700 hover:to-emerald-700 disabled:opacity-60 cursor-pointer"
                >
                  {loading ? (
                    <span className="flex items-center gap-2">
                      <HeartbeatLoader size="small" />
                      <span>Registering Practice...</span>
                    </span>
                  ) : (
                    <>
                      <span>Complete Registration</span>
                      <CheckCircle2 className="h-4 w-4" />
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

          <div className="mt-6 border-t border-slate-100 pt-4 dark:border-slate-800 text-center text-xs text-slate-500 dark:text-slate-400">
            Already registered on LifeLink?{' '}
            <Link
              to="/doctor/login"
              className="font-semibold text-teal-600 hover:text-teal-700 dark:text-teal-400 underline underline-offset-2"
            >
              Sign in here
            </Link>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-center gap-2 text-[11px] text-slate-400">
          <ShieldCheck className="h-3.5 w-3.5 text-teal-600" />
          <span>Registrations undergo medical board verification before public listing</span>
        </div>
      </motion.div>
    </PortalShell>
  );
};

export default DoctorRegister;
