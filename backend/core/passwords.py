"""Password hashing shared by staff, supplier and buyer accounts.

New hashes: scrypt:N:r:p:salt:hash. Old hashes (salt:hash, N=16384 r=8 p=1) still work and are
replaced after the next successful sign-in. The website uses the same format in
frontend/lib/trade/password.ts: change both files together.
"""
import hashlib
import hmac
import secrets

N, R, P = 2 ** 15, 8, 3
LEGACY = (2 ** 14, 8, 1)
MAXMEM = 64 * 1024 * 1024
DISABLED = 'disabled'  # never matches any password
CURRENT = f'scrypt:{N}:{R}:{P}:'


def _derive(password, salt, cost):
    n, r, p = cost
    return hashlib.scrypt(password.encode(), salt=salt.encode(), n=n, r=r, p=p, maxmem=MAXMEM, dklen=32).hex()


def hash_password(password):
    salt = secrets.token_hex(16)
    return CURRENT + salt + ':' + _derive(password, salt, (N, R, P))


def verify_password(password, stored):
    """True only for the right password. A missing or old hash takes about as long as a new one."""
    parts = (stored or '').split(':')
    if len(parts) == 6 and parts[0] == 'scrypt' and parts[1:4] == [str(N), str(R), str(P)]:
        return hmac.compare_digest(_derive(password, parts[4], (N, R, P)), parts[5])
    if len(parts) == 2 and all(parts) and hmac.compare_digest(_derive(password, parts[0], LEGACY), parts[1]):
        return True
    _derive(password, '0' * 32, (N, R, P))
    return False


def needs_rehash(stored):
    return not (stored or '').startswith(CURRENT)
