"""Gera o catálogo NCM para importação no Supabase.

Fonte: ncm.csv (TEC/TIPI consolidado, separador ';', UTF-8 com BOM).
Saída:
  - supabase/ncms-catalogo.sql  (upsert em lotes, idempotente)
  - supabase/ncms-catalogo.csv  (mesma base, para conferência/importação manual)
"""
import csv
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "ncm.csv"
SQL_OUT = ROOT / "supabase" / "ncms-catalogo.sql"
CSV_OUT = ROOT / "supabase" / "ncms-catalogo.csv"
FONTE = "TEC/TIPI - CSV 2026-12-03"
BATCH = 300


def digits(code):
    return re.sub(r"\D", "", str(code or ""))


def sql_str(value):
    return "'" + str(value or "").replace("'", "''") + "'"


def sql_num(value):
    text = str(value or "").strip()
    if not text or text.upper() == "NT":
        return "0"
    return text


def load_rows():
    with SOURCE.open(encoding="utf-8-sig", newline="") as fh:
        reader = csv.DictReader(fh, delimiter=";")
        return [dict(row) for row in reader]


def build_description(rows_by_digits, code):
    code_digits = digits(code)
    parts = []
    # A partir da posição (4 dígitos), sem o capítulo: o capítulo costuma ser
    # longo e genérico demais para busca. Mantemos no máximo os 3 níveis mais
    # próximos (posição/subposição/item/subitem) para não inflar o catálogo.
    for length in (4, 5, 6, 7, 8):
        if len(code_digits) < length:
            continue
        ancestor = rows_by_digits.get(code_digits[:length])
        if not ancestor:
            continue
        desc = str(ancestor.get("descricao") or "").strip()
        if desc and desc not in parts:
            parts.append(desc)
    return " > ".join(parts[-3:])


def main():
    rows = load_rows()
    rows_by_digits = {digits(r.get("codigo")): r for r in rows}
    level8 = [r for r in rows if str(r.get("nivel")) == "8" and str(r.get("vigente")) == "1"]
    level8.sort(key=lambda r: digits(r.get("codigo")))

    records = []
    for row in level8:
        code = str(row.get("codigo") or "").strip()
        desc = str(row.get("descricao") or "").strip()
        full = build_description(rows_by_digits, code)
        records.append({
            "codigo": code,
            "descricao": desc,
            "descricao_completa": full,
            "ii": sql_num(row.get("ii")),
            "ipi": sql_num(row.get("ipi")),
            "fonte": FONTE,
        })

    SQL_OUT.parent.mkdir(parents=True, exist_ok=True)
    lines = [
        "-- Catálogo NCM (TEC/TIPI) - gerado por tools/build_ncm_catalog.py",
        "-- Execute depois de supabase/schema.sql. É idempotente.",
        "-- Pis/cofins/icms e a descrição curta não são tocados no conflito: preservam edições.",
        "",
    ]
    for start in range(0, len(records), BATCH):
        chunk = records[start:start + BATCH]
        values = []
        for r in chunk:
            values.append(
                "(" + ", ".join([
                    sql_str(r["codigo"]),
                    sql_str(r["descricao"]),
                    sql_str(r["descricao_completa"]),
                    r["ii"],
                    r["ipi"],
                    "null", "null", "null",
                    sql_str(r["fonte"]),
                ]) + ")"
            )
        lines.append(
            "insert into public.ncms (codigo, descricao, descricao_completa, ii, ipi, pis, cofins, icms, fonte)\nvalues\n  "
            + ",\n  ".join(values)
            + "\non conflict (codigo) do update set\n"
            + "  descricao_completa = excluded.descricao_completa,\n"
            + "  ii = excluded.ii,\n"
            + "  ipi = excluded.ipi,\n"
            + "  fonte = excluded.fonte;\n"
        )
    SQL_OUT.write_text("\n".join(lines), encoding="utf-8")

    with CSV_OUT.open("w", encoding="utf-8-sig", newline="") as fh:
        writer = csv.writer(fh, delimiter=";")
        writer.writerow(["codigo", "descricao", "descricao_completa", "ii", "ipi", "pis", "cofins", "icms", "fonte"])
        for r in records:
            writer.writerow([r["codigo"], r["descricao"], r["descricao_completa"], r["ii"], r["ipi"], "", "", "", r["fonte"]])

    print("linhas nivel 8:", len(records))
    print("sql:", SQL_OUT, SQL_OUT.stat().st_size, "bytes")
    print("csv:", CSV_OUT, CSV_OUT.stat().st_size, "bytes")
    for code in ("6910.10.00", "3922.10.00", "9403.60.00", "8481.80.99"):
        r = next((x for x in records if x["codigo"] == code), None)
        if r:
            print(code, "|", r["descricao"], "|", r["descricao_completa"], "| II", r["ii"], "IPI", r["ipi"])


if __name__ == "__main__":
    main()
