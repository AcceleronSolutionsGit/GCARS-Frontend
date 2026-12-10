/**
 * ============================================================
 *  G-CARS 2 — AuthContext
 * ============================================================
 *  React context that owns the authentication state for the
 *  entire application. Wraps the app in <AuthProvider> and
 *  exposes auth utilities via the useAuth() hook.
 *
 *  State:
 *    user   – The authenticated user object (or null)
 *    ready  – True once the initial localStorage hydration
 *             + server verification have completed; prevents
 *             a flash of unauthenticated UI on page load
 *    loading – True while a login request is in-flight
 *
 *  Exposed context values:
 *    user, ready, loading
 *    login(identifier, password) → { success, message? }
 *    logout(redirect?)
 *    setNavigate(fn)   – Lets the Axios interceptor redirect on 401
 *    isSuperAdmin()    – Boolean helper
 *    isAdmin()         – Boolean helper
 *    isCFO()           – Boolean helper (includes admins)
 *    isBudgetOwner()   – Boolean helper (includes super-admins)
 * ============================================================
 */

import { createContext, useContext, useState, useEffect, useRef } from 'react';
import api from '../api/client';

// Create the context with null as default (will be populated by AuthProvider)
const AuthContext = createContext(null);

// ─────────────────────────────────────────────────────────────
//  AuthProvider — Context Provider Component
// ─────────────────────────────────────────────────────────────
/**
 * Wraps child components with authentication state.
 * On mount, hydrates from localStorage immediately (fast UI),
 * then verifies the token with the server and refreshes the
 * user object to pick up any role/profile changes.
 *
 * @param {{ children: React.ReactNode }} props
 */
export function AuthProvider({ children }) {
  // ── State ────────────────────────────────────────────────
  const [user,    setUser]    = useState(null);
  const [ready,   setReady]   = useState(false);  // true once hydration is complete
  const [loading, setLoading] = useState(false);  // true during login API call

  // Ref used so the Axios interceptor can call React Router's navigate
  // without needing to be inside a React component tree
  const navigateRef = useRef(null);

  // ── On mount: Hydrate session ────────────────────────────
  /**
   * Restores the session from localStorage on app start.
   * Sets user state immediately from cache, then re-validates
   * with the server to ensure the token is still valid and
   * the user's profile/roles are up to date.
   */
  useEffect(() => {
    const hydrate = async () => {
      try {
        const stored = localStorage.getItem('gcars_user');
        const token  = localStorage.getItem('gcars_token');

        if (stored && token) {
          // 1. Restore from cache immediately for a fast initial render
          setUser(JSON.parse(stored));

          // 2. Verify with the server and refresh the profile
          const { data } = await api.get('/auth/me');
          if (data.success) {
            localStorage.setItem('gcars_user', JSON.stringify(data.user));
            setUser(data.user);
          }
        }
      } catch (err) {
        console.error('Session refresh failed:', err);
        // Do NOT force logout here — a 401 is handled by the Axios interceptor
      } finally {
        // Signal that the app may now render protected or public routes
        setReady(true);
      }
    };
    hydrate();
  }, []);

  // ── Expose a navigate setter for the Axios interceptor ──
  /**
   * Registers a navigate function from React Router so that
   * the Axios response interceptor can redirect to /login on 401
   * without needing to be inside a component tree.
   *
   * @param {Function} fn – navigate function from useNavigate()
   */
  const setNavigate = (fn) => { navigateRef.current = fn; };

  // ─────────────────────────────────────────────────────────
  //  login
  // ─────────────────────────────────────────────────────────
  /**
   * Authenticates a user by calling POST /api/auth/login.
   * On success, persists the token and user profile to
   * localStorage and updates React state.
   *
   * @param {string} identifier – Email address or username
   * @param {string} password
   * @returns {{ success: boolean, message?: string }}
   */
  const login = async (identifier, password) => {
    setLoading(true);
    try {
      const { data } = await api.post('/auth/login', {
        email: identifier,
        password,
      });

      if (data.success) {
        localStorage.setItem('gcars_token', data.token);
        localStorage.setItem('gcars_user',  JSON.stringify(data.user));
        setUser(data.user);
        return { success: true };
      }
      return { success: false, message: data.message };
    } catch (err) {
      console.error('[Login Error]', err.response?.status, err.response?.data, err.message);
      return {
        success: false,
        message: err.response?.data?.message || (err.message === 'Network Error' ? 'Cannot reach backend server. Check proxy/port.' : 'Login failed. Check your credentials.'),
      };
    } finally {
      setLoading(false);
    }
  };

  // ─────────────────────────────────────────────────────────
  //  logout
  // ─────────────────────────────────────────────────────────
  /**
   * Clears local session data and optionally redirects to /login.
   * Called by the Axios interceptor on 401 responses and by the
   * user clicking "Sign out" in the sidebar.
   *
   * @param {boolean} [redirect=true] – Whether to navigate to /login
   */
  const logout = (redirect = true) => {
    localStorage.removeItem('gcars_token');
    localStorage.removeItem('gcars_user');
    setUser(null);
    if (redirect && navigateRef.current) {
      navigateRef.current('/login');
    }
  };

  // ── Role helper functions ─────────────────────────────────
  // These are thin wrappers that read from the user object,
  // centralising role-check logic for use throughout the UI.

  const SA_ROLES = ['superadmin', 'super_admin'];
  const ADMIN_ROLES = ['admin', 'superadmin', 'super_admin'];
  const FINANCE_ROLES = ['cfo', 'finance', 'finance_admin', 'finance_user', 'accountant'];

  /** @returns {boolean} True if the user is a superadmin */
  const isSuperAdmin = () =>
    SA_ROLES.includes(user?.user_type) || user?.roles?.some(r => SA_ROLES.includes(r));

  /** @returns {boolean} True if the user is an admin or superadmin */
  const isAdmin = () =>
    ADMIN_ROLES.includes(user?.user_type) ||
    user?.roles?.some(r => ADMIN_ROLES.includes(r));

  /** @returns {boolean} True if the user holds a Finance / CFO / Accountant role */
  const isFinance = () =>
    FINANCE_ROLES.includes(user?.user_type) ||
    user?.roles?.some(r => FINANCE_ROLES.includes(r));

  /** @returns {boolean} True if the user is Finance, CFO, admin, or superadmin */
  const isCFO = () => isAdmin() || isFinance();

  /** @returns {boolean} True if the user is a budget owner or superadmin */
  const isBudgetOwner = () =>
    user?.user_type === 'budget_owner' ||
    user?.roles?.includes('budget_owner') ||
    isSuperAdmin();

  /** @returns {boolean} True ONLY if the user is an authorized Location User (NOT Admin/SuperAdmin) */
  const isLocationUser = () =>
    Boolean(user?.is_location_user) ||
    user?.roles?.some(r => ['request_location', 'loc_user', 'location_user'].includes(String(r).toLowerCase()));

  /** @returns {boolean} True ONLY if the user is Finance Head (NOT Admin/SuperAdmin/Budget Owner) */
  const isFinanceHead = () =>
    Boolean(user?.is_finance_head) ||
    ['finance', 'finance_head', 'finance_admin'].includes(String(user?.user_type || '').toLowerCase()) ||
    user?.roles?.some(r => ['finance', 'finance_head', 'finance_admin'].includes(String(r).toLowerCase()));

  // ── Provide context to the component tree ────────────────
  return (
    <AuthContext.Provider
      value={{
        user, ready, loading,
        login, logout, setNavigate,
        isSuperAdmin, isAdmin, isCFO, isFinance, isBudgetOwner,
        isLocationUser, isFinanceHead,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

// ─────────────────────────────────────────────────────────────
//  useAuth — Consumer Hook
// ─────────────────────────────────────────────────────────────
/**
 * Returns the current auth context. Must be used inside an
 * <AuthProvider>. Will throw if called outside the provider tree.
 *
 * @returns {ReturnType<typeof AuthContext>}
 */
export const useAuth = () => useContext(AuthContext);
