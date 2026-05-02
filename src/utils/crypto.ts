import CryptoJS from 'crypto-js';
import {SipCredentials} from '../store/authStore';
import {EncryptedUser} from '../services/api';

// Secret key provided by TalkWisely (base64-encoded 256-bit key)
const SECRET_KEY_BASE64 = 'FJwVuq/fulEaHMi8h+ERIcZ9crS1rsYxpGmNKjIZnJk=';

export function decryptSipCredentials(
  encryptedUser: EncryptedUser,
): SipCredentials {
  const iv         = CryptoJS.enc.Base64.parse(encryptedUser.init_vector);
  const ciphertext = CryptoJS.enc.Base64.parse(encryptedUser.data);
  const key        = CryptoJS.enc.Base64.parse(SECRET_KEY_BASE64);

  const decrypted = CryptoJS.AES.decrypt(
    {ciphertext} as CryptoJS.lib.CipherParams,
    key,
    {
      iv,
      mode: CryptoJS.mode.CBC,
      padding: CryptoJS.pad.Pkcs7,
    },
  );

  const plaintext = decrypted.toString(CryptoJS.enc.Utf8);

  if (!plaintext) {
    throw new Error(
      'Decryption returned empty string — check key, IV, or ciphertext.',
    );
  }

  return JSON.parse(plaintext) as SipCredentials;
}
