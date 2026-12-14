import { decryptSecret, encryptSecret } from "@storx/auth-engine";

export class TokenEncryptionService {
  constructor(private readonly encryptionKeyHex: string) {}

  encrypt(plaintext: string): string {
    return encryptSecret(plaintext, this.encryptionKeyHex);
  }

  decrypt(ciphertext: string): string {
    return decryptSecret(ciphertext, this.encryptionKeyHex);
  }
}
