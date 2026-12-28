"""Parcel freight estimates and the "can we make money?" order check.

Estimates come from a rates CSV an admin uploads. They only help staff decide whether an order is worth quoting.
Nothing here creates a freight or sales record: a real quote still needs a verified written courier price.
"""
import csv
import io
from datetime import datetime, timedelta, timezone
from decimal import ROUND_UP, Decimal, InvalidOperation
from hashlib import sha256
from pathlib import Path
from typing import Annotated, Literal, Optional

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import Field, model_validator

from agents.buyer_discovery.geography import buyer_market
from agents.buyer_matching.storage import connection, now
from core import profit_policy
from core.auth import admin
from .pricing import Description, Positive, Record

router = APIRouter(prefix='/estimates')
MAX_CSV_BYTES = 5 * 1024 * 1024
MAX_AGE = timedelta(days=7)
SIZE_DIVISOR = Decimal(5000)  # cm3 per kg
GO_SAVING, GO_MARGIN = Decimal(15), Decimal(20)
REQUIRED = ('Country', 'Provider', 'Service', 'Actual kg', 'Billable kg', 'Base status', 'Base PKR', 'Est 10pct USD',
            'Est fuel USD', 'Est handling USD', 'Indicative days', 'Scope', 'Source', 'Compiled PKT', 'PKR per USD')
Amount = Annotated[Decimal, Field(ge=0, max_digits=18, decimal_places=6)]


def decimal(text, label, *, positive=False):
    try:
        value = Decimal((text or '').strip() or '0')
    except InvalidOperation:
        value = None
    if value is None or not value.is_finite() or value < 0 or (positive and not value):
        raise ValueError(f'{label} is not a valid number')
    return value


def compiled(text):
    try:
        value = datetime.fromisoformat((text or '').strip())
    except ValueError:
        value = None
    if value is None or value.tzinfo is None:
        raise ValueError('Compiled PKT must be a date and time with a time zone')
    if value > datetime.now(timezone.utc) + timedelta(days=1):
        raise ValueError('Compiled PKT is in the future')
    return value.astimezone(timezone.utc).isoformat()


def parse(content):
    """Merge the city rows into one price per country, courier, service and weight. Returns (rows, skipped rows)."""
    try:
        reader = csv.DictReader(io.StringIO(content.decode('utf-8-sig'), newline=''))
        lines = list(reader)
    except (UnicodeDecodeError, csv.Error) as exc:
        raise ValueError('The file is not a readable UTF-8 CSV') from exc
    missing = [name for name in REQUIRED if name not in (reader.fieldnames or [])]
    if missing:
        raise ValueError('Missing columns: ' + ', '.join(missing))
    merged, skipped = {}, 0
    for number, line in enumerate(lines, start=2):
        allowed, _, code = buyer_market(line['Country'])
        if not allowed:
            skipped += 1
            continue
        try:
            rate = decimal(line['PKR per USD'], 'PKR per USD', positive=True)
            provider, service = (line['Provider'] or '').strip(), (line['Service'] or '').strip()
            if not provider or not service:
                raise ValueError('Provider and Service are required')
            row = {
                'country': code, 'provider': provider, 'service': service,
                'kg': decimal(line['Billable kg'] or line['Actual kg'], 'Weight', positive=True),
                'base_pkr': decimal(line['Base PKR'], 'Base PKR', positive=True),
                'extras_pkr': rate * sum(decimal(line[name], name) for name in
                                         ('Est 10pct USD', 'Est fuel USD', 'Est handling USD')),
                'usd_to_pkr': rate, 'days': line['Indicative days'] or '',
                'size_rule_known': bool((line['Billable kg'] or '').strip()),
                'status': line['Base status'] or '', 'scope': line['Scope'] or '', 'source': line['Source'] or '',
                'compiled_at': compiled(line['Compiled PKT']),
            }
        except ValueError as exc:
            raise ValueError(f'Row {number}: {exc}') from exc
        key = (code, provider, service, row['kg'])
        # Cities in one country normally share a price. If they do not, keep the dearest so we never promise too little.
        if key not in merged or total(row) > total(merged[key]):
            merged[key] = row
    if not merged:
        raise ValueError('The file has no prices for our target markets')
    return list(merged.values()), skipped


def total(row):
    return Decimal(row['base_pkr']) + Decimal(row['extras_pkr'])


def check_table(db):
    if not db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='freight_estimates'").fetchone():
        raise HTTPException(503, 'Freight estimates require the verified-backup migration')


def latest(db):
    return [dict(row) for row in db.execute(
        'SELECT * FROM freight_estimates WHERE batch=(SELECT max(batch) FROM freight_estimates) ORDER BY id')]


def out_of_date(row):
    return datetime.now(timezone.utc) - datetime.fromisoformat(row['compiled_at']) > MAX_AGE


def overview(rows):
    if not rows:
        return {'batch': None, 'items': []}
    return {
        'batch': rows[0]['batch'], 'file_name': rows[0]['file_name'], 'imported_at': rows[0]['imported_at'],
        'compiled_at': min(row['compiled_at'] for row in rows), 'out_of_date': any(map(out_of_date, rows)),
        'countries': sorted({row['country'] for row in rows}),
        'items': [{**{key: row[key] for key in ('country', 'provider', 'service', 'kg', 'base_pkr', 'days', 'status', 'source', 'scope')},
                   'total_pkr': str(total(row).quantize(Decimal('0.01')))} for row in rows],
    }


@router.get('')
def current(actor=Depends(admin)):
    with connection() as db:
        check_table(db)
        return overview(latest(db))


@router.post('/import')
def import_rates(file: UploadFile = File(...), actor=Depends(admin)):
    name = Path((file.filename or '').replace('\\', '/')).name[:200]
    content = file.file.read(MAX_CSV_BYTES + 1)
    if len(content) > MAX_CSV_BYTES:
        raise HTTPException(413, 'The rates file is larger than 5 MB')
    try:
        rows, skipped = parse(content)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    fingerprint = sha256(content).hexdigest()
    with connection() as db:
        check_table(db)
        db.execute('BEGIN IMMEDIATE')
        saved = latest(db)
        if not saved or saved[0]['fingerprint'] != fingerprint:
            batch, stamp = (saved[0]['batch'] if saved else 0) + 1, now()
            db.executemany(
                """INSERT INTO freight_estimates(batch,file_name,fingerprint,country,provider,service,kg,base_pkr,
                   extras_pkr,usd_to_pkr,days,size_rule_known,status,scope,source,compiled_at,actor_id,imported_at)
                   VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                [(batch, name, fingerprint, row['country'], row['provider'], row['service'], str(row['kg']),
                  str(row['base_pkr']), str(row['extras_pkr']), str(row['usd_to_pkr']), row['days'],
                  int(row['size_rule_known']), row['status'], row['scope'], row['source'], row['compiled_at'],
                  actor['id'], stamp) for row in rows])
            saved = latest(db)
        return {**overview(saved), 'skipped_outside_markets': skipped}


class OrderCheck(Record):
    country: Description
    quantity: int = Field(gt=0, le=10_000_000)
    unit_cost_pkr: Positive
    setup_pkr: Amount = Decimal(0)
    other_costs_pkr: Amount
    parcels: int = Field(default=1, gt=0, le=1000)
    # Weight and outside size of one packed parcel.
    parcel_kg: Positive
    length_cm: Positive
    width_cm: Positive
    height_cm: Positive
    margin: Annotated[Decimal, Field(gt=0, lt=100, decimal_places=2)] = Decimal(25)
    import_charges_pct: Annotated[Decimal, Field(ge=0, le=500, decimal_places=2)]
    local_unit_price: Optional[Positive] = None
    local_currency: Annotated[str, Field(pattern=r'^[A-Z]{3}$')] = 'PKR'
    local_to_pkr: Optional[Positive] = None

    @model_validator(mode='after')
    def local_rate(self):
        if self.local_unit_price is not None and self.local_currency != 'PKR' and self.local_to_pkr is None:
            raise ValueError('Enter how many PKR one unit of the local currency is worth')
        return self


def judge(order, freight):
    """Price one order for one freight cost and decide Go, Maybe or No."""
    goods = order.unit_cost_pkr * order.quantity + order.setup_pkr
    cost = goods + freight + order.other_costs_pkr
    price = (cost / (1 - order.margin / 100)).quantize(Decimal(1), ROUND_UP)
    profit = price - cost
    landed = price * (1 + order.import_charges_pct / 100)
    small = profit_policy.is_small(cost)
    low, high = profit_policy.band_for(cost)
    failed, missed, saving = [], [], None
    if not low <= order.margin <= high:
        failed.append(f'Margin must be {low}-{high}% for this order size')
    if profit_policy.profit_shortfall(profit):
        failed.append(f'Profit is below PKR {profit_policy.MINIMUM_PROFIT_PKR:,}')
    if small and order.margin < GO_MARGIN:
        missed.append(f'Margin is below the {GO_MARGIN}% target for small orders')
    if order.local_unit_price is None:
        missed.append('Buyer price needed')
    else:
        rate = Decimal(1) if order.local_currency == 'PKR' else order.local_to_pkr
        local = order.local_unit_price * order.quantity * rate
        saving = (local - landed) / local * 100
        if saving < 0:
            failed.append('Costs the buyer more than buying locally')
        elif saving < GO_SAVING:
            missed.append(f'Buyer saves less than {GO_SAVING}%')
    result: Literal['Go', 'Maybe', 'No'] = 'No' if failed else 'Maybe' if missed else 'Go'
    places = Decimal('0.01')
    return {
        'result': result, 'reasons': failed + missed, 'order_size': 'small' if small else 'large',
        'goods_pkr': str(goods.quantize(places)), 'freight_pkr': str(freight.quantize(places)),
        'total_cost_pkr': str(cost.quantize(places)), 'price_pkr': str(price), 'profit_pkr': str(profit.quantize(places)),
        'margin_pct': str((profit / price * 100).quantize(places)),
        'price_per_unit_pkr': str((price / order.quantity).quantize(places)),
        'buyer_landed_pkr': str(landed.quantize(places)),
        'buyer_saving_pct': None if saving is None else str(saving.quantize(places)),
    }


def options(order, rows):
    by_size = order.length_cm * order.width_cm * order.height_cm / SIZE_DIVISOR
    weight = max(order.parcel_kg, by_size)
    services = {}
    for row in rows:
        services.setdefault((row['provider'], row['service']), []).append(row)
    results = []
    for (provider, service), prices in services.items():
        prices.sort(key=lambda row: Decimal(row['kg']))
        item = {'provider': provider, 'service': service, 'chargeable_kg': str(weight.quantize(Decimal('0.01')))}
        first, last = Decimal(prices[0]['kg']), Decimal(prices[-1]['kg'])
        # A courier whose list starts above 1 kg does not offer that price to lighter parcels.
        if weight > last or (first > 1 and weight < first):
            limit = f'above {last} kg' if weight > last else f'below {first} kg'
            results.append({**item, 'result': 'No price', 'reasons': [f'No listed price {limit}. Get a courier quote']})
            continue
        row = next(row for row in prices if Decimal(row['kg']) >= weight)
        warnings = ['Estimate only. Get a written door-to-door price before quoting']
        if out_of_date(row):
            warnings.append('Out of date: these rates are more than 7 days old')
        if not row['size_rule_known']:
            warnings.append('This courier\'s size and weight rule is not confirmed')
        if row['scope']:
            warnings.append(row['scope'])
        results.append({**item, 'listed_kg': row['kg'], 'days': row['days'], 'rate_status': row['status'],
                        'out_of_date': out_of_date(row), 'warnings': warnings,
                        'price_usd': None, **judge(order, total(row) * order.parcels)})
        results[-1]['price_usd'] = str((Decimal(results[-1]['price_pkr']) / Decimal(row['usd_to_pkr'])).quantize(Decimal('0.01')))
    return sorted(results, key=lambda item: Decimal(item.get('total_cost_pkr', 'Infinity')))


@router.post('/check')
def check(order: OrderCheck, actor=Depends(admin)):
    """Read-only: nothing is saved and no freight or sales record is created."""
    allowed, reason, code = buyer_market(order.country)
    if not allowed:
        raise HTTPException(422, reason)
    with connection() as db:
        check_table(db)
        rows = latest(db)
    if not rows:
        raise HTTPException(409, 'Upload a freight rates file first')
    return {'country': code, 'items': options(order, [row for row in rows if row['country'] == code])}
