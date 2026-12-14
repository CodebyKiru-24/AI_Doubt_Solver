import io
from services.documents import extract

def test_pdf_page_citation_is_real():
    import fitz
    doc=fitz.open()
    page=doc.new_page()
    page.insert_text((72,72),'Gravity is the force that pulls objects toward Earth.')
    result=extract(doc.tobytes(),'chapter.pdf','en')
    assert result['pages'][0]['page']==1
    assert 'Gravity is the force' in result['pages'][0]['text']

def test_docx_does_not_claim_physical_page_number():
    from docx import Document
    doc=Document();doc.add_paragraph('The solar system includes the Sun and eight planets.')
    output=io.BytesIO();doc.save(output)
    result=extract(output.getvalue(),'notes.docx','en')
    assert result['pages'][0]['page'] is None
    assert result['pages'][0]['section']=='Paragraph group 1'

def test_text_file_requires_utf8():
    result=extract('வணக்கம்'.encode('utf8'),'notes.txt','ta')
    assert result['pages'][0]['text']=='வணக்கம்'


def test_office_zip_rejects_traversal():
    import zipfile,pytest
    from services.documents import preflight
    b=io.BytesIO()
    with zipfile.ZipFile(b,'w') as z:
        z.writestr('[Content_Types].xml','<Types/>')
        z.writestr('word/document.xml','<doc/>')
        z.writestr('../escape.txt','bad')
    with pytest.raises(ValueError,match='Unsafe Office archive'):preflight(b.getvalue(),'notes.docx')

def test_office_zip_rejects_macro_payload():
    import zipfile,pytest
    from services.documents import preflight
    b=io.BytesIO()
    with zipfile.ZipFile(b,'w') as z:
        z.writestr('[Content_Types].xml','<Types/>')
        z.writestr('word/document.xml','<doc/>')
        z.writestr('word/vbaProject.bin','malicious')
    with pytest.raises(ValueError,match='active or embedded'):preflight(b.getvalue(),'notes.docx')
