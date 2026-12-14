import io
from unittest.mock import patch
import pytest
from services.documents import extract,preflight

def make_pdf(pages):
    import fitz
    doc=fitz.open()
    for index in range(pages):
        pg=doc.new_page()
        pg.insert_text((70,70),f'Page {index+1} contains the learning content for this chapter.')
    b=doc.tobytes()
    doc.close()
    return b


def test_101_page_pdf_is_completely_readable_in_bounded_windows():
    blob=make_pdf(101)
    output=[];offset=0
    while True:
        result=extract(blob,'long-science-textbook.pdf','en',page_offset=offset,page_limit=20)
        assert result['truncated'] is False
        assert len(result['pages'])<=20
        assert result['totalPages']==101
        output.extend(result['pages'])
        if result['done']:break
        offset=result['nextOffset']
    assert len(output)==101
    assert [x['page'] for x in output]==list(range(1,102))
    assert 'Page 101' in output[-1]['text']


def test_large_pdf_limit_is_explicit(monkeypatch):
    import services.documents as documents
    monkeypatch.setattr(documents,'MAX_DOCUMENT_PAGES',10)
    with pytest.raises(ValueError,match='10-page safety limit'):
        preflight(make_pdf(11),'too-long.pdf')


def test_pptx_slide_text_and_table_extraction():
    from pptx import Presentation
    from pptx.util import Inches
    prs=Presentation()
    slide=prs.slides.add_slide(prs.slide_layouts[6])
    textbox=slide.shapes.add_textbox(Inches(1),Inches(1),Inches(7),Inches(1))
    textbox.text="The Earth's atmosphere contains oxygen and nitrogen."
    table=slide.shapes.add_table(2,2,Inches(1),Inches(2),Inches(6),Inches(2)).table
    table.cell(0,0).text='Element';table.cell(0,1).text='Symbol'
    table.cell(1,0).text='Oxygen';table.cell(1,1).text='O'
    buffer=io.BytesIO();prs.save(buffer)
    result=extract(buffer.getvalue(),'lesson.pptx')
    assert result['totalPages']==1
    text=result['pages'][0]['text']
    assert 'atmosphere' in text and 'Oxygen' in text
    assert result['pages'][0]['section']=='Slide 1'


def test_docx_paragraphs_and_table_extraction():
    from docx import Document
    doc=Document();doc.add_heading('Chapter One',0);doc.add_paragraph('Water exists in three common states.')
    table=doc.add_table(rows=2,cols=2);table.cell(0,0).text='Solid';table.cell(0,1).text='Ice'
    table.cell(1,0).text='Liquid';table.cell(1,1).text='Water'
    buffer=io.BytesIO();doc.save(buffer)
    result=extract(buffer.getvalue(),'notes.docx')
    assert 'Liquid | Water' in result['pages'][0]['text']


def test_txt_batches_cover_file_without_first_section_only():
    data=('The water cycle produces clouds and rainfall.\n'*400).encode()
    result=extract(data,'handout.txt',page_limit=1)
    assert result['totalPages']>1
    offset=result['nextOffset'];pages=list(result['pages'])
    while offset is not None:
        batch=extract(data,'handout.txt',page_offset=offset,page_limit=1)
        pages.extend(batch['pages']);offset=batch['nextOffset']
    assert sum(len(p['text']) for p in pages)==len(data.decode())


def test_scanned_pdf_image_ocr_is_not_invented():
    from PIL import Image,ImageDraw,ImageFont
    import fitz
    image=Image.new('RGB',(1400,380),'white')
    draw=ImageDraw.Draw(image)
    try:font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',58)
    except OSError:font=ImageFont.load_default()
    draw.text((50,90),'PHOTOSYNTHESIS MAKES FOOD',font=font,fill='black')
    out=io.BytesIO();image.save(out,format='PNG')
    doc=fitz.open();pg=doc.new_page(width=700,height=300)
    pg.insert_image(fitz.Rect(0,0,700,300),stream=out.getvalue())
    result=extract(doc.tobytes(),'scanned-notes.pdf','en')
    # Tesseract is optional for local unit environments, but never fabricated.
    assert result['pages'][0]['page']==1
    assert isinstance(result['pages'][0]['text'],str)
    if 'eng' in __import__('pytesseract').get_languages(config=''):
        assert 'PHOTO' in result['pages'][0]['text'].upper()
