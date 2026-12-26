'use client';
/* eslint-disable @next/next/no-img-element */
import { useState, useRef, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  KeyRound,
  Smartphone,
  UserPlus,
  Mail,
  Lock,
  User as UserIcon,
  Eye,
  EyeOff,
  Check,
  ShieldCheck,
  Compass,
  Award,
  MapPin,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  LogOut,
} from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';
import ProfileAvatar from '@/components/ProfileAvatar';
import { useLanguage } from '@/lib/LanguageContext';
import { useAuth } from '@/lib/useAuth';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  sendPasswordResetEmail,
  updateProfile,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  type ConfirmationResult,
} from 'firebase/auth';
import { doc, setDoc, getDoc } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';

const googleProvider = new GoogleAuthProvider();

const COUNTRY_CODES = [
  { code: '+91', country: 'IN', label: 'India (+91)' },
  { code: '+1', country: 'US', label: 'USA / Canada (+1)' },
  { code: '+44', country: 'GB', label: 'UK (+44)' },
  { code: '+971', country: 'AE', label: 'UAE (+971)' },
  { code: '+65', country: 'SG', label: 'Singapore (+65)' },
  { code: '+61', country: 'AU', label: 'Australia (+61)' },
  { code: '+49', country: 'DE', label: 'Germany (+49)' },
];

function evaluatePasswordStrength(password: string) {
  const hasMinLen = password.length >= 8;
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasNumberOrSymbol = /[\d\W_]/.test(password);
  const checks = [hasMinLen, hasUpper, hasLower, hasNumberOrSymbol];
  const score = checks.filter(Boolean).length;

  let labelEn = 'Enter a password';
  let labelMr = 'पासवर्ड प्रविष्ट करा';
  let color = 'var(--line)';

  if (password.length > 0) {
    if (score <= 1) {
      labelEn = 'Weak';
      labelMr = 'कमकुवत';
      color = '#ef4444';
    } else if (score === 2) {
      labelEn = 'Fair';
      labelMr = 'ठीक';
      color = '#f59e0b';
    } else if (score === 3) {
      labelEn = 'Good';
      labelMr = 'चांगला';
      color = '#10b981';
    } else {
      labelEn = 'Strong';
      labelMr = 'अतिशय मजबूत';
      color = '#059669';
    }
  }

  return { hasMinLen, hasUpper, hasLower, hasNumberOrSymbol, score, labelEn, labelMr, color };
}

export default function LoginPage() {
  const router = useRouter();
  const { isMr } = useLanguage();
  const { user: currentUser, ready: authReady, logout } = useAuth();

  // Modes: 'password' (Email Sign In), 'phone' (Mobile Number SMS OTP), 'up' (Create Account with Email OTP)
  const [mode, setMode] = useState<'password' | 'phone' | 'up'>('password');

  // Dedicated Forgot Password inline view
  const [forgotView, setForgotView] = useState(false);
  const [resetSentEmail, setResetSentEmail] = useState('');

  // Input fields
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [name, setName] = useState('');
  const [agreePolicy, setAgreePolicy] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [phone, setPhone] = useState('');
  const [countryCode, setCountryCode] = useState('+91');

  // Password visibility toggles
  const [showSignInPw, setShowSignInPw] = useState(false);
  const [showSignUpPw, setShowSignUpPw] = useState(false);

  // Registration OTP step state (mode === 'up')
  const [signUpStep, setSignUpStep] = useState<'form' | 'verify'>('form');
  const [signUpOtpDigits, setSignUpOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [signUpResendTimer, setSignUpResendTimer] = useState(0);
  const [verificationToken, setVerificationToken] = useState<string>('');
  const signUpDigitRefs = useRef<(HTMLInputElement | null)[]>([]);

  // Phone SMS OTP step state (mode === 'phone')
  const [phoneStep, setPhoneStep] = useState<'send' | 'verify'>('send');
  const [phoneOtpDigits, setPhoneOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [phoneResendTimer, setPhoneResendTimer] = useState(0);
  const phoneDigitRefs = useRef<(HTMLInputElement | null)[]>([]);
  const [confirmationResult, setConfirmationResult] = useState<ConfirmationResult | null>(null);
  const recaptchaVerifierRef = useRef<RecaptchaVerifier | null>(null);
  const phoneOtpAbortRef = useRef<AbortController | null>(null);

  // Focus targets for accessibility on view transitions
  const forgotHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const agreeCheckboxRef = useRef<HTMLInputElement | null>(null);

  // Status and messages
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [errAction, setErrAction] = useState<'none' | 'goto-signin' | 'goto-forgot' | 'goto-signup'>('none');
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);

  const pwStrength = useMemo(() => evaluatePasswordStrength(pw), [pw]);

  // Support deep linking: /login?mode=signup | register | up | phone | forgot
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const m = (params.get('mode') || params.get('tab') || '').toLowerCase();
    if (m === 'signup' || m === 'register' || m === 'up' || m === 'create') {
      setMode('up');
      setSignUpStep('form');
      setForgotView(false);
    } else if (m === 'phone' || m === 'mobile') {
      setMode('phone');
      setPhoneStep('send');
      setForgotView(false);
    } else if (m === 'forgot' || m === 'reset') {
      setMode('password');
      setForgotView(true);
    }
  }, []);

  // Countdown timer for registration email OTP
  useEffect(() => {
    if (signUpResendTimer <= 0) return;
    const interval = setInterval(() => {
      setSignUpResendTimer((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [signUpResendTimer]);

  // Countdown timer for phone SMS OTP
  useEffect(() => {
    if (phoneResendTimer <= 0) return;
    const interval = setInterval(() => {
      setPhoneResendTimer((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [phoneResendTimer]);

  // Auto-focus on first digit when entering verification step
  useEffect(() => {
    if (mode === 'up' && signUpStep === 'verify') {
      const t = setTimeout(() => {
        signUpDigitRefs.current[0]?.focus();
      }, 100);
      return () => clearTimeout(t);
    }
  }, [mode, signUpStep]);

  useEffect(() => {
    if (mode === 'phone' && phoneStep === 'verify') {
      const t = setTimeout(() => {
        phoneDigitRefs.current[0]?.focus();
      }, 100);
      return () => clearTimeout(t);
    }
  }, [mode, phoneStep]);

  // Progressive Enhancement: WebOTP API (`OTPCredential`) for SMS verification
  useEffect(() => {
    if (
      mode !== 'phone' ||
      phoneStep !== 'verify' ||
      typeof window === 'undefined' ||
      !('OTPCredential' in window)
    ) {
      return;
    }

    if (phoneOtpAbortRef.current) {
      phoneOtpAbortRef.current.abort();
    }

    const ac = new AbortController();
    phoneOtpAbortRef.current = ac;

    (navigator.credentials as any)
      .get({
        otp: { transport: ['sms'] },
        signal: ac.signal,
      })
      .then((otp: { code?: string } | null) => {
        if (!otp?.code) return;
        const cleaned = otp.code.replace(/\D/g, '').slice(0, 6);
        if (cleaned.length === 6) {
          setPhoneOtpDigits(cleaned.split(''));
          setErr('');
        }
      })
      .catch((webOtpErr: any) => {
        if (webOtpErr?.name !== 'AbortError') {
          console.info('WebOTP notice:', webOtpErr?.message || webOtpErr);
        }
      });

    return () => {
      ac.abort();
      phoneOtpAbortRef.current = null;
    };
  }, [mode, phoneStep]);

  // Focus Forgot Password heading on open
  useEffect(() => {
    if (forgotView) {
      setTimeout(() => forgotHeadingRef.current?.focus(), 60);
    }
  }, [forgotView]);

  // Clean up reCAPTCHA verifier on unmount
  useEffect(() => {
    return () => {
      if (recaptchaVerifierRef.current) {
        try {
          recaptchaVerifierRef.current.clear();
        } catch {}
        recaptchaVerifierRef.current = null;
      }
      if (phoneOtpAbortRef.current) {
        phoneOtpAbortRef.current.abort();
      }
    };
  }, []);

  const clearNotices = () => {
    setErr('');
    setMsg('');
    setErrAction('none');
  };

  const getReturnUrl = () => {
    if (typeof window === 'undefined') return '/account';
    const params = new URLSearchParams(window.location.search);
    const redirect = params.get('redirect') || params.get('next');
    return redirect && redirect.startsWith('/') && !redirect.startsWith('//') ? redirect : '/account';
  };

  async function ensureProfile(uid: string, displayName: string | null) {
    try {
      const ref = doc(db, 'profiles', uid);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          display_name: displayName || 'Pune Explorer',
          role: 'member',
          bio: null,
          profile_visibility: 'public',
          created_at: new Date().toISOString(),
        });
      }
    } catch (profileErr) {
      console.warn('Profile write warning (non-fatal):', profileErr);
    }
  }

  // Segmented digit handlers
  function handleDigitChange(
    index: number,
    value: string,
    digits: string[],
    setDigits: (d: string[]) => void,
    refs: React.MutableRefObject<(HTMLInputElement | null)[]>
  ) {
    const cleaned = value.replace(/\D/g, '');
    if (cleaned.length > 1) {
      // Handle autofill or multi-char paste directly into one box
      const chars = cleaned.slice(0, 6).split('');
      const filled = ['', '', '', '', '', ''];
      for (let i = 0; i < 6; i++) {
        filled[i] = chars[i] || '';
      }
      setDigits(filled);
      setErr('');
      const focusIdx = Math.min(chars.length, 5);
      refs.current[focusIdx]?.focus();
      return;
    }

    const newDigits = [...digits];
    newDigits[index] = cleaned.slice(-1);
    setDigits(newDigits);
    setErr('');

    if (cleaned && index < 5) {
      refs.current[index + 1]?.focus();
    }
  }

  function handleDigitKeyDown(
    index: number,
    e: React.KeyboardEvent<HTMLInputElement>,
    digits: string[],
    refs: React.MutableRefObject<(HTMLInputElement | null)[]>
  ) {
    if (e.key === 'Backspace') {
      if (!digits[index] && index > 0) {
        refs.current[index - 1]?.focus();
      }
    } else if (e.key === 'ArrowLeft' && index > 0) {
      refs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < 5) {
      refs.current[index + 1]?.focus();
    }
  }

  function handleDigitPaste(
    e: React.ClipboardEvent<HTMLElement>,
    setDigits: (d: string[]) => void,
    refs: React.MutableRefObject<(HTMLInputElement | null)[]>
  ) {
    e.preventDefault();
    const pasteData = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasteData) return;

    const newDigits = ['', '', '', '', '', ''];
    for (let i = 0; i < 6; i++) {
      newDigits[i] = pasteData[i] || '';
    }
    setDigits(newDigits);
    setErr('');

    const focusIdx = Math.min(pasteData.length, 5);
    refs.current[focusIdx]?.focus();
  }

  // =========================================================================
  // 1. Password Sign In Submit
  // =========================================================================
  async function handlePasswordSignIn(e: React.FormEvent) {
    e.preventDefault();
    clearNotices();

    if (!agreePolicy) {
      setErr(
        isMr
          ? 'पुढे जाण्यासाठी कृपया गोपनीयता धोरण आणि सेवा अटींशी सहमती दर्शवा.'
          : 'Please tick the checkbox to agree to the Privacy Policy & Terms of Service to proceed.'
      );
      agreeCheckboxRef.current?.focus();
      return;
    }

    if (!auth) {
      setErr(
        isMr
          ? 'फायरबेस ऑथेंटिकेशन कॉन्फिगर केलेले नाही. कृपया नंतर प्रयत्न करा.'
          : 'Authentication service is not configured yet (missing Firebase Web SDK keys).'
      );
      return;
    }

    setBusy(true);
    try {
      try {
        await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence);
      } catch (persistErr) {
        console.warn('Auth persistence notice:', persistErr);
      }

      const cred = await signInWithEmailAndPassword(auth, email.trim(), pw);
      await ensureProfile(cred.user.uid, cred.user.displayName);
      router.push(getReturnUrl());
    } catch (error: any) {
      const code = error?.code ?? '';
      if (
        code === 'auth/user-not-found' ||
        code === 'auth/wrong-password' ||
        code === 'auth/invalid-credential'
      ) {
        setErr(
          isMr
            ? 'ईमेल किंवा पासवर्ड चुकीचा आहे. तुमचे तपशील तपासा किंवा पासवर्ड रीसेट करा.'
            : 'Email or password is incorrect. Check your credentials or click "Forgot password" to reset it.'
        );
        setErrAction('goto-forgot');
      } else if (code === 'auth/too-many-requests') {
        setErr(
          isMr
            ? 'अनेक अयशस्वी प्रयत्न. कृपया काही मिनिटांनी पुन्हा प्रयत्न करा किंवा पासवर्ड रीसेट करा.'
            : 'Too many failed sign-in attempts. Please wait a few minutes or reset your password.'
        );
        setErrAction('goto-forgot');
      } else {
        setErr(error?.message ?? 'Sign in failed. Please try again.');
      }
    } finally {
      setBusy(false);
    }
  }

  // =========================================================================
  // 2. Create Account: Step 1 (Send Email Verification OTP)
  // =========================================================================
  async function handleSendRegisterOtp(e?: React.FormEvent) {
    if (e) e.preventDefault();
    clearNotices();

    if (!agreePolicy) {
      setErr(
        isMr
          ? 'पुढे जाण्यासाठी कृपया गोपनीयता धोरण आणि सेवा अटींशी सहमती दर्शवा.'
          : 'Please tick the checkbox to agree to the Privacy Policy & Terms of Service to proceed.'
      );
      agreeCheckboxRef.current?.focus();
      return;
    }

    if (!name.trim() || name.trim().length < 2) {
      setErr(
        isMr
          ? 'कृपया तुमचे पूर्ण नाव प्रविष्ट करा (किमान २ अक्षरे).'
          : 'Please enter your full name (minimum 2 characters).'
      );
      return;
    }

    if (!email || !email.includes('@')) {
      setErr(isMr ? 'कृपया वैध ईमेल पत्ता प्रविष्ट करा.' : 'Please enter a valid email address.');
      return;
    }

    if (pw.length < 8) {
      setErr(
        isMr
          ? 'तुमच्या खात्याच्या सुरक्षिततेसाठी पासवर्ड किमान ८ अक्षरांचा असावा.'
          : 'For your account security, password must be at least 8 characters.'
      );
      return;
    }

    setBusy(true);
    try {
      const res = await fetch('/api/v1/auth/send-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          name: name.trim(),
          lang: isMr ? 'mr' : 'en',
          purpose: 'register',
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setErr(data.error || 'Failed to dispatch verification code. Please try again.');
        return;
      }

      if (data.verificationToken) {
        setVerificationToken(data.verificationToken);
        try {
          sessionStorage.setItem('ep_reg_token', data.verificationToken);
        } catch {}
      }

      setSignUpStep('verify');
      setSignUpOtpDigits(['', '', '', '', '', '']);
      setSignUpResendTimer(60);
      setMsg(
        isMr
          ? `${email.trim()} वर ६-अंकी ईमेल पडताळणी कोड पाठवला आहे.`
          : `A 6-digit email verification code has been dispatched to ${email.trim()}.`
      );
    } catch (sendErr: any) {
      setErr(sendErr?.message || 'Network error while requesting verification code.');
    } finally {
      setBusy(false);
    }
  }

  // =========================================================================
  // 2b. Create Account: Step 2 (Verify Email OTP & Create Firebase Account)
  // =========================================================================
  async function handleVerifyRegisterOtp(e: React.FormEvent) {
    e.preventDefault();
    clearNotices();

    const code = signUpOtpDigits.join('');
    if (code.length !== 6) {
      setErr(
        isMr
          ? 'कृपया ईमेल पडताळणी कोडचे सर्व ६ अंक प्रविष्ट करा.'
          : 'Please enter all 6 digits of your email verification code.'
      );
      return;
    }

    setBusy(true);
    try {
      const tokenToVerify =
        verificationToken ||
        (typeof window !== 'undefined' ? sessionStorage.getItem('ep_reg_token') || '' : '');

      // Step A: Verify code with secure backend OTP engine (stateless token supported)
      const res = await fetch('/api/v1/auth/verify-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          code,
          name: name.trim(),
          verificationToken: tokenToVerify,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setErr(data.error || 'Invalid or expired verification code.');
        setBusy(false);
        return;
      }

      try {
        sessionStorage.removeItem('ep_reg_token');
      } catch {}

      // Step B: Email verified! Create the authenticated Firebase user
      if (!auth) {
        setErr(
          isMr
            ? 'फायरबेस ऑथेंटिकेशन कॉन्फिगर केलेले नाही.'
            : 'Authentication service is not configured yet (missing Firebase Web SDK keys).'
        );
        return;
      }
      try {
        await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence);
        const { user } = await createUserWithEmailAndPassword(auth, email.trim(), pw);
        if (name.trim()) {
          await updateProfile(user, { displayName: name.trim() });
        }
        await ensureProfile(user.uid, name.trim());
        router.push(getReturnUrl());
      } catch (createErr: any) {
        if (createErr?.code === 'auth/email-already-in-use') {
          setErr(
            isMr
              ? 'या ईमेल पत्त्यावर आधीच खाते अस्तित्वात आहे. कृपया साइन इन टॅबवर जा.'
              : 'An account with this email address already exists. Please switch to the Sign In tab.'
          );
          setErrAction('goto-signin');
          setSignUpStep('form');
        } else {
          setErr(createErr?.message || 'Failed to complete registration.');
        }
      }
    } catch (verifyErr: any) {
      setErr(verifyErr?.message || 'Verification failed. Please check your connection.');
    } finally {
      setBusy(false);
    }
  }

  // =========================================================================
  // 3. Mobile Phone SMS Login: Step 1 (Send SMS OTP via Firebase)
  // =========================================================================
  async function handleSendPhoneOtp(e?: React.FormEvent) {
    if (e) e.preventDefault();
    clearNotices();

    if (!agreePolicy) {
      setErr(
        isMr
          ? 'पुढे जाण्यासाठी कृपया गोपनीयता धोरण आणि सेवा अटींशी सहमती दर्शवा.'
          : 'Please tick the checkbox to agree to the Privacy Policy & Terms of Service to proceed.'
      );
      agreeCheckboxRef.current?.focus();
      return;
    }

    const cleanPhone = phone.replace(/\D/g, '');
    if (countryCode === '+91' && cleanPhone.length !== 10) {
      setErr(
        isMr
          ? 'कृपया वैध १०-अंकी भारतीय मोबाईल क्रमांक प्रविष्ट करा.'
          : 'Please enter a valid 10-digit Indian mobile number.'
      );
      return;
    }
    if (cleanPhone.length < 7 || cleanPhone.length > 15) {
      setErr(isMr ? 'कृपया वैध मोबाईल क्रमांक प्रविष्ट करा.' : 'Please enter a valid mobile phone number.');
      return;
    }

    const fullPhoneNumber = `${countryCode}${cleanPhone}`;

    if (!auth) {
      setErr(
        isMr
          ? 'मोबाईल OTP लॉगिन सेवा सध्या कॉन्फिगर केलेली नाही (Firebase Web SDK की उपलब्ध नाहीत).'
          : 'Phone OTP authentication is not configured in this environment (missing Firebase Web SDK keys).'
      );
      return;
    }

    setBusy(true);
    try {
      // Initialize or reuse reCAPTCHA verifier
      if (!recaptchaVerifierRef.current) {
        recaptchaVerifierRef.current = new RecaptchaVerifier(auth, 'recaptcha-container', {
          size: 'invisible',
          callback: () => {
            // reCAPTCHA solved
          },
          'expired-callback': () => {
            setErr('reCAPTCHA security check expired. Please try sending code again.');
          },
        });
      }

      const confirmation = await signInWithPhoneNumber(auth, fullPhoneNumber, recaptchaVerifierRef.current);
      setConfirmationResult(confirmation);
      setPhoneStep('verify');
      setPhoneOtpDigits(['', '', '', '', '', '']);
      setPhoneResendTimer(60);
      setMsg(
        isMr
          ? `${fullPhoneNumber} वर ६-अंकी SMS पडताळणी कोड पाठवला आहे.`
          : `A 6-digit SMS verification code has been dispatched to ${fullPhoneNumber}.`
      );
    } catch (phoneErr: any) {
      if (recaptchaVerifierRef.current) {
        try {
          recaptchaVerifierRef.current.clear();
        } catch {}
        recaptchaVerifierRef.current = null;
      }

      const code = phoneErr?.code || '';
      if (code === 'auth/operation-not-allowed') {
        setErr(
          'Phone authentication is not enabled yet in Firebase Console. Please enable "Phone" under Firebase Console → Authentication → Sign-in method.'
        );
      } else if (code === 'auth/invalid-phone-number') {
        setErr('Invalid phone number. Please check your country code and mobile digits.');
      } else if (code === 'auth/quota-exceeded') {
        setErr('Daily SMS quota exceeded. You can also sign in with Google or Email.');
      } else if (code === 'auth/too-many-requests') {
        setErr('Too many verification requests. Please wait a moment before trying again.');
      } else {
        setErr(phoneErr?.message || 'Failed to dispatch SMS verification code.');
      }
    } finally {
      setBusy(false);
    }
  }

  // =========================================================================
  // 3b. Mobile Phone SMS Login: Step 2 (Verify SMS OTP)
  // =========================================================================
  async function handleVerifyPhoneOtp(e: React.FormEvent) {
    e.preventDefault();
    clearNotices();

    if (phoneOtpAbortRef.current) {
      phoneOtpAbortRef.current.abort();
      phoneOtpAbortRef.current = null;
    }

    const code = phoneOtpDigits.join('');
    if (code.length !== 6) {
      setErr(
        isMr
          ? 'कृपया SMS पडताळणी कोडचे सर्व ६ अंक प्रविष्ट करा.'
          : 'Please enter all 6 digits of the SMS verification code.'
      );
      return;
    }

    if (!confirmationResult) {
      setErr('Verification session expired. Please request a new SMS code.');
      setPhoneStep('send');
      return;
    }

    setBusy(true);
    try {
      const cred = await confirmationResult.confirm(code);
      await ensureProfile(
        cred.user.uid,
        cred.user.displayName || cred.user.phoneNumber || 'Mobile Explorer'
      );
      router.push(getReturnUrl());
    } catch (verifyErr: any) {
      const code = verifyErr?.code || '';
      if (code === 'auth/invalid-verification-code') {
        setErr('Incorrect SMS code. Please check your text messages and re-enter.');
      } else if (code === 'auth/code-expired') {
        setErr('SMS verification code has expired. Please request a new code.');
      } else {
        setErr(verifyErr?.message || 'Phone verification failed. Please try again.');
      }
    } finally {
      setBusy(false);
    }
  }

  // =========================================================================
  // 4. Google Sign In (Frictionless 1-click OAuth)
  // =========================================================================
  async function googleSignIn() {
    clearNotices();
    if (!auth) {
      setErr(
        isMr
          ? 'Google लॉगिन सेवा सध्या कॉन्फिगर केलेली नाही.'
          : 'Google sign-in is not configured in this environment (missing Firebase Web SDK keys).'
      );
      return;
    }
    setGoogleBusy(true);
    try {
      try {
        await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence);
      } catch {}
      const result = await signInWithPopup(auth, googleProvider);
      await ensureProfile(result.user.uid, result.user.displayName);
      router.push(getReturnUrl());
    } catch (error: any) {
      const code = error?.code ?? '';
      if (code === 'auth/unauthorized-domain') {
        const domain = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
        setErr(
          `Domain "${domain}" is not authorized in Firebase Console. Go to Firebase Console → Authentication → Settings → Authorized domains and add "${domain}".`
        );
      } else if (code === 'auth/popup-blocked') {
        setErr(
          isMr
            ? 'तुमच्या ब्राउझरने Google लॉगिन पॉप-अप ब्लॉक केले आहे. कृपया पॉप-अप अनुमती द्या किंवा ईमेल लॉगिन वापरा.'
            : 'Your browser blocked the Google sign-in popup. Please allow popups for this site or use Email sign-in.'
        );
      } else if (code !== 'auth/popup-closed-by-user') {
        setErr(error?.message ?? 'Google sign-in failed.');
      }
    } finally {
      setGoogleBusy(false);
    }
  }

  // =========================================================================
  // 5. Password Reset Link (Inline Recovery View + Direct Shortcut)
  // =========================================================================
  async function reset(e?: React.FormEvent) {
    if (e) e.preventDefault();
    clearNotices();
    const targetEmail = email.trim();
    if (!targetEmail || !targetEmail.includes('@')) {
      setErr(
        isMr
          ? 'कृपया तुमचा नोंदणीकृत ईमेल पत्ता प्रविष्ट करा.'
          : 'Please enter a valid registered email address.'
      );
      return;
    }

    if (!auth) {
      setErr(
        isMr
          ? 'पासवर्ड रीसेट सेवा सध्या कॉन्फिगर केलेली नाही.'
          : 'Password reset is unavailable (missing Firebase Web SDK keys).'
      );
      return;
    }

    setBusy(true);
    try {
      await sendPasswordResetEmail(auth, targetEmail);
      setResetSentEmail(targetEmail);
      setMsg(
        isMr
          ? `जर ${targetEmail} वर खाते असेल, तर पासवर्ड रीसेट लिंक तुमच्या ईमेलवर पाठवली आहे.`
          : `If ${targetEmail} has an account, a password reset link has been dispatched to your inbox.`
      );
    } catch {
      setResetSentEmail(targetEmail);
      setMsg(
        isMr
          ? `जर ${targetEmail} वर खाते असेल, तर पासवर्ड रीसेट लिंक तुमच्या ईमेलवर पाठवली आहे.`
          : `If ${targetEmail} has an account, a password reset link has been dispatched to your inbox.`
      );
    } finally {
      setBusy(false);
    }
  }

  // Reusable Policy Consent Checkbox
  const renderConsentCheckbox = (idSuffix: string) => (
    <div style={{ margin: '14px 0 18px' }}>
      <label
        htmlFor={`agree-policy-${idSuffix}`}
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          gap: 10,
          fontSize: 12.5,
          color: 'var(--ink)',
          cursor: 'pointer',
          lineHeight: 1.45,
        }}
      >
        <input
          ref={agreeCheckboxRef}
          id={`agree-policy-${idSuffix}`}
          type="checkbox"
          checked={agreePolicy}
          onChange={(e) => {
            setAgreePolicy(e.target.checked);
            if (e.target.checked && err.toLowerCase().includes('privacy policy')) {
              setErr('');
            }
          }}
          style={{
            marginTop: 2,
            accentColor: '#059669',
            width: 18,
            height: 18,
            cursor: 'pointer',
            flexShrink: 0,
          }}
        />
        <span>
          {isMr ? 'मी एक्सप्लोर पुणेचे ' : 'I agree to the '}
          <Link
            href="/privacy"
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: 'var(--primary)', fontWeight: 700, textDecoration: 'underline' }}
          >
            {isMr ? 'गोपनीयता धोरण' : 'Privacy Policy'}
          </Link>
          {isMr ? ', ' : ', '}
          <Link
            href="/terms"
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: 'var(--primary)', fontWeight: 700, textDecoration: 'underline' }}
          >
            {isMr ? 'सेवा अटी' : 'Terms of Service'}
          </Link>
          {isMr ? ' आणि ' : ' and '}
          <Link
            href="/cookies"
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: 'var(--primary)', fontWeight: 700, textDecoration: 'underline' }}
          >
            {isMr ? 'कुकी धोरण' : 'Cookie Policy'}
          </Link>
          {isMr ? ' मान्य करतो.' : ' of ExplorePune.'}
        </span>
      </label>
    </div>
  );

  // Reusable Alert Banner with Contextual Recovery Actions
  const renderStatusBanners = () => (
    <>
      {err && (
        <div
          className="note err"
          role="alert"
          style={{
            marginBottom: 16,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            borderRadius: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
            <AlertCircle size={17} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
            <span>{err}</span>
          </div>
          {errAction === 'goto-signin' && (
            <button
              type="button"
              onClick={() => {
                setMode('password');
                clearNotices();
              }}
              style={{
                alignSelf: 'flex-start',
                background: 'rgba(153, 27, 27, 0.1)',
                border: '1px solid rgba(153, 27, 27, 0.25)',
                borderRadius: 8,
                padding: '4px 10px',
                fontSize: 12,
                fontWeight: 700,
                color: 'inherit',
                cursor: 'pointer',
              }}
            >
              {isMr ? 'साइन इन वर जा →' : 'Switch to Sign In →'}
            </button>
          )}
          {errAction === 'goto-forgot' && (
            <button
              type="button"
              onClick={() => {
                setForgotView(true);
                clearNotices();
              }}
              style={{
                alignSelf: 'flex-start',
                background: 'rgba(153, 27, 27, 0.1)',
                border: '1px solid rgba(153, 27, 27, 0.25)',
                borderRadius: 8,
                padding: '4px 10px',
                fontSize: 12,
                fontWeight: 700,
                color: 'inherit',
                cursor: 'pointer',
              }}
            >
              {isMr ? 'पासवर्ड रीसेट करा →' : 'Reset your password →'}
            </button>
          )}
        </div>
      )}
      {msg && (
        <div
          className="note"
          role="status"
          style={{
            marginBottom: 16,
            display: 'flex',
            alignItems: 'flex-start',
            gap: 8,
            background: 'var(--sage-bg)',
            color: 'var(--sage-ink)',
            borderColor: 'var(--sage-border)',
            borderRadius: 12,
          }}
        >
          <CheckCircle2 size={17} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
          <span>{msg}</span>
        </div>
      )}
    </>
  );

  // If already logged in, display clean account card rather than redundant empty login form
  if (authReady && currentUser && !busy && !googleBusy) {
    return (
      <main className="auth-split-shell" style={{ maxWidth: 560, paddingTop: 56 }}>
        <div
          className="panel modal-card"
          style={{
            textAlign: 'center',
            padding: '36px 28px',
            borderRadius: 20,
            boxShadow: 'var(--shadow-xl)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 14 }}>
            <ProfileAvatar
              photoUrl={currentUser.photoURL || (typeof window !== 'undefined' ? localStorage.getItem(`explore_pune_avatar_${currentUser.uid}`) : null)}
              name={currentUser.displayName}
              email={currentUser.email}
              size={76}
            />
          </div>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '4px 12px',
              borderRadius: 999,
              background: 'var(--primary-light)',
              color: 'var(--primary)',
              border: '1px solid var(--primary-border)',
              fontSize: 12,
              fontWeight: 700,
              marginBottom: 10,
            }}
          >
            <CheckCircle2 size={14} />
            <span>{isMr ? 'तुम्ही आधीच लॉगिन आहात' : 'Already Signed In'}</span>
          </div>
          <h1 style={{ fontSize: 24, margin: '4px 0 6px', fontWeight: 800 }}>
            {currentUser.displayName || currentUser.email || currentUser.phoneNumber || 'Pune Explorer'}
          </h1>
          <p style={{ color: 'var(--muted)', fontSize: 14, margin: '0 0 24px' }}>
            {currentUser.email || currentUser.phoneNumber}
          </p>
          <div style={{ display: 'grid', gap: 10 }}>
            <Link href={getReturnUrl()} className="btn" style={{ justifyContent: 'center', padding: '12px 18px' }}>
              {isMr ? 'माझ्या खात्यावर जा →' : 'Continue to My Account →'}
            </Link>
            <Link href="/" className="btn outline" style={{ justifyContent: 'center', padding: '11px 18px' }}>
              {isMr ? 'पुणे एक्सप्लोर करणे सुरू ठेवा' : 'Explore Pune Destinations'}
            </Link>
            <button
              type="button"
              onClick={() => logout()}
              style={{
                marginTop: 6,
                background: 'none',
                border: 0,
                color: '#dc2626',
                fontSize: 13,
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                padding: 8,
              }}
            >
              <LogOut size={14} />
              <span>{isMr ? 'दुसऱ्या खात्याने लॉगिन करण्यासाठी साइन आउट करा' : 'Sign out to switch accounts'}</span>
            </button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="auth-split-shell">
      {/* Invisible reCAPTCHA container for Firebase Phone Authentication */}
      <div id="recaptcha-container" />

      <div className="auth-split-grid">
        {/* =========================================================================
            LEFT SHOWCASE COLUMN: Heritage Story, Value Propositions & Trust
            ========================================================================= */}
        <aside className="auth-showcase-panel" aria-label="Explore Pune Member Benefits">
          <img
            src="/images/places/sinhagad-fort.jpg"
            alt=""
            aria-hidden="true"
            className="auth-showcase-bg-img"
          />
          <div className="auth-showcase-overlay" aria-hidden="true" />

          <div className="auth-showcase-content">
            <div>
              <div className="auth-showcase-pill">
                <Compass size={14} />
                <span>
                  {isMr ? 'एक्सप्लोर पुणे वारसा सदस्यत्व' : 'Explore Pune Explorer Pass'}
                </span>
              </div>

              <h2
                style={{
                  fontSize: 28,
                  lineHeight: 1.2,
                  fontWeight: 800,
                  margin: '18px 0 12px',
                  color: '#ffffff',
                  letterSpacing: '-0.02em',
                }}
              >
                {isMr
                  ? 'पुण्याचा ऐतिहासिक वारसा आणि सह्याद्री ट्रेल्स अनुभवा'
                  : 'Save Places, Plan Trips & Track Your Pune Travels'}
              </h2>

              <p style={{ fontSize: 14.5, lineHeight: 1.6, color: '#cbd5e1', margin: '0 0 24px' }}>
                {isMr
                  ? 'तुमचे आवडते किल्ले सेव्ह करा, वैयक्तिक प्रवास वेळापत्रक तयार करा आणि एक्सप्लोरर पदके मिळवा.'
                  : 'Create a free account to save landmarks, build custom day itineraries, and track your visits across Pune district.'}
              </p>

              <ul className="auth-showcase-benefits">
                <li className="auth-showcase-benefit">
                  <div className="auth-showcase-benefit-icon" aria-hidden="true">
                    <MapPin size={17} />
                  </div>
                  <div>
                    <div style={{ fontSize: 13.5, fontWeight: 700, color: '#ffffff' }}>
                      {isMr ? 'स्मार्ट प्रवास वेळापत्रक व PDF' : 'Smart Trip Planner & Offline PDFs'}
                    </div>
                    <div style={{ fontSize: 12.5, color: '#cbd5e1', marginTop: 2, lineHeight: 1.4 }}>
                      {isMr
                        ? 'पुणे मेट्रो, PMPML बस वेळापत्रक आणि QR कोड नकाशा डाउनलोड करा.'
                        : 'Save multi-stop itineraries with live Pune Metro & PMPML transit routes.'}
                    </div>
                  </div>
                </li>

                <li className="auth-showcase-benefit">
                  <div className="auth-showcase-benefit-icon" aria-hidden="true">
                    <Award size={17} />
                  </div>
                  <div>
                    <div style={{ fontSize: 13.5, fontWeight: 700, color: '#ffffff' }}>
                      {isMr ? '३०+ पुणेकर पदके व प्रमाणपत्र' : 'Explorer Passport & 30+ Badges'}
                    </div>
                    <div style={{ fontSize: 12.5, color: '#cbd5e1', marginTop: 2, lineHeight: 1.4 }}>
                      {isMr
                        ? 'किल्ले व वाड्यांना भेटी नोंदवून अधिकृत डिजिटल पदके जिंका.'
                        : 'Log visits at Sahyadri forts and Peshwa wadas to unlock collectible medals.'}
                    </div>
                  </div>
                </li>

                <li className="auth-showcase-benefit">
                  <div className="auth-showcase-benefit-icon" aria-hidden="true">
                    <ShieldCheck size={17} />
                  </div>
                  <div>
                    <div style={{ fontSize: 13.5, fontWeight: 700, color: '#ffffff' }}>
                      {isMr ? 'समुदाय प्रवास कथा व सुरक्षा' : 'Trusted Community & DPDP 2023 Security'}
                    </div>
                    <div style={{ fontSize: 12.5, color: '#cbd5e1', marginTop: 2, lineHeight: 1.4 }}>
                      {isMr
                        ? 'फोटो शेअर करा, अनुभव लिहा आणि OTP व Google सुरक्षेचा वापर करा.'
                        : 'Share field stories, verify reviews, and manage your privacy with one tap.'}
                    </div>
                  </div>
                </li>
              </ul>
            </div>

            <div className="auth-showcase-footer">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <BrandLogo size={36} withBadge alt="Explore Pune Crest" />
                <div>
                  <div style={{ fontSize: 12.5, fontWeight: 800, color: '#ffffff' }}>
                    Explore Pune
                  </div>
                  <div style={{ fontSize: 11, color: '#94a3b8' }}>
                    {isMr ? '१९२ प्रमाणित ऐतिहासिक स्थळे' : '192 Verified Heritage Sites'}
                  </div>
                </div>
              </div>
              <div
                style={{
                  fontSize: 11.5,
                  fontWeight: 700,
                  color: '#6ee7b7',
                  background: 'rgba(16, 185, 129, 0.16)',
                  border: '1px solid rgba(52, 211, 153, 0.3)',
                  padding: '4px 10px',
                  borderRadius: 999,
                }}
              >
                {isMr ? '१००% मोफत सदस्यत्व' : 'Free Forever'}
              </div>
            </div>
          </div>
        </aside>

        {/* =========================================================================
            RIGHT INTERACTIVE AUTH CARD
            ========================================================================= */}
        <section className="auth-form-panel" aria-labelledby="auth-main-heading">
          {/* Header with Official Logo */}
          <div style={{ textAlign: 'center', marginBottom: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 10 }}>
              <BrandLogo size={58} withBadge alt="Explore Pune Official Logo" />
            </div>
            <h1
              id="auth-main-heading"
              ref={forgotView ? forgotHeadingRef : undefined}
              tabIndex={-1}
              style={{ fontSize: 23, margin: '0 0 6px', color: 'var(--ink)', fontWeight: 800, outline: 'none' }}
            >
              {forgotView
                ? isMr
                  ? 'पासवर्ड रीसेट करा'
                  : 'Reset Your Password'
                : mode === 'password'
                ? isMr
                  ? 'पुन्हा स्वागत आहे'
                  : 'Welcome Back'
                : mode === 'phone'
                ? isMr
                  ? 'मोबाईल क्रमांकाने लॉगिन'
                  : 'Mobile Number Sign In'
                : signUpStep === 'verify'
                ? isMr
                  ? 'ईमेल कोड तपासा'
                  : 'Verify Your Email'
                : isMr
                ? 'नवीन खाते तयार करा'
                : 'Create Verified Account'}
            </h1>
            <p style={{ color: 'var(--muted)', fontSize: 13.5, margin: 0, lineHeight: 1.45 }}>
              {forgotView
                ? isMr
                  ? 'तुमच्या खात्याशी जोडलेला ईमेल प्रविष्ट करा'
                  : "Enter your email and we'll send a password reset link"
                : mode === 'password'
                ? isMr
                  ? 'तुमच्या ईमेल आणि पासवर्डसह साइन इन करा'
                  : 'Sign in with your email and password'
                : mode === 'phone'
                ? isMr
                  ? 'SMS पडताळणी कोडद्वारे सुरक्षितपणे साइन इन करा'
                  : 'Sign in securely with an SMS verification code'
                : signUpStep === 'verify'
                ? isMr
                  ? `नोंदणी पूर्ण करण्यासाठी ${email} वर पाठवलेला ६-अंकी कोड टाका`
                  : `Enter the 6-digit code sent to ${email} to complete registration`
                : isMr
                ? 'ईमेल पडताळणीसह एक्सप्लोर पुणेवर सुरक्षित खाते उघडा'
                : 'Sign up with verified email security for Explore Pune'}
            </p>
          </div>

          {/* =========================================================================
              DEDICATED FORGOT PASSWORD VIEW
              ========================================================================= */}
          {forgotView ? (
            <form onSubmit={reset} aria-label="Reset Password Form">
              <div className="auth-field">
                <label htmlFor="forgot-email">
                  {isMr ? 'नोंदणीकृत ईमेल पत्ता' : 'Registered Email Address'}
                </label>
                <div className="auth-input-wrap">
                  <span className="auth-input-icon" aria-hidden="true">
                    <Mail size={17} />
                  </span>
                  <input
                    id="forgot-email"
                    name="email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    required
                    autoComplete="username"
                    spellCheck={false}
                    autoCorrect="off"
                    autoCapitalize="none"
                    enterKeyHint="done"
                  />
                </div>
              </div>

              {renderStatusBanners()}

              {resetSentEmail && (
                <p style={{ fontSize: 12.5, color: 'var(--muted)', margin: '0 0 16px', lineHeight: 1.5 }}>
                  {isMr
                    ? 'टीप: ईमेल इनबॉक्समध्ये न दिसल्यास कृपया Spam / Promotions फोल्डर तपासा.'
                    : "Tip: Don't see the email? Check your Spam or Promotions folder, or verify the spelling above."}
                </p>
              )}

              <button
                type="submit"
                className="btn"
                disabled={busy}
                style={{ width: '100%', minHeight: 48, justifyContent: 'center', fontSize: 14.5 }}
              >
                {busy
                  ? isMr
                    ? 'लिंक पाठवत आहे…'
                    : 'Sending Reset Link…'
                  : resetSentEmail
                  ? isMr
                    ? 'पुन्हा रीसेट लिंक पाठवा'
                    : 'Resend Password Reset Link'
                  : isMr
                  ? 'पासवर्ड रीसेट लिंक पाठवा →'
                  : 'Send Password Reset Link →'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setForgotView(false);
                  setResetSentEmail('');
                  clearNotices();
                }}
                style={{
                  marginTop: 16,
                  width: '100%',
                  background: 'transparent',
                  border: 0,
                  padding: 8,
                  color: 'var(--primary)',
                  fontSize: 13.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                }}
              >
                <ArrowLeft size={15} />
                <span>{isMr ? 'साइन इन कडे परत जा' : 'Back to Sign In'}</span>
              </button>
            </form>
          ) : (
            <>
              {/* 3-Tab Authentication Switcher */}
              <div
                style={{
                  display: 'flex',
                  background: 'var(--line-light)',
                  padding: 4,
                  borderRadius: 12,
                  marginBottom: 18,
                  gap: 4,
                }}
                role="tablist"
                aria-label="Authentication Options"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'password'}
                  onClick={() => {
                    setMode('password');
                    clearNotices();
                  }}
                  style={{
                    flex: 1,
                    padding: '10px 6px',
                    border: 0,
                    borderRadius: 9,
                    background: mode === 'password' ? 'var(--primary)' : 'transparent',
                    color: mode === 'password' ? '#ffffff' : 'var(--ink-secondary)',
                    fontWeight: 700,
                    fontSize: 12.5,
                    cursor: 'pointer',
                    boxShadow: mode === 'password' ? 'var(--shadow-sm)' : 'none',
                    transition: 'all 0.15s ease',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 5,
                  }}
                >
                  <KeyRound size={14} aria-hidden="true" />
                  {isMr ? <span>लॉगिन</span> : <span>Sign In</span>}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'phone'}
                  onClick={() => {
                    setMode('phone');
                    setPhoneStep('send');
                    clearNotices();
                  }}
                  style={{
                    flex: 1,
                    padding: '10px 6px',
                    border: 0,
                    borderRadius: 9,
                    background: mode === 'phone' ? 'var(--primary)' : 'transparent',
                    color: mode === 'phone' ? '#ffffff' : 'var(--ink-secondary)',
                    fontWeight: 700,
                    fontSize: 12.5,
                    cursor: 'pointer',
                    boxShadow: mode === 'phone' ? 'var(--shadow-sm)' : 'none',
                    transition: 'all 0.15s ease',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 5,
                  }}
                >
                  <Smartphone size={14} aria-hidden="true" />
                  {isMr ? <span>मोबाईल</span> : <span>Mobile</span>}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'up'}
                  onClick={() => {
                    setMode('up');
                    setSignUpStep('form');
                    clearNotices();
                  }}
                  style={{
                    flex: 1,
                    padding: '10px 6px',
                    border: 0,
                    borderRadius: 9,
                    background: mode === 'up' ? 'var(--primary)' : 'transparent',
                    color: mode === 'up' ? '#ffffff' : 'var(--ink-secondary)',
                    fontWeight: 700,
                    fontSize: 12.5,
                    cursor: 'pointer',
                    boxShadow: mode === 'up' ? 'var(--shadow-sm)' : 'none',
                    transition: 'all 0.15s ease',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 5,
                  }}
                >
                  <UserPlus size={14} aria-hidden="true" />
                  {isMr ? <span>नोंदणी</span> : <span>Register</span>}
                </button>
              </div>

              {/* 1-Click Google OAuth Sign-In */}
              <button
                type="button"
                onClick={googleSignIn}
                disabled={googleBusy || busy}
                className="auth-google-btn"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                  />
                </svg>
                <span>
                  {googleBusy
                    ? isMr
                      ? 'Google शी जोडत आहे…'
                      : 'Connecting to Google…'
                    : isMr
                    ? 'Google सह पुढे जा'
                    : 'Continue with Google'}
                </span>
              </button>
              <p style={{ margin: '7px 0 0', fontSize: 11, color: 'var(--muted)', textAlign: 'center', lineHeight: 1.45 }}>
                {isMr ? 'Google द्वारे लॉगिन करून तुम्ही आमचे ' : 'By continuing with Google, you agree to our '}
                <Link href="/privacy" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--primary)', fontWeight: 600 }}>
                  {isMr ? 'गोपनीयता धोरण' : 'Privacy Policy'}
                </Link>
                {', '}
                <Link href="/terms" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--primary)', fontWeight: 600 }}>
                  {isMr ? 'सेवा अटी' : 'Terms'}
                </Link>
                {isMr ? ' आणि ' : ' & '}
                <Link href="/cookies" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--primary)', fontWeight: 600 }}>
                  {isMr ? 'कुकी धोरण' : 'Cookies'}
                </Link>
                {isMr ? ' मान्य करता.' : '.'}
              </p>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  margin: '16px 0',
                  color: 'var(--muted)',
                  fontSize: 11,
                  letterSpacing: '0.05em',
                  fontWeight: 700,
                }}
              >
                <div style={{ flex: 1, height: 1, background: 'var(--line)' }} />
                <span>
                  {mode === 'password'
                    ? isMr
                      ? 'किंवा ईमेल आणि पासवर्ड'
                      : 'OR WITH EMAIL & PASSWORD'
                    : mode === 'phone'
                    ? isMr
                      ? 'किंवा मोबाईल क्रमांक'
                      : 'OR WITH MOBILE PHONE'
                    : isMr
                    ? 'किंवा नवीन खाते तयार करा'
                    : 'OR CREATE VERIFIED ACCOUNT'}
                </span>
                <div style={{ flex: 1, height: 1, background: 'var(--line)' }} />
              </div>

              {/* =========================================================================
                  MODE 1: EMAIL & PASSWORD SIGN IN
                  ========================================================================= */}
              {mode === 'password' && (
                <form onSubmit={handlePasswordSignIn} aria-label="Sign In Form">
                  <div className="auth-field">
                    <label htmlFor="signin-email">
                      {isMr ? 'ईमेल पत्ता' : 'Email Address'}
                    </label>
                    <div className="auth-input-wrap">
                      <span className="auth-input-icon" aria-hidden="true">
                        <Mail size={17} />
                      </span>
                      <input
                        id="signin-email"
                        name="email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        required
                        autoComplete="username"
                        spellCheck={false}
                        autoCorrect="off"
                        autoCapitalize="none"
                        enterKeyHint="next"
                      />
                    </div>
                  </div>

                  <div className="auth-field">
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: 6,
                      }}
                    >
                      <label htmlFor="signin-password" style={{ marginBottom: 0 }}>
                        {isMr ? 'पासवर्ड' : 'Password'}
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setForgotView(true);
                          clearNotices();
                        }}
                        style={{
                          background: 'none',
                          border: 0,
                          padding: 0,
                          fontSize: 12,
                          color: 'var(--primary)',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {isMr ? 'पासवर्ड विसरलात?' : 'Forgot password?'}
                      </button>
                    </div>
                    <div className="auth-input-wrap">
                      <span className="auth-input-icon" aria-hidden="true">
                        <Lock size={17} />
                      </span>
                      <input
                        id="signin-password"
                        name="password"
                        type={showSignInPw ? 'text' : 'password'}
                        value={pw}
                        onChange={(e) => setPw(e.target.value)}
                        placeholder="••••••••"
                        required
                        minLength={6}
                        autoComplete="current-password"
                        enterKeyHint="done"
                        className="has-right-btn"
                      />
                      <button
                        type="button"
                        className="auth-password-toggle"
                        aria-pressed={showSignInPw}
                        aria-label={showSignInPw ? 'Hide password' : 'Show password'}
                        aria-describedby="signin-pw-toggle-warn"
                        onClick={() => setShowSignInPw((prev) => !prev)}
                      >
                        {showSignInPw ? <EyeOff size={17} /> : <Eye size={17} />}
                      </button>
                      <span id="signin-pw-toggle-warn" className="visually-hidden">
                        Warning: this will display your password on the screen.
                      </span>
                    </div>
                  </div>

                  {/* Keep me signed in */}
                  <div style={{ margin: '10px 0 4px' }}>
                    <label
                      htmlFor="remember-me-toggle"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 8,
                        fontSize: 12.5,
                        fontWeight: 600,
                        color: 'var(--ink-secondary)',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        id="remember-me-toggle"
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        style={{
                          accentColor: '#059669',
                          width: 16,
                          height: 16,
                          cursor: 'pointer',
                        }}
                      />
                      <span>{isMr ? 'मला साइन इन ठेवा' : 'Keep me signed in on this device'}</span>
                    </label>
                  </div>

                  {renderConsentCheckbox('signin')}
                  {renderStatusBanners()}

                  <button
                    type="submit"
                    className="btn"
                    disabled={busy}
                    style={{
                      width: '100%',
                      minHeight: 48,
                      padding: '12px',
                      fontSize: 14.5,
                      justifyContent: 'center',
                      cursor: busy ? 'wait' : 'pointer',
                    }}
                  >
                    {busy
                      ? isMr
                        ? 'साइन इन होत आहे…'
                        : 'Signing In…'
                      : isMr
                      ? 'ExplorePune वर साइन इन करा'
                      : 'Sign In to ExplorePune'}
                  </button>

                  <div style={{ textAlign: 'center', marginTop: 16, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>
                      {isMr ? 'खाते नाही? ' : "Don't have an account? "}
                      <button
                        type="button"
                        onClick={() => {
                          setMode('up');
                          setSignUpStep('form');
                          clearNotices();
                        }}
                        style={{
                          background: 'none',
                          border: 0,
                          padding: 0,
                          color: 'var(--primary)',
                          fontWeight: 700,
                          cursor: 'pointer',
                          textDecoration: 'underline',
                        }}
                      >
                        {isMr ? 'नवीन खाते तयार करा' : 'Create verified account'}
                      </button>
                    </p>
                    <p style={{ margin: 0, fontSize: 12.5, color: 'var(--muted)' }}>
                      {isMr ? 'मोबाईलने लॉगिन करायचे? ' : 'Prefer mobile sign-in? '}
                      <button
                        type="button"
                        onClick={() => {
                          setMode('phone');
                          setPhoneStep('send');
                          clearNotices();
                        }}
                        style={{
                          background: 'none',
                          border: 0,
                          padding: 0,
                          color: 'var(--primary)',
                          fontWeight: 700,
                          cursor: 'pointer',
                          textDecoration: 'underline',
                        }}
                      >
                        {isMr ? 'मोबाईल क्रमांक वापरा' : 'Use Mobile Number'}
                      </button>
                    </p>
                  </div>
                </form>
              )}

              {/* =========================================================================
                  MODE 2: MOBILE NUMBER LOGIN WITH SMS OTP
                  ========================================================================= */}
              {mode === 'phone' && (
                <div>
                  <nav className="auth-step-tracker" aria-label="Mobile sign-in progress">
                    <span
                      aria-current={phoneStep === 'send' ? 'step' : undefined}
                      style={{
                        color: phoneStep === 'send' ? 'var(--primary)' : 'var(--success)',
                      }}
                    >
                      {phoneStep === 'verify' ? '✓ 1. Number' : '1. Phone Number'}
                    </span>
                    <span style={{ color: 'var(--muted)' }}>/</span>
                    <span
                      aria-current={phoneStep === 'verify' ? 'step' : undefined}
                      style={{
                        color: phoneStep === 'verify' ? 'var(--primary)' : 'var(--muted)',
                      }}
                    >
                      2. Verify SMS OTP
                    </span>
                  </nav>

                  {phoneStep === 'send' ? (
                    <form onSubmit={handleSendPhoneOtp} aria-label="Mobile Sign In Form">
                      <div className="auth-field">
                        <label htmlFor="mobile-phone-input">
                          {isMr ? 'मोबाईल फोन क्रमांक' : 'Mobile Phone Number'}
                        </label>
                        <span id="mobile-phone-hint" className="auth-input-hint">
                          {isMr
                            ? 'आम्ही या क्रमांकावर ६-अंकी SMS पडताळणी कोड पाठवू.'
                            : 'We will send a 6-digit SMS verification code to this number.'}
                        </span>
                        <div style={{ display: 'flex', gap: 8 }}>
                          <select
                            id="country-code-select"
                            aria-label="Country Code"
                            value={countryCode}
                            onChange={(e) => setCountryCode(e.target.value)}
                            style={{
                              width: 112,
                              minHeight: 48,
                              padding: '10px 8px',
                              borderRadius: 10,
                              border: '1.5px solid var(--line)',
                              background: 'var(--input)',
                              color: 'var(--ink)',
                              fontSize: 13.5,
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            {COUNTRY_CODES.map((c) => (
                              <option key={c.code} value={c.code}>
                                {c.code} ({c.country})
                              </option>
                            ))}
                          </select>
                          <div className="auth-input-wrap" style={{ flex: 1 }}>
                            <span className="auth-input-icon" aria-hidden="true">
                              <Smartphone size={17} />
                            </span>
                            <input
                              id="mobile-phone-input"
                              name="tel"
                              type="tel"
                              inputMode="numeric"
                              value={phone}
                              onChange={(e) => setPhone(e.target.value)}
                              placeholder="e.g. 9876543210"
                              required
                              autoComplete="tel-national"
                              enterKeyHint="done"
                              aria-describedby="mobile-phone-hint"
                            />
                          </div>
                        </div>
                      </div>

                      {renderConsentCheckbox('phone')}
                      {renderStatusBanners()}

                      <button
                        type="submit"
                        className="btn"
                        disabled={busy}
                        style={{
                          width: '100%',
                          minHeight: 48,
                          padding: '12px',
                          fontSize: 14.5,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 8,
                          cursor: busy ? 'wait' : 'pointer',
                        }}
                      >
                        {busy
                          ? isMr
                            ? 'SMS कोड पाठवत आहे…'
                            : 'Sending SMS Code…'
                          : isMr
                          ? 'SMS पडताळणी कोड पाठवा →'
                          : 'Send SMS Verification Code →'}
                      </button>

                      <div style={{ textAlign: 'center', marginTop: 16 }}>
                        <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>
                          {isMr ? 'ईमेल लॉगिन वापरायचे? ' : 'Prefer email sign-in? '}
                          <button
                            type="button"
                            onClick={() => {
                              setMode('password');
                              clearNotices();
                            }}
                            style={{
                              background: 'none',
                              border: 0,
                              padding: 0,
                              color: 'var(--primary)',
                              fontWeight: 700,
                              cursor: 'pointer',
                              textDecoration: 'underline',
                            }}
                          >
                            {isMr ? 'पासवर्डने साइन इन करा' : 'Sign In with Password'}
                          </button>
                        </p>
                      </div>
                    </form>
                  ) : (
                    /* Phone Step 2: Enter 6-digit SMS OTP */
                    <form onSubmit={handleVerifyPhoneOtp} aria-label="Verify SMS OTP Form">
                      <div
                        style={{
                          background: 'var(--primary-light)',
                          border: '1px solid var(--primary-border)',
                          borderRadius: 10,
                          padding: '11px 14px',
                          marginBottom: 18,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                        }}
                      >
                        <div style={{ fontSize: 13, color: 'var(--primary)' }}>
                          <span>{isMr ? 'SMS पाठवला: ' : 'SMS sent to '}</span>
                          <strong>
                            {countryCode} {phone}
                          </strong>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setPhoneStep('send');
                            clearNotices();
                          }}
                          style={{
                            background: 'none',
                            border: 0,
                            color: 'var(--primary)',
                            fontSize: 12,
                            fontWeight: 700,
                            cursor: 'pointer',
                            textDecoration: 'underline',
                            marginLeft: 8,
                            flexShrink: 0,
                          }}
                        >
                          {isMr ? 'बदला' : 'Edit'}
                        </button>
                      </div>

                      <label
                        htmlFor="phone-otp-0"
                        style={{
                          display: 'block',
                          fontSize: 13,
                          fontWeight: 700,
                          marginBottom: 10,
                          color: 'var(--ink)',
                          textAlign: 'center',
                        }}
                      >
                        {isMr ? '६-अंकी SMS कोड प्रविष्ट करा' : 'Enter the 6-Digit SMS Code'}
                      </label>

                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'center',
                          gap: 8,
                          marginBottom: 18,
                        }}
                        onPaste={(e) => handleDigitPaste(e, setPhoneOtpDigits, phoneDigitRefs)}
                      >
                        {phoneOtpDigits.map((digit, index) => (
                          <input
                            key={index}
                            id={index === 0 ? 'phone-otp-0' : undefined}
                            ref={(el) => {
                              phoneDigitRefs.current[index] = el;
                            }}
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            maxLength={index === 0 ? 6 : 1}
                            autoComplete={index === 0 ? 'one-time-code' : 'off'}
                            enterKeyHint={index === 5 ? 'done' : 'next'}
                            aria-label={`SMS verification digit ${index + 1} of 6`}
                            value={digit}
                            onChange={(e) =>
                              handleDigitChange(index, e.target.value, phoneOtpDigits, setPhoneOtpDigits, phoneDigitRefs)
                            }
                            onKeyDown={(e) => handleDigitKeyDown(index, e, phoneOtpDigits, phoneDigitRefs)}
                            className="auth-otp-box"
                            style={{
                              borderColor: digit ? 'var(--primary)' : 'var(--line)',
                            }}
                          />
                        ))}
                      </div>

                      <div style={{ textAlign: 'center', marginBottom: 18 }}>
                        {phoneResendTimer > 0 ? (
                          <span style={{ fontSize: 13, color: 'var(--muted)' }}>
                            {isMr ? 'पुन्हा पाठवा: ' : 'Resend SMS code in '}
                            <strong>{phoneResendTimer}s</strong>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleSendPhoneOtp()}
                            disabled={busy}
                            style={{
                              background: 'none',
                              border: 0,
                              color: 'var(--primary)',
                              fontSize: 13,
                              fontWeight: 700,
                              cursor: 'pointer',
                              textDecoration: 'underline',
                            }}
                          >
                            {isMr ? 'SMS आला नाही? पुन्हा कोड पाठवा' : "Didn't receive SMS? Resend code"}
                          </button>
                        )}
                      </div>

                      {renderStatusBanners()}

                      <button
                        type="submit"
                        className="btn"
                        disabled={busy}
                        style={{
                          width: '100%',
                          minHeight: 48,
                          padding: '12px',
                          fontSize: 14.5,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 8,
                        }}
                      >
                        {busy
                          ? isMr
                            ? 'SMS कोड तपासत आहे…'
                            : 'Verifying SMS Code…'
                          : isMr
                          ? 'पडताळणी करून साइन इन करा'
                          : 'Verify & Sign In to ExplorePune'}
                      </button>
                    </form>
                  )}
                </div>
              )}

              {/* =========================================================================
                  MODE 3: CREATE ACCOUNT (WITH EMAIL OTP VERIFICATION & STRENGTH METER)
                  ========================================================================= */}
              {mode === 'up' && (
                <div>
                  <nav className="auth-step-tracker" aria-label="Account creation progress">
                    <span
                      aria-current={signUpStep === 'form' ? 'step' : undefined}
                      style={{
                        color: signUpStep === 'form' ? 'var(--primary)' : 'var(--success)',
                      }}
                    >
                      {signUpStep === 'verify' ? '✓ 1. Details' : '1. Account Details'}
                    </span>
                    <span style={{ color: 'var(--muted)' }}>/</span>
                    <span
                      aria-current={signUpStep === 'verify' ? 'step' : undefined}
                      style={{
                        color: signUpStep === 'verify' ? 'var(--primary)' : 'var(--muted)',
                      }}
                    >
                      2. Verify Email OTP
                    </span>
                  </nav>

                  {signUpStep === 'form' ? (
                    <form onSubmit={handleSendRegisterOtp} aria-label="Create Account Form">
                      <div className="auth-field">
                        <label htmlFor="signup-name">{isMr ? 'पूर्ण नाव' : 'Full Name'}</label>
                        <div className="auth-input-wrap">
                          <span className="auth-input-icon" aria-hidden="true">
                            <UserIcon size={17} />
                          </span>
                          <input
                            id="signup-name"
                            name="name"
                            type="text"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="e.g. Tanmay Joshi"
                            minLength={2}
                            maxLength={50}
                            required
                            autoComplete="name"
                            enterKeyHint="next"
                          />
                        </div>
                      </div>

                      <div className="auth-field">
                        <label htmlFor="signup-email">{isMr ? 'ईमेल पत्ता' : 'Email Address'}</label>
                        <span id="signup-email-hint" className="auth-input-hint">
                          {isMr
                            ? 'या ईमेल पत्त्यावर पडताळणीसाठी ६-अंकी OTP कोड पाठवला जाईल.'
                            : 'A 6-digit OTP code will be sent to verify this email address.'}
                        </span>
                        <div className="auth-input-wrap">
                          <span className="auth-input-icon" aria-hidden="true">
                            <Mail size={17} />
                          </span>
                          <input
                            id="signup-email"
                            name="email"
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="you@example.com"
                            required
                            autoComplete="username"
                            spellCheck={false}
                            autoCorrect="off"
                            autoCapitalize="none"
                            enterKeyHint="next"
                            aria-describedby="signup-email-hint"
                          />
                        </div>
                      </div>

                      <div className="auth-field">
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            marginBottom: 6,
                          }}
                        >
                          <label htmlFor="signup-password" style={{ marginBottom: 0 }}>
                            {isMr ? 'पासवर्ड तयार करा' : 'Create Password'}
                          </label>
                          {pw.length > 0 && (
                            <span style={{ fontSize: 12, fontWeight: 700, color: pwStrength.color }}>
                              {isMr ? pwStrength.labelMr : pwStrength.labelEn}
                            </span>
                          )}
                        </div>

                        {/* Placed above input so mobile virtual keyboards never obscure the guide */}
                        <div id="signup-password-rules" className="auth-strength-wrap">
                          <div className="auth-strength-bars" aria-hidden="true">
                            {[1, 2, 3, 4].map((seg) => (
                              <div
                                key={seg}
                                className="auth-strength-seg"
                                style={{
                                  backgroundColor:
                                    pw.length > 0 && pwStrength.score >= seg ? pwStrength.color : 'var(--line)',
                                }}
                              />
                            ))}
                          </div>
                          <ul className="auth-rules-list">
                            <li className={pwStrength.hasMinLen ? 'is-met' : ''}>
                              <Check size={12} aria-hidden="true" />
                              <span>{isMr ? 'किमान ८ अक्षरे' : '8+ characters (required)'}</span>
                            </li>
                            <li className={pwStrength.hasUpper ? 'is-met' : ''}>
                              <Check size={12} aria-hidden="true" />
                              <span>{isMr ? 'मोठे अक्षर (A-Z)' : 'Uppercase letter'}</span>
                            </li>
                            <li className={pwStrength.hasLower ? 'is-met' : ''}>
                              <Check size={12} aria-hidden="true" />
                              <span>{isMr ? 'लहान अक्षर (a-z)' : 'Lowercase letter'}</span>
                            </li>
                            <li className={pwStrength.hasNumberOrSymbol ? 'is-met' : ''}>
                              <Check size={12} aria-hidden="true" />
                              <span>{isMr ? 'अंक किंवा चिन्ह' : 'Number or symbol'}</span>
                            </li>
                          </ul>
                        </div>

                        <div className="auth-input-wrap">
                          <span className="auth-input-icon" aria-hidden="true">
                            <Lock size={17} />
                          </span>
                          <input
                            id="signup-password"
                            name="new-password"
                            type={showSignUpPw ? 'text' : 'password'}
                            value={pw}
                            onChange={(e) => setPw(e.target.value)}
                            placeholder={isMr ? 'किमान ८ अक्षरे' : 'At least 8 characters'}
                            required
                            minLength={8}
                            autoComplete="new-password"
                            enterKeyHint="done"
                            aria-describedby="signup-password-rules"
                            className="has-right-btn"
                          />
                          <button
                            type="button"
                            className="auth-password-toggle"
                            aria-pressed={showSignUpPw}
                            aria-label={showSignUpPw ? 'Hide password' : 'Show password'}
                            aria-describedby="signup-pw-toggle-warn"
                            onClick={() => setShowSignUpPw((prev) => !prev)}
                          >
                            {showSignUpPw ? <EyeOff size={17} /> : <Eye size={17} />}
                          </button>
                          <span id="signup-pw-toggle-warn" className="visually-hidden">
                            Warning: this will display your password on the screen.
                          </span>
                        </div>
                      </div>

                      {renderConsentCheckbox('signup')}
                      {renderStatusBanners()}

                      <button
                        type="submit"
                        className="btn"
                        disabled={busy}
                        style={{
                          width: '100%',
                          minHeight: 48,
                          padding: '12px',
                          fontSize: 14.5,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 8,
                          cursor: busy ? 'wait' : 'pointer',
                        }}
                      >
                        {busy
                          ? isMr
                            ? 'पडताळणी कोड पाठवत आहे…'
                            : 'Sending Verification Code…'
                          : isMr
                          ? 'ईमेल तपासा आणि खाते तयार करा →'
                          : 'Verify Email & Create Account →'}
                      </button>

                      <div style={{ textAlign: 'center', marginTop: 16 }}>
                        <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>
                          {isMr ? 'आधीपासून खाते आहे का? ' : 'Already have an account? '}
                          <button
                            type="button"
                            onClick={() => {
                              setMode('password');
                              clearNotices();
                            }}
                            style={{
                              background: 'none',
                              border: 0,
                              padding: 0,
                              color: 'var(--primary)',
                              fontWeight: 700,
                              cursor: 'pointer',
                              textDecoration: 'underline',
                            }}
                          >
                            {isMr ? 'येथे साइन इन करा' : 'Sign in here'}
                          </button>
                        </p>
                      </div>
                    </form>
                  ) : (
                    /* Registration Step 2: Enter Email Verification OTP */
                    <form onSubmit={handleVerifyRegisterOtp} aria-label="Verify Email OTP Form">
                      <div
                        style={{
                          background: 'var(--primary-light)',
                          border: '1px solid var(--primary-border)',
                          borderRadius: 10,
                          padding: '11px 14px',
                          marginBottom: 18,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                        }}
                      >
                        <div style={{ fontSize: 13, color: 'var(--primary)' }}>
                          <span>{isMr ? 'कोड पाठवला: ' : 'Code sent to '}</span>
                          <strong style={{ wordBreak: 'break-all' }}>{email}</strong>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setSignUpStep('form');
                            clearNotices();
                          }}
                          style={{
                            background: 'none',
                            border: 0,
                            color: 'var(--primary)',
                            fontSize: 12,
                            fontWeight: 700,
                            cursor: 'pointer',
                            textDecoration: 'underline',
                            marginLeft: 8,
                            flexShrink: 0,
                          }}
                        >
                          {isMr ? 'बदला' : 'Edit'}
                        </button>
                      </div>

                      <label
                        htmlFor="signup-otp-0"
                        style={{
                          display: 'block',
                          fontSize: 13,
                          fontWeight: 700,
                          marginBottom: 10,
                          color: 'var(--ink)',
                          textAlign: 'center',
                        }}
                      >
                        {isMr ? '६-अंकी ईमेल पडताळणी कोड टाका' : 'Enter the 6-Digit Email Verification Code'}
                      </label>

                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'center',
                          gap: 8,
                          marginBottom: 18,
                        }}
                        onPaste={(e) => handleDigitPaste(e, setSignUpOtpDigits, signUpDigitRefs)}
                      >
                        {signUpOtpDigits.map((digit, index) => (
                          <input
                            key={index}
                            id={index === 0 ? 'signup-otp-0' : undefined}
                            ref={(el) => {
                              signUpDigitRefs.current[index] = el;
                            }}
                            type="text"
                            inputMode="numeric"
                            pattern="[0-9]*"
                            maxLength={index === 0 ? 6 : 1}
                            autoComplete={index === 0 ? 'one-time-code' : 'off'}
                            enterKeyHint={index === 5 ? 'done' : 'next'}
                            aria-label={`Verification digit ${index + 1} of 6`}
                            value={digit}
                            onChange={(e) =>
                              handleDigitChange(index, e.target.value, signUpOtpDigits, setSignUpOtpDigits, signUpDigitRefs)
                            }
                            onKeyDown={(e) => handleDigitKeyDown(index, e, signUpOtpDigits, signUpDigitRefs)}
                            className="auth-otp-box"
                            style={{
                              borderColor: digit ? 'var(--primary)' : 'var(--line)',
                            }}
                          />
                        ))}
                      </div>

                      <div style={{ textAlign: 'center', marginBottom: 18 }}>
                        {signUpResendTimer > 0 ? (
                          <span style={{ fontSize: 13, color: 'var(--muted)' }}>
                            {isMr ? 'पुन्हा कोड पाठवा: ' : 'Resend code in '}
                            <strong>{signUpResendTimer}s</strong>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleSendRegisterOtp()}
                            disabled={busy}
                            style={{
                              background: 'none',
                              border: 0,
                              color: 'var(--primary)',
                              fontSize: 13,
                              fontWeight: 700,
                              cursor: 'pointer',
                              textDecoration: 'underline',
                            }}
                          >
                            {isMr ? 'कोड आला नाही? पुन्हा पाठवा' : "Didn't receive email code? Resend verification code"}
                          </button>
                        )}
                      </div>

                      {renderStatusBanners()}

                      <button
                        type="submit"
                        className="btn"
                        disabled={busy}
                        style={{
                          width: '100%',
                          minHeight: 48,
                          padding: '12px',
                          fontSize: 14.5,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 8,
                        }}
                      >
                        {busy
                          ? isMr
                            ? 'तपासत आहे आणि खाते तयार होत आहे…'
                            : 'Verifying & Creating Account…'
                          : isMr
                          ? 'पडताळणी करून नोंदणी पूर्ण करा'
                          : 'Verify & Complete Registration'}
                      </button>
                    </form>
                  )}
                </div>
              )}
            </>
          )}
        </section>
      </div>

      <p style={{ textAlign: 'center', marginTop: 22, fontSize: 13.5, color: 'var(--muted)' }}>
        <Link href="/">&larr; {isMr ? 'एक्सप्लोर पुणेकडे परत जा' : 'Back to Explore Pune'}</Link>
      </p>
    </main>
  );
}
