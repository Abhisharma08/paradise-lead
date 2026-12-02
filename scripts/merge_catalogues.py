"""Combine the supplied PDFs without resizing or recompressing their pages."""
from pathlib import Path
from pypdf import PdfReader, PdfWriter

root = Path(__file__).resolve().parent.parent
sources = [
    root / 'public/Paradise - Modular Furniture.pdf',
    root / 'public/Paradise - Office Seatings.pdf',
]
destination = root / 'assets/catalogue.pdf'
writer = PdfWriter()
readers = [PdfReader(source) for source in sources]
for source in sources:
    writer.append(str(source), outline_item=source.stem)
writer.add_metadata({'/Title': 'Paradise Furniture Catalogue', '/Author': 'Paradise Furniture'})
destination.parent.mkdir(exist_ok=True)
with destination.open('wb') as output:
    writer.write(output)
result = PdfReader(destination)
expected = [page for reader in readers for page in reader.pages]
assert len(result.pages) == len(expected)
for actual, original in zip(result.pages, expected):
    assert actual.mediabox == original.mediabox
    assert actual.get('/Rotate', 0) == original.get('/Rotate', 0)
    assert actual.get_contents().get_data() == original.get_contents().get_data()
print(f'Combined {[len(reader.pages) for reader in readers]} pages into {len(result.pages)} pages; content streams and page dimensions preserved.')
