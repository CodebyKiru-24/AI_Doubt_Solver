import socket
import pytest
from services.documents import antivirus_scan

class DummyScanner:
    def __init__(self,reply):self.reply=reply;self.chunks=[]
    def __enter__(self):return self
    def __exit__(self,*args):pass
    def settimeout(self,seconds):pass
    def sendall(self,chunk):self.chunks.append(chunk)
    def recv(self,n):return self.reply

def test_clean_document_is_scanned_over_clamd_instream(monkeypatch):
    monkeypatch.setenv('CLAMAV_SCAN_ENABLED','true')
    stub=DummyScanner(b'stream: OK\0')
    monkeypatch.setattr(socket,'create_connection',lambda *args,**kwargs:stub)
    antivirus_scan(b'%PDF-1.4 normal file')
    assert stub.chunks[0]==b'zINSTREAM\0'
    assert b'%PDF-1.4' in b''.join(stub.chunks)

def test_malware_signature_rejected(monkeypatch):
    monkeypatch.setenv('CLAMAV_SCAN_ENABLED','true')
    monkeypatch.setattr(socket,'create_connection',lambda *args,**kwargs:DummyScanner(b'stream: Eicar-Test-Signature FOUND\0'))
    with pytest.raises(ValueError,match='antivirus'):
        antivirus_scan(b'harmless-test-signature')

def test_scanner_outage_is_fail_closed(monkeypatch):
    monkeypatch.setenv('CLAMAV_SCAN_ENABLED','true')
    def unavailable(*args,**kwargs):raise ConnectionRefusedError('scanner down')
    monkeypatch.setattr(socket,'create_connection',unavailable)
    with pytest.raises(RuntimeError,match='scanner unavailable'):
        antivirus_scan(b'course notes')

def test_production_cannot_disable_scanning(monkeypatch):
    monkeypatch.setenv('NODE_ENV','production')
    monkeypatch.setenv('CLAMAV_SCAN_ENABLED','false')
    with pytest.raises(RuntimeError,match='must be enabled'):
        antivirus_scan(b'course notes')
