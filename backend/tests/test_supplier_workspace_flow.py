"""Admin workspace endpoints for the supplier pages: enquiries, invitations, verification, inventory, directory."""
import base64
import datetime as dt
import hashlib
import hmac
import json
import re
import sqlite3
import time
from contextlib import closing

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from agents.supplier_discovery import onboarding, portal, portal_migration

BASE = '/api/v1/supplier-portal'
APPS = '/api/v1/supplier-onboarding'
ADMIN_TOKEN = '8c6976e5b5410415bde908bd4dee15dfb167a9c873fc4bb8a81f6f2ab448a918'  # sha256('admin'), as in test_supplier_portal
PASSWORD = 'workspace-pass-2026'


def build(tmp_path, monkeypatch):
    monkeypatch.setenv('TRADE_DATA_DIR', str(tmp_path))
    monkeypatch.delenv('SUPPLIER_EMAIL_MODE', raising=False)
    monkeypatch.setenv('STOCK_EMAIL_MODE', 'mock')
    monkeypatch.setenv('SUPPLIER_PUBLIC_URL', 'http://127.0.0.1:3121')
    path = tmp_path / 'trade.db'
    with closing(sqlite3.connect(path)) as conn, conn:
        conn.executescript("""
          CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,email TEXT,role TEXT,active INTEGER);
          CREATE TABLE sessions(token TEXT PRIMARY KEY,user_id INTEGER,expires_at TEXT);
          CREATE TABLE vendors(id INTEGER PRIMARY KEY,code TEXT UNIQUE,name TEXT,email TEXT,phone TEXT,website TEXT,
             status TEXT,am_user_id INTEGER,product_lines TEXT,created_at TEXT,legal_name TEXT,city TEXT,address TEXT,business_type TEXT);
          CREATE TABLE discovery_leads(id INTEGER PRIMARY KEY,company TEXT,email TEXT,linked_vendor_id INTEGER,country TEXT,source_type TEXT,discovered_at TEXT);
          INSERT INTO users VALUES(1,'Admin One','admin@example.test','admin',1);
          INSERT INTO users VALUES(2,'Sales One','sales@example.test','sales',1);
          INSERT INTO sessions VALUES('%s',1,'2099-01-01');
          INSERT INTO vendors VALUES(1,'EXIST','Existing Supplier','existing@example.test','','','active',NULL,'[]','2026-01-01',NULL,'Lahore',NULL,'manufacturer');
        """ % ADMIN_TOKEN)
    portal_migration.migrate(path)
    app = FastAPI()
    app.include_router(portal.router)
    app.include_router(onboarding.router)
    return app, path


ONBOARDING_PROFILE = {
    'registration': 'QA-REG', 'tax_registration': 'QA-NTN', 'representative': 'Fixture contact',
    'phone': '03001234567', 'operating_since': '2000-01-01',
}


def upload_checklist(client):
    documents = []
    for document_type in ('registration', 'tax', 'authority', 'facility', 'history', 'bank'):
        response = client.post(f'{BASE}/files/document', json={
            'name': 'sample.pdf', 'content': 'JVBERi0xLjQK', 'document_type': document_type,
        })
        assert response.status_code == 200, response.text
        documents.append(response.json())
    return documents


def complete_checklist(client):
    documents = upload_checklist(client)
    response = client.post(f'{BASE}/onboarding/submit')
    assert response.status_code == 200, response.text
    return documents


def apply(client, company, email, phone='03001234567'):
    response = client.post(f'{APPS}/applications', json={
        'company': company, 'representative': 'Test Person', 'email': email, 'phone': phone, 'address': 'Industrial Estate',
        'city': 'Lahore', 'country': 'Pakistan', 'business_type': 'Manufacturer', 'categories': 'Cartons'})
    assert response.status_code == 201
    return response.json()['id']


def test_application_workspace(tmp_path, monkeypatch):
    app, _ = build(tmp_path, monkeypatch)
    admin, public = TestClient(app, cookies={'cp_session': 'admin'}), TestClient(app)
    first = apply(admin, 'Workspace Alpha', 'alpha@example.test')
    second = apply(admin, 'Workspace Alpha Ltd', 'alpha@example.test', '03007654321')
    listing = admin.get(f'{APPS}/applications').json()
    assert listing['total'] == 2 and listing['counts'] == {'Enquiry received': 2} and listing['duplicates'] == 1
    assert admin.get(f'{APPS}/applications', params={'status': 'Approved'}).json()['items'] == []
    assert admin.get(f'{APPS}/applications', params={'status': 'Nonsense'}).status_code == 422
    assert [row['company'] for row in admin.get(f'{APPS}/applications', params={'q': 'Ltd'}).json()['items']] == ['Workspace Alpha Ltd']
    detail = admin.get(f'{APPS}/applications/{second}').json()
    assert detail['similar'][0]['id'] == first and 'same email' in detail['similar'][0]['reasons']
    assert {'id': 1, 'name': 'Existing Supplier'} not in detail['reviewers']
    # reviewer and notes
    assert admin.post(f'{APPS}/applications/{first}/assign', json={'user_id': 2}).status_code == 422  # sales cannot review
    assert admin.post(f'{APPS}/applications/{first}/assign', json={'user_id': 1}).status_code == 200
    assert admin.post(f'{APPS}/applications/{first}/review', json={'action': 'Note', 'reason': 'Called the owner'}).status_code == 200
    assert admin.post(f'{APPS}/applications/{first}/review', json={'action': 'More information requested', 'reason': ' '}).status_code == 422
    assert admin.post(f'{APPS}/applications/{first}/review', json={'action': 'More information requested', 'reason': 'Send NTN'}).status_code == 200
    detail = admin.get(f'{APPS}/applications/{first}').json()
    assert detail['application']['status'] == 'More information requested' and detail['application']['assigned_name'] == 'Admin One'
    assert [h['action'] for h in detail['history']][:3] == ['More information requested', 'Note', 'Reviewer assigned']
    assert admin.post(f'{APPS}/applications/{second}/review', json={'action': 'Rejected', 'reason': 'Duplicate'}).status_code == 200
    # public callers and sales sessions see nothing
    assert public.get(f'{APPS}/applications').status_code == 401
    assert public.post(f'{APPS}/applications', json={}).status_code == 401
    assert public.post(f'{APPS}/applications/{first}/assign', json={'user_id': 1}).status_code == 401


def test_invitation_workspace_uses_mock_outbox(tmp_path, monkeypatch):
    app, path = build(tmp_path, monkeypatch)
    admin, public = TestClient(app, cookies={'cp_session': 'admin'}), TestClient(app)
    application = apply(admin, 'Invite Me Ltd', 'invite@example.test')
    target = {'application_id': application}
    blocked = admin.post(f'{BASE}/admin/invitations/preview', json=target).json()
    assert blocked['blockers'] and blocked['mode'] == 'mock'
    assert admin.post(f'{BASE}/admin/invitations', json=target).status_code == 409  # not approved yet
    admin.post(f'{APPS}/applications/{application}/review', json={'action': 'Approved', 'reason': 'ok'})
    eligible = [i for i in admin.get(f'{BASE}/admin/invitations/eligible').json()['items'] if i['application_id'] == application]
    assert eligible and eligible[0]['blocker'] is None
    preview = admin.post(f'{BASE}/admin/invitations/preview', json=target).json()
    assert preview['blockers'] == [] and preview['will_open_account'] and 'token=' not in preview['body']
    sent = admin.post(f'{BASE}/admin/invitations', json=target)
    assert sent.status_code == 200 and sent.json()['mode'] == 'mock' and sent.json()['outbox_file']
    outbox = tmp_path / 'outbox' / 'stock-monitor' / sent.json()['outbox_file']
    mail = outbox.read_text().replace('=\n', '').replace('=3D', '=')
    token = re.search(r'token=([A-Za-z0-9_-]{43})', mail)[1]
    listing = admin.get(f'{BASE}/admin/invitations').json()
    assert listing['counts'] == {'test only': 1} and listing['items'][0]['channel'] == 'mock outbox'
    detail = admin.get(f'{BASE}/admin/invitations/{sent.json()["id"]}').json()
    assert [e['action'] for e in detail['events']][:2] == ['Access email written to mock outbox', 'Access email submitted']
    # resend replaces the old link, which then stops working
    again = admin.post(f'{BASE}/admin/invitations', json={**target, 'resend': True}).json()
    assert public.post(f'{BASE}/register', json={'token': token, 'password': PASSWORD}).status_code == 400
    states = {row['id']: row['state'] for row in admin.get(f'{BASE}/admin/invitations').json()['items']}
    assert states[sent.json()['id']] == 'revoked' and states[again['id']] == 'test only'
    vendor_id = again['vendor_id']
    assert admin.post(f'{BASE}/admin/vendors/{vendor_id}/invitations/{again["id"]}/revoke').status_code == 200
    assert admin.get(f'{BASE}/admin/invitations', params={'state': 'revoked'}).json()['total'] == 2
    assert admin.get(f'{BASE}/admin/invitations', params={'state': 'bogus'}).status_code == 422
    assert public.get(f'{BASE}/admin/invitations').status_code == 401


LIVE = {'SUPPLIER_EMAIL_MODE': 'resend', 'SUPPLIER_LIVE_SEND_AUTHORIZATION': 'authorized', 'STOCK_RESEND_DOMAIN_VERIFIED': 'true',
        'RESEND_API_KEY': 'fixture-key', 'SUPPLIER_PUBLIC_URL': 'https://example.test', 'CARDBOARD_DISABLE_PROVIDERS': '1'}


def live_invite(tmp_path, monkeypatch, status=200, **changes):
    """An approved supplier with a working link, live email settings and a fake Resend."""
    app, path = build(tmp_path, monkeypatch)
    for name in ('STOCK_ENVIRONMENT', 'STOCK_LIVE_SEND_AUTHORIZATION', 'CARDBOARD_RECOVERY_MODE'):
        monkeypatch.delenv(name, raising=False)
    admin = TestClient(app, cookies={'cp_session': 'admin'})
    application = apply(admin, 'Live Ltd', 'live@example.test')
    admin.post(f'{APPS}/applications/{application}/review', json={'action': 'Approved', 'reason': 'ok'})
    first = admin.post(f'{BASE}/admin/invitations', json={'application_id': application}).json()
    for name, value in {**LIVE, **changes}.items():
        monkeypatch.setenv(name, value)
    calls, original = [], httpx.Client

    def answer(request):
        calls.append(request)
        return httpx.Response(status, json={'id': 'fixture-id'})
    monkeypatch.setattr(httpx, 'Client', lambda **kwargs: original(transport=httpx.MockTransport(answer), **kwargs))

    def send(authorization='SEND LIVE'):
        return admin.post(f'{BASE}/admin/invitations', json={'application_id': application, 'resend': True, 'authorization': authorization})

    def states():
        return {row['id']: row['state'] for row in admin.get(f'{BASE}/admin/invitations').json()['items']}
    return send, states, calls, first['id']


def test_live_invitation_has_its_own_switch(tmp_path, monkeypatch):
    send, states, calls, first = live_invite(tmp_path, monkeypatch)
    sent = send()
    assert sent.status_code == 200 and sent.json()['mode'] == 'resend', sent.text
    body = json.loads(calls[0].content)
    assert len(calls) == 1 and str(calls[0].url) == 'https://api.resend.com/emails' and body['to'] == ['live@example.test']
    assert 'https://example.test/supplier/register?token=' in body['text']
    assert states() == {first: 'revoked', sent.json()['id']: 'sent'}
    # The same settings must not switch on stock emails or drafts.
    from agents.supplier_stock_monitor import mail
    assert mail.config()['mode'] == 'mock' and not mail.config()['live_ready'] and mail.resend_key() == ''
    with pytest.raises(ValueError):
        mail.ResendOutbound().submit({}, 'fixture', 'SEND LIVE')
    assert len(calls) == 1


@pytest.mark.parametrize('name', ['SUPPLIER_LIVE_SEND_AUTHORIZATION', 'STOCK_RESEND_DOMAIN_VERIFIED', 'RESEND_API_KEY'])
def test_incomplete_live_setup_gives_the_reason_and_keeps_the_old_link(tmp_path, monkeypatch, name):
    send, states, calls, first = live_invite(tmp_path, monkeypatch, **{name: ''})
    refused = send()
    assert refused.status_code == 503 and name in refused.json()['detail'] and 'fixture-key' not in refused.text
    assert states() == {first: 'test only'} and not calls


def test_live_invitation_needs_confirmation(tmp_path, monkeypatch):
    send, states, calls, first = live_invite(tmp_path, monkeypatch)
    refused = send('')
    assert refused.status_code == 409 and 'SEND LIVE' in refused.json()['detail']
    assert states() == {first: 'test only'} and not calls


def test_refused_by_resend_is_shown_as_failed(tmp_path, monkeypatch):
    send, states, calls, first = live_invite(tmp_path, monkeypatch, status=403)
    refused = send()
    assert refused.status_code == 503 and len(calls) == 1
    assert 'refused the sender domain' in refused.json()['detail'] and 'fixture-key' not in refused.text and 'token=' not in refused.text
    # The link the supplier already has keeps working when the new email was refused.
    assert states().pop(first) == 'test only' and sorted(states().values()) == ['failed', 'test only']


def test_uncertain_send_can_be_repeated_and_leaves_one_link(tmp_path, monkeypatch):
    send, states, calls, first = live_invite(tmp_path, monkeypatch, status=500)
    unsure = send()
    assert unsure.status_code == 503 and 'code 500' in unsure.json()['detail']
    assert states()[first] == 'test only'
    original = portal.deliver
    monkeypatch.setattr(portal, 'deliver', lambda payload, identifier, authorization: {'id': 'fixture-' + identifier, 'status': 'Sent'})
    again = send()
    assert again.status_code == 200, again.text
    assert sorted(states().values()) == ['revoked', 'revoked', 'sent'] and states()[again.json()['id']] == 'sent'
    assert original is not portal.deliver and len(calls) == 1


def test_double_click_is_refused_while_an_invitation_is_being_sent(tmp_path, monkeypatch):
    send, states, calls, first = live_invite(tmp_path, monkeypatch)
    inner = []

    def slow(payload, identifier, authorization):
        inner.append(send())  # a second click while the first email is on its way
        return {'id': 'fixture-' + identifier, 'status': 'Sent'}
    monkeypatch.setattr(portal, 'deliver', slow)
    assert send().status_code == 200
    assert len(inner) == 1 and inner[0].status_code == 409 and 'being sent right now' in inner[0].json()['detail']
    assert sorted(states().values()) == ['revoked', 'sent']
    # A send that was interrupted long ago does not block the supplier for ever.
    with closing(sqlite3.connect(tmp_path / 'trade.db')) as conn, conn:
        conn.execute("UPDATE supplier_access_tokens SET status='Queued',created_at='2026-01-01T00:00:00.000Z' WHERE status='Sent'")
    monkeypatch.setattr(portal, 'deliver', lambda payload, identifier, authorization: {'id': 'later-' + identifier, 'status': 'Sent'})
    assert send().status_code == 200


def test_signed_resend_event_marks_the_invitation_delivered(tmp_path, monkeypatch):
    """Resend -> website -> this route. Only an event with the right signature may change what the console shows."""
    from agents.supplier_stock_monitor import api
    send, states, _, _ = live_invite(tmp_path, monkeypatch)
    sent = send().json()['id']
    with closing(sqlite3.connect(tmp_path / 'trade.db')) as conn, conn:
        conn.executescript("""CREATE TABLE stock_delivery_events(id TEXT PRIMARY KEY,provider_id TEXT,kind TEXT,created_at TEXT,payload_hash TEXT);
          CREATE TABLE stock_messages(id INTEGER PRIMARY KEY,provider_id TEXT,direction TEXT)""")
    app = FastAPI()
    app.include_router(api.webhooks)
    public, url = TestClient(app), '/api/v1/stock-hooks/resend'
    key = b'fixture-webhook-key'
    raw = json.dumps({'type': 'email.delivered', 'data': {'email_id': 'fixture-id'}}).encode()

    def headers(key=key, age=0, event='event-1'):
        stamp = str(int(time.time()) - age)
        value = hmac.new(key, f'{event}.{stamp}.'.encode() + raw, hashlib.sha256).digest()
        return {'svix-id': event, 'svix-timestamp': stamp, 'svix-signature': 'v1,' + base64.b64encode(value).decode()}
    monkeypatch.delenv('STOCK_WEBHOOK_SECRET', raising=False)
    assert public.post(url, content=raw, headers=headers()).status_code == 503  # no secret on the server yet
    monkeypatch.setenv('STOCK_WEBHOOK_SECRET', 'whsec_' + base64.b64encode(key).decode())
    for body, signed in ((raw, headers(b'another-key')), (raw + b' ', headers()), (raw, headers(age=600)), (raw, {})):
        assert public.post(url, content=body, headers=signed).status_code == 401
    assert states()[sent] == 'sent'
    assert public.post(url, content=raw, headers=headers()).json() == {'ok': True}
    assert states()[sent] == 'delivered'
    assert public.post(url, content=raw, headers=headers()).json() == {'duplicate': True}


def test_each_supplier_is_listed_once_with_its_last_invitation(tmp_path, monkeypatch):
    app, path = build(tmp_path, monkeypatch)
    admin, url = TestClient(app, cookies={'cp_session': 'admin'}), f'{BASE}/admin/managed-suppliers'
    form = {'company': 'Existing Supplier', 'email': 'existing@example.test', 'city': 'Lahore', 'address': 'Industrial Estate',
            'evidence': 'Visited the facility', 'vendor_id': 1}
    for _ in range(2):  # inviting an existing supplier again adds a second approved application
        assert admin.post(url, json=form).status_code == 201

    def account():
        rows = admin.get(url).json()['items']
        assert [row['id'] for row in rows] == [1]
        return rows[0]

    def ready():
        return [item['vendor_id'] for item in admin.get(f'{BASE}/admin/invitations/eligible').json()['items'] if not item['blocker']]
    assert account()['invitation_state'] is None and account()['invitation_at'] is None and account()['blocker'] is None
    assert ready() == [1]
    for _ in range(2):
        assert admin.post(f'{BASE}/admin/vendors/1/invite', json={'resend': True}).status_code == 200
    row = account()
    assert row['invitation_state'] == 'test only' and row['invitation_at'] and ready() == []
    admin.post(f'{BASE}/admin/vendors/1/invitations/{row["invitation_id"]}/revoke')
    assert account()['invitation_state'] == 'revoked' and ready() == [1]
    with closing(sqlite3.connect(path)) as conn, conn:  # no approval any more: the page must not offer an invitation
        conn.execute("UPDATE vendors SET status='onboarding'")
        conn.execute("UPDATE supplier_applications SET status='Rejected'")
    assert 'approved by an admin' in account()['blocker'] and ready() == []


def test_existing_supplier_and_lead_are_invited_without_a_second_record(tmp_path, monkeypatch):
    app, path = build(tmp_path, monkeypatch)
    with closing(sqlite3.connect(path)) as conn, conn:
        conn.execute("INSERT INTO users VALUES(3,'Manager','manager@example.test','supplier_manager',1)")
        conn.execute("INSERT INTO sessions VALUES(?,3,'2099-01-01')", (portal.digest('manager'),))
        conn.execute("UPDATE vendors SET phone='042-1',website='https://existing.test',am_user_id=2 WHERE id=1")
        conn.execute("INSERT INTO discovery_leads VALUES(7,'Lead Ltd','lead@example.test',NULL,'Pakistan','web','2026-01-01')")
        conn.execute("INSERT INTO discovery_leads VALUES(8,'Far Ltd','far@example.test',NULL,'India','web','2026-01-01')")
    admin = TestClient(app, cookies={'cp_session': 'admin'})
    manager = TestClient(app, cookies={'cp_session': 'manager'})
    url = f'{BASE}/admin/managed-suppliers'

    def form(company, email, **extra):
        return {'company': company, 'email': email, 'city': 'Karachi', 'address': 'Industrial Estate', 'evidence': 'Visited the facility', **extra}
    clash = admin.post(url, json=form('Existing Supplier', 'existing@example.test'))
    assert clash.status_code == 409 and clash.json()['detail']['vendor_ids'] == [1]
    for extra in ({'vendor_id': 1}, {'lead_id': 7}):
        assert manager.post(url, json=form('Existing Supplier', 'existing@example.test', **extra)).status_code == 403
    done = admin.post(url, json=form('Existing Supplier', 'existing@example.test', vendor_id=1, lines=['Cartons']))
    assert done.status_code == 201 and done.json()['vendor_id'] == 1, done.text
    lead = admin.post(url, json=form('Lead Ltd', 'lead@example.test', lead_id=7, phone='0300 1234567', type='mill'))
    assert lead.status_code == 201, lead.text
    assert admin.post(url, json=form('Far Ltd', 'far@example.test', lead_id=8)).status_code == 409
    with closing(sqlite3.connect(path)) as conn:
        assert conn.execute('SELECT phone,website,am_user_id,city,product_lines FROM vendors WHERE id=1').fetchone() == (
            '042-1', 'https://existing.test', 2, 'Karachi', '["Cartons"]')
        assert conn.execute('SELECT linked_vendor_id FROM discovery_leads ORDER BY id').fetchall() == [(lead.json()['vendor_id'],), (None,)]
        assert conn.execute('SELECT phone,business_type,am_user_id FROM vendors WHERE id=?', (lead.json()['vendor_id'],)).fetchone() == ('0300 1234567', 'mill', 1)
        assert conn.execute('SELECT count(*) FROM vendors').fetchone() == (2,)
        assert conn.execute("SELECT count(*) FROM supplier_applications WHERE company='Far Ltd'").fetchone() == (0,)
    for vendor in (1, lead.json()['vendor_id']):
        assert admin.post(f'{BASE}/admin/vendors/{vendor}/invite', json={'resend': True}).status_code == 200


def test_creating_a_supplier_then_emailing_works_and_a_link_can_replace_a_failed_email(tmp_path, monkeypatch):
    """The steps of the "Create supplier and send invitation" button on the Supplier access page."""
    app, _ = build(tmp_path, monkeypatch)
    for name, value in LIVE.items():
        monkeypatch.setenv(name, value)
    status, original = [200], httpx.Client
    monkeypatch.setattr(httpx, 'Client', lambda **kwargs: original(transport=httpx.MockTransport(
        lambda request: httpx.Response(status[0], json={'id': 'fixture-id'})), **kwargs))
    admin = TestClient(app, cookies={'cp_session': 'admin'})
    for index, expected in enumerate(('Sent', 'Failed')):
        status[0] = 200 if expected == 'Sent' else 403
        vendor = admin.post(f'{BASE}/admin/managed-suppliers', json={
            'company': f'Button Supplier {index}', 'email': f'button{index}@example.test', 'city': 'Lahore',
            'address': 'Industrial Estate', 'evidence': 'Visited the facility'}).json()['vendor_id']
        invite = f'{BASE}/admin/vendors/{vendor}/invite'
        sent = admin.post(invite, json={'resend': True, 'authorization': 'SEND LIVE'})
        assert sent.status_code == (200 if expected == 'Sent' else 503)
        row = next(item for item in admin.get(f'{BASE}/admin/managed-suppliers').json()['items'] if item['id'] == vendor)
        assert row['invitation_status'] == expected and row['invitation_active']
    link = admin.post(invite, json={'delivery': 'manual', 'resend': True})
    assert link.status_code == 200 and '/supplier/register?token=' in link.json()['invitation_url']


def test_manager_creates_single_use_manual_invitation(tmp_path, monkeypatch):
    app, path = build(tmp_path, monkeypatch)
    with closing(sqlite3.connect(path)) as conn, conn:
        for user_id, token in ((3, 'assigned-manager'), (4, 'other-manager')):
            conn.execute("INSERT INTO users VALUES(?,?,?,'supplier_manager',1)",
                         (user_id, token, token + '@example.test'))
            conn.execute("INSERT INTO sessions VALUES(?,?,'2099-01-01')", (portal.digest(token), user_id))
    manager = TestClient(app, cookies={'cp_session': 'assigned-manager'})
    other_manager = TestClient(app, cookies={'cp_session': 'other-manager'})
    admin = TestClient(app, cookies={'cp_session': 'admin'})
    supplier = TestClient(app)

    def unexpected_email(*_args):
        raise AssertionError('Manual invitations must never send an email')

    monkeypatch.setattr(portal, 'deliver', unexpected_email)
    email = 'manager-invite@example.test'
    result = manager.post(f'{BASE}/admin/managed-suppliers', json={
        'company': 'Manager Supplier', 'email': email, 'city': 'Lahore',
        'address': 'Industrial Estate', 'evidence': 'Reviewed company registration',
    })
    assert result.status_code == 201, result.text
    vendor = result.json()['vendor_id']
    invite_url = f'{BASE}/admin/vendors/{vendor}/invite'
    payload = {'delivery': 'manual'}
    assert supplier.post(invite_url, json=payload).status_code == 401
    assert other_manager.post(invite_url, json=payload).status_code == 403
    result = manager.post(invite_url, json=payload)
    assert result.status_code == 200, result.text
    invitation = result.json()
    link = re.fullmatch(r'http://127\.0\.0\.1:3121/supplier/register\?token=([A-Za-z0-9_-]{43})', invitation['invitation_url'])
    assert link and invitation['mode'] == 'manual'
    token = link[1]
    with closing(sqlite3.connect(path)) as conn:
        assert conn.execute('SELECT digest,provider_id FROM supplier_access_tokens WHERE id=?',
                            (invitation['id'],)).fetchone() == (portal.digest(token), None)
    pending = admin.get(f'{BASE}/admin/invitations', params={'state': 'pending'}).json()['items']
    assert len(pending) == 1 and pending[0]['channel'] == 'manual link'
    assert 'invitation_url' not in pending[0]
    assert manager.post(invite_url, json=payload).status_code == 409
    setup = {'token': token, 'password': PASSWORD}
    assert supplier.post(f'{BASE}/register', json=setup).status_code == 200
    assert supplier.post(f'{BASE}/register', json=setup).status_code == 400
    credentials = {'email': email, 'password': PASSWORD}
    assert supplier.post(f'{BASE}/login', json=credentials).status_code == 200
    with closing(sqlite3.connect(path)) as conn, conn:
        conn.execute("UPDATE vendors SET status='blocked' WHERE id=?", (vendor,))
    assert supplier.post(f'{BASE}/login', json=credentials).status_code == 401


def test_verification_inventory_and_directory(tmp_path, monkeypatch):
    app, path = build(tmp_path, monkeypatch)
    admin = TestClient(app, cookies={'cp_session': 'admin'})
    one, two = TestClient(app), TestClient(app)
    with closing(sqlite3.connect(path)) as conn, conn:
        conn.execute("INSERT INTO vendors VALUES(2,'SECOND','Second Supplier','second@example.test','','','active',NULL,'[]','2026-01-02',NULL,'Karachi',NULL,'converter')")
        conn.execute("INSERT INTO vendors VALUES(3,'THIRD','Third Supplier','third@example.test','','','active',NULL,'[]','2026-01-03',NULL,'Dubai',NULL,'converter')")
        conn.execute("INSERT INTO vendors VALUES(4,'FOURTH','Fourth Supplier','fourth@example.test','','','new',NULL,'[]','2026-01-04',NULL,'Lahore',NULL,'converter')")
        conn.execute("INSERT INTO vendors VALUES(5,'FIFTH','Fifth Supplier','fifth@example.test','','','active',NULL,'[]','2026-01-05',NULL,'Lahore',NULL,'converter')")
        conn.executemany("INSERT INTO discovery_leads(company,linked_vendor_id,country) VALUES(?,?,?)",
                         [('Existing', 1, 'Pakistan'), ('Second', 2, 'Pakistan'), ('Third', 3, 'United Arab Emirates'), ('Fourth', 4, 'Pakistan')])
    # OQ-054: only admin-approved (active) suppliers with Pakistan evidence can be invited.
    for vendor, reason in ((3, 'Only Pakistani'), (4, 'approved by an admin'), (5, 'no evidence')):
        response = admin.post(f'{BASE}/admin/invitations', json={'vendor_id': vendor})
        assert response.status_code == 409 and reason in response.json()['detail'], (vendor, response.text)
        assert reason in admin.post(f'{BASE}/admin/invitations/preview', json={'vendor_id': vendor}).json()['blockers'][0]
    eligible = {i['vendor_id']: i['blocker'] for i in admin.get(f'{BASE}/admin/invitations/eligible').json()['items']}
    assert 4 not in eligible and 'Only Pakistani' in eligible[3] and eligible[2] is None
    for vendor, client, email in ((1, one, 'existing@example.test'), (2, two, 'second@example.test')):
        tokens = []
        monkeypatch.setattr(portal, 'deliver', lambda payload, identifier, auth, tokens=tokens: tokens.append(re.search(r'token=([A-Za-z0-9_-]+)', payload['text'])[1]) or {'id': 'test-' + identifier, 'status': 'Test accepted'})
        assert admin.post(f'{BASE}/admin/invitations', json={'vendor_id': vendor}).status_code == 200
        assert TestClient(app).post(f'{BASE}/register', json={'token': tokens[0], 'password': PASSWORD}).status_code == 200
        assert client.post(f'{BASE}/login', json={'email': email, 'password': PASSWORD}).status_code == 200
    today = dt.datetime.now(dt.timezone.utc).date().isoformat()
    later = (dt.datetime.now(dt.timezone.utc).date() + dt.timedelta(days=30)).isoformat()
    company = one.post(f'{BASE}/records/company', json={'key': 'profile', 'title': 'Existing Supplier', 'country': 'Pakistan', 'city': 'Lahore', 'facility_address': 'Industrial Estate', **ONBOARDING_PROFILE}).json()
    product = one.post(f'{BASE}/records/product', json={'key': 'sku', 'title': 'Mailer', 'category': 'Mailer boxes', 'material': 'Kraft', 'gsm': 180, 'ply': 5}).json()
    stock = one.post(f'{BASE}/records/stock', json={'key': 'lot', 'title': 'Mailer lot', 'parent_id': product['id'], 'quantity': 900, 'moq': 100, 'price': '1.50',
                     'currency': 'USD', 'valid_until': later, 'confirmed': today, 'length_mm': 300, 'width_mm': 200, 'height_mm': 100, 'warehouse': 'Lahore',
                     'availability': 'Ready stock', 'evidence': 'Counted', 'lead_days': 5}).json()
    documents = complete_checklist(one)
    doc = documents[0]
    queue = admin.get(f'{BASE}/admin/verification').json()
    assert queue['by_kind'] == {'company': 1, 'document': 6, 'product': 1, 'catalog': 0, 'stock': 1} and queue['assignments_enabled']
    assert admin.get(f'{BASE}/admin/verification', params={'kind': 'stock'}).json()['total'] == 1
    assert admin.get(f'{BASE}/admin/verification', params={'q': 'nomatch'}).json()['total'] == 0
    # the stock lot explains why it is not verified yet, and AI/other paths never verify it
    before = admin.get(f'{BASE}/admin/records/{stock["id"]}').json()
    assert before['verified'] is False and [c['label'] for c in before['checks'] if not c['ok']][:2] == ['Company profile approved', 'At least one business document approved']
    assert admin.get(f'{BASE}/admin/inventory').json()['total'] == 0
    assert admin.post(f'{BASE}/admin/records/{stock["id"]}/assign', json={'user_id': 2}).status_code == 422
    assert admin.post(f'{BASE}/admin/records/{stock["id"]}/assign', json={'user_id': 1}).status_code == 200
    assert admin.get(f'{BASE}/admin/records/{stock["id"]}').json()['assignment']['assigned_name'] == 'Admin One'
    assert admin.post(f'{BASE}/admin/vendors/1/review', json={'revision_id': stock['revision_id'], 'decision': 'Approved', 'reason': 'x'}).status_code == 409
    for item in (*documents, company, product, stock):
        assert admin.post(f'{BASE}/admin/vendors/1/review', json={'revision_id': item['revision_id'], 'decision': 'Approved', 'reason': 'Reviewed'}).status_code == 200
    assert admin.get(f'{BASE}/admin/records/{stock["id"]}').json()['verified'] is True
    lots = admin.get(f'{BASE}/admin/inventory').json()
    assert lots['total'] == 1 and lots['items'][0]['category'] == 'Mailer boxes' and lots['items'][0]['gsm'] == 180
    assert lots['items'][0]['freshness'] == 'fresh' and lots['summary']['pieces'] == 900
    # Live acceptance 2026-12-02: portal stock is verified only once an admin has activated the supplier, and the
    # portal company + document approvals (D-006) are enough identity evidence for that activation.
    from types import SimpleNamespace
    from agents.operations import legacy
    with closing(sqlite3.connect(path)) as conn, conn:
        conn.execute("UPDATE vendors SET status='onboarding' WHERE id=1")
    waiting = admin.get(f'{BASE}/admin/records/{stock["id"]}').json()
    assert waiting['verified'] is False and admin.get(f'{BASE}/admin/inventory').json()['total'] == 0
    assert 'Supplier activated by an admin (status active)' in [c['label'] for c in waiting['checks'] if not c['ok']]
    with closing(sqlite3.connect(path)) as conn:
        conn.row_factory = sqlite3.Row
        assert legacy.portal_qualified(conn, 1, SimpleNamespace(name='Existing Supplier', legal_name=''))
        assert not legacy.portal_qualified(conn, 1, SimpleNamespace(name='Someone Else Ltd', legal_name=''))
        assert not legacy.portal_qualified(conn, 2, SimpleNamespace(name='Second Supplier', legal_name=''))
    with closing(sqlite3.connect(path)) as conn, conn:
        conn.execute("UPDATE vendors SET status='active' WHERE id=1")
    assert admin.get(f'{BASE}/admin/inventory').json()['total'] == 1
    # 2026-12-02: the Admin's portal review is identity evidence for PORTAL stock, and email monitoring is not
    # required for it. Monitored (email) stock keeps the old rules (owner to confirm: OQ-053).
    from agents.supplier_stock_monitor import domain
    from agents.supplier_discovery.storage import connection as shared
    with shared() as conn:
        # this fixture has only the portal schema: add the empty tables the eligibility rule reads
        conn.execute('CREATE TABLE IF NOT EXISTS stock_policies(vendor_id INTEGER PRIMARY KEY, enabled INTEGER, excluded INTEGER DEFAULT 0, opted_out INTEGER DEFAULT 0)')
        conn.execute('CREATE TABLE IF NOT EXISTS discovery_leads(id INTEGER PRIMARY KEY, country TEXT, linked_vendor_id INTEGER)')
        conn.execute('CREATE TABLE IF NOT EXISTS qualification_jobs(id INTEGER PRIMARY KEY, lead_id INTEGER, kind TEXT, status TEXT, review_status TEXT, report TEXT)')
        monitored = domain.eligibility(conn, 1)
        portal_rules = domain.eligibility(conn, 1, portal_stock=True)
    assert 'Monitoring is not enabled' in monitored and any('Agent #2' in r for r in monitored)
    assert 'Monitoring is not enabled' not in portal_rules and not any('Agent #2' in r for r in portal_rules)
    assert not any('portal account or company verification' in r for r in portal_rules)
    assert admin.get(f'{BASE}/admin/inventory', params={'category': 'kraft'}).json()['total'] == 1
    assert admin.get(f'{BASE}/admin/inventory', params={'category': 'glass'}).json()['total'] == 0
    assert admin.get(f'{BASE}/admin/inventory', params={'freshness': 'expiring'}).json()['total'] == 0
    assert admin.get(f'{BASE}/admin/verification', params={'status': 'approved'}).json()['total'] == 9
    # a changed submission needs a new review and drops out of verified inventory
    one.post(f'{BASE}/records/stock', json={'key': 'lot', 'title': 'Mailer lot', 'parent_id': product['id'], 'quantity': 800, 'moq': 100, 'price': '1.50',
             'currency': 'USD', 'valid_until': later, 'confirmed': today, 'length_mm': 300, 'width_mm': 200, 'height_mm': 100, 'warehouse': 'Lahore',
             'availability': 'Ready stock', 'evidence': 'Recount'})
    after = admin.get(f'{BASE}/admin/inventory').json()
    assert after['total'] == 0 and after['summary']['awaiting_review'] == 1
    # directory and profile
    directory = admin.get(f'{BASE}/admin/directory', params={'verification': 'verified'}).json()
    assert [row['name'] for row in directory['items']] == ['Existing Supplier'] and directory['summary']['total'] == 5
    assert admin.get(f'{BASE}/admin/directory', params={'portal': 'active', 'sort': 'recent'}).json()['total'] == 2
    profile = admin.get(f'{BASE}/admin/vendors/1/profile').json()
    assert profile['facts']['verification'] == 'verified' and profile['documents'][0]['decision'] == 'Approved' and 'Mailer boxes' in profile['categories']
    # supplier isolation: the other supplier cannot read or file anything of the first one
    assert two.get(f'{BASE}/records').json()['items'] == []
    assert two.get(f'{BASE}/files/{doc["revision_id"]}').status_code == 404
    assert two.get(f'{BASE}/records/{stock["id"]}/history').status_code == 404
    assert two.get(f'{BASE}/admin/records/{stock["id"]}').status_code == 401
    assert two.get(f'{BASE}/admin/directory').status_code == 401
    # admin-only inline preview of the PDF
    inline = admin.get(f'{BASE}/admin/files/{doc["revision_id"]}', params={'inline': True})
    assert inline.status_code == 200 and inline.headers['content-type'] == 'application/pdf' and inline.headers['content-security-policy'] == 'sandbox'
    assert one.get(f'{BASE}/files/{doc["revision_id"]}').headers['content-type'] == 'application/octet-stream'


def test_migration_tops_up_assignment_table(tmp_path, monkeypatch):
    app, path = build(tmp_path, monkeypatch)
    with closing(sqlite3.connect(path)) as conn, conn:
        conn.execute('DROP TABLE supplier_review_assignments')
    admin = TestClient(app, cookies={'cp_session': 'admin'})
    assert admin.get(f'{BASE}/admin/verification').json()['assignments_enabled'] is False
    assert admin.post(f'{BASE}/admin/records/1/assign', json={'user_id': 1}).status_code == 503
    assert portal_migration.migrate(path) is not None
    assert portal_migration.migrate(path) is None
    assert admin.get(f'{BASE}/admin/verification').json()['assignments_enabled'] is True
    with closing(sqlite3.connect(path)) as conn, conn:
        conn.execute('DROP TABLE supplier_buyer_listings')
    public = TestClient(app)
    assert public.get(f'{BASE}/public/buyer-listings').status_code == 410
    backup = portal_migration.migrate(path)
    assert backup is not None and portal_migration.migrate(path) is None
    assert public.get(f'{BASE}/public/buyer-listings').status_code == 410
    with closing(sqlite3.connect(backup)) as snapshot, closing(sqlite3.connect(path)) as migrated:
        assert snapshot.execute('SELECT * FROM vendors').fetchall() == migrated.execute('SELECT * FROM vendors').fetchall()
