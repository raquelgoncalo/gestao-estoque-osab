from collections import defaultdict
from datetime import datetime
from decimal import Decimal
from io import BytesIO

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

FINANCIAL_ROLES = {"admin", "gestor", "compras"}
ADMIN_ROLES = {"admin"}
AUDIT_ROLES = {"admin", "gestor"}


def _safe(value):
    """Evita fórmula injetada em células exportadas e normaliza tipos."""
    if value is None:
        return ""
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, (dict, list, tuple, set)):
        return str(value)
    if isinstance(value, str):
        value = value.strip()
        if value.startswith(("=", "+", "-", "@")):
            return "'" + value
    return value


def _relation_name(value):
    if isinstance(value, dict):
        return value.get("nome") or value.get("name") or ""
    return ""


def _sheet(wb, title, headers, rows, money_columns=None, date_columns=None):
    ws = wb.create_sheet(title=title[:31])
    ws.freeze_panes = "A2"
    ws.auto_filter.ref = f"A1:{get_column_letter(len(headers))}1"

    header_fill = PatternFill("solid", fgColor="4B3A32")
    header_font = Font(color="FFFFFF", bold=True)

    for col, header in enumerate(headers, 1):
        cell = ws.cell(1, col, header)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(vertical="center")

    for r_idx, row in enumerate(rows, 2):
        for c_idx, value in enumerate(row, 1):
            ws.cell(r_idx, c_idx, _safe(value))

    money_columns = money_columns or set()
    date_columns = date_columns or set()
    for idx in money_columns:
        for cell in ws[get_column_letter(idx)][1:]:
            if isinstance(cell.value, (int, float)):
                cell.number_format = 'R$ #,##0.00'
    for idx in date_columns:
        for cell in ws[get_column_letter(idx)][1:]:
            if isinstance(cell.value, datetime):
                cell.number_format = "dd/mm/yyyy hh:mm"

    for col in range(1, len(headers) + 1):
        max_len = len(str(headers[col - 1]))
        for cell in ws[get_column_letter(col)][:300]:
            max_len = max(max_len, len(str(cell.value or "")))
        ws.column_dimensions[get_column_letter(col)].width = min(max(max_len + 2, 11), 38)

    return ws


def _inventory_data(c, role):
    products = (
        c.table("products")
        .select("id,legacy_id,nome,familia,codigo,descricao,unidade,estoque_inicial,estoque_minimo,ativo")
        .order("nome")
        .execute().data or []
    )
    moves = c.table("stock_movements").select("product_id,tipo,quantidade").execute().data or []
    balances = {p["id"]: Decimal(str(p.get("estoque_inicial") or 0)) for p in products}
    for m in moves:
        pid = m.get("product_id")
        if pid not in balances:
            continue
        q = Decimal(str(m.get("quantidade") or 0))
        if m.get("tipo") == "entrada":
            balances[pid] += q
        elif m.get("tipo") == "saida":
            balances[pid] -= q
        elif m.get("tipo") == "ajuste":
            balances[pid] += q

    values = {}
    if role in FINANCIAL_ROLES:
        data = c.table("product_financials").select("product_id,valor_unitario").execute().data or []
        values = {x["product_id"]: Decimal(str(x.get("valor_unitario") or 0)) for x in data}

    result = []
    for p in products:
        saldo = balances[p["id"]]
        minimo = Decimal(str(p.get("estoque_minimo") or 0))
        uv = values.get(p["id"], Decimal(0))
        result.append({**p, "saldo": saldo, "baixo": bool(p.get("ativo")) and saldo <= minimo, "valor_unitario": uv, "valor_estoque": saldo * uv})
    return result


def build_export(c, role, module):
    wb = Workbook()
    wb.remove(wb.active)
    stamp = datetime.now().strftime("%Y%m%d_%H%M")

    if module == "produtos":
        data = c.table("products").select("id,legacy_id,nome,familia,codigo,descricao,unidade,estoque_inicial,estoque_minimo,ativo,created_at,updated_at").order("nome").execute().data or []
        headers = ["ID", "ID Produto", "Nome", "Família", "Código", "Descrição", "Unidade", "Estoque inicial", "Estoque mínimo", "Status", "Criado em", "Atualizado em"]
        rows = [[x.get("id"), x.get("legacy_id"), x.get("nome"), x.get("familia"), x.get("codigo"), x.get("descricao"), x.get("unidade"), x.get("estoque_inicial"), x.get("estoque_minimo"), "Ativo" if x.get("ativo") else "Inativo", x.get("created_at"), x.get("updated_at")] for x in data]
        _sheet(wb, "Produtos", headers, rows)

    elif module == "movimentacoes":
        data = c.table("stock_movements").select("id,tipo,quantidade,nota_fiscal,destino,detalhes,ocorrido_em,products(nome,codigo)").order("ocorrido_em", desc=True).execute().data or []
        headers = ["ID", "Data", "Tipo", "Produto", "Código", "Quantidade", "Nota Fiscal", "Destino", "Detalhes"]
        rows = [[x.get("id"), x.get("ocorrido_em"), x.get("tipo"), (x.get("products") or {}).get("nome"), (x.get("products") or {}).get("codigo"), x.get("quantidade"), x.get("nota_fiscal"), x.get("destino"), x.get("detalhes")] for x in data]
        _sheet(wb, "Entradas e Saídas", headers, rows)

    elif module == "inventario":
        data = _inventory_data(c, role)
        headers = ["ID Produto", "Nome", "Família", "Código", "Descrição", "Unidade"]
        if role in FINANCIAL_ROLES:
            headers += ["Valor da Unidade"]
        headers += ["Estoque Inicial", "Estoque Atual", "Estoque Mínimo"]
        if role in FINANCIAL_ROLES:
            headers += ["Valor em Estoque"]
        headers += ["Situação", "Status"]
        rows = []
        for x in data:
            row = [x.get("legacy_id") or x.get("id"), x.get("nome"), x.get("familia"), x.get("codigo"), x.get("descricao"), x.get("unidade")]
            if role in FINANCIAL_ROLES:
                row += [float(x["valor_unitario"])]
            row += [float(Decimal(str(x.get("estoque_inicial") or 0))), float(x["saldo"]), float(Decimal(str(x.get("estoque_minimo") or 0)))]
            if role in FINANCIAL_ROLES:
                row += [float(x["valor_estoque"])]
            row += ["Estoque baixo" if x["baixo"] else "Normal", "Ativo" if x.get("ativo") else "Inativo"]
            rows.append(row)
        money_cols = {7, 11} if role in FINANCIAL_ROLES else set()
        _sheet(wb, "Inventário", headers, rows, money_columns=money_cols)

    elif module == "fornecedores":
        data = c.table("suppliers").select("id,nome,cnpj,contato,endereco,ativo,created_at").order("nome").execute().data or []
        _sheet(wb, "Fornecedores", ["ID", "Nome", "CNPJ", "Contato", "Endereço", "Status", "Criado em"], [[x.get("id"), x.get("nome"), x.get("cnpj"), x.get("contato"), x.get("endereco"), "Ativo" if x.get("ativo") else "Inativo", x.get("created_at")] for x in data])

    elif module == "compras":
        if role not in FINANCIAL_ROLES:
            raise PermissionError
        data = c.table("invoices").select("id,numero,pedido,cnpj,romaneio,familia,descricao,emissao,recebimento,vencimento,enviado_financeiro,valor,status_documento,status_pagamento,suppliers(nome)").order("created_at", desc=True).execute().data or []
        headers = ["ID", "Nota", "Pedido", "CNPJ", "Romaneio", "Família", "Fornecedor", "Descrição", "Emissão", "Recebimento", "Vencimento", "Envio financeiro", "Valor", "Status documento", "Status pagamento"]
        rows = [[x.get("id"), x.get("numero"), x.get("pedido"), x.get("cnpj"), x.get("romaneio"), x.get("familia"), _relation_name(x.get("suppliers")), x.get("descricao"), x.get("emissao"), x.get("recebimento"), x.get("vencimento"), x.get("enviado_financeiro"), float(Decimal(str(x.get("valor") or 0))), x.get("status_documento"), x.get("status_pagamento")] for x in data]
        _sheet(wb, "Controle NF", headers, rows, money_columns={13})

    elif module == "catalogo":
        details = c.table("product_details").select("*,products(nome,codigo)").execute().data or []
        commercial = {}
        if role in FINANCIAL_ROLES:
            try:
                comm = c.table("product_commercial_details").select("*").execute().data or []
                commercial = {x["product_id"]: x for x in comm}
            except Exception:
                commercial = {}
        headers = ["Item nº", "Produto", "Código", "Marcas aprovadas", "Marcas reprovadas", "Última compra", "Consumo mensal", "Onde é usado", "Como é usado", "Unidade compra", "Cobertura estoque"]
        if role in FINANCIAL_ROLES:
            headers += ["Local de compra", "Contato vendedor", "Endereço fornecedor", "Forma de pagamento", "Tipo de entrega"]
        rows = []
        for x in details:
            prod = x.get("products") or {}
            row = [x.get("item_numero"), prod.get("nome"), prod.get("codigo"), x.get("marcas_aprovadas"), x.get("marcas_reprovadas"), x.get("ultima_compra"), x.get("consumo_mensal"), x.get("onde_usado"), x.get("como_usado"), x.get("unidade_compra"), x.get("cobertura_estoque_meses")]
            if role in FINANCIAL_ROLES:
                cdata = commercial.get(x.get("product_id"), {})
                row += [cdata.get("local_compra"), cdata.get("contato_vendedor"), cdata.get("endereco_fornecedor"), cdata.get("forma_pagamento"), cdata.get("tipo_entrega")]
            rows.append(row)
        _sheet(wb, "Produtos Serviços Fornec", headers, rows)

    elif module == "historico-compras":
        if role not in FINANCIAL_ROLES:
            raise PermissionError
        data = c.table("purchase_history").select("id,data_compra,quantidade,preco_unitario,valor_total,consumo_previsto,consumo_real,estoque_apos,observacao,products(nome,codigo),suppliers(nome)").order("data_compra", desc=True).execute().data or []
        headers = ["ID", "Data", "Produto", "Código", "Fornecedor", "Quantidade", "Preço unitário", "Valor total", "Consumo previsto", "Consumo real", "Estoque após", "Observação"]
        rows = [[x.get("id"), x.get("data_compra"), (x.get("products") or {}).get("nome"), (x.get("products") or {}).get("codigo"), _relation_name(x.get("suppliers")), x.get("quantidade"), float(Decimal(str(x.get("preco_unitario") or 0))), float(Decimal(str(x.get("valor_total") or 0))), x.get("consumo_previsto"), x.get("consumo_real"), x.get("estoque_apos"), x.get("observacao")] for x in data]
        _sheet(wb, "Histórico Compras", headers, rows, money_columns={7, 8})

    elif module == "usuarios":
        if role not in ADMIN_ROLES:
            raise PermissionError
        data = c.table("profiles").select("id,nome,role,ativo,created_at").order("created_at").execute().data or []
        _sheet(wb, "Usuários", ["ID", "Nome", "Perfil", "Status", "Criado em"], [[x.get("id"), x.get("nome"), x.get("role"), "Ativo" if x.get("ativo") else "Inativo", x.get("created_at")] for x in data])

    elif module == "auditoria":
        if role not in AUDIT_ROLES:
            raise PermissionError
        data = c.table("audit_log").select("id,user_id,acao,entidade,entidade_id,metadata,created_at").order("created_at", desc=True).limit(5000).execute().data or []
        _sheet(wb, "Auditoria", ["ID", "Usuário", "Ação", "Entidade", "ID entidade", "Metadados", "Data"], [[x.get("id"), x.get("user_id"), x.get("acao"), x.get("entidade"), x.get("entidade_id"), x.get("metadata"), x.get("created_at")] for x in data])

    elif module in {"dashboard", "relatorios", "controle"}:
        inventory = _inventory_data(c, role)
        headers = ["Produto", "Família", "Estoque atual", "Estoque mínimo", "Situação", "Status"]
        rows = [[x.get("nome"), x.get("familia"), float(x["saldo"]), float(Decimal(str(x.get("estoque_minimo") or 0))), "Estoque baixo" if x["baixo"] else "Normal", "Ativo" if x.get("ativo") else "Inativo"] for x in inventory]
        _sheet(wb, "Panorama Estoque", headers, rows)
        moves = c.table("stock_movements").select("tipo,quantidade,ocorrido_em,products(nome,codigo)").order("ocorrido_em", desc=True).execute().data or []
        _sheet(wb, "Movimentações", ["Data", "Tipo", "Produto", "Código", "Quantidade"], [[x.get("ocorrido_em"), x.get("tipo"), (x.get("products") or {}).get("nome"), (x.get("products") or {}).get("codigo"), x.get("quantidade")] for x in moves])
        if role in FINANCIAL_ROLES:
            _sheet(wb, "Valores", ["Produto", "Valor unitário", "Valor em estoque"], [[x.get("nome"), float(x["valor_unitario"]), float(x["valor_estoque"])] for x in inventory], money_columns={2, 3})
    else:
        raise ValueError("Módulo inválido")

    output = BytesIO()
    wb.save(output)
    output.seek(0)
    return output, f"osab_{module}_{stamp}.xlsx"
