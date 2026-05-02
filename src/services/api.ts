import axios from 'axios';

const BASE_URL = 'https://tpbx.talkwisely.io';

const client = axios.create({
  baseURL: BASE_URL,
  timeout: 15000,
  headers: {'Content-Type': 'application/json'},
});

// ─── Types ────────────────────────────────────────────────────────────────────

export interface LoginResponse {
  access: string;
  refresh: string;
}

export interface EncryptedUser {
  init_vector: string;
  data: string;
}

export interface PermissionsResponse {
  data: {
    encrypted_user: EncryptedUser;
  };
}

// ─── Login ────────────────────────────────────────────────────────────────────

export async function login(
  username: string,
  password: string,
  domain: string,
): Promise<LoginResponse> {
  const response = await client.post<LoginResponse>(
    '/talkwisely/api/users/token/',
    {username, password, domain},
  );
  return response.data;
}

// ─── Fetch encrypted SIP credentials ─────────────────────────────────────────

export async function fetchPermissions(
  accessToken: string,
): Promise<PermissionsResponse> {
  const response = await client.get<PermissionsResponse>(
    '/talkwisely/core/permissions/',
    {
      headers: {Authorization: `Bearer ${accessToken}`},
    },
  );
  return response.data;
}
