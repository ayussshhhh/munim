import * as LocalAuthentication from 'expo-local-authentication';

// Fingerprint, face or the phone's own PIN, pattern or password. Nothing is stored: the system checks the owner.

export interface LockSupport {
  available: boolean; // the phone has some screen lock set up (biometrics or a PIN)
  biometric: boolean; // fingerprint or face is enrolled
}

export async function lockSupport(): Promise<LockSupport> {
  const level = await LocalAuthentication.getEnrolledLevelAsync();
  return {
    available: level !== LocalAuthentication.SecurityLevel.NONE,
    biometric: await LocalAuthentication.isEnrolledAsync(),
  };
}

export const NO_LOCK_MESSAGE = 'This phone has no screen lock. Set a PIN, pattern, fingerprint or face unlock in your phone settings first.';

export interface AuthResult {
  ok: boolean;
  cancelled?: boolean;
  message?: string;
}

// Asks for fingerprint or face, and lets the owner use the phone PIN instead when biometrics fail or are missing.
export async function authenticate(prompt = 'Unlock Munim'): Promise<AuthResult> {
  const support = await lockSupport();
  if (!support.available) return { ok: false, message: NO_LOCK_MESSAGE };
  const r = await LocalAuthentication.authenticateAsync({
    promptMessage: prompt,
    cancelLabel: 'Cancel',
    disableDeviceFallback: false,
  });
  if (r.success) return { ok: true };
  if (r.error === 'user_cancel' || r.error === 'system_cancel' || r.error === 'app_cancel') return { ok: false, cancelled: true };
  if (r.error === 'lockout') return { ok: false, message: 'Too many tries. Wait a moment, or use your phone PIN.' };
  if (r.error === 'not_enrolled' || r.error === 'passcode_not_set') return { ok: false, message: NO_LOCK_MESSAGE };
  return { ok: false, message: 'Could not unlock. Try again.' };
}
