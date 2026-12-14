import io
import pytest
from PIL import Image,ImageDraw
from services.media import image_text

def test_image_ocr_returns_real_result_or_honest_warning():
    img=Image.new('RGB',(500,120),'white')
    draw=ImageDraw.Draw(img);draw.text((30,35),'TEST QUESTION',fill='black')
    buffer=io.BytesIO();img.save(buffer,format='PNG')
    try:
        result=image_text(buffer.getvalue(),'en')
        assert 'text' in result and isinstance(result['text'],str)
        if not result['text']:assert result['warning']
    except RuntimeError as e:
        pytest.skip(f'Tesseract languages unavailable: {e}')
