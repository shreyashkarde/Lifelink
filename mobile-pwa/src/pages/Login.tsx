import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { OtpScreen } from '../components/auth/OtpScreen';
import { LoginPage, type SignInMode } from '../components/ui/sign-in-page';
import { supabase, isSupabaseConfigured } from '../utils/supabaseClient';
import { normalizeUserRole, resolvePostLoginRedirect } from '../utils/roleRouting';

function maskEmailAddress(emailStr: string): string {
  const parts = emailStr.split('@');
  if (parts.length !== 2) return emailStr;
  const name = parts[0];
  const domain = parts[1];
  const visible = name.slice(0, 2);
  return `${visible}***@${domain}`;
}

export const Login: React.FC = () => {
  const { user, login, apiFetch, syncSupabaseSession, demoModeEnabled, loginAsDemo, loginAsGuest } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  // Intended destination preserved from ProtectedRoute (including query string e.g. ?sos=open)
  const fromLocation = (location.state as { from?: { pathname?: string; search?: string } } | null)?.from;
  const destination = fromLocation?.pathname
    ? `${fromLocation.pathname}${fromLocation.search || ''}`
    : undefined;
  const isDriverIntent = Boolean(destination?.startsWith('/driver'));

  const getRedirectForRole = (role: string) => {
    return resolvePostLoginRedirect(role, destination);
  };

  // Auto-redirect if already authenticated (never hijack a Driver login intent to Patient dashboard)
  useEffect(() => {
    if (user && (!isDriverIntent || normalizeUserRole(user.role) === 'DRIVER')) {
      navigate(resolvePostLoginRedirect(user.role, destination), { replace: true });
    }
  }, [user, navigate, destination, isDriverIntent]);

  const [authMode, setAuthMode] = useState<SignInMode>('PASSWORD');

  // OTP / Unverified Email state
  const [otpStage, setOtpStage] = useState<'INPUT' | 'VERIFY'>('INPUT');
  const [otpType, setOtpType] = useState<'LOGIN' | 'SIGNUP_CONFIRM'>('LOGIN');
  const [otpChannel, setOtpChannel] = useState<'EMAIL' | 'PHONE'>('EMAIL');
  const [maskedRecipient, setMaskedRecipient] = useState('');
  const [otpTargetIdentifier, setOtpTargetIdentifier] = useState('');
  const [providerConfigured, setProviderConfigured] = useState(false);
  const [deliveryFeedback, setDeliveryFeedback] = useState('');
  const [mockCode, setMockCode] = useState<string | undefined>();
  const [remainingAttempts, setRemainingAttempts] = useState<number | undefined>();
  const [usingLocalOtp, setUsingLocalOtp] = useState(false);

  // Unverified Supabase email fallback
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const [pendingPassword, setPendingPassword] = useState<string>('');
  const [resendLoading, setResendLoading] = useState(false);

  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');
  const [loading, setLoading] = useState(false);

  // 1. Password Login (Local backend + Supabase signInWithPassword)
  const handlePasswordLogin = async ({
    identifier,
    password,
  }: {
    identifier: string;
    password: string;
  }) => {
    setError('');
    setInfoMessage('');
    setUnverifiedEmail(null);

    const trimmed = identifier.trim();
    if (!trimmed || !password) {
      setError('Email address and password are required.');
      return;
    }

    setLoading(true);

    try {
      const isEmail = trimmed.includes('@');
      const normalizedEmail = trimmed.toLowerCase();
      const payload = isEmail
        ? { email: normalizedEmail, password }
        : { phone: trimmed, password };

      // Attempt backend local password authentication first
      try {
        const data = await apiFetch('/auth/login', {
          method: 'POST',
          body: JSON.stringify(payload),
        });

        login(data.token, data.user);
        navigate(getRedirectForRole(data.user.role), { replace: true });
        return;
      } catch (localErr: unknown) {
        const errObj = localErr as { status?: number; message?: string };

        // Do not fall back when account is suspended/deactivated or rate-limited
        if (errObj?.status === 403 || errObj?.status === 429) {
          throw localErr;
        }

        // Fall back to Supabase Auth password login for email accounts
        if (isEmail && isSupabaseConfigured() && supabase) {
          try {
            const { data: sbData, error: sbError } =
              await supabase.auth.signInWithPassword({
                email: normalizedEmail,
                password,
              });

            if (!sbError && sbData?.session?.access_token) {
              try {
                const syncedUser = await syncSupabaseSession(sbData.session.access_token);
                navigate(getRedirectForRole(syncedUser.role), { replace: true });
                return;
              } catch (syncErr: unknown) {
                setError(
                  syncErr instanceof Error
                    ? syncErr.message
                    : 'Signed in with Supabase, but failed to sync your LifeLink profile. Please try again.',
                );
                return;
              }
            }

            if (sbError) {
              const msg = sbError.message.toLowerCase();
              if (
                msg.includes('not confirmed') ||
                msg.includes('email_not_confirmed') ||
                msg.includes('unverified')
              ) {
                setUnverifiedEmail(normalizedEmail);
                setPendingPassword(password);
                setError(
                  'Your email address has not been verified yet. Request a 6-digit code below to verify your email and sign in.',
                );
                return;
              }
              if (msg.includes('invalid login credentials')) {
                setError(
                  'Invalid email or password. Please check your credentials and try again.',
                );
                return;
              }
              if (!msg.includes('failed to fetch') && !msg.includes('network')) {
                setError(sbError.message);
                return;
              }
            }
          } catch {
            // Supabase network unreachable; preserve backend localErr message below
          }
        }

        throw localErr;
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : 'Invalid email or password. Please check your credentials.';
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  const handleDemoLogin = async (role: 'PATIENT' | 'DRIVER') => {
    if (loading) return;
    setError('');
    setInfoMessage('');
    setLoading(true);
    try {
      const demoUser = await loginAsDemo(role);
      navigate(getRedirectForRole(demoUser.role), { replace: true });
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Unable to start demo session.',
      );
    } finally {
      setLoading(false);
    }
  };

  // 1B. Unverified Supabase Email -> Dispatch Signup Verification Code
  const handleStartEmailVerification = async (targetEmail: string) => {
    if (!isSupabaseConfigured() || !supabase || resendLoading) return;
    setResendLoading(true);
    setError('');
    setInfoMessage('');

    try {
      const redirectUrl =
        typeof window !== 'undefined'
          ? `${window.location.origin}/login`
          : undefined;
      const { error: resendError } = await supabase.auth.resend({
        type: 'signup',
        email: targetEmail,
        options: { emailRedirectTo: redirectUrl },
      });

      if (resendError) {
        const msg = resendError.message.toLowerCase();
        if (msg.includes('rate limit')) {
          setError(
            'Too many verification requests. Please wait a minute before trying again.',
          );
        } else {
          setError(resendError.message);
        }
        return;
      }

      setOtpType('SIGNUP_CONFIRM');
      setOtpChannel('EMAIL');
      setOtpTargetIdentifier(targetEmail);
      setMaskedRecipient(maskEmailAddress(targetEmail));
      setProviderConfigured(true);
      setDeliveryFeedback(
        'Enter the 6-digit verification code sent to your email to activate and sign in to your account.',
      );
      setMockCode(undefined);
      setOtpStage('VERIFY');
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to dispatch email verification code.',
      );
    } finally {
      setResendLoading(false);
    }
  };

  // 2. Initiate Passwordless OTP Login
  const handleRequestLoginOtp = async (identifier: string) => {
    if (loading) return;
    setError('');
    setInfoMessage('');
    setUnverifiedEmail(null);

    const trimmed = identifier.trim();
    if (!trimmed) {
      setError('Please provide your registered email address or mobile number.');
      return;
    }

    setLoading(true);
    const isEmail = trimmed.includes('@');
    const channel = isEmail ? 'EMAIL' : 'PHONE';

    if (isEmail && isSupabaseConfigured() && supabase) {
      let fallBackToLocalOtp = false;
      try {
        const normalizedEmail = trimmed.toLowerCase();
        const redirectUrl =
          typeof window !== 'undefined'
            ? `${window.location.origin}/login`
            : undefined;
        const { error: otpError } = await supabase.auth.signInWithOtp({
          email: normalizedEmail,
          options: {
            shouldCreateUser: false,
            emailRedirectTo: redirectUrl,
          },
        });

        if (otpError) {
          const rawMsg = otpError.message.toLowerCase();
          if (rawMsg.includes('failed to fetch') || rawMsg.includes('network') || (otpError as any).name === 'AuthRetryableFetchError') {
            fallBackToLocalOtp = true;
          } else if (
            rawMsg.includes('signups not allowed') ||
            rawMsg.includes('not found') ||
            rawMsg.includes('user')
          ) {
            setError(
              'No account found for this email address. Please register first.',
            );
          } else if (rawMsg.includes('rate limit')) {
            setError(
              'Too many login attempts. Please wait a minute before requesting another code.',
            );
          } else {
            setError(otpError.message);
          }
          if (!fallBackToLocalOtp) {
            setLoading(false);
            return;
          }
        } else {
          setOtpType('LOGIN');
          setOtpChannel('EMAIL');
          setOtpTargetIdentifier(normalizedEmail);
          setMaskedRecipient(maskEmailAddress(trimmed));
          setProviderConfigured(true);
          setDeliveryFeedback(
            'Enter the 6-digit login code sent to your email. You do NOT need to click any link in the email.',
          );
          setMockCode(undefined);
          setUsingLocalOtp(false);
          setOtpStage('VERIFY');
          setLoading(false);
          return;
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        if (msg.includes('failed to fetch') || msg.includes('network')) {
          fallBackToLocalOtp = true;
        } else {
          setError(
            err instanceof Error ? err.message : 'Failed to dispatch login code.',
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

    try {
      setUsingLocalOtp(true);
      const data = await apiFetch('/auth/otp/send', {
        method: 'POST',
        body: JSON.stringify({
          identifier: trimmed,
          channel,
          purpose: 'LOGIN',
        }),
      });

      setOtpType('LOGIN');
      setOtpChannel(data.channel || channel);
      setOtpTargetIdentifier(data.identifier || trimmed);
      setMaskedRecipient(data.maskedRecipient || trimmed);
      setProviderConfigured(Boolean(data.providerConfigured));
      setDeliveryFeedback(data.deliveryFeedback || '');
      setMockCode(data.mockCode);
      setOtpStage('VERIFY');
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Failed to dispatch login code.',
      );
    } finally {
      setLoading(false);
    }
  };

  // 3. Resend Verification / Login OTP
  const handleResendOtp = async () => {
    if (!usingLocalOtp && otpChannel === 'EMAIL' && isSupabaseConfigured() && supabase) {
      try {
        const redirectUrl =
          typeof window !== 'undefined'
            ? `${window.location.origin}/login`
            : undefined;

        const { error: resendError } =
          otpType === 'SIGNUP_CONFIRM'
            ? await supabase.auth.resend({
                type: 'signup',
                email: otpTargetIdentifier,
                options: { emailRedirectTo: redirectUrl },
              })
            : await supabase.auth.signInWithOtp({
                email: otpTargetIdentifier,
                options: {
                  shouldCreateUser: false,
                  emailRedirectTo: redirectUrl,
                },
              });

        if (resendError) {
          const rawMsg = resendError.message.toLowerCase();
          if (rawMsg.includes('rate limit')) {
            setError(
              'Too many requests. Please wait a minute before requesting another code.',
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
        setError(err instanceof Error ? err.message : 'Failed to resend code.');
        return { success: false };
      }
    }

    try {
      setUsingLocalOtp(true);
      const data = await apiFetch('/auth/otp/send', {
        method: 'POST',
        body: JSON.stringify({
          identifier: otpTargetIdentifier,
          channel: otpChannel,
          purpose: 'LOGIN',
        }),
      });
      return {
        success: true,
        deliveryFeedback: data.deliveryFeedback,
        providerConfigured: data.providerConfigured,
        mockCode: data.mockCode,
      };
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to resend code.');
      return { success: false };
    }
  };

  // 4. Verify OTP (both Login OTP and Signup Confirmation OTP)
  const handleVerifyOtp = async (code: string) => {
    if (loading) return;
    setLoading(true);
    setError('');

    if (!usingLocalOtp && otpChannel === 'EMAIL' && isSupabaseConfigured() && supabase) {
      try {
        const { data: verifyData, error: verifyError } =
          await supabase.auth.verifyOtp({
            email: otpTargetIdentifier,
            token: code.trim(),
            type: otpType === 'SIGNUP_CONFIRM' ? 'signup' : 'email',
          });

        let accessToken = verifyData?.session?.access_token;

        // If signup confirmation succeeded without a session, sign in with held password
        if (
          !accessToken &&
          !verifyError &&
          otpType === 'SIGNUP_CONFIRM' &&
          pendingPassword
        ) {
          const { data: signinData } = await supabase.auth.signInWithPassword({
            email: otpTargetIdentifier,
            password: pendingPassword,
          });
          if (signinData?.session?.access_token) {
            accessToken = signinData.session.access_token;
          }
        }

        if (verifyError || (!accessToken && otpType !== 'SIGNUP_CONFIRM')) {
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
                'Invalid 6-digit code. Please check your email and enter the latest code.';
            } else {
              errorMessage = verifyError.message;
            }
          }
          setError(errorMessage);
          setLoading(false);
          return;
        }

        if (accessToken) {
          const syncedUser = await syncSupabaseSession(accessToken);
          setPendingPassword('');
          setUnverifiedEmail(null);
          navigate(getRedirectForRole(syncedUser.role), { replace: true });
          return;
        }

        // Email verified cleanly, prompt user to finish password sign-in
        setPendingPassword('');
        setUnverifiedEmail(null);
        setOtpStage('INPUT');
        setInfoMessage('Email verified. You can now sign in with your password.');
      } catch (err: unknown) {
        setError(
          err instanceof Error
            ? err.message
            : 'Verification succeeded, but session restoration failed.',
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
          channel: otpChannel,
          purpose: 'LOGIN',
          code,
        }),
      });

      login(data.token, data.user);
      navigate(getRedirectForRole(data.user.role), { replace: true });
    } catch (err: unknown) {
      const errObj = err as { message?: string; remainingAttempts?: number };
      setError(errObj?.message || 'Invalid verification code.');
      if (errObj?.remainingAttempts !== undefined) {
        setRemainingAttempts(errObj.remainingAttempts);
      }
    } finally {
      setLoading(false);
    }
  };

  const otpSlot =
    otpStage === 'VERIFY' ? (
      <OtpScreen
        identifier={otpTargetIdentifier}
        channel={otpChannel}
        purpose={otpType === 'SIGNUP_CONFIRM' ? 'REGISTRATION' : 'LOGIN'}
        maskedRecipient={maskedRecipient}
        initialCooldown={60}
        initialExpiresIn={otpChannel === 'EMAIL' ? 600 : 300}
        providerConfigured={providerConfigured}
        deliveryFeedback={deliveryFeedback}
        mockCode={mockCode}
        onVerify={handleVerifyOtp}
        onResend={handleResendOtp}
        onBackOrChange={() => {
          setOtpStage('INPUT');
          setError('');
        }}
        loading={loading}
        error={error}
        remainingAttempts={remainingAttempts}
      />
    ) : undefined;

  const handleGuestLogin = async () => {
    if (loading) return;
    setError('');
    setInfoMessage('');
    setLoading(true);
    try {
      const guestUser = await loginAsGuest();
      navigate(getRedirectForRole(guestUser.role), { replace: true });
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Unable to start guest session.',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <LoginPage
      authMode={authMode}
      onAuthModeChange={(mode) => {
        setAuthMode(mode);
        setError('');
        setInfoMessage('');
        setUnverifiedEmail(null);
      }}
      onPasswordSubmit={handlePasswordLogin}
      onOtpRequest={handleRequestLoginOtp}
      loading={loading}
      error={error}
      infoMessage={infoMessage}
      unverifiedEmail={unverifiedEmail}
      onResendVerification={handleStartEmailVerification}
      resendLoading={resendLoading}
      demoModeEnabled={demoModeEnabled}
      onDemoLogin={handleDemoLogin}
      onGuestLogin={handleGuestLogin}
      portalContext={isDriverIntent ? 'DRIVER' : 'DEFAULT'}
      otpVerificationSlot={otpSlot}
    />
  );
};

export default Login;
