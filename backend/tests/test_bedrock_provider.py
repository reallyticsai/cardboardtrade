"""Amazon Bedrock as the AI provider. Offline: the AWS client is replaced or stubbed."""
import datetime as dt
import json
from types import SimpleNamespace

import pytest
from botocore.stub import Stubber

from agents.buyer_discovery.ai import Enrichment
from agents.buyer_intent.ai import Interpretation
from agents.supplier_catalog_intake import ai as catalog_ai
from agents.supplier_qualification import gemini, gemini_schemas
from agents.supplier_qualification.models import Evidence
from agents.supplier_stock_monitor import ai as stock_ai
from core import bedrock
from test_catalog_intake import catalog, upload
from test_discovery import database
from test_gemini_workloads import source
from test_qualification import qualification

NOVA = 'global.amazon.nova-2-lite-v1:0'
SCHEMA = {'type': 'object', 'properties': {'ok': {'type': 'boolean'}}, 'required': ['ok']}


@pytest.fixture
def config(monkeypatch):
    values = {'AI_PROVIDER': 'bedrock', 'BEDROCK_PAID_USE_CONFIRMED': 'true', 'CATALOG_BEDROCK_ENABLED': 'true'}
    monkeypatch.delenv('CARDBOARD_DISABLE_PROVIDERS', raising=False)
    monkeypatch.setenv('AWS_ACCESS_KEY_ID', 'fixture')
    monkeypatch.setenv('AWS_SECRET_ACCESS_KEY', 'fixture')
    monkeypatch.setattr(gemini, 'settings', lambda: values)
    return values


class FakeClient:
    """Stands in for bedrock.Client in the agents."""
    def __init__(self, answer=None, error=None):
        self.models, self.answer, self.error, self.calls = self, answer, error, []

    def __enter__(self): return self
    def __exit__(self, *_): pass
    def close(self): pass

    def generate_content(self, **kwargs):
        self.calls.append(kwargs)
        if self.error: raise self.error
        return SimpleNamespace(text=json.dumps(self.answer), usage_metadata=SimpleNamespace(
            prompt_token_count=1000, candidates_token_count=100, thoughts_token_count=0))


def converse(reply=None, error=None, model=NOVA):
    client = bedrock.Client({})
    with Stubber(client._runtime) as stub:
        limits = {'maxTokens': 96, **({'temperature': 0} if '.amazon.' in model else {})}
        expected = {'modelId': model, 'messages': [{'role': 'user', 'content': [{'text': 'hello'}]}], 'inferenceConfig': limits,
                    'toolConfig': {'tools': [{'toolSpec': {'name': bedrock.TOOL, 'description': 'Return the result.', 'inputSchema': {'json': SCHEMA}}}],
                                   'toolChoice': {'tool': {'name': bedrock.TOOL}}}}
        if error: stub.add_client_error('converse', error[0], error[1], error[2], expected_params=expected)
        else: stub.add_response('converse', reply, expected)
        return client.models.generate_content(model=model, contents='hello', config={'max_output_tokens': 96, 'schema': SCHEMA})


def answer(content, stop='tool_use'):
    return {'output': {'message': {'role': 'assistant', 'content': content}}, 'stopReason': stop, 'metrics': {'latencyMs': 1},
            'usage': {'inputTokens': 12, 'outputTokens': 5, 'totalTokens': 17}}


@pytest.mark.parametrize('model', [NOVA, 'au.anthropic.claude-haiku-5-5'])
def test_answer_and_tokens(config, model):
    result = converse(answer([{'toolUse': {'toolUseId': '1', 'name': bedrock.TOOL, 'input': {'ok': True}}}]), model=model)
    assert json.loads(result.text) == {'ok': True}
    assert (result.usage_metadata.prompt_token_count, result.usage_metadata.candidates_token_count) == (12, 5)


@pytest.mark.parametrize('content,stop', [([{'text': 'Sorry'}], 'end_turn'),
    ([{'toolUse': {'toolUseId': '1', 'name': bedrock.TOOL, 'input': {'ok': True}}}], 'max_tokens')])
def test_missing_or_cut_off_answer_is_not_used_but_tokens_count(config, content, stop):
    result = converse(answer(content, stop))
    assert result.text == '' and result.usage_metadata.prompt_token_count == 12


@pytest.mark.parametrize('name,status', [('ThrottlingException', 429), ('AccessDeniedException', 403)])
def test_aws_errors_carry_the_http_status(config, name, status):
    with pytest.raises(bedrock.BedrockError) as caught:
        converse(error=(name, 'fixture', status))
    assert caught.value.code == status and name in str(caught.value)


def test_real_network_is_blocked_in_tests(config):
    with pytest.raises(AssertionError, match='forbidden'):
        bedrock.Client({}).generate_content(NOVA, 'x', {'max_output_tokens': 1, 'schema': SCHEMA})


@pytest.mark.parametrize('model', [Enrichment, Interpretation])
def test_schemas_have_no_references(model):
    text = json.dumps(bedrock.inline_refs(model.model_json_schema()))
    assert '$ref' not in text and '$defs' not in text and 'quote' in text


def test_gemini_stays_the_default(monkeypatch):
    monkeypatch.setattr(gemini, 'settings', lambda: {'GEMINI_API_KEY_1': 'fixture'})
    assert not gemini.using_bedrock() and gemini.credential() == 'fixture'
    assert gemini.key_name('supplier') == 'GEMINI_API_KEY_1' and gemini.quota_scope() == 'shared-quota'


def test_bedrock_is_off_until_paid_use_is_confirmed(config, monkeypatch):
    assert gemini.credential() == 'aws-role' and catalog_ai.configuration()['enabled'] and stock_ai.configuration()['configured']
    config['CATALOG_BEDROCK_ENABLED'] = ''
    assert not catalog_ai.configuration()['enabled']
    config['CATALOG_BEDROCK_ENABLED'] = 'true'
    for change in (lambda: config.update(BEDROCK_PAID_USE_CONFIRMED=''),
                   lambda: (config.update(BEDROCK_PAID_USE_CONFIRMED='true'), monkeypatch.setenv('CARDBOARD_DISABLE_PROVIDERS', '1'))):
        change()
        assert gemini.credential() == '' and not catalog_ai.configuration()['enabled'] and not stock_ai.configuration()['configured']


def test_wrong_settings_are_refused(config):
    config['BEDROCK_MODEL'] = 'global.anthropic.claude-opus-5-6'
    with pytest.raises(ValueError, match='no verified price'): gemini.select_model(None)
    config['AI_PROVIDER'] = 'bedrok'
    with pytest.raises(ValueError, match='AI_PROVIDER'): gemini.credential()


def test_settings_work_without_an_env_file(monkeypatch, tmp_path):
    monkeypatch.undo()  # the shared guard replaces settings(); this test needs the real one
    monkeypatch.setattr(gemini, 'ENV_PATH', tmp_path / 'missing.env')
    monkeypatch.setenv('AI_PROVIDER', 'bedrock')
    assert gemini.settings()['AI_PROVIDER'] == 'bedrock'
    # Without these, a server could neither turn on the extra check nor end a quota pause.
    monkeypatch.setenv('QUALIFICATION_ADDITIONAL_AI_ENABLED', 'true')
    monkeypatch.setenv('GEMINI_QUOTA_REVIEWED_AT', '2026-12-31T10:00:00Z')
    assert gemini.additional_enabled()
    assert gemini.reviewed_after('2026-12-31T09:00:00Z') == (dt.datetime.now(dt.timezone.utc) >= dt.datetime(2026, 12, 31, 10, tzinfo=dt.timezone.utc))


def test_qualification_validates_records_cost_and_caches(qualification, config, monkeypatch):
    fact = {'kind': 'claim', 'category': 'identity', 'value': 'Fixture Packages', 'evidence_id': 'one', 'quote': 'Fixture Packages manufactures cartons.'}
    fake = FakeClient({'facts': [fact]})
    monkeypatch.setattr(bedrock, 'Client', lambda _: fake)
    first = gemini.analyze(1, [source()])
    assert first['status'] == 'Available' and first['model'] == NOVA and first['analysis']['claims'][0]['value'] == 'Fixture Packages'
    assert gemini.analyze(2, [source()])['cached'] and len(fake.calls) == 1
    with gemini.connection() as conn:
        row = conn.execute("SELECT key_name,estimated_cost_usd FROM qualification_ai_usage WHERE purpose='analysis-result'").fetchone()
    assert tuple(row) == ('bedrock:supplier', '0.000583')


def test_invented_facts_are_refused(qualification, config, monkeypatch):
    fact = {'kind': 'claim', 'category': 'identity', 'value': 'Invented Ltd', 'evidence_id': 'one', 'quote': 'Invented Ltd makes boxes.'}
    monkeypatch.setattr(bedrock, 'Client', lambda _: FakeClient({'facts': [fact]}))
    assert gemini.analyze(1, [source()])['status'] == 'Unavailable'


def test_bedrock_throttle_pauses_bedrock_only(qualification, config, monkeypatch):
    fake = FakeClient(error=bedrock.BedrockError('Bedrock ThrottlingException: fixture', 429))
    monkeypatch.setattr(bedrock, 'Client', lambda _: fake)
    assert gemini.analyze(1, [source()])['status'] == 'Unavailable'
    assert gemini.analyze(2, [source()], 'market')['status'] == 'Unavailable' and len(fake.calls) == 1
    with gemini.connection() as conn:
        assert gemini.quota_reason(conn)
        config['AI_PROVIDER'] = 'gemini'
        assert gemini.quota_reason(conn) is None


def test_probe_runs_once_per_workload(qualification, config, monkeypatch):
    fake = FakeClient({'ok': True})
    monkeypatch.setattr(bedrock, 'Client', lambda _: fake)
    assert gemini.probe('market')['generation_requests'] == 0
    assert gemini.probe('supplier')['status'] == gemini.probe('market')['status'] == 'Passed'
    assert gemini.probe('market')['previous_probe_reused'] and len(fake.calls) == 2


def test_catalog_uses_bedrock_once_per_job(catalog, config, monkeypatch):
    fake = FakeClient({'claims': [{'product': 'Carton', 'field': 'name', 'value': 'Carton', 'quote': 'Carton', 'source': 0}]})
    monkeypatch.setattr(bedrock, 'Client', lambda _: fake)
    rows, error = catalog_ai.extract(upload(), [{'text': 'Carton'}])
    assert rows and error is None and len(fake.calls) == 1


def test_market_label_case_and_thousands_separators_are_tidied_after_the_quote_check():
    quote = '5 ply carton, PKR 1,250 per 10 pieces, MOQ 1,000, WHOLESALE rate.'
    source = Evidence(id='one', url='https://fixture.invalid/', observed_at='2026-12-30T00:00:00Z', kind='supplier', text=quote)
    item = {name: '' for name in gemini_schemas.MarketItem.model_fields}
    item.update(evidence_id='one', quote=quote, description='5 ply carton', price_text='PKR 1,250 per 10 pieces',
                amount='1,250', currency='PKR', pieces_per_unit='10', moq='1,000', channel=' WHOLESALE ')
    price = gemini_schemas.parse(json.dumps({'items': [item]}), 'market', [source]).prices[0]
    assert (str(price.amount), price.moq, price.channel) == ('1250', 1000, 'wholesale')
    with pytest.raises(ValueError, match='literal quoted evidence'):
        gemini_schemas.parse(json.dumps({'items': [{**item, 'amount': '1250'}]}), 'market', [source])
