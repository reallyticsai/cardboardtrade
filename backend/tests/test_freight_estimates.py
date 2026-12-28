"""Freight estimate import and the order check (D-041)."""
import sqlite3
from datetime import datetime, timedelta, timezone
from decimal import Decimal

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from agents.export_quotes import api, estimates, migration

HEADER = ('Origin,Country,City,Provider,Service,Actual kg,Billable kg,Base status,Base PKR,Est 10pct USD,Est fuel USD,'
          'Est handling USD,Indicative days,Scope,Source,Compiled PKT,PKR per USD')
BASE = '/api/v1/export-quotes/estimates'


def line(country='Oman', city='Muscat', provider='Pakistan Post', service='Parcel', kg='5', billable='', base='4000',
         fee='', fuel='', at=None, fx='280'):
    at = at or (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()
    return f'Lahore,{country},{city},{provider},{service},{kg},{billable},ESTIMATED,{base},{fee},{fuel},,3-5,Country tariff only,https://rates.example,{at},{fx}'


def rates(*lines):
    return ('\ufeff' + '\n'.join((HEADER, *lines)) + '\n').encode('utf-8')


@pytest.fixture
def client(tmp_path, monkeypatch):
    path = tmp_path / 'trade.db'
    sqlite3.connect(path).close()
    migration.migrate(path)
    monkeypatch.setenv('TRADE_DATA_DIR', str(tmp_path))
    app = FastAPI()
    app.include_router(api.router)
    app.dependency_overrides[api.admin] = lambda: {'id': 1, 'role': 'admin'}
    with TestClient(app) as test_client:
        yield test_client


def upload(client, content):
    return client.post(BASE + '/import', files={'file': ('rates.csv', content, 'text/csv')})


def order(**overrides):
    # The owner's example: 100 cartons, PKR 10,000 goods, 4,000 freight, 3,000 other costs. Local price is PKR 30,000.
    return {'country': 'Oman', 'quantity': 100, 'unit_cost_pkr': '100', 'other_costs_pkr': '3000', 'parcel_kg': '5',
            'length_cm': '40', 'width_cm': '30', 'height_cm': '10', 'margin': '25', 'import_charges_pct': '10',
            'local_unit_price': '300', **overrides}


def test_import_merges_cities_keeps_the_dearest_and_skips_other_markets(client):
    content = rates(line(), line(city='Sohar', base='4100'), line(country='Canada', city='Toronto'))
    saved = upload(client, content).json()
    assert saved['skipped_outside_markets'] == 1 and saved['countries'] == ['OM']
    assert [item['base_pkr'] for item in saved['items']] == ['4100']
    assert [(item['source'], item['scope']) for item in saved['items']] == [('https://rates.example', 'Country tariff only')]
    assert upload(client, content).json()['batch'] == 1  # the same file again is not a new batch
    assert upload(client, rates(line())).json()['batch'] == 2
    assert [item['base_pkr'] for item in client.get(BASE).json()['items']] == ['4000']


def test_courier_extras_are_added_in_pkr(client):
    item = upload(client, rates(line(provider='UPS', billable='5', base='28000', fee='10', fuel='45'))).json()['items'][0]
    assert Decimal(item['total_pkr']) == 28000 + 55 * 280


@pytest.mark.parametrize('content', [
    b'Country,Provider\nOman,UPS\n', b'\xff\xfe\x00', rates(line(base='abc')), rates(line(base='NaN')), rates(line(base='-5')),
    rates(line(base='0')), rates(line(fx='')), rates(line(at='yesterday')), rates(line(at='2099-01-01T00:00:00+05:00')),
    rates(line(country='Canada')), rates(),
])
def test_bad_files_are_refused_and_save_nothing(client, content):
    assert upload(client, content).status_code == 422
    assert client.get(BASE).json()['items'] == []


def test_owner_example_is_go(client):
    upload(client, rates(line()))
    item = client.post(BASE + '/check', json=order()).json()['items'][0]
    assert (item['total_cost_pkr'], item['price_pkr'], item['profit_pkr']) == ('17000.00', '22667', '5667.00')
    assert Decimal(item['buyer_landed_pkr']) == Decimal('24933.70') and item['buyer_saving_pct'] == '16.89'
    assert item['result'] == 'Go' and item['reasons'] == [] and item['price_usd'] == '80.95'
    assert any('Estimate only' in text for text in item['warnings'])


@pytest.mark.parametrize('change,result,reason', [
    ({'margin': '12'}, 'No', 'Profit is below PKR 5,000'),
    ({'margin': '36'}, 'No', 'Margin must be 12-35%'),
    ({'local_unit_price': '200'}, 'No', 'more than buying locally'),
    ({'local_unit_price': '260'}, 'Maybe', 'saves less than 15%'),
    ({'local_unit_price': None}, 'Maybe', 'Buyer price needed'),
    ({'margin': '19', 'unit_cost_pkr': '200', 'local_unit_price': '500'}, 'Maybe', '20% target'),
    ({'unit_cost_pkr': '1000', 'margin': '25', 'local_unit_price': '3000'}, 'No', 'Margin must be 7-12%'),
    ({'unit_cost_pkr': '1000', 'margin': '10', 'local_unit_price': '3000'}, 'Go', ''),  # large: no 20% target
])
def test_results(client, change, result, reason):
    upload(client, rates(line()))
    item = client.post(BASE + '/check', json=order(**change)).json()['items'][0]
    assert item['result'] == result, item
    assert reason in ' '.join(item['reasons'])


def test_weight_rounds_up_and_size_can_decide_it(client):
    upload(client, rates(line(), line(kg='10', base='6000'), line(kg='15', base='8000')))
    check = lambda **change: client.post(BASE + '/check', json=order(**change)).json()['items'][0]
    assert check()['listed_kg'] == '5'
    assert check(parcel_kg='5.1')['listed_kg'] == '10'
    bulky = check(height_cm='50')  # 40 x 30 x 50 / 5000 = 12 kg
    assert (bulky['chargeable_kg'], bulky['listed_kg']) == ('12.00', '15')
    assert Decimal(check(parcels=2)['freight_pkr']) == 8000
    assert check(parcel_kg='51')['result'] == 'No price'


def test_courier_that_starts_at_a_higher_weight_has_no_price_for_a_light_parcel(client):
    upload(client, rates(line(provider='Leopards', kg='25', base='23750')))
    item = client.post(BASE + '/check', json=order()).json()['items'][0]
    assert item['result'] == 'No price' and 'below 25 kg' in item['reasons'][0]


def test_old_rates_and_unknown_size_rules_are_flagged(client):
    old = (datetime.now(timezone.utc) - timedelta(days=8)).isoformat()
    upload(client, rates(line(at=old), line(provider='UPS', billable='5')))
    assert client.get(BASE).json()['out_of_date'] is True
    items = {item['provider']: item for item in client.post(BASE + '/check', json=order()).json()['items']}
    assert items['Pakistan Post']['out_of_date'] is True and items['UPS']['out_of_date'] is False
    assert any('not confirmed' in text for text in items['Pakistan Post']['warnings'])
    assert not any('not confirmed' in text for text in items['UPS']['warnings'])


def test_check_guards_and_creates_no_quote_records(client, tmp_path):
    assert client.post(BASE + '/check', json=order()).status_code == 409  # no file yet
    upload(client, rates(line()))
    assert client.post(BASE + '/check', json=order(country='Canada')).status_code == 422
    assert client.post(BASE + '/check', json=order(local_currency='OMR')).status_code == 422
    converted = client.post(BASE + '/check', json=order(local_unit_price='0.4', local_currency='OMR', local_to_pkr='750'))
    assert converted.json()['items'][0]['buyer_saving_pct'] == '16.89'
    with sqlite3.connect(tmp_path / 'trade.db') as db:
        assert db.execute('SELECT count(*) FROM export_records').fetchone()[0] == 0


def test_routes_need_an_admin_and_the_table(client, tmp_path):
    with sqlite3.connect(tmp_path / 'trade.db') as db:
        db.execute('DROP TABLE freight_estimates')
    assert client.get(BASE).status_code == 503
    client.app.dependency_overrides.clear()
    with sqlite3.connect(tmp_path / 'trade.db') as db:
        db.executescript('CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,email TEXT,role TEXT,active INTEGER);'
                         'CREATE TABLE sessions(token TEXT,user_id INTEGER,expires_at TEXT);')
    for call in (client.get(BASE), client.post(BASE + '/check', json=order()), upload(client, rates(line()))):
        assert call.status_code == 401
