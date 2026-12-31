"""One clean phone, email or city from what a website published.

A website may publish a list or an object instead of one value. Older records saved that as text,
for example "['+923001234567']". These helpers read both forms and never change saved data.
"""
import ast
import re

EMAIL = re.compile(r'[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}')


def values(value):
    """Every single value inside a text, list or object, in order."""
    if isinstance(value, (list, tuple)):
        for item in value:
            yield from values(item)
    elif isinstance(value, dict):
        for key in ('@value', 'value', 'name'):
            yield from values(value.get(key))
    elif value is not None and not isinstance(value, bool):
        text = str(value).strip()
        if re.match(r'[\[{(]\s*[\[{\'"]', text):
            try:
                yield from values(ast.literal_eval(text))
            except (ValueError, SyntaxError, MemoryError, RecursionError):
                yield from (part.strip() for part in re.findall(r'[\'"]([^\'"]+)[\'"]', text) if part.strip())
        elif text:
            yield text


def first_value(value):
    return next(values(value), '')


def clean_phone(value):
    """The first value with at least seven digits. Without one, the first value as it is."""
    found = [re.sub(r'^tel:', '', text, flags=re.I).strip() for text in values(value)]
    return next((text for text in found if len(re.sub(r'\D', '', text)) >= 7), next(iter(found), ''))


def clean_email(value):
    """The first real email address. Without one, the first value as it is."""
    found = list(values(value))
    return next((match.group(0) for text in found for match in [EMAIL.search(text)] if match), next(iter(found), ''))
