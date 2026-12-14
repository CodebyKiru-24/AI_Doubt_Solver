import pytest
from services import llm

BASE = {'question':'What makes a plant grow?','subject':'Science','grade':7,'language':'en',
        'documentMode':True,'sources':[{'id':'S1','text':'Plants use water, air and sunlight for growth.','page':17}]}


def test_document_rejects_raw_unstructured_model_reply(monkeypatch):
    monkeypatch.setattr(llm,'call_model',lambda *args,**kwargs:('Plants need sunlight.', 'mock', {}))
    with pytest.raises(ValueError,match='JSON'):llm.answer(BASE)


def test_document_rejects_unsupported_claim_without_citations(monkeypatch):
    monkeypatch.setattr(llm,'call_model',lambda *args,**kwargs:(
        '{"answer":"Plants grow only on Fridays.","used_source_ids":[],"insufficient_evidence":false}', 'mock', {}))
    with pytest.raises(ValueError,match='source IDs'):llm.answer(BASE)


def test_document_rejects_citation_to_unknown_id(monkeypatch):
    monkeypatch.setattr(llm,'call_model',lambda *args,**kwargs:(
        '{"answer":"Plants need water [S9].","used_source_ids":["S9"]}', 'mock', {}))
    with pytest.raises(ValueError,match='source IDs'):llm.answer(BASE)


def test_document_without_excerpts_is_explicit_insufficient_evidence(monkeypatch):
    def never(*args,**kwargs):raise AssertionError('Do not call AI without retrieved evidence')
    monkeypatch.setattr(llm,'call_model',never)
    result=llm.answer({**BASE,'sources':[],'language':'ta'})
    assert result['groundingStatus']=='insufficient_evidence'
    assert result['used_source_ids']==[]
    assert result['deliveredLanguage']=='en'
    assert result['languageStatus']=='fallback'


def test_model_insufficient_evidence_is_honest(monkeypatch):
    monkeypatch.setattr(llm,'call_model',lambda *args,**kwargs:(
        '{"answer":"The source does not say when it grows.","used_source_ids":[],"insufficient_evidence":true}', 'mock', {}))
    result=llm.answer(BASE)
    assert result['groundingStatus']=='insufficient_evidence'
    assert not result['used_source_ids']


def test_model_valid_source_has_grounding_status(monkeypatch):
    monkeypatch.setattr(llm,'call_model',lambda *args,**kwargs:(
        '{"answer":"Water and sunlight help plants grow [S1]", "used_source_ids":["S1"]}', 'mock', {}))
    result=llm.answer(BASE)
    assert result['groundingStatus']=='cited'
    assert result['used_source_ids']==['S1']


def test_requested_tamil_is_not_mislabeled_when_model_outputs_english(monkeypatch):
    monkeypatch.setattr(llm,'call_model',lambda *args,**kwargs:(
        '{"answer":"Plants need water and sunshine [S1]","used_source_ids":["S1"]}', 'mock', {}))
    result=llm.answer({**BASE,'language':'ta'})
    assert result['deliveredLanguage']=='en'
    assert result['languageStatus']=='fallback'


def test_detect_dominant_regional_script():
    assert llm.identify_delivered_language('செடிகள் தண்ணீர் மற்றும் சூரிய ஒளி தேவைப்படுகின்றன.','ta')=='ta'
    assert llm.identify_delivered_language('पौधों को पानी और प्रकाश चाहिए।','hi')=='hi'
    assert llm.identify_delivered_language('మొక్కలకు నీరు మరియు వెలుతురు అవసరం.','te')=='te'
    assert llm.identify_delivered_language('സസ്യങ്ങൾക്ക് വെള്ളവും വെളിച്ചവും ആവശ്യമാണ്.','ml')=='ml'
