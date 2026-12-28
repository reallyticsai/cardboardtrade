"""The owner's pricing method and profit band, shared by the frontend and the backend (OQ-047).

Three optional rows in the shared `settings` table:
  profit_method      'gross_margin' or 'markup'
  profit_band_min    lowest allowed profit percentage
  profit_band_max    highest allowed profit percentage

Decided 2026-12-02 (D-009): both apps always use gross margin, price = cost / (1 - m), where cost includes every
door-to-door cost. These rows are kept only for history and are ignored.

Changed 2026-12-22 (D-041): the allowed margin depends on the order size. A small order (total seller cost below
PKR 100,000) must make 12-35 percent, a larger one 7-12 percent. Every order must also make at least PKR 5,000.
"""
import sqlite3
from decimal import Decimal, InvalidOperation

KEYS = ('profit_method', 'profit_band_min', 'profit_band_max')
METHODS = ('gross_margin', 'markup')
DEFAULT_METHOD = 'gross_margin'          # backend default while unset
DEFAULT_BAND = (Decimal(7), Decimal(12))  # large orders, and the range for the Operations minimum
SMALL_BAND = (Decimal(12), Decimal(35))
SMALL_ORDER_COST_PKR = Decimal(100000)
MINIMUM_PROFIT_PKR = Decimal(5000)
RATE_REQUIRED = 'A USD to PKR exchange rate is required to check the order size and the minimum profit'
QUERY = "SELECT key,value FROM settings WHERE key IN ('profit_band_max','profit_band_min','profit_method') ORDER BY key"


def _decimal(value):
    try:
        number = Decimal(str(value))
    except (InvalidOperation, ValueError):
        return None
    return number if number.is_finite() else None


def to_pkr(amount, currency, usd_to_pkr=None):
    """The amount in PKR, or None when the exchange rate it needs is missing."""
    if currency == 'PKR':
        return amount
    return amount * usd_to_pkr if currency == 'USD' and usd_to_pkr else None


def is_small(cost_pkr):
    return cost_pkr < SMALL_ORDER_COST_PKR


def band_for(cost_pkr):
    """Allowed margin range for an order with this total seller cost. Both ranges meet at 12%, so prices do not jump."""
    return SMALL_BAND if is_small(cost_pkr) else DEFAULT_BAND


def profit_shortfall(profit_pkr):
    """How much PKR is missing to reach the minimum profit. Zero when the order earns enough."""
    return max(MINIMUM_PROFIT_PKR - profit_pkr, Decimal(0))


def read(conn):
    """Current policy. Decided by the owner on 2026-12-02 (D-009): gross margin, 7 to 12 percent, after all
    door-to-door costs. The old settings rows can no longer change it; if they disagree they are reported as
    `settings_conflict` so an admin can see and clear them. Never raises."""
    try:
        values = {row[0]: row[1] for row in conn.execute(QUERY)}
    except sqlite3.OperationalError:
        values = {}
    low, high = DEFAULT_BAND
    stored = (values.get('profit_method'), _decimal(values.get('profit_band_min')), _decimal(values.get('profit_band_max')))
    conflict = any(v is not None for v in stored) and stored != (DEFAULT_METHOD, low, high)
    return {
        'method': DEFAULT_METHOD,
        'band_min': str(low),
        'band_max': str(high),
        'pending': False,
        'decided': 'D-009',
        'settings_conflict': conflict,
        'method_in_use': DEFAULT_METHOD,
        'band_in_use': DEFAULT_BAND,
        'small_band': [str(value) for value in SMALL_BAND],
        'small_order_cost_pkr': str(SMALL_ORDER_COST_PKR),
        'minimum_profit_pkr': str(MINIMUM_PROFIT_PKR),
    }


def effective_minimum(operations_minimum):
    """The minimum margin a quote must reach. The Operations pricing policy can raise the floor inside the owner band,
    but never move it outside 7-12 (D-009). Returns (minimum, warning or '')."""
    low, high = DEFAULT_BAND
    value = _decimal(operations_minimum)
    if value is None:
        return low, ''
    if value < low or value > high:
        return low, (f'Operations pricing policy minimum {value}% is outside the owner band {low}-{high}%. '
                     f'An admin must publish a corrected pricing policy (minimum between {low} and {high}%) in Operations.')
    return value, ''


def public(state):
    """JSON-safe form for API responses."""
    return {**state, 'band_in_use': [str(state['band_in_use'][0]), str(state['band_in_use'][1])]}
