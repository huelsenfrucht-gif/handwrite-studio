"""Builds the dotted Goodnotes template from the blank one: same document, the page background PDF gets dots.
Run once: python3 scripts/make-dotted-goodnotes.py (writes the "dotted" entry into src/goodnotesTemplates.ts)."""
import base64, io, json, re, zipfile, zlib

path = 'src/goodnotesTemplates.ts'
src = open(path).read()
m = re.search(r'export const GOODNOTES_TEMPLATES = (\{.*\}) as const', src, re.S)
templates = json.loads(m.group(1))
blank = zipfile.ZipFile(io.BytesIO(base64.b64decode(templates['blank']['data'])))

W, H, pitch, first, r, k = 595.28, 841.89, 16, 15.75, .9, .5523
ops = ['q', '/srgb cs', '1 1 1 scn', f'0 0 {W} {H} re', 'f', '0.7058824 0.7137255 0.7215686 scn']
y = first
while y < H:
    x = first
    while x < W:
        cx, cy, c = x, H - y, r * k
        ops.append(f'{cx + r:.2f} {cy:.2f} m {cx + r:.2f} {cy + c:.2f} {cx + c:.2f} {cy + r:.2f} {cx:.2f} {cy + r:.2f} c {cx - c:.2f} {cy + r:.2f} {cx - r:.2f} {cy + c:.2f} {cx - r:.2f} {cy:.2f} c {cx - r:.2f} {cy - c:.2f} {cx - c:.2f} {cy - r:.2f} {cx:.2f} {cy - r:.2f} c {cx + c:.2f} {cy - r:.2f} {cx + r:.2f} {cy - c:.2f} {cx + r:.2f} {cy:.2f} c f')
        x += pitch
    y += pitch
ops.append('Q')
stream = zlib.compress('\n'.join(ops).encode(), 9)

objs = [
    b'<<\n  /Type /Catalog\n  /Pages 2 0 R\n>>',
    b'<<\n  /Type /Pages\n  /Count 1\n  /Kids [3 0 R]\n>>',
    f'<<\n  /Type /Page\n  /MediaBox [0 0 {W} {H}]\n  /Parent 2 0 R\n  /Contents 4 0 R\n  /Resources <<\n    /ColorSpace <<\n      /srgb [/CalRGB <<\n        /WhitePoint [0.9505 1 1.0888]\n        /Gamma [2.2 2.2 2.2]\n        /Matrix [0.4124 0.2126 0.0193 0.3576 0.715 0.1192 0.1805 0.0722 0.9505]\n      >>]\n    >>\n    /ProcSet [/PDF /ImageC /ImageB]\n  >>\n>>'.encode(),
    f'<<\n  /Length {len(stream)}\n  /Filter /FlateDecode\n>>\nstream\n'.encode() + stream + b'\nendstream',
    b'<<\n  /Producer (Handwritten)\n>>',
]
out = bytearray(b'%PDF-1.7\n%\x80\x80\x80\x80\n\n')
offsets = []
for i, body in enumerate(objs, 1):
    offsets.append(len(out))
    out += f'{i} 0 obj\n'.encode() + body + b'\nendobj\n\n'
xref = len(out)
out += f'xref\n0 {len(objs) + 1}\n0000000000 65535 f\r\n'.encode()
for o in offsets: out += f'{o:010d} 00000 n\r\n'.encode()
out += f'trailer\n<<\n  /Size {len(objs) + 1}\n  /Root 1 0 R\n  /Info 5 0 R\n>>\nstartxref\n{xref}\n%%EOF'.encode()

buf = io.BytesIO()
with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as z:
    for info in blank.infolist():
        data = bytes(out) if info.filename.startswith('attachments/') else blank.read(info.filename)
        z.writestr(info, data)
templates['dotted'] = {'name': 'gepunktet.goodnotes', 'data': base64.b64encode(buf.getvalue()).decode()}
open(path, 'w').write(src[:m.start(1)] + json.dumps(templates, separators=(',', ':')) + src[m.end(1):])
print('dotted template', len(buf.getvalue()), 'bytes, pdf', len(out))
