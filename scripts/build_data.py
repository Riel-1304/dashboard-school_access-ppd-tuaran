"""Jana api/_data/schools.json daripada 3 fail Excel (2023, 2024, 2025).

Guna:
  python3 scripts/build_data.py FAIL_2025.xlsx FAIL_2024.xlsx FAIL_2023.xlsx
"""
import json, sys, openpyxl

def load(path, code_col, first_row):
    ws = openpyxl.load_workbook(path, data_only=True).active
    out = {}
    for r in range(first_row, ws.max_row + 1):
        k = ws.cell(r, code_col).value
        if k:
            out[str(k).strip().upper()] = [ws.cell(r, c).value for c in range(1, ws.max_column + 1)]
    return out

def num(v):
    return float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) else None

def score(v, zero_is_missing=False):
    """Skor 0-100. Sesetengah lajur 2024 disimpan sebagai pecahan (0.88 = 88)."""
    v = num(v)
    if v is None or (zero_is_missing and v == 0):
        return None
    return round(v * 100, 2) if abs(v) <= 1.0 else round(v, 2)

def plain(v):
    v = num(v)
    return None if v is None else round(v, 2)

def text(v):
    if v is None:
        return None
    t = str(v).strip().upper()
    if t in ('', '-'):
        return None
    return 'PERLU TINDAKAN SEGERA' if t == 'PTS' else t

def main(f25, f24, f23):
    y25 = load(f25, 4, 2)    # Kod di lajur D, data mula baris 2
    y24 = load(f24, 4, 3)    # Kod di lajur D, data mula baris 3
    y23 = load(f23, 2, 4)    # Kod di lajur B, data mula baris 4
    g = lambda d, k, c: d[k][c - 1] if k in d else None
    schools = []
    for kod in sorted(y25, key=lambda k: y25[k][0] or 0):
        row = y25[kod]
        years = {}
        years['2025'] = dict(
            std5=plain(g(y25, kod, 28)), km=plain(g(y25, kod, 30)), peningkatan=plain(g(y25, kod, 31)),
            skpk=score(g(y25, kod, 32)), pengurusan=score(g(y25, kod, 33)), pencerapan=score(g(y25, kod, 34)),
            kekuatan=score(g(y25, kod, 35)), pengurusanKami=score(g(y25, kod, 36)),
            taraf=text(g(y25, kod, 38)), tarafSekolah=text(g(y25, kod, 39)), pengesahan=text(g(y25, kod, 40)))
        if kod in y24:
            p = num(g(y24, kod, 31))
            years['2024'] = dict(
                std5=plain(g(y24, kod, 28)), km=plain(g(y24, kod, 29)), peningkatan=None if p is None else round(p * 100, 2),
                skpk=score(g(y24, kod, 32)), pengurusan=score(g(y24, kod, 33)), pencerapan=score(g(y24, kod, 34)),
                kekuatan=score(g(y24, kod, 35)), pengurusanKami=score(g(y24, kod, 36)),
                taraf=text(g(y24, kod, 38)), tarafSekolah=text(g(y24, kod, 39)), pengesahan=text(g(y24, kod, 40)))
        if kod in y23:
            years['2023'] = dict(
                std5=plain(g(y23, kod, 25)), km=plain(g(y23, kod, 26)), peningkatan=None,
                skpk=score(g(y23, kod, 30), True), pengurusan=score(g(y23, kod, 31)), pencerapan=None,
                kekuatan=score(g(y23, kod, 32)), pengurusanKami=score(g(y23, kod, 33)),
                taraf=text(g(y23, kod, 37)), tarafSekolah=text(g(y23, kod, 36)), pengesahan=None)
        schools.append(dict(kod=kod, nama=str(row[4]).strip(), peringkat=row[5], jenis=row[6], years=years))
    json.dump(schools, open('api/_data/schools.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(len(schools), 'sekolah ditulis')

if __name__ == '__main__':
    main(*sys.argv[1:4])
