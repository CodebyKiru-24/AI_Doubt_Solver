"""Opt-in LIVE Anthropic verification. Uses paid tokens and requires real env vars.

Run from ai-service/ with:
    python -m scripts.live_provider_smoke

This does not guarantee the truthfulness or quality of arbitrary academic answers.
"""
import os
import sys
from dotenv import load_dotenv

load_dotenv()
if not os.getenv('ANTHROPIC_API_KEY') or not os.getenv('ANTHROPIC_MODEL'):
    sys.exit('SKIPPED: Configure ANTHROPIC_API_KEY and ANTHROPIC_MODEL to run real provider tests.')

from services.llm import answer

examples = [
    ('General tutoring', {
        'question': 'Explain why 5 plus 7 equals 12.',
        'subject': 'Mathematics', 'grade': 6, 'language': 'en',
        'history': [], 'documentMode': False,
    }),
    ('Document-grounded tutoring', {
        'question': 'What does this sample passage say about the water cycle?',
        'subject': 'Science', 'grade': 6, 'language': 'en',
        'history': [], 'documentMode': True,
        'sources': [
            {'id': 'S1', 'text': 'The water cycle involves evaporation, condensation and precipitation.',
             'page': 2, 'section': 'Water Cycle'}
        ],
    }),
]
for label, payload in examples:
    result = answer(payload)
    print(label, '| model:', result['model'], '| status:', result['groundingStatus'],
          '| language:', result['deliveredLanguage'])
    print('Answer preview:', result['answer'][:180].replace('\n', ' '))
    if payload['documentMode']:
        assert result['groundingStatus'] == 'cited', 'Document answer must be grounded and cited'
        assert result['used_source_ids'] == ['S1'], 'Only provided source S1 may be cited'
    else:
        assert result['groundingStatus'] == 'general'
    assert result['answer'].strip()
print('LIVE Anthropic answer tests passed for two synthetic questions. Review generated facts manually.')
