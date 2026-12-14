"""Real OCR, audio transcription and speech output with explicit error states."""
import io
import os
import re
from PIL import Image,ImageOps,ImageEnhance

OCR_LANGUAGE={'en':'eng','ta':'tam','hi':'hin','te':'tel','ml':'mal'}

def image_text(blob: bytes,language='en'):
    import pytesseract
    Image.MAX_IMAGE_PIXELS=12_000_000
    try:
        im=Image.open(io.BytesIO(blob))
        im=ImageOps.exif_transpose(im)
        if im.width*im.height>12_000_000:raise ValueError('Image exceeds 12 megapixels')
        im=ImageOps.autocontrast(im.convert('L'))
        im=ImageEnhance.Contrast(im).enhance(1.25)
        available=set(pytesseract.get_languages(config=''))
        wanted=['eng',OCR_LANGUAGE.get(language,'eng')]
        langs='+'.join(dict.fromkeys(x for x in wanted if x in available))
        if not langs:raise RuntimeError('No OCR languages are installed')
        text=pytesseract.image_to_string(im,lang=langs,config='--psm 6').strip()
        return {'text':text,'language':language,'ocrLanguages':langs,'warning':None if text else 'No readable text was detected. Try a sharper photo or type your question.'}
    except (OSError, ValueError) as exc:raise ValueError(f'Could not read image: {exc}')


def transcribe(blob: bytes, filename: str, language: str='en'):
    key=os.getenv('OPENAI_API_KEY','').strip()
    if not key:raise RuntimeError('OPENAI_API_KEY must be configured to transcribe audio')
    if not 100<=len(blob)<=10*1024*1024:raise ValueError('Audio file must be between 100 bytes and 10MB')
    from openai import OpenAI
    client=OpenAI(api_key=key,timeout=60,max_retries=1)
    safe_name=re.sub(r'[^a-zA-Z0-9._-]','_',filename)[-100:]
    f=io.BytesIO(blob);f.name=safe_name or 'recording.webm'
    supported={'en','ta','hi','te','ml'}
    result=client.audio.transcriptions.create(model='whisper-1',file=f,**({'language':language} if language in supported else {}))
    return {'text':str(result.text).strip(),'language':language}


def speech(text,language='en'):
    from gtts import gTTS
    from gtts.lang import tts_langs
    if language not in ('en','ta','hi','te','ml'):raise ValueError('Unsupported speech language')
    if language not in tts_langs():raise ValueError('A speech voice for this language is not available')
    plain=re.sub(r'[`*_#]|\[S\d+\]','',text).strip()
    if not plain:raise ValueError('No text available for audio playback')
    out=io.BytesIO()
    gTTS(text=plain,lang=language,slow=False).write_to_fp(out)
    return out.getvalue()
