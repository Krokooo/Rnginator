"""Load backend configuration independently of the working directory."""
from pathlib import Path
from dotenv import load_dotenv

ENV_FILE = Path(__file__).resolve().parents[1] / '.env'

def load_backend_env(path: Path = ENV_FILE) -> None:
    # Explicit process variables take precedence. Never expand secret contents.
    load_dotenv(dotenv_path=path, override=False, interpolate=False, encoding='utf-8-sig')
