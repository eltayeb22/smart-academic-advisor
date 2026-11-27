import io
from pathlib import Path
from typing import List, Dict, Union


def extract_text_from_pdf(pdf_source: Union[str, Path, bytes, io.BytesIO]) -> str:
    """
    Extracts full text from a PDF file path, bytes, or BytesIO buffer using pypdf.
    Falls back gracefully if pypdf is not installed or file is plain text.
    """
    if isinstance(pdf_source, (str, Path)):
        p = Path(pdf_source)
        if not p.exists():
            raise FileNotFoundError(f"File not found: {p}")
        if p.suffix.lower() in [".txt", ".md"]:
            return p.read_text(encoding="utf-8")
        with open(p, "rb") as f:
            pdf_bytes = io.BytesIO(f.read())
    elif isinstance(pdf_source, bytes):
        pdf_bytes = io.BytesIO(pdf_source)
    else:
        pdf_bytes = pdf_source

    try:
        from pypdf import PdfReader
        reader = PdfReader(pdf_bytes)
        text_chunks = []
        for i, page in enumerate(reader.pages):
            page_text = page.extract_text()
            if page_text:
                text_chunks.append(f"--- [صفحة {i+1}] ---\n" + page_text)
        return "\n\n".join(text_chunks)
    except ImportError:
        # If pypdf is not installed yet, try to decode as text if possible
        try:
            pdf_bytes.seek(0)
            return pdf_bytes.read().decode("utf-8", errors="ignore")
        except Exception as e:
            return f"Error extracting text: {e}"


def _tail_overlap(text: str, overlap: int) -> str:
    """Returns up to `overlap` trailing characters snapped cleanly to a whitespace boundary."""
    if overlap <= 0 or not text:
        return ""
    if len(text) <= overlap:
        return text
    snippet = text[-overlap:]
    space_idx = snippet.find(" ")
    return snippet[space_idx + 1 :].strip() if space_idx != -1 else snippet.strip()


def split_text_into_chunks(
    text: str,
    chunk_size: int = 600,
    overlap: int = 100,
) -> List[Dict[str, Union[str, int]]]:
    """
    Splits text into sliding-window chunks with real character overlap
    and splits oversized paragraphs so no chunk exceeds chunk_size.
    """
    if not text or not text.strip():
        return []

    effective_overlap = max(0, min(overlap, chunk_size // 2))
    step = max(1, chunk_size - effective_overlap)

    raw_paragraphs = [p.strip() for p in text.split("\n\n") if p.strip()]
    # Pre-split any oversized single paragraph using a sliding window
    segments: List[str] = []
    for para in raw_paragraphs:
        if len(para) <= chunk_size:
            segments.append(para)
        else:
            start = 0
            while start < len(para):
                end = min(len(para), start + chunk_size)
                if end < len(para):
                    # Try to snap end backward to a whitespace boundary
                    ws = para.rfind(" ", start + step // 2, end)
                    if ws != -1:
                        end = ws
                piece = para[start:end].strip()
                if piece:
                    segments.append(piece)
                if end >= len(para):
                    break
                start = max(start + 1, end - effective_overlap)

    chunks: List[Dict[str, Union[str, int]]] = []
    current_chunk = ""
    chunk_id = 1

    for seg in segments:
        candidate = f"{current_chunk}\n\n{seg}".strip() if current_chunk else seg
        if len(candidate) <= chunk_size:
            current_chunk = candidate
        else:
            if current_chunk:
                chunks.append({"id": chunk_id, "text": current_chunk})
                chunk_id += 1
            carry = _tail_overlap(current_chunk, effective_overlap)
            if carry and len(carry) + len(seg) + 2 <= chunk_size:
                current_chunk = f"{carry}\n\n{seg}".strip()
            else:
                current_chunk = seg

    if current_chunk:
        chunks.append({"id": chunk_id, "text": current_chunk})

    return chunks
