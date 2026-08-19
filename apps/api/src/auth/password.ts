import { hash, verify } from "@node-rs/argon2";
export const hashPassword = (pw: string) => hash(pw, { memoryCost: 19456, timeCost: 2, parallelism: 1 });
export const verifyPassword = (hashed: string, pw: string) => verify(hashed, pw).catch(() => false);
