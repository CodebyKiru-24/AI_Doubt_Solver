"""Extract only real source text; page numbers are used only where authoritative."""
import io
import os
import re
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

# Every extraction call is page-batched. Limits are explicit and never silently truncate a textbook.
MAX_OUTPUT_CHARS=int(os.getenv('MAX_EXTRACTED_CHARS','500000'))
MAX_DOCUMENT_PAGES=max(1,int(os.getenv('MAX_DOCUMENT_PAGES','1500')))
MAX_BATCH_PAGES=25

def check_office_zip(blob,kind=None):
    """Fail-closed OOXML safety checks; antivirus scanning is a separate deployment control."""
    import posixpath
    import xml.etree.ElementTree as ET
    with zipfile.ZipFile(io.BytesIO(blob)) as z:
        entries=z.infolist()
        if len(entries)>2000:raise ValueError('Office document contains too many archive entries')
        total=0;seen=set()
        for item in entries:
            name=item.filename.replace('\\','/')
            normalized=posixpath.normpath(name)
            if name.startswith('/') or normalized=='..' or normalized.startswith('../') or ':' in name:
                raise ValueError('Unsafe Office archive entry')
            if normalized.lower() in seen:raise ValueError('Duplicate Office archive entry')
            seen.add(normalized.lower())
            if item.flag_bits&1:raise ValueError('Encrypted Office documents are not supported')
            total+=item.file_size
            if item.file_size>30*1024*1024 or (item.compress_size and item.file_size/item.compress_size>120):
                raise ValueError('Unsafe archive compression ratio or entry size')
            if total>60*1024*1024:raise ValueError('Compressed document expands beyond permitted limits')
            low=name.lower()
            # python-pptx embeds a normal printerSettings1.bin in default decks.
            # That metadata is not a macro; restrict it to its expected path and size.
            benign_printer=bool(re.fullmatch(r'ppt/printersettings/printersettings[0-9]+\.bin',low)) and item.file_size<=256000
            if ((low.endswith(('.bin','.exe','.dll','.js','.vbs','.ps1','.hta','.jar')) and not benign_printer) or
                'vba' in low or '/embeddings/' in low or 'activex' in low or 'oleobject' in low):
                raise ValueError('Office document contains unsupported active or embedded content')
            if low.endswith('.rels'):
                content=z.read(item)
                if len(content)>2*1024*1024:raise ValueError('Oversized Office relationships')
                if b'<!DOCTYPE' in content.upper() or b'<!ENTITY' in content.upper():
                    raise ValueError('Unsafe XML declarations')
                root=ET.fromstring(content)
                if any(el.attrib.get('TargetMode','').lower()=='external' for el in root.iter()):
                    raise ValueError('External relationships are not allowed in uploaded Office documents')
        if '[Content_Types].xml'.lower() not in seen:raise ValueError('Invalid Office package')
        if kind=='docx' and 'word/document.xml' not in seen:raise ValueError('Not a DOCX document')
        if kind=='pptx' and 'ppt/presentation.xml' not in seen:raise ValueError('Not a PPTX presentation')
    return {'safeStructure':True,'entryCount':len(entries)}

def antivirus_scan(blob):
    """Scan every uploaded document with clamd's INSTREAM command.

    A missing or unready scanner is an error, never a bypass. In production the scanner
    cannot be disabled. The TCP service is internal-only in Docker Compose.
    """
    import socket
    import struct
    enabled=os.getenv('CLAMAV_SCAN_ENABLED','true' if os.getenv('NODE_ENV')=='production' else 'false').lower()=='true'
    if not enabled:
        if os.getenv('NODE_ENV')=='production':
            raise RuntimeError('ClamAV scanning must be enabled in production')
        return
    address=(os.getenv('CLAMAV_HOST','clamav'),int(os.getenv('CLAMAV_PORT','3310')))
    try:
        with socket.create_connection(address,timeout=10) as sock:
            sock.settimeout(60)
            sock.sendall(b'zINSTREAM\0')
            for start in range(0,len(blob),65536):
                block=blob[start:start+65536]
                sock.sendall(struct.pack('!I',len(block)))
                sock.sendall(block)
            sock.sendall(struct.pack('!I',0))
            data=b''
            while len(data)<4096:
                part=sock.recv(1024)
                if not part:break
                data+=part
                if b'\0' in part or b'\n' in part:break
        message=data.decode('utf-8',errors='replace').strip('\x00\n')
        if message.endswith(' FOUND'):raise ValueError('Upload was rejected by antivirus scanning')
        if not message.endswith(' OK'):raise RuntimeError('Malware scanner could not verify the upload')
    except ValueError:raise
    except (socket.timeout,ConnectionError,OSError) as exc:
        raise RuntimeError('Malware scanner unavailable; uploads are blocked until scanning recovers') from exc


def preflight(blob,filename):
    if not blob or len(blob)>15*1024*1024:raise ValueError('Document must be 1 byte to 15 MB')
    antivirus_scan(blob)
    ext=Path(filename).suffix.lower()
    if ext in ('.docx','.pptx'):
        try:return check_office_zip(blob,ext.lstrip('.'))
        except (zipfile.BadZipFile,ET.ParseError) as e:raise ValueError('Malformed Office document') from e
    if ext=='.pdf':
        import fitz
        if not blob.startswith(b'%PDF-'):raise ValueError('Invalid PDF header')
        try:
            with fitz.open(stream=blob,filetype='pdf') as d:
                if d.needs_pass:raise ValueError('Password-protected PDFs are not allowed')
                if d.embfile_count()>0:raise ValueError('PDF attachments are not allowed')
                if d.page_count<1:raise ValueError('Empty PDF')
                if d.page_count>MAX_DOCUMENT_PAGES:raise ValueError(f'PDF exceeds the {MAX_DOCUMENT_PAGES}-page safety limit; split it into volumes')
                page_count=d.page_count
        except fitz.FileDataError as e:raise ValueError('Malformed PDF') from e
        return {'safeStructure':True,'pageCount':page_count}
    if ext=='.txt':
        try:blob.decode('utf-8-sig')
        except UnicodeError as e:raise ValueError('TXT must use UTF-8') from e
        if b'\x00' in blob:raise ValueError('Invalid TXT file')
        return {'safeStructure':True}
    raise ValueError('Unsupported document type')

def pdf_pages(blob,lang,offset=0,limit=MAX_BATCH_PAGES):
    import fitz
    from .media import image_text
    pages=[]
    with fitz.open(stream=blob,filetype='pdf') as doc:
        if doc.needs_pass:raise ValueError('Password-protected PDFs are not supported')
        if doc.page_count>MAX_DOCUMENT_PAGES:raise ValueError(f'PDF exceeds the {MAX_DOCUMENT_PAGES}-page safety limit')
        for i in range(offset,min(doc.page_count,offset+limit)):
            page=doc.load_page(i)
            text=page.get_text('text').strip()
            if len(text)<35:
                try:
                    pix=page.get_pixmap(matrix=fitz.Matrix(1.5,1.5),alpha=False)
                    result=image_text(pix.tobytes('png'),lang)
                    text=result['text']
                except Exception:
                    # OCR is best effort; never invent text for scanned pages.
                    pass
            pages.append({'page':i+1,'section':None,'text':text})
        return pages,doc.page_count


def docx_sections(blob):
    check_office_zip(blob,'docx')
    from docx import Document
    doc=Document(io.BytesIO(blob))
    lines=[p.text.strip() for p in doc.paragraphs if p.text.strip()]
    for table in doc.tables:
        for row in table.rows:
            text=' | '.join(c.text.strip() for c in row.cells)
            if text.strip():lines.append(text)
    pages=[]
    for i in range(0,len(lines),30):pages.append({'page':None,'section':f'Paragraph group {i//30+1}','text':'\n'.join(lines[i:i+30])})
    from .media import image_text
    for idx,part in enumerate(doc.part.related_parts.values()):
        if not getattr(part,'content_type','').startswith('image/'):continue
        try:
            extracted=image_text(part.blob)['text'].strip()
            if extracted:pages.append({'page':None,'section':f'Embedded image {idx+1} (OCR)','text':extracted})
        except Exception:pass
    return pages,False

def pptx_slides(blob):
    check_office_zip(blob,'pptx')
    from pptx import Presentation
    prs=Presentation(io.BytesIO(blob))
    pages=[]
    for index,slide in enumerate(prs.slides):
        lines=[]
        for shape in slide.shapes:
            if shape.has_text_frame and shape.text.strip():lines.append(shape.text.strip())
            if shape.has_table:
                for row in shape.table.rows:lines.append(' | '.join(cell.text for cell in row.cells))
            if shape.shape_type==13:  # PICTURE; OCR text inside embedded slide images.
                try:
                    from .media import image_text
                    extracted=image_text(shape.image.blob)['text'].strip()
                    if extracted:lines.append('[Image OCR] '+extracted)
                except Exception:pass
        pages.append({'page':None,'section':f'Slide {index+1}','text':'\n'.join(lines)})
    return pages,False

def extract(blob:bytes,filename:str,language='en',page_offset=0,page_limit=MAX_BATCH_PAGES):
    """Return one bounded page window with authoritative PDF pages, or named logical sections.

    Callers iterate nextOffset until done; no silent first-N-page truncation is permitted.
    """
    if not blob or len(blob)>15*1024*1024:raise ValueError('Document must be between 1 byte and 15MB')
    if type(page_offset) is not int or page_offset<0:raise ValueError('Invalid document page offset')
    if type(page_limit) is not int or not 1<=page_limit<=MAX_BATCH_PAGES:raise ValueError('Page batch must be 1-25')
    preflight(blob,filename)
    ext=Path(filename).suffix.lower()
    if ext=='.pdf':pages,total=pdf_pages(blob,language,page_offset,page_limit)
    else:
        if ext=='.docx':all_pages,_=docx_sections(blob)
        elif ext=='.pptx':all_pages,_=pptx_slides(blob)
        elif ext=='.txt':
            try:decoded=blob.decode('utf-8-sig')
            except UnicodeError:raise ValueError('TXT files must use UTF-8')
            all_pages=[{'page':None,'section':f'Text section {idx//10000+1}','text':decoded[idx:idx+10000]}
                       for idx in range(0,len(decoded),10000)]
        else:raise ValueError('Unsupported document type')
        total=len(all_pages)
        if total>MAX_DOCUMENT_PAGES:raise ValueError(f'Document exceeds the {MAX_DOCUMENT_PAGES}-section safety limit')
        pages=all_pages[page_offset:page_offset+page_limit]
    output=[];used=0
    for item in pages:
        text=str(item['text'])
        used+=len(text)
        if used>MAX_OUTPUT_CHARS:raise ValueError('Page batch exceeds extraction response limit; decrease batch size')
        output.append({**item,'text':text})
    next_offset=page_offset+len(output)
    done=next_offset>=total
    return {'pages':output,'totalPages':total,'nextOffset':next_offset if not done else None,
            'done':done,'truncated':False,'format':ext.lstrip('.')}
