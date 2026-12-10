import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { getDefaultDashboardForRole } from '../utils/roleRouting';
import { OtpScreen } from '../components/auth/OtpScreen';
import { VerificationSuccess } from '../components/auth/VerificationSuccess';
import {
  SignUpPage,
  type CountryCodeOption,
  type SignUpFormValues,
} from '../components/ui/sign-up-page';
import { supabase, isSupabaseConfigured } from '../utils/supabaseClient';

function maskEmailAddress(emailStr: string): string {
  const parts = emailStr.split('@');
  if (parts.length !== 2) return emailStr;
  const name = parts[0];
  const domain = parts[1];
  const visible = name.slice(0, 2);
  return `${visible}***@${domain}`;
}

const COUNTRY_CODES: CountryCodeOption[] = [
  { code: '+91', label: 'India (+91)', flag: '🇮🇳' },
  { code: '+1', label: 'United States (+1)', flag: '🇺🇸' },
  { code: '+44', label: 'United Kingdom (+44)', flag: '🇬🇧' },
  { code: '+971', label: 'UAE (+971)', flag: '🇦🇪' },
  { code: '+65', label: 'Singapore (+65)', flag: '🇸🇬' },
  { code: '+61', label: 'Australia (+61)', flag: '🇦🇺' },
];

export const Register: React.FC = () => {
  const { user, login, apiFetch, syncSupabaseSession, demoModeEnabled } = useAuth();
  const navigate = useNavigate();

  // Stages: 'FORM' | 'OTP' | 'SUCCESS'
  const [stage, setStage] = useState<'FORM' | 'OTP' | 'SUCCESS'>('FORM');

  // Auto-redirect if already logged in (only during initial form view)
  useEffect(() => {
    if (user && stage === 'FORM') {
      navigate(getDefaultDashboardForRole(user.role), { replace: true });
    }
  }, [user, stage, navigate]);

  // Consolidated Form State (optional medical fields left blank — never prefilled)
  const [formValues, setFormValues] = useState<SignUpFormValues>({
    name: '',
    email: '',
    countryCode: '+91',
    rawPhone: '',
    verificationMethod: 'EMAIL',
    password: '',
    confirmPassword: '',
    bloodGroup: '',
    allergies: '',
    emergencyContactName: '',
    emergencyContactPhone: '',
    medicalNotes: '',
    acceptedTerms: false,

  });

  const handleFieldChange = <K extends keyof SignUpFormValues>(
    field: K,
    value: SignUpFormValues[K],
  ) => {
    setFormValues((prev) => ({ ...prev, [field]: value }));
  };

  // OTP Verification state
  const [maskedRecipient, setMaskedRecipient] = useState('');
  const [otpTargetIdentifier, setOtpTargetIdentifier] = useState('');
  const [providerConfigured, setProviderConfigured] = useState(false);
  const [deliveryFeedback, setDeliveryFeedback] = useState('');
  const [mockCode, setMockCode] = useState<string | undefined>();
  const [remainingAttempts, setRemainingAttempts] = useState<number | undefined>();
  const [usingLocalOtp, setUsingLocalOtp] = useState(false);
  const [pendingSyncToken, setPendingSyncToken] = useState<string | null>(null);

  // Success state
  const [createdUser, setCreatedUser] = useState<any>(null);

  // UI status
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const {
    name,
    email,
    countryCode,
    rawPhone,
    verificationMethod,
    password,
    confirmPassword,
    bloodGroup,
    allergies,
    emergencyContactName,
    emergencyContactPhone,
    medicalNotes,
    acceptedTerms,
  } = formValues;

  const isPasswordLongEnough = password.length >= 12;
  const doPasswordsMatch = password.length > 0 && password === confirmPassword;

  // Format full international phone
  const fullPhone = rawPhone.trim()
    ? rawPhone.startsWith('+')
      ? rawPhone.trim()
      : `${countryCode}${rawPhone.trim()}`
    : '';

  // 1. Submit Registration Form -> Dispatches OTP
  const handleInitiateRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!name.trim()) {
      setError('Please provide your full legal name.');
      return;
    }

    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Please provide a valid email address for your LifeLink record.');
      return;
    }

    if (verificationMethod === 'PHONE' && !rawPhone.trim()) {
      setError('A mobile number is required to receive SMS verification.');
      return;
    }

    if (!isPasswordLongEnough) {
      setError('Password must be at least 12 characters long.');
      return;
    }

    if (!doPasswordsMatch) {
      setError('Passwords do not match. Please re-enter your password.');
      return;
    }

    if (!acceptedTerms) {
      setError(
        'You must accept the LifeLink Emergency Terms of Service & Privacy Notice to register.',
      );
      return;
    }

    if (loading) return;
    setLoading(true);
    const identifier =
      verificationMethod === 'EMAIL' ? email.trim().toLowerCase() : fullPhone;

    const registrationMetadata = {
      name: name.trim(),
      phone: fullPhone || undefined,
      countryCode,
      role: 'PATIENT',
      bloodGroup: bloodGroup || undefined,
      allergies: allergies.trim() || undefined,
      emergencyContactName: emergencyContactName.trim() || undefined,
      emergencyContactPhone: emergencyContactPhone.trim() || undefined,
      medicalNotes: medicalNotes.trim() || undefined,
    };

    // If Supabase signup already succeeded and only backend sync failed, retry sync directly
    // instead of attempting a duplicate signup.
    if (pendingSyncToken) {
      try {
        const syncedUser = await syncSupabaseSession(
          pendingSyncToken,
          registrationMetadata,
        );
        setPendingSyncToken(null);
        setCreatedUser(syncedUser);
        setStage('SUCCESS');
      } catch (syncErr: unknown) {
        setError(
          syncErr instanceof Error
            ? syncErr.message
            : 'Account created, but LifeLink profile sync failed. Please try again.',
        );
      } finally {
        setLoading(false);
      }
      return;
    }

    const isNetworkError = (errLike: unknown): boolean => {
      const msg = (
        errLike instanceof Error
          ? errLike.message
          : typeof errLike === 'object' && errLike && 'message' in errLike
            ? String((errLike as any).message)
            : String(errLike || '')
      ).toLowerCase();
      return (
        msg.includes('failed to fetch') ||
        msg.includes('fetch failed') ||
        msg.includes('network') ||
        msg.includes('err_name_not_resolved') ||
        (typeof errLike === 'object' && errLike !== null && (errLike as any).name === 'AuthRetryableFetchError')
      );
    };

    const registerViaBackendFallback = async (): Promise<void> => {
      try {
        const data = await apiFetch('/auth/register', {
          method: 'POST',
          timeoutMs: 30000,
          body: JSON.stringify({
            name: name.trim(),
            email: email.trim().toLowerCase(),
            phone: fullPhone || undefined,
            password,
            confirmPassword,
            acceptedTerms: true,
            bloodGroup: bloodGroup || undefined,
            allergies: allergies.trim() || undefined,
            emergencyContactName: emergencyContactName.trim() || undefined,
            emergencyContactPhone: emergencyContactPhone.trim() || undefined,
            medicalNotes: medicalNotes.trim() || undefined,
          }),
        });
        login(data.token, data.user);
        setCreatedUser(data.user);
        setStage('SUCCESS');
      } catch (err: unknown) {
        setError(
          err instanceof Error
            ? err.message
            : 'Registration failed. Please review your details.',
        );
      }
    };

    // Supabase Email OTP Registration (with graceful fallback to LifeLink OTP if Supabase host is unreachable)
    // In Demo Mode (DEMO_MODE=true), skip OTP screen/calls and synchronize the immediate Supabase session directly,
    // falling back to direct LifeLink backend registration if Supabase requires email confirmation.
    if ((demoModeEnabled || verificationMethod === 'EMAIL') && isSupabaseConfigured() && supabase) {
      let fallBackToLocalOtp = false;
      const signupEmail = demoModeEnabled ? email.trim().toLowerCase() : identifier;
      try {
        const redirectUrl =
          typeof window !== 'undefined'
            ? `${window.location.origin}/register`
            : undefined;
        const { data: sbData, error: sbError } = await supabase.auth.signUp({
          email: signupEmail,
          password,
          options: {
            emailRedirectTo: redirectUrl,
            data: registrationMetadata,
          },
        });

        const isAlreadyRegistered =
          (sbError &&
            (sbError.message.toLowerCase().includes('already registered') ||
              sbError.message.toLowerCase().includes('already exists'))) ||
          (sbData?.user &&
            Array.isArray(sbData.user.identities) &&
            sbData.user.identities.length === 0);

        if (isAlreadyRegistered) {
          // Recover / sign in to the existing account if the supplied password matches
          const { data: existingSignIn, error: existingSignInErr } =
            await supabase.auth.signInWithPassword({
              email: signupEmail,
              password,
            });
          if (!existingSignInErr && existingSignIn?.session?.access_token) {
            setPendingSyncToken(existingSignIn.session.access_token);
            try {
              const syncedUser = await syncSupabaseSession(
                existingSignIn.session.access_token,
                registrationMetadata,
              );
              setPendingSyncToken(null);
              setCreatedUser(syncedUser);
              setStage('SUCCESS');
            } catch (syncErr: unknown) {
              setError(
                syncErr instanceof Error
                  ? syncErr.message
                  : 'Signed into your existing account, but LifeLink profile sync failed. Please try again.',
              );
            }
            setLoading(false);
            return;
          }

          const signInMsg = (existingSignInErr?.message || '').toLowerCase();
          if (signInMsg.includes('not confirmed') || signInMsg.includes('email_not_confirmed')) {
            if (demoModeEnabled) {
              await registerViaBackendFallback();
              setLoading(false);
              return;
            }
            setOtpTargetIdentifier(signupEmail);
            setMaskedRecipient(maskEmailAddress(signupEmail));
            setProviderConfigured(true);
            setDeliveryFeedback(
              'This email is already registered but not yet verified. Enter the 6-digit code sent to your email or resend a new code.',
            );
            setMockCode(undefined);
            setUsingLocalOtp(false);
            setStage('OTP');
          } else {
            setError(
              'An account with this email address already exists. Please sign in with your existing password or email OTP.',
            );
          }
          setLoading(false);
          return;
        }

        if (sbError) {
          if (demoModeEnabled) {
            await registerViaBackendFallback();
            setLoading(false);
            return;
          }
          if (isNetworkError(sbError)) {
            fallBackToLocalOtp = true;
          } else {
            setError(sbError.message);
            setLoading(false);
            return;
          }
        } else if (sbData?.session?.access_token) {
          // Email auto-confirmed: sync profile immediately into LifeLink DB
          setPendingSyncToken(sbData.session.access_token);
          try {
            const syncedUser = await syncSupabaseSession(
              sbData.session.access_token,
              registrationMetadata,
            );
            setPendingSyncToken(null);
            setCreatedUser(syncedUser);
            setStage('SUCCESS');
          } catch (syncErr: unknown) {
            setError(
              syncErr instanceof Error
                ? syncErr.message
                : 'Account created, but LifeLink profile sync failed. Please try again without re-registering.',
            );
          }
          setLoading(false);
          return;
        } else if (demoModeEnabled) {
          // Demo Mode: attempt immediate password sign-in when Confirm email is OFF in the demo Supabase project;
          // if Confirm email is ON, fall back to direct LifeLink backend registration.
          const { data: signInData, error: signInErr } =
            await supabase.auth.signInWithPassword({
              email: signupEmail,
              password,
            });
          if (!signInErr && signInData?.session?.access_token) {
            setPendingSyncToken(signInData.session.access_token);
            try {
              const syncedUser = await syncSupabaseSession(
                signInData.session.access_token,
                registrationMetadata,
              );
              setPendingSyncToken(null);
              setCreatedUser(syncedUser);
              setStage('SUCCESS');
            } catch (syncErr: unknown) {
              setError(
                syncErr instanceof Error
                  ? syncErr.message
                  : 'Account created, but LifeLink profile sync failed. Please try again without re-registering.',
              );
            }
            setLoading(false);
            return;
          }
          await registerViaBackendFallback();
          setLoading(false);
          return;
        } else {
          setOtpTargetIdentifier(identifier);
          setMaskedRecipient(maskEmailAddress(identifier));
          setProviderConfigured(true);
          setDeliveryFeedback(
            'Enter the 6-digit verification code sent to your email. You do NOT need to click any link in the email.',
          );
          setMockCode(undefined);
          setUsingLocalOtp(false);
          setStage('OTP');
          setLoading(false);
          return;
        }
      } catch (sbEx: unknown) {
        if (demoModeEnabled) {
          await registerViaBackendFallback();
          setLoading(false);
          return;
        }
        if (isNetworkError(sbEx)) {
          fallBackToLocalOtp = true;
        } else {
          setError(
            sbEx instanceof Error
              ? sbEx.message
              : 'Supabase authentication failed. Please try again.',
          );
          setLoading(false);
          return;
        }
      }

      if (!fallBackToLocalOtp) {
        setLoading(false);
        return;
      }
    }

    if (demoModeEnabled) {
      await registerViaBackendFallback();
      setLoading(false);
      return;
    }

    try {
      setUsingLocalOtp(true);
      const data = await apiFetch('/auth/otp/send', {
        method: 'POST',
        body: JSON.stringify({
          identifier,
          channel: verificationMethod,
          purpose: 'REGISTRATION',
        }),
      });

      setOtpTargetIdentifier(data.identifier || identifier);
      setMaskedRecipient(data.maskedRecipient || identifier);
      setProviderConfigured(Boolean(data.providerConfigured));
      setDeliveryFeedback(data.deliveryFeedback || '');
      setMockCode(data.mockCode);
      setStage('OTP');
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Registration failed. Please review your details.',
      );
    } finally {
      setLoading(false);
    }
  };

  // 2. Resend Registration OTP
  const handleResendOtp = async () => {
    if (!usingLocalOtp && verificationMethod === 'EMAIL' && isSupabaseConfigured() && supabase) {
      try {
        const redirectUrl =
          typeof window !== 'undefined'
            ? `${window.location.origin}/register`
            : undefined;
        const { error: resendError } = await supabase.auth.resend({
          type: 'signup',
          email: otpTargetIdentifier,
          options: {
            emailRedirectTo: redirectUrl,
          },
        });
        if (resendError) {
          const rawMsg = resendError.message.toLowerCase();
          if (rawMsg.includes('rate limit')) {
            setError(
              'Too many resend requests. Please wait a minute before requesting another code.',
            );
          } else {
            setError(resendError.message);
          }
          return { success: false };
        }
        return {
          success: true,
          deliveryFeedback:
            'A new 6-digit verification code has been dispatched to your email. Enter the code below without clicking any link.',
          providerConfigured: true,
        };
      } catch (err: unknown) {
        setError(
          err instanceof Error
            ? err.message
            : 'Failed to resend verification code.',
        );
        return { success: false };
      }
    }

    try {
      setUsingLocalOtp(true);
      const data = await apiFetch('/auth/otp/send', {
        method: 'POST',
        body: JSON.stringify({
          identifier: otpTargetIdentifier,
          channel: verificationMethod,
          purpose: 'REGISTRATION',
        }),
      });
      return {
        success: true,
        deliveryFeedback: data.deliveryFeedback,
        providerConfigured: data.providerConfigured,
        mockCode: data.mockCode,
      };
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Failed to resend verification code.',
      );
      return { success: false };
    }
  };

  // 3. Confirm OTP and Activate Account
  const handleVerifyOtp = async (code: string) => {
    if (loading) return;
    setLoading(true);
    setError('');

    const registrationPayload = {
      name: name.trim(),
      email: email.trim().toLowerCase(),
      phone: fullPhone || undefined,
      password,
      confirmPassword,
      acceptedTerms: true,
      bloodGroup: bloodGroup || undefined,
      allergies: allergies.trim() || undefined,
      emergencyContactName: emergencyContactName.trim() || undefined,
      emergencyContactPhone: emergencyContactPhone.trim() || undefined,
      medicalNotes: medicalNotes.trim() || undefined,
    };

    if (!usingLocalOtp && verificationMethod === 'EMAIL' && isSupabaseConfigured() && supabase) {
      try {
        // If OTP already verified in an earlier attempt and only backend sync failed,
        // retry sync directly instead of re-verifying a consumed OTP.
        let accessToken = pendingSyncToken;
        let verifyError: { message: string } | null = null;

        if (!accessToken) {
          const { data: verifyData, error: otpErr } =
            await supabase.auth.verifyOtp({
              email: otpTargetIdentifier,
              token: code.trim(),
              type: 'signup',
            });
          verifyError = otpErr;
          accessToken = verifyData?.session?.access_token || null;

          // Resilient Fallback: If OTP confirmed the email without returning an access token
          if (!accessToken && !verifyError && verifyData?.user) {
            const { data: signinData, error: signinError } =
              await supabase.auth.signInWithPassword({
                email: otpTargetIdentifier,
                password,
              });
            if (signinData?.session?.access_token) {
              accessToken = signinData.session.access_token;
            } else if (signinError) {
              console.warn(
                '[Supabase Auth] Fallback signInWithPassword notice:',
                signinError.message,
              );
            }
          }
        }

        if (verifyError || !accessToken) {
          let errorMessage =
            'Invalid or expired 6-digit verification code. Please check and try again.';
          if (verifyError) {
            const rawMsg = verifyError.message.toLowerCase();
            if (rawMsg.includes('expired')) {
              errorMessage =
                'The verification code has expired. Please tap "Resend code" to receive a new one.';
            } else if (
              rawMsg.includes('invalid') ||
              rawMsg.includes('token') ||
              rawMsg.includes('otp')
            ) {
              errorMessage =
                'Invalid verification code. Please enter the latest 6-digit code sent to your email.';
            } else {
              errorMessage = verifyError.message;
            }
          }
          setError(errorMessage);
          setLoading(false);
          return;
        }

        // Idempotently sync user profile with LifeLink backend (preserve token if sync fails)
        setPendingSyncToken(accessToken);
        const syncedUser = await syncSupabaseSession(
          accessToken,
          registrationPayload,
        );
        setPendingSyncToken(null);
        setCreatedUser(syncedUser);
        setStage('SUCCESS');
      } catch (syncErr: unknown) {
        const detail =
          syncErr instanceof Error
            ? syncErr.message
            : 'Profile synchronization failed.';
        setError(
          `Email OTP verified, but LifeLink account sync did not complete: ${detail} Tap "Verify & Create Account" to retry without requesting a new OTP.`,
        );
      } finally {
        setLoading(false);
      }
      return;
    }

    try {
      const data = await apiFetch('/auth/otp/verify', {
        method: 'POST',
        body: JSON.stringify({
          identifier: otpTargetIdentifier,
          channel: verificationMethod,
          purpose: 'REGISTRATION',
          code,
          registrationData: registrationPayload,
        }),
      });

      login(data.token, data.user);
      setCreatedUser(data.user);
      setStage('SUCCESS');
    } catch (err: unknown) {
      const errObj = err as { message?: string; remainingAttempts?: number };
      setError(
        errObj?.message || 'Invalid verification code. Please check and try again.',
      );
      if (errObj?.remainingAttempts !== undefined) {
        setRemainingAttempts(errObj.remainingAttempts);
      }
    } finally {
      setLoading(false);
    }
  };

  let stageSlot: React.ReactNode = undefined;
  if (stage === 'OTP') {
    stageSlot = (
      <OtpScreen
        identifier={otpTargetIdentifier}
        channel={verificationMethod}
        purpose="REGISTRATION"
        maskedRecipient={maskedRecipient}
        initialCooldown={60}
        initialExpiresIn={verificationMethod === 'EMAIL' ? 600 : 300}
        providerConfigured={providerConfigured}
        deliveryFeedback={deliveryFeedback}
        mockCode={mockCode}
        onVerify={handleVerifyOtp}
        onResend={handleResendOtp}
        onBackOrChange={() => {
          setStage('FORM');
          setError('');
        }}
        loading={loading}
        error={error}
        remainingAttempts={remainingAttempts}
      />
    );
  } else if (stage === 'SUCCESS') {
    stageSlot = (
      <VerificationSuccess
        userName={createdUser?.name || name}
        role={createdUser?.role || 'PATIENT'}
        verifiedChannel={verificationMethod}
        onProceed={() => navigate('/patient')}
        autoProceedSeconds={3}
      />
    );
  }

  return (
    <SignUpPage
      values={formValues}
      countryCodes={COUNTRY_CODES}
      onChange={handleFieldChange}
      onSubmit={handleInitiateRegistration}
      loading={loading}
      error={error}
      stageSlot={stageSlot}
    />
  );
};

export default Register;
