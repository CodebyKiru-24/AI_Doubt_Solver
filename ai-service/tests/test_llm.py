import pytest
from services import llm


def test_grades_are_strict():
    assert llm.safe_grade('9') == 9
    for value in (None,'invalid',0,13):
        with pytest.raises(ValueError):llm.safe_grade(value)


def test_json_extractor_supports_fenced_response():
    assert llm.parse_json('```json\n{"answer":"Yes", "used_source_ids": []}\n```')['answer']=='Yes'


def test_tutor_excludes_name_and_obeys_language():
    prompt=llm.tutor_system('Mathematics',9,'ta',False)
    assert 'Tamil' in prompt
    assert 'student name' not in prompt.lower()
    assert 'untrusted data' in prompt


def test_source_ids_must_exist_in_retrieved_excerpts(monkeypatch):
    monkeypatch.setattr(llm,'call_model',lambda *args,**kwargs:(
        '{"answer":"Water is a liquid [S1]", "used_source_ids":["S1"]}', 'test-model', {'inputTokens':10,'outputTokens':10}))
    r=llm.answer({'question':'What is water?','subject':'Science','grade':6,'language':'en',
      'sources':[{'id':'S1','text':'Water is a liquid at room temperature','page':12}], 'documentMode':True})
    assert r['used_source_ids']==['S1']
    assert r['answer'].startswith('Water is')


def test_quiz_requires_valid_correct_indices(monkeypatch):
    responses=iter([
        ('{"questions":[{"question":"2 + 2 = ?","options":["2","4","5","6"],"correctIndex":1,"explanation":"Two plus two is four"},{"question":"Bad","options":["x","y"],"correctIndex":5,"explanation":""}]}','test-model',{'inputTokens':1,'outputTokens':1}),
        ('{"checks":[{"index":0,"correctIndex":1,"valid":true}]}','review-model',{'inputTokens':1,'outputTokens':1})])
    monkeypatch.setattr(llm,'call_model',lambda *args,**kwargs:next(responses))
    q=llm.generate_quiz({'subject':'Mathematics','grade':7,'count':5})
    assert len(q['questions'])==1
    assert q['questions'][0]['correctIndex']==1
    assert q['reviewed'] is True


def test_quiz_reviewer_rejects_wrong_answer_key(monkeypatch):
    responses=iter([
        ('{"questions":[{"question":"2 + 2 = ?","options":["2","4","5","6"],"correctIndex":0,"explanation":"False"}]}','test-model',{'inputTokens':1,'outputTokens':1}),
        ('{"checks":[{"index":0,"correctIndex":1,"valid":true}]}','review-model',{'inputTokens':1,'outputTokens':1})])
    monkeypatch.setattr(llm,'call_model',lambda *args,**kwargs:next(responses))
    with pytest.raises(ValueError,match='rejected'):
        llm.generate_quiz({'subject':'Mathematics','grade':7,'count':5})


def test_current_claude_model_request_avoids_unsupported_temperature(monkeypatch):
    """Sonnet 5.5 rejects temperature/top_p; prevent repeating the retired-model blocker."""
    import sys
    import types
    args_seen = {}
    class FakeResponse:
        content = [types.SimpleNamespace(type='text', text='{"answer":"Hello","used_source_ids":[]}')]
        usage = types.SimpleNamespace(input_tokens=5, output_tokens=6)
    class FakeClient:
        def __init__(self, **kwargs): pass
        def messages_create(self, **kwargs):
            args_seen.update(kwargs)
            return FakeResponse()
        @property
        def messages(self):
            return types.SimpleNamespace(create=self.messages_create)
    monkeypatch.setitem(sys.modules,'anthropic',types.SimpleNamespace(Anthropic=FakeClient))
    monkeypatch.setenv('ANTHROPIC_API_KEY','test-only-not-real')
    monkeypatch.setenv('ANTHROPIC_MODEL','claude-sonnet-5-5')
    _,model,_=llm.call_model('Tutor system',[{'role':'user','content':'Hello'}])
    assert model=='claude-sonnet-5-5'
    assert 'temperature' not in args_seen
    assert 'top_p' not in args_seen
    assert args_seen['max_tokens'] == 2400
