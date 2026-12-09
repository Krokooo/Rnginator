import os
from app.config import load_backend_env

def test_env_file_and_process_precedence(tmp_path, monkeypatch):
    monkeypatch.delenv('GEMINI_API_KEY', raising=False)
    monkeypatch.setenv('GEMINI_MODEL', 'process-model')
    path = tmp_path / '.env'
    path.write_text('GEMINI_API_KEY="test-${literal}"\nGEMINI_MODEL=file-model\n', encoding='utf-8-sig')
    monkeypatch.chdir(tmp_path.parent)
    load_backend_env(path)
    assert os.environ['GEMINI_API_KEY'] == 'test-${literal}'
    assert os.environ['GEMINI_MODEL'] == 'process-model'

def test_missing_file_is_optional(tmp_path, monkeypatch):
    monkeypatch.delenv('GEMINI_API_KEY', raising=False)
    load_backend_env(tmp_path / 'missing.env')
    assert 'GEMINI_API_KEY' not in os.environ
