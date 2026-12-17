import axios from 'axios';
import { getToken, clearSession } from '../session';

export const SITE_ORIGIN = 'https://sorgavasalmadurai.com';
export const PRIVACY_URL = `${SITE_ORIGIN}/privacy-policy`;

const API = axios.create({
  baseURL: `${SITE_ORIGIN}/api`,
  timeout: 15000,
});

API.interceptors.request.use(async (req) => {
  const token = await getToken();
  if (token) req.headers.Authorization = `Bearer ${token}`;
  return req;
});

// On 401 the token is dead/invalid - drop it so the app returns to login.
API.interceptors.response.use(
  (res) => res,
  async (err) => {
    if (err.response?.status === 401) await clearSession();
    return Promise.reject(err);
  }
);

export default API;
