"""One clean phone, email and city, from new websites and from records saved before the fix."""
import json

import pytest
from fastapi.testclient import TestClient

from agents.buyer_discovery import storage as buyer_storage
from agents.supplier_discovery import storage
from agents.supplier_discovery.extraction import extract
from main import app
from test_discovery import database  # noqa: F401

LISTED = "['+923001234567']"


def read(organization, body='', **options):
    schema = json.dumps({'@type': 'Organization', 'name': 'Fixture Packages', **organization})
    return extract(f'<html><head><title>Fixture Packages</title><script type="application/ld+json">{schema}</script></head>'
                   f'<body>Fixture Packages makes corrugated cartons in Pakistan. {body}</body></html>',
                   'https://fixture.invalid/', **options)


@pytest.mark.parametrize('international', [False, True])
@pytest.mark.parametrize('field,organization,expected', [
    ('phone', {'telephone': ['+923001234567', '+924235761234']}, '+923001234567'),
    ('phone', {'telephone': ['Call us', '+923001234567']}, '+923001234567'),
    ('phone', {'telephone': {'@value': '+923001234567'}}, '+923001234567'),
    ('phone', {'telephone': '+92 42 35761234'}, '+92 42 35761234'),
    ('phone', {'contactPoint': {'telephone': '+923001234567'}}, '+923001234567'),
    ('phone', {'telephone': '+924235761234', 'contactPoint': [{'telephone': '+923001234567'}]}, '+924235761234'),
    ('email', {'email': ['sales@fixture.invalid', 'info@fixture.invalid']}, 'sales@fixture.invalid'),
    ('email', {'email': 'mailto:sales@fixture.invalid?subject=Hello'}, 'sales@fixture.invalid'),
    ('email', {'email': 'sales@fixture.invalid'}, 'sales@fixture.invalid'),
    ('email', {'contactPoint': [{'email': 'sales@fixture.invalid'}]}, 'sales@fixture.invalid'),
    ('city', {'address': {'addressLocality': ['Lahore', 'Karachi']}}, 'Lahore'),
    ('city', {'address': [{'streetAddress': 'Main Road'}, {'addressLocality': 'Lahore'}]}, 'Lahore'),
    ('city', {'address': {'addressLocality': 'Lahore'}}, 'Lahore'),
])
def test_schema_contact_values(field, organization, expected, international):
    assert read(organization, international=international)[0][field] == expected


@pytest.mark.parametrize('empty', [[], [''], {}, None])
def test_empty_lists_fall_back_to_page_links(empty):
    data, _ = read({'telephone': empty, 'email': empty},
                   '<a href="tel:+923001234567">Call</a> <a href="mailto:sales@fixture.invalid">Mail</a>')
    assert (data['phone'], data['email']) == ('+923001234567', 'sales@fixture.invalid')


def test_snippets_name_their_field():
    _, evidence = read({'telephone': ['+923001234567'], 'address': {'addressLocality': 'Lahore'}}, 'Lahore +923001234567')
    found = {(item.get('field'), item['field_value']) for item in evidence['snippets']}
    assert {('company', 'Fixture Packages'), ('city', 'Lahore'), ('phone', '+923001234567'), ('country', 'Pakistan'),
            ('product', 'corrugated')} <= found
    assert all(item['quote'] for item in evidence['snippets'])


@pytest.fixture
def client(database):  # noqa: F811
    buyer_storage.migrate()
    client = TestClient(app)
    client.cookies.set('cp_session', 'admin-token')
    return client


def insert(conn, table, **row):
    columns = ','.join(row)
    return conn.execute(f"INSERT INTO {table}({columns}) VALUES({','.join('?' * len(row))})", list(row.values())).lastrowid


OLD = {'phone': LISTED, 'email': "['mailto:sales@fixture.invalid']", 'city': "['Lahore']"}
CLEAN = {'phone': '+923001234567', 'email': 'sales@fixture.invalid', 'city': 'Lahore'}


def shown(row):
    return {key: row[key] for key in CLEAN}


def test_old_supplier_lead_is_shown_clean_and_stays_as_saved(client):
    evidence = {'fields': dict(OLD), 'snippets': [{'field_value': LISTED, 'quote': 'Call ' + LISTED}]}
    with storage.connection() as conn:
        lead = insert(conn, 'discovery_leads', company='Fixture Packages', name_key='fixturepackages', products='["carton"]',
                      source_type='Automated Discovery', duplicate_matches='[]', discovered_at='2026-01-01T00:00:00Z',
                      updated_at='2026-01-01T00:00:00Z', **OLD)
        insert(conn, 'discovery_sources', lead_id=lead, source_key='old', source_type='Automated Discovery',
               url='https://fixture.invalid/', evidence=json.dumps(evidence), accessed_at='2026-01-01T00:00:00Z')
        insert(conn, 'vendors', code='QA-1', name='Another name', email='sales@fixture.invalid')

    detail = client.get(f'/api/v1/discovery/leads/{lead}').json()
    listed = client.get('/api/v1/discovery/leads').json()['items'][0]
    assert shown(detail) == shown(listed) == shown(detail['sources'][0]['evidence']['fields']) == CLEAN
    snippet = detail['sources'][0]['evidence']['snippets'][0]
    assert snippet == {'field_value': '+923001234567', 'quote': 'Call ' + LISTED}
    # The clean address is compared, so the supplier with the same email is found.
    assert [match['reasons'] for match in detail['duplicate_matches']] == [['business email']]

    with storage.connection() as conn:
        assert shown(conn.execute('SELECT * FROM discovery_leads').fetchone()) == OLD
        assert json.loads(conn.execute('SELECT evidence FROM discovery_sources').fetchone()[0]) == evidence


def test_old_buyer_lead_is_shown_clean_and_stays_as_saved(client):
    evidence = [{'fields': dict(OLD)}]
    with buyer_storage.connection() as conn:
        lead = insert(conn, 'buyer_discovery_leads', company='Fixture Stores', name_key='fixturestores',
                      discovered_at='2026-01-01T00:00:00Z', updated_at='2026-01-01T00:00:00Z', **OLD)
        insert(conn, 'buyer_discovery_sources', lead_id=lead, source_key='old', source_type='Website',
               evidence=json.dumps(evidence), accessed_at='2026-01-01T00:00:00Z')
    detail = client.get(f'/api/v1/buyer-discovery/leads/{lead}').json()
    listed = client.get('/api/v1/buyer-discovery/leads').json()['items'][0]
    assert shown(detail['lead']) == shown(listed) == shown(detail['sources'][0]['evidence'][0]['fields']) == CLEAN
    with buyer_storage.connection() as conn:
        assert shown(conn.execute('SELECT * FROM buyer_discovery_leads').fetchone()) == OLD
        assert json.loads(conn.execute('SELECT evidence FROM buyer_discovery_sources').fetchone()[0]) == evidence
