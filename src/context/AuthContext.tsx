import {PILOT,loadPilotRole} from '../lib/pilotBackend';
import React, { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  updateProfile,
  GoogleAuthProvider,
  signInWithPopup,
  sendEmailVerification,
  sendPasswordResetEmail,
} from 'firebase/auth';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db, isPlaceholderConfig } from '../lib/firebase';

export const AUTH_ERROR_MESSAGE = 'تعذر إكمال العملية. راجع البيانات وحاول تاني.';

export interface UserProfile {
  uid: string;
  email: string | null;
  name: string;
  role: 'doctor' | 'receptionist' | 'patient' | 'admin' | string;
  department: string;
  photoURL?: string | null;
  createdAt?: string | number | null;
  updatedAt?: string | number | null;
  isDemoUser?: boolean;
}

export interface SignupOptions {
  name?: string;
  role?: 'doctor' | 'receptionist' | 'patient' | 'admin' | string;
  department?: string;
  /** The governorate the patient lives in, from Egypt's official divisions. */
  governorate?: string;
  /** The markaz/qism inside that governorate. */
  center?: string;
}

export interface AuthContextType {
  currentUser: UserProfile | null;
  firebaseUser: User | null;
  loading: boolean;
  error: string | null;
  login: (email: string, password: string) => Promise<void>;
  signup: (email: string, password: string, options?: SignupOptions) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  clearError: () => void;
  demoLogin: (role?: 'doctor' | 'receptionist' | 'patient', name?: string, department?: string) => void;
  /** Send a password reset link. Free, and the only way back into a lost account. */
  resetPassword: (email: string) => Promise<void>;
  /** Resend the email-verification link to the signed-in account. */
  resendVerification: () => Promise<void>;
  isPlaceholderAuth: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const isPlaceholder = isPlaceholderConfig();

  const rejectAuth = (): never => {
    setError(AUTH_ERROR_MESSAGE);
    throw new Error(AUTH_ERROR_MESSAGE);
  };

  // Fetch or create user document in Firestore
  const fetchUserData = async (user: User): Promise<UserProfile> => {
    if(PILOT) {const role=await loadPilotRole(user.uid);return {uid:user.uid,email:user.email,name:user.displayName||user.email?.split('@')[0]||'Pilot user',role,department:'تجربة ببيانات وهمية',photoURL:user.photoURL};}
    try {
      const userDocRef = doc(db, 'users', user.uid);
      const userDocSnap = await getDoc(userDocRef);

      if (userDocSnap.exists()) {
        const data = userDocSnap.data();
        return {
          uid: user.uid,
          email: user.email,
          name: data.name || user.displayName || user.email?.split('@')[0] || 'Doctor',
          role: data.role || 'doctor',
          department: data.department || 'General Medicine',
          photoURL: (data.photoURL || user.photoURL) || null,
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
        };
      }

      // If document doesn't exist yet, build fallback profile and attempt to persist
      const fallbackName = (user.displayName || user.email?.split('@')[0] || 'Doctor').slice(0, 100);
      const safeEmail = (user.email || `${user.uid}@clinic.portal`).slice(0, 256);
      const safePhotoURL = (user.photoURL && typeof user.photoURL === 'string' && user.photoURL.length <= 500)
        ? user.photoURL
        : undefined;

      const fallbackProfile: UserProfile = {
        uid: user.uid,
        email: safeEmail,
        name: fallbackName,
        role: PILOT ? 'patient' : 'doctor',
        department: 'General Medicine',
        ...(safePhotoURL ? { photoURL: safePhotoURL } : {}),
      };

      try {
        const payloadToPersist: Record<string, unknown> = {
          uid: fallbackProfile.uid,
          email: fallbackProfile.email,
          name: fallbackProfile.name,
          role: fallbackProfile.role,
          department: fallbackProfile.department,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        if (safePhotoURL) {
          payloadToPersist.photoURL = safePhotoURL;
        }
        await setDoc(userDocRef, payloadToPersist);
      } catch (writeErr) {
        console.warn('Could not auto-create user profile doc in Firestore:', writeErr);
      }

      return fallbackProfile;
    } catch (fetchErr) {
      console.warn('Error reading from Firestore users collection, using auth fallback:', fetchErr);
      return {
        uid: user.uid,
        email: user.email,
        name: (user.displayName || user.email?.split('@')[0] || 'Doctor').slice(0, 100),
        role: PILOT ? 'patient' : 'doctor',
        department: 'General Medicine',
        photoURL: (user.photoURL && user.photoURL.length <= 500) ? user.photoURL : null,
      };
    }
  };

  // Listen to Firebase Auth state
  useEffect(() => {
    let isMounted = true;
    if(PILOT) {
      let generation=0;
      const unsubscribe=onAuthStateChanged(auth,async user=>{
        const run=++generation;
        setCurrentUser(null);setFirebaseUser(user);setLoading(true);
        try {if(user){const profile=await fetchUserData(user);if(isMounted&&run===generation&&auth.currentUser?.uid===user.uid)setCurrentUser(profile);}}
        catch {
          // An anonymous session exists only to carry one write (patient feedback). It has
          // no clinic and no profile, so it is not an account error.
          if(user?.isAnonymous){if(isMounted&&run===generation){setCurrentUser(null);setError('');}}
          else if(isMounted&&run===generation)setError('تعذر التحقق من صلاحية الحساب. حاول تسجيل الخروج والدخول تاني.');
        }
        finally {if(isMounted&&run===generation)setLoading(false);}
      });
      return ()=>{isMounted=false;generation++;unsubscribe();};
    }

    // DEV-COPY ONLY: ?portal= / ?seed= deep-link demo inspection must not
    // wait on the Firebase network round-trip. Normal visitors are unaffected.
    if (!PILOT && /[?&](portal|seed)=/.test(window.location.search)) {
      setLoading(false);
      return;
    }

    // Check for existing demo session in sessionStorage
    const savedDemoUser = PILOT ? null : sessionStorage.getItem('ayadatihala_demo_user');
    if (savedDemoUser) {
      try {
        const parsed = JSON.parse(savedDemoUser);
        if (parsed && parsed.uid) {
          setCurrentUser(parsed);
          setLoading(false);
        }
      } catch {}
    }

    const unsubscribe = onAuthStateChanged(
      auth,
      async (user) => {
        if (!isMounted) return;

        if (user) {
          setFirebaseUser(user);
          try {
            const profile = await fetchUserData(user);
            if (isMounted) {
              setCurrentUser(profile);
              sessionStorage.removeItem('ayadatihala_demo_user');
            }
          } catch {
            if (isMounted) {
              setCurrentUser({
                uid: user.uid,
                email: user.email,
                name: user.displayName || user.email?.split('@')[0] || 'Doctor',
                role: PILOT ? 'patient' : 'doctor',
                department: 'General Medicine',
              });
            }
          }
        } else {
          setFirebaseUser(null);
          // If no active demo user, clear currentUser
          const demoSession = PILOT ? null : sessionStorage.getItem('ayadatihala_demo_user');
          if (!demoSession) {
            setCurrentUser(null);
          }
        }

        if (isMounted) {
          setLoading(false);
        }
      },
      (authError) => {
        console.warn('Firebase Auth State Error:', authError);
        if (isMounted) {
          setLoading(false);
        }
      }
    );

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  // Login with Email and Password
  const login = async (email: string, password: string): Promise<void> => {
    setError(null);
    setLoading(true);

    try {
      const userCredential = await signInWithEmailAndPassword(auth, email, password);
      if(PILOT)return;
      const profile = await fetchUserData(userCredential.user);
      setCurrentUser(profile);
      setFirebaseUser(userCredential.user);
      sessionStorage.removeItem('ayadatihala_demo_user');
    } catch {
      rejectAuth();
    } finally {
      setLoading(false);
    }
  };

  // Register new user with Email, Password & auto-create Firestore doc
  const signup = async (email: string, password: string, options?: SignupOptions): Promise<void> => {
    setError(null);
    setLoading(true);

    try {
      // 1. Create Firebase Auth user
      const userCredential = await createUserWithEmailAndPassword(auth, email, password);
      const user = userCredential.user;
      // A new account gets a verification mail. It costs nothing and it is the only proof
      // the address is real; nothing in the app is gated on it yet.
      await sendEmailVerification(user).catch((verifyErr) => {
        console.warn('Could not send the verification email:', verifyErr);
      });
      if(PILOT) {const name=(options?.name||email.split('@')[0]).slice(0,100);await updateProfile(user,{displayName:name});
        // A patient's home area lives in its own small document, so the clinic pointer rule
        // keeps its narrow shape and the patient still has an area for the nearest sort.
        if(options?.governorate&&options?.center){
          await setDoc(doc(db,'patientProfiles',user.uid),{governorate:String(options.governorate).slice(0,32),center:String(options.center).slice(0,32),updatedAt:Date.now()},{merge:true})
            .catch((e)=>{console.warn('patient location not saved:',e);});
        }
        if(auth.currentUser?.uid===user.uid)setCurrentUser(previous=>previous?.uid===user.uid?{...previous,name}:previous);return;}

      // 2. Prepare user profile fields (default role: "doctor", name: email prefix)
      const emailPrefix = email.includes('@') ? email.split('@')[0] : 'User';
      const resolvedName = options?.name?.trim() || emailPrefix;
      const resolvedRole = options?.role || 'doctor';
      
      let defaultDept = 'General Medicine';
      if (resolvedRole === 'receptionist') defaultDept = 'Front Desk & Reception';
      else if (resolvedRole === 'patient') defaultDept = 'Outpatient Care';
      else if (resolvedRole === 'admin') defaultDept = 'Hospital Administration';
      const resolvedDepartment = options?.department?.trim() || defaultDept;

      // 3. Update auth display name
      try {
        await updateProfile(user, { displayName: resolvedName });
      } catch (profileErr) {
        console.warn('Could not update Firebase user displayName:', profileErr);
      }

      // 4. Create document in Firestore 'users' collection with uid
      const userDocRef = doc(db, 'users', user.uid);
      const userDocData: UserProfile = {
        uid: user.uid,
        email: user.email,
        name: resolvedName,
        role: resolvedRole,
        department: resolvedDepartment,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      // Under the pilot rules a users/{uid} pointer is written by an admin when a clinic
      // is approved, so a self-signup does not attempt it.
      if (!PILOT) {
        try {
          await setDoc(userDocRef, userDocData);
        } catch (firestoreErr) {
          console.warn('Firestore user doc write warning (rules or offline):', firestoreErr);
        }
      }

      setFirebaseUser(user);
      setCurrentUser(userDocData);
      sessionStorage.removeItem('ayadatihala_demo_user');
    } catch {
      rejectAuth();
    } finally {
      setLoading(false);
    }
  };

  // Google Sign-In with popup
  const signInWithGoogle = async (): Promise<void> => {
    setError(null);
    setLoading(true);

    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({
        prompt: 'select_account',
      });

      const userCredential = await signInWithPopup(auth, provider);
      const user = userCredential.user;
      if(PILOT)return;

      const profile = await fetchUserData(user);
      setFirebaseUser(user);
      setCurrentUser(profile);
      sessionStorage.removeItem('ayadatihala_demo_user');
    } catch {
      rejectAuth();
    } finally {
      setLoading(false);
    }
  };

  // Logout
  const logout = async (): Promise<void> => {
    setError(null);
    setLoading(true);
    try {
      sessionStorage.removeItem('ayadatihala_demo_user');
      await signOut(auth);
      setCurrentUser(null);
      setFirebaseUser(null);
    } catch (err) {
      console.error('Logout error:', err);
    } finally {
      setLoading(false);
    }
  };

  // Demo Login fallback (works immediately even without configured live Firebase keys)
  const demoLogin = (
    role: 'doctor' | 'receptionist' | 'patient' = 'doctor',
    name?: string,
    department?: string
  ): void => {
    if(PILOT) {setError('الدخول التجريبي المحلي غير متاح في نسخة الربط. سجّل حساب مريض، وصلاحية العاملين من الإدارة فقط.');return;}
    const demoProfiles: Record<string, UserProfile> = {
      doctor: {
        uid: 'demo-doc-wright-001',
        email: 'demo@example.invalid',
        name: name || 'Demo user',
        role: PILOT ? 'patient' : 'doctor',
        department: department || 'Internal Medicine',
        isDemoUser: true,
      },
      receptionist: {
        uid: 'demo-rec-maryam-002',
        email: 'demo@example.invalid',
        name: name || 'Demo user',
        role: 'receptionist',
        department: department || 'Reception & Front Desk',
        isDemoUser: true,
      },
      patient: {
        uid: 'demo-pat-samir-003',
        email: 'demo@example.invalid',
        name: name || 'Demo user',
        role: 'patient',
        department: department || 'Outpatient Consultation',
        isDemoUser: true,
      },
    };

    const chosen = demoProfiles[role] || demoProfiles.doctor;
    sessionStorage.setItem('ayadatihala_demo_user', JSON.stringify(chosen));
    setCurrentUser(chosen);
    setError(null);
  };

  const resetPassword = async (email: string): Promise<void> => {
    setError(null);
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch {
      // Keep the same response for all provider outcomes. Some Firebase projects
      // otherwise return different errors for existing and unknown addresses.
    }
  };

  const resendVerification = async (): Promise<void> => {
    const user = auth.currentUser;
    if (!user) throw new Error('Sign in first');
    await sendEmailVerification(user);
  };

  const clearError = () => setError(null);

  const value: AuthContextType = {
    currentUser,
    firebaseUser,
    loading,
    error,
    login,
    signup,
    signInWithGoogle,
    logout,
    clearError,
    demoLogin,
    resetPassword,
    resendVerification,
    isPlaceholderAuth: isPlaceholder,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export default AuthContext;
