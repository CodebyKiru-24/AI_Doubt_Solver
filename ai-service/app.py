"""Internal Flask AI service: never expose port 8000 or keys to browsers."""
import os
from dotenv import load_dotenv
load_dotenv()  # IMPORTANT: configure environment before importing LLM integrations.
import hmac
from flask import Flask,request,jsonify,Response
from werkzeug.exceptions import HTTPException
from services.llm import answer,generate_quiz,generate_study
from services.media import image_text,transcribe,speech
from services.documents import extract,preflight

app=Flask(__name__)
app.config['MAX_CONTENT_LENGTH']=16*1024*1024

@app.before_request
def authenticate_internal():
    if request.path in ('/health','/ready'):return None
    secret=os.getenv('AI_SERVICE_KEY','').encode()
    if len(secret)<32:return jsonify({'code':'CONFIG_ERROR','message':'Internal service key is not configured'}),503
    got=request.headers.get('X-Service-Key','').encode()
    if not hmac.compare_digest(got,secret):return jsonify({'code':'UNAUTHORIZED','message':'Unauthorized internal call'}),401
    return None

@app.get('/health')
def health():return jsonify({'status':'ok','service':'ai'})

@app.get('/ready')
def ready():return jsonify({'status':'ok','llmConfigured':bool(os.getenv('ANTHROPIC_API_KEY')) and bool(os.getenv('ANTHROPIC_MODEL')),'speechConfigured':bool(os.getenv('OPENAI_API_KEY'))})

@app.post('/api/answer')
def solve():return jsonify(answer(request.get_json(force=True)))

@app.post('/api/quiz')
def quiz():return jsonify(generate_quiz(request.get_json(force=True)))

@app.post('/api/study')
def study():return jsonify(generate_study(request.get_json(force=True)))

@app.post('/api/ocr')
def ocr():
    if 'file' not in request.files:raise ValueError('Image required')
    return jsonify(image_text(request.files['file'].read(),request.form.get('language','en')))

@app.post('/api/stt')
def stt():
    if 'file' not in request.files:raise ValueError('Audio required')
    f=request.files['file']
    return jsonify(transcribe(f.read(),f.filename or 'recording.webm',request.form.get('language','en')))

@app.post('/api/tts')
def tts():
    data=request.get_json(force=True)
    return Response(speech(str(data.get('text','')),data.get('language','en')),mimetype='audio/mpeg',headers={'Cache-Control':'private, no-store'})

@app.post('/api/documents/preflight')
def document_preflight():
    if 'file' not in request.files:raise ValueError('Document required')
    f=request.files['file']
    return jsonify(preflight(f.read(),f.filename or ''))

@app.post('/api/documents/extract')
def document_extract():
    if 'file' not in request.files:raise ValueError('Document required')
    f=request.files['file']
    return jsonify(extract(f.read(),f.filename or '',request.form.get('language','en'),
                           int(request.form.get('pageOffset','0')),int(request.form.get('pageLimit','20'))))

@app.post('/api/embeddings')
def embeddings():
    data=request.get_json(force=True)
    texts=data.get('texts',[])
    if not isinstance(texts,list) or not 1<=len(texts)<=20 or not all(isinstance(x,str) and 1<=len(x)<=2200 for x in texts):raise ValueError('1-20 input texts required (maximum 2200 characters each)')
    if not os.getenv('OPENAI_API_KEY'):raise RuntimeError('OPENAI_API_KEY required for embeddings')
    from openai import OpenAI
    client=OpenAI(api_key=os.environ['OPENAI_API_KEY'],timeout=60,max_retries=1)
    reply=client.embeddings.create(model=os.getenv('EMBEDDING_MODEL','text-embedding-3-small'),input=texts)
    return jsonify({'vectors':[item.embedding for item in sorted(reply.data,key=lambda x:x.index)]})

@app.errorhandler(Exception)
def errors(exc):
    if isinstance(exc,HTTPException):
        return jsonify({'code':exc.name.upper().replace(' ','_'),'message':exc.description}),exc.code
    if isinstance(exc,ValueError):return jsonify({'code':'INVALID_REQUEST','message':str(exc)}),422
    if isinstance(exc,RuntimeError):return jsonify({'code':'INTEGRATION_UNAVAILABLE','message':str(exc)}),503
    app.logger.exception('Internal AI processing failed')
    return jsonify({'code':'AI_ERROR','message':'AI processing could not be completed'}),502

if __name__=='__main__':
    app.run(host='127.0.0.1',port=int(os.getenv('PORT','8000')),debug=False)
