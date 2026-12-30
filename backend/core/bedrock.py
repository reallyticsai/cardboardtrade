"""Amazon Bedrock as a drop-in for the Gemini client used by the AI agents.

It offers only the calls the agents make: `models.generate_content`, `close` and `with`.
Sign-in uses the normal AWS chain (on the server, the EC2 role), so there is no key to store.
"""
import json
from decimal import Decimal
from types import SimpleNamespace

DEFAULT_MODEL = 'global.amazon.nova-2-lite-v1:0'
DEFAULT_REGION = 'ap-southeast-2'
# USD per million tokens (input, output), Standard tier, called from Sydney. Checked 2026-12-30:
# Nova in the AWS Price List API, Claude in the account's Bedrock model offer.
PRICING = {
    'global.amazon.nova-2-lite-v1:0': (Decimal('.32'), Decimal('2.63')),
    'global.anthropic.claude-haiku-5-5': (Decimal('.10'), Decimal('.50')),
    'au.anthropic.claude-haiku-5-5': (Decimal('.11'), Decimal('.55')),
}
SETTING_NAMES = ('AI_PROVIDER', 'BEDROCK_PAID_USE_CONFIRMED', 'BEDROCK_MODEL', 'BEDROCK_REGION', 'CATALOG_BEDROCK_ENABLED')
TOOL = 'return_result'


class BedrockError(RuntimeError):
    """`code` is the HTTP status, like the Gemini SDK errors, so quota handling is shared."""
    def __init__(self, message, code=None):
        super().__init__(message)
        self.code = code


def selected(config):
    name = str(config.get('AI_PROVIDER') or 'gemini').strip().lower()
    if name not in ('gemini', 'bedrock'):
        raise ValueError('AI_PROVIDER must be gemini or bedrock')
    return name == 'bedrock'


def allowed(config):
    """Bedrock has no free tier, so it stays off until someone confirms paid use."""
    from .settings import providers_disabled
    return not providers_disabled() and str(config.get('BEDROCK_PAID_USE_CONFIRMED') or '').strip().lower() == 'true'


def model_name(config):
    name = str(config.get('BEDROCK_MODEL') or DEFAULT_MODEL).strip()
    if name not in PRICING:
        raise ValueError('BEDROCK_MODEL has no verified price in core/bedrock.py')
    return name


def inline_refs(schema):
    """Copy a Pydantic schema without $defs/$ref, which not every Bedrock model accepts."""
    definitions = schema.get('$defs', {})

    def walk(node):
        if isinstance(node, list):
            return [walk(item) for item in node]
        if not isinstance(node, dict):
            return node
        if '$ref' in node:
            return walk({**definitions[node['$ref'].rsplit('/', 1)[-1]], **{k: v for k, v in node.items() if k != '$ref'}})
        return {key: walk(value) for key, value in node.items() if key != '$defs'}
    return walk(schema)


class Client:
    def __init__(self, config):
        import boto3
        from botocore.config import Config
        # One attempt: a retry could be charged twice and would pass the per-job request limit.
        self._runtime = boto3.client('bedrock-runtime', region_name=str(config.get('BEDROCK_REGION') or DEFAULT_REGION).strip(),
                                     config=Config(connect_timeout=5, read_timeout=40, retries={'total_max_attempts': 1}))
        self.models = self

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.close()

    def close(self):
        self._runtime.close()

    def generate_content(self, model, contents, config):
        """Force one tool call, so the answer has to be JSON in the shape of the schema."""
        from botocore.exceptions import BotoCoreError, ClientError
        limits = {'maxTokens': config['max_output_tokens']}
        if '.amazon.' in model:
            limits['temperature'] = 0
        try:
            reply = self._runtime.converse(
                modelId=model, messages=[{'role': 'user', 'content': [{'text': contents}]}], inferenceConfig=limits,
                toolConfig={'tools': [{'toolSpec': {'name': TOOL, 'description': 'Return the result.',
                                                    'inputSchema': {'json': inline_refs(config['schema'])}}}],
                            'toolChoice': {'tool': {'name': TOOL}}})
        except ClientError as exc:
            detail = exc.response.get('Error', {})
            raise BedrockError(f"Bedrock {detail.get('Code')}: {detail.get('Message')}",
                               exc.response.get('ResponseMetadata', {}).get('HTTPStatusCode')) from exc
        except BotoCoreError as exc:
            raise BedrockError(f'Bedrock request failed: {exc}') from exc
        usage = reply.get('usage', {})
        blocks = reply['output']['message']['content']
        answer = next((block['toolUse']['input'] for block in blocks if 'toolUse' in block), None)
        # A cut-off or missing answer becomes empty text. The caller's own validation then rejects it and still
        # records the tokens, because they were paid for.
        complete = answer is not None and reply.get('stopReason') != 'max_tokens'
        return SimpleNamespace(text=json.dumps(answer, ensure_ascii=False) if complete else '',
                               usage_metadata=SimpleNamespace(prompt_token_count=usage.get('inputTokens', 0),
                                                              candidates_token_count=usage.get('outputTokens', 0),
                                                              thoughts_token_count=0))
