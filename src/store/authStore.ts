import {create} from 'zustand';

export interface SipCredentials {
  sip_user: string;
  sip_password: string;
  sip_domain: string;
  extension: string;
}

interface AuthState {
  accessToken: string | null;
  refreshToken: string | null;
  sipCredentials: SipCredentials | null;
  setTokens: (access: string, refresh: string) => void;
  setSipCredentials: (creds: SipCredentials) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>(set => ({
  accessToken: null,
  refreshToken: null,
  sipCredentials: null,

  setTokens: (access, refresh) =>
    set({accessToken: access, refreshToken: refresh}),

  setSipCredentials: creds => set({sipCredentials: creds}),

  logout: () =>
    set({accessToken: null, refreshToken: null, sipCredentials: null}),
}));
