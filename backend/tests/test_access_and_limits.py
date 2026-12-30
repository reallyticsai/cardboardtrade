"""Who may call what, how passwords are kept, and how much one caller may send (security audit 2026-12-29)."""
import base64
import re
import runpy
import sqlite3
import time
from contextlib import closing
from hashlib import scrypt, sha256
from pathlib import Path

import pytest
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient

from agents.buyer_rfq import api as rfq_api, portal as buyer_portal, storage as rfq_storage
from agents.supplier_discovery import portal as supplier_portal, portal_migration
from agents.supplier_stock_monitor import attachments, mail
from core import passwords
from core.db import connection
from core.limits import BodyLimit

PASSWORD = 'a-testing-password-2026'
# Everything a visitor without an account may reach. Add a route here only on purpose.
PUBLIC = {
    ('GET', '/health'), ('GET', '/livez'), ('GET', '/readyz'), ('GET', '/runtime/email-operations'),
    ('GET', '/api/v1/agents'),  # fixed names and descriptions
    ('GET', '/api/v1/supplier-portal/public/buyer-listings'),  # retired, answers 410
    ('POST', '/api/v1/supplier-portal/login'), ('POST', '/api/v1/supplier-portal/logout'),
    ('POST', '/api/v1/supplier-portal/register'), ('POST', '/api/v1/supplier-portal/forgot-password'),
    ('POST', '/api/v1/supplier-portal/reset-password'),
    ('POST', '/api/v1/buyer-portal/login'), ('POST', '/api/v1/buyer-portal/setup'),
}


def digest(value):
    return sha256(value.encode()).hexdigest()


def old_hash(password):
    salt = '0123456789abcdef' * 2
    return salt + ':' + scrypt(password.encode(), salt=salt.encode(), n=2 ** 14, r=8, p=1, dklen=32).hex()


def load_app(monkeypatch, tmp_path, **env):
    values = {'TRADE_DATA_DIR': str(tmp_path), 'CARDBOARD_WORKERS': 'none', 'CARDBOARD_RUN_MIGRATIONS': '0',
              'CARDBOARD_RUN_RECOVERY': '0', 'CARDBOARD_DISABLE_PROVIDERS': '1', 'STOCK_EMAIL_MODE': 'mock', **env}
    for name, value in values.items():
        monkeypatch.setenv(name, value)
    return runpy.run_path(str(Path(__file__).resolve().parents[1] / 'main.py'))['app']


def test_every_route_needs_a_signed_in_user(tmp_path, monkeypatch):
    monkeypatch.setenv('STOCK_WEBHOOK_SECRET', 'whsec_dGVzdA==')
    monkeypatch.delenv('CARDBOARD_SERVICES', raising=False)
    monkeypatch.delenv('CARDBOARD_API_DOCS', raising=False)
    app = load_app(monkeypatch, tmp_path)
    with closing(sqlite3.connect(tmp_path / 'trade.db')) as conn, conn:
        conn.executescript("""CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,email TEXT,role TEXT,active INTEGER);
            CREATE TABLE sessions(token TEXT PRIMARY KEY,user_id INTEGER,expires_at TEXT);
            CREATE TABLE catalog_controls(id INTEGER,max_file_mb INTEGER); -- its upload size check runs before sign-in
            INSERT INTO catalog_controls VALUES(1,10);""")
    client = TestClient(app, raise_server_exceptions=False)
    open_routes, count = [], 0
    for path, methods in app.openapi()['paths'].items():
        for method in map(str.upper, methods):
            count += 1
            if (method, path) in PUBLIC:
                continue
            body = {'json': {}} if method in ('POST', 'PUT', 'PATCH') else {}
            status = client.request(method, re.sub(r'\{[^}]+\}', '1', path), **body).status_code
            # The stock webhook proves itself with a signature, and refuses with 401 too.
            if status not in (401, 403):
                open_routes.append((method, path, status))
    assert count > 250
    assert open_routes == []


def test_api_map_is_off_unless_asked_for(tmp_path, monkeypatch):
    monkeypatch.delenv('CARDBOARD_API_DOCS', raising=False)
    client = TestClient(load_app(monkeypatch, tmp_path))
    assert [client.get(path).status_code for path in ('/docs', '/redoc', '/openapi.json')] == [404] * 3
    client = TestClient(load_app(monkeypatch, tmp_path, CARDBOARD_API_DOCS='1'))
    assert client.get('/openapi.json').status_code == 200


def test_passwords_are_salted_strong_and_old_ones_still_work():
    first, second = passwords.hash_password(PASSWORD), passwords.hash_password(PASSWORD)
    assert first != second and first.startswith('scrypt:32768:8:3:') and PASSWORD not in first
    assert passwords.verify_password(PASSWORD, first) and not passwords.verify_password(PASSWORD + 'x', first)
    assert not passwords.needs_rehash(first)
    assert passwords.verify_password(PASSWORD, old_hash(PASSWORD)) and passwords.needs_rehash(old_hash(PASSWORD))
    assert not passwords.verify_password('wrong', old_hash(PASSWORD))
    for stored in (None, '', passwords.DISABLED, ':', 'scrypt:1:1:1:salt:hash', first[:-1], 'a:b:c'):
        assert not passwords.verify_password(PASSWORD, stored)


def test_large_requests_are_refused_with_and_without_a_length():
    app = FastAPI()

    @app.post('/echo')
    async def echo(request: Request):
        return {'size': len(await request.body())}

    app.add_middleware(BodyLimit, maximum=1000)
    client = TestClient(app)
    assert client.post('/echo', content=b'x' * 1000).json() == {'size': 1000}
    assert client.post('/echo', content=b'x' * 1001).status_code == 413
    assert client.post('/echo', content=(b'x' * 300 for _ in range(5))).status_code == 413
    assert client.post('/echo', content=(b'x' * 300 for _ in range(3))).json() == {'size': 900}


def test_sales_staff_see_only_requests_of_their_own_buyers(tmp_path, monkeypatch):
    monkeypatch.setenv('TRADE_DATA_DIR', str(tmp_path))
    with connection() as conn:
        conn.executescript("""
            CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,role TEXT,active INTEGER);
            CREATE TABLE sessions(token TEXT,user_id INTEGER,expires_at TEXT);
            CREATE TABLE buyers(id INTEGER PRIMARY KEY,name TEXT,country TEXT,am_user_id INTEGER,is_demo INTEGER DEFAULT 0,status TEXT);
            CREATE TABLE enquiries(id TEXT PRIMARY KEY,company TEXT,received_at TEXT);
            INSERT INTO users VALUES(1,'A','admin',1),(2,'S','sales',1),(3,'T','sales',1);
            INSERT INTO buyers(id,name,country,am_user_id) VALUES(1,'Mine','Germany',2),(2,'Theirs','Germany',3);""")
        for user, name in ((1, 'admin'), (2, 'sales'), (3, 'other')):
            conn.execute("INSERT INTO sessions VALUES(?,?,'2099')", (digest(name), user))
    rfq_storage.migrate(connection)
    app = FastAPI()
    app.include_router(rfq_api.router)
    admin, sales = (TestClient(app, cookies={'cp_session': name}) for name in ('admin', 'sales'))
    base = '/api/v1/buyer-rfq'
    ids = [admin.post(base + '/rfqs', json={'source_id': f'test-{n}', 'company': f'Company {n}'}).json()['id'] for n in (1, 2, 3)]
    with connection() as conn:
        for rfq, buyer in zip(ids, (1, 2, None)):
            conn.execute('INSERT OR IGNORE INTO buyer_rfq_workflow(rfq_id) VALUES(?)', (rfq,))
            conn.execute('UPDATE buyer_rfq_workflow SET buyer_id=? WHERE rfq_id=?', (buyer, rfq))
    assert {row['id'] for row in admin.get(base + '/rfqs').json()['items']} == set(ids)
    assert {row['id'] for row in sales.get(base + '/rfqs').json()['items']} == {ids[0]}
    assert [sales.get(f'{base}/rfqs/{rfq}').status_code for rfq in ids] == [200, 404, 404]
    assert 'Company 2' not in sales.get(base + '/options').text
    with connection() as conn:  # an admin assigns the conversation of the unlinked request to this person
        conn.execute("INSERT INTO buyer_portal_accounts(id,email,company,country,password_hash,created_at) VALUES(1,'b@example.test','B','Oman','x','2026')")
        conn.execute("INSERT INTO buyer_portal_requests VALUES(?,1,'key','{}')", (ids[2],))
        conn.execute('INSERT INTO buyer_portal_request_staff VALUES(?,2)', (ids[2],))
    assert {row['id'] for row in sales.get(base + '/rfqs').json()['items']} == {ids[0], ids[2]}
    assert sales.get(base + '/summary').json()['counts']['total'] == 2
    assert [sales.get(f'{base}/rfqs/{rfq}').status_code for rfq in ids] == [200, 404, 200]


@pytest.fixture
def buyers(tmp_path, monkeypatch):
    monkeypatch.setenv('TRADE_DATA_DIR', str(tmp_path))
    with connection() as conn:
        conn.executescript("""
            CREATE TABLE buyers(id INTEGER PRIMARY KEY);
            CREATE TABLE users(id INTEGER PRIMARY KEY,email TEXT,role TEXT,active INTEGER);
            CREATE TABLE sessions(token TEXT PRIMARY KEY,user_id INTEGER,expires_at TEXT);
            INSERT INTO users VALUES(1,'one@example.test','supplier_manager',1),(2,'two@example.test','supplier_manager',1),
                (3,'admin@example.test','admin',1),(4,'sales@example.test','sales',1);""")
        for user in (1, 2, 3, 4):
            conn.execute("INSERT INTO sessions VALUES(?,?,'2099-01-01')", (digest(f'user-{user}'), user))
    rfq_storage.migrate(connection)
    app = FastAPI()
    app.include_router(buyer_portal.router)
    staff = {n: TestClient(app, cookies={'cp_session': f'user-{n}'}) for n in (1, 2, 3, 4)}
    return TestClient(app), staff


BASE = '/api/v1/buyer-portal'
DETAILS = {'company': 'Buyer Company', 'country': 'US', 'email': 'buyer@example.test'}


def open_account(client, manager, password=PASSWORD):
    token = manager.post(BASE + '/staff/invitations', json=DETAILS).json()['token']
    assert client.post(BASE + '/setup', json={'token': token, 'password': password}).status_code == 201
    reply = client.post(BASE + '/login', json={'email': DETAILS['email'], 'password': password})
    return {'Authorization': 'Bearer ' + reply.json()['token']}


def test_staff_can_turn_buyer_access_off_and_on_again(buyers):
    client, staff = buyers
    buyer = open_account(client, staff[1])
    account = staff[1].get(BASE + '/staff/accounts').json()['items'][0]
    assert account['active'] == 1 and 'password_hash' not in account
    assert staff[2].get(BASE + '/staff/accounts').json()['items'] == []
    disable = {'account_id': account['id']}
    assert client.post(BASE + '/staff/accounts/disable', json=disable).status_code == 401
    assert client.post(BASE + '/staff/accounts/disable', headers=buyer, json=disable).status_code == 401
    assert staff[4].post(BASE + '/staff/accounts/disable', json=disable).status_code == 403
    assert staff[2].post(BASE + '/staff/accounts/disable', json=disable).status_code == 404  # another manager's buyer
    assert client.get(BASE + '/account', headers=buyer).status_code == 200
    assert staff[1].post(BASE + '/staff/accounts/disable', json=disable).status_code == 200
    assert client.get(BASE + '/account', headers=buyer).status_code == 401
    for guess in (PASSWORD, 'disabled-disabled'):
        assert client.post(BASE + '/login', json={'email': DETAILS['email'], 'password': guess}).status_code == 401
    assert staff[2].post(BASE + '/staff/invitations', json=DETAILS).status_code == 409
    again = open_account(client, staff[1], 'another-password-2026')
    assert client.get(BASE + '/account', headers=again).status_code == 200
    assert staff[3].get(BASE + '/staff/accounts').json()['items'][0]['active'] == 1


def test_buyer_sign_in_upgrades_an_old_hash_and_limits_guesses(buyers):
    client, staff = buyers
    open_account(client, staff[1])
    with connection() as conn:
        conn.execute('UPDATE buyer_portal_accounts SET password_hash=?', (old_hash(PASSWORD),))
    assert client.post(BASE + '/login', json={'email': DETAILS['email'], 'password': PASSWORD}).status_code == 200
    with connection() as conn:
        assert conn.execute('SELECT password_hash FROM buyer_portal_accounts').fetchone()[0].startswith(passwords.CURRENT)
    codes = [client.post(BASE + '/login', json={'email': DETAILS['email'], 'password': f'wrong-password-{n}'}).status_code for n in range(10)]
    assert codes[0] == 401 and codes[-1] == 429


def during_check(monkeypatch, module, sql):
    """Run the SQL once, at the moment the sign-in has just compared the password."""
    real, steps = passwords.verify_password, [sql]

    def verify(password, stored):
        result = real(password, stored)
        if steps:
            with connection() as other:
                other.execute(*steps.pop())
        return result
    monkeypatch.setattr(module, 'verify_password', verify)


def test_buyer_turned_off_during_sign_in_gets_no_session(buyers, monkeypatch):
    client, staff = buyers
    buyer, login = open_account(client, staff[1]), {'email': DETAILS['email'], 'password': PASSWORD}
    # An upgrade of the same password by another sign-in must not refuse this one.
    during_check(monkeypatch, buyer_portal, ('UPDATE buyer_portal_accounts SET password_hash=?', (old_hash(PASSWORD),)))
    assert client.post(BASE + '/login', json=login).status_code == 200
    during_check(monkeypatch, buyer_portal, ('UPDATE buyer_portal_accounts SET password_hash=?', (passwords.DISABLED,)))
    with connection() as conn:
        before = conn.execute('SELECT count(*) FROM buyer_portal_sessions').fetchone()[0]
    assert client.post(BASE + '/login', json=login).status_code == 401
    with connection() as conn:
        assert conn.execute('SELECT count(*) FROM buyer_portal_sessions').fetchone()[0] == before
    assert client.get(BASE + '/account', headers=buyer).status_code == 401  # a session left behind is useless too


def test_one_buyer_cannot_send_endless_requests(buyers):
    client, staff = buyers
    buyer = open_account(client, staff[1])
    codes = {client.post(BASE + '/requests', headers=buyer, json={
        'request_key': f'550e8400-e29b-41d4-a716-4466554{n:05d}', 'delivery_location': '12 Wharf Road, New York, US',
        'message': 'Hello', 'contact': 'in_app', 'specification': {'product': 'Mailer box'}}).status_code for n in range(60)}
    assert codes == {201, 429}


def test_supplier_sign_in_upgrades_the_hash_and_clears_old_sessions(tmp_path, monkeypatch):
    monkeypatch.setenv('TRADE_DATA_DIR', str(tmp_path))
    path = tmp_path / 'trade.db'
    with closing(sqlite3.connect(path)) as conn, conn:
        conn.executescript("""
          CREATE TABLE users(id INTEGER PRIMARY KEY,email TEXT,role TEXT,active INTEGER,name TEXT);
          CREATE TABLE sessions(token TEXT PRIMARY KEY,user_id INTEGER,expires_at TEXT);
          CREATE TABLE vendors(id INTEGER PRIMARY KEY,code TEXT UNIQUE,name TEXT,email TEXT,status TEXT,
              am_user_id INTEGER,city TEXT,address TEXT);
          INSERT INTO vendors(id,code,name,status) VALUES(1,'V1','Cartons','active');""")
    portal_migration.migrate(path)
    with connection() as conn:
        conn.execute("INSERT INTO supplier_profiles(vendor_id,email,password_hash,email_verified_at,created_at) VALUES(1,'s@example.test',?,'2026','2026')", (old_hash(PASSWORD),))
        conn.execute("INSERT INTO supplier_sessions VALUES('old',1,'2020-01-01')")
    app = FastAPI()
    app.include_router(supplier_portal.router)
    client = TestClient(app)
    login = {'email': 's@example.test', 'password': PASSWORD}
    assert client.post('/api/v1/supplier-portal/login', json=login).status_code == 200
    with connection() as conn:
        assert conn.execute('SELECT password_hash FROM supplier_profiles').fetchone()[0].startswith(passwords.CURRENT)
        assert conn.execute("SELECT count(*) FROM supplier_sessions WHERE digest='old'").fetchone()[0] == 0
    assert client.post('/api/v1/supplier-portal/login', json=login).status_code == 200
    # Behind a trusted proxy, one address that guesses does not lock the supplier out from another address.
    monkeypatch.setenv('CARDBOARD_TRUST_CLIENT_IP_HEADER', '1')
    codes = [client.post('/api/v1/supplier-portal/login', json={**login, 'password': 'wrong'},
                         headers={'x-cardboard-client-ip': '203.0.113.5'}).status_code for _ in range(10)]
    assert codes[0] == 401 and codes[-1] == 429
    elsewhere = {'x-cardboard-client-ip': '198.51.100.7'}
    assert client.post('/api/v1/supplier-portal/login', json=login, headers=elsewhere).status_code == 200
    # A supplier suspended while the password is being checked gets no session.
    during_check(monkeypatch, supplier_portal, ('UPDATE supplier_profiles SET suspended=1', ()))
    assert client.post('/api/v1/supplier-portal/login', json=login, headers=elsewhere).status_code == 401


def test_webhook_refuses_strange_signatures_and_an_empty_key():
    stamp = str(int(time.time()))
    headers = {'svix-id': 'm1', 'svix-timestamp': stamp, 'svix-signature': 'v1,é'}
    for secret in ('whsec_' + base64.b64encode(b'key').decode(), 'whsec_'):
        with pytest.raises(ValueError):
            mail.verify_webhook(b'{}', headers, secret)


def test_missing_virus_scanner_blocks_uploads_only_when_required(monkeypatch):
    for name in ('UPLOAD_REQUIRE_MALWARE_SCAN', 'SUPPLIER_REQUIRE_MALWARE_SCAN', 'STOCK_ENVIRONMENT'):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setattr(attachments.shutil, 'which', lambda name: None)
    assert not attachments.scan_required('SUPPLIER_REQUIRE_MALWARE_SCAN')
    assert attachments.scan_bytes(b'%PDF-', 'pdf').startswith('Unavailable')
    monkeypatch.setenv('UPLOAD_REQUIRE_MALWARE_SCAN', 'true')
    with pytest.raises(ValueError):
        attachments.scan_bytes(b'%PDF-', 'pdf', attachments.scan_required('SUPPLIER_REQUIRE_MALWARE_SCAN'))
