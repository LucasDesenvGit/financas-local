package sincronizacao

import (
	"cmp"
	"context"
	"database/sql"
	"maps"
	"slices"
	"strings"
	"unicode"

	"github.com/LucasDesenvGit/financas-local/src/backend/internal/ajustes/categorizacao"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/ajustes/regrasdescricao"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/movimentacao/transacoes"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/openfinance/pluggy"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/banco"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/texto"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/tipos"
)

// Situação da transação.
const (
	efetivada int64 = 1
	pendente  int64 = 2
)

const (
	// margemDaJanela é o quanto antes da data inicial as transações locais são carregadas.
	margemDaJanela = 60
	// diasPendenteEfetivada (#172): até quantos dias depois da pendente a efetivada igual pode aparecer.
	diasPendenteEfetivada = 10
	diasAntesDaPendente   = 2
)

// sincronizarTransacoes aplica as transações da Pluggy. Tudo é decidido antes de gravar, numa transação só:
// a limpeza das pendentes antigas lê o banco sem as mudanças desta rodada.
func (r *rodada) sincronizarTransacoes(ctx context.Context, conta contaLocal, dataInicial tipos.Data, mapaFaturas map[string]int64) (novas, atualizadas int, err error) {
	recebidas, err := r.pluggy.ListarTransacoes(ctx, r.sessao, conta.pluggyId, dataInicial)
	if err != nil {
		return 0, 0, err
	}
	var mudadas []*transacoes.Transacao
	err = banco.EmTransacao(ctx, r.db, func(tx *sql.Tx) error {
		locais := map[string]*transacoes.Transacao{}
		lista, err := transacoes.Listar(ctx, tx, `WHERE "ContaId" = ? AND "PluggyTransactionId" IS NOT NULL AND "Data" >= ?`, conta.id, dataInicial.SomarDias(-margemDaJanela))
		if err != nil {
			return err
		}
		porId := map[int64]*transacoes.Transacao{}
		for _, t := range lista {
			locais[*t.PluggyTransactionId] = t
			porId[t.Id] = t
		}
		recebidos := map[string]bool{}
		var inserir, gravar []*transacoes.Transacao
		for i := range recebidas {
			pt := &recebidas[i]
			if strings.TrimSpace(pt.Id) == "" || pt.Date == nil || recebidos[pt.Id] {
				continue
			}
			recebidos[pt.Id] = true
			t, ok := locais[pt.Id]
			if !ok {
				// Pode existir fora da janela carregada (data alterada pela instituição).
				fora, err := transacoes.Listar(ctx, tx, `WHERE "PluggyTransactionId" = ?`, pt.Id)
				if err != nil {
					return err
				}
				if len(fora) > 0 {
					t = fora[0]
					if t.ContaId != conta.id {
						continue
					}
					porId[t.Id] = t
				}
			}
			nova := t == nil
			if nova {
				t = &transacoes.Transacao{ContaId: conta.id, PluggyTransactionId: &pt.Id, Status: efetivada, AtualizadoEm: r.agora()}
			}
			if err := r.aplicar(t, pt, nova, conta.ehCartao, mapaFaturas); err != nil {
				return err
			}
			if nova {
				inserir = append(inserir, t)
				novas++
			} else if t.Mudou() {
				t.AtualizadoEm = r.agora()
				gravar = append(gravar, t)
				atualizadas++
			}
		}

		// Pendentes que sumiram na instituição: canceladas ou efetivadas com outro ID.
		var apagar []int64
		for _, t := range lista {
			if t.Status == pendente && !t.Data.Antes(dataInicial) && !recebidos[*t.PluggyTransactionId] {
				apagar = append(apagar, t.Id)
			}
		}
		jaEfetivadas, pular, err := r.pendentesJaEfetivadas(ctx, tx, conta.id, porId, inserir, apagar)
		if err != nil {
			return err
		}
		apagar = append(apagar, jaEfetivadas...)
		// A pendente nova que o banco já efetivou não é gravada: sem id e sem contar como nova.
		inserir = slices.DeleteFunc(inserir, func(t *transacoes.Transacao) bool { return pular[t] })
		novas = len(inserir)

		for _, t := range inserir {
			if err := transacoes.Inserir(ctx, tx, t, r.agora()); err != nil {
				return err
			}
		}
		if err := transacoes.GravarTodas(ctx, tx, gravar); err != nil {
			return err
		}
		if err := transacoes.Excluir(ctx, tx, apagar...); err != nil {
			return err
		}
		mudadas = semAsApagadas(slices.Concat(inserir, gravar), apagar)
		return nil
	})
	if err != nil {
		return 0, 0, err
	}
	// Só depois de confirmar: a etapa desfeita não deixa id de transação que não existe.
	for _, t := range mudadas {
		r.lancamentos.somar(t.Id, t.Data)
	}
	return novas, atualizadas, nil
}

// semAsApagadas tira a atualizada que a mesma rodada apagou (a pendente que o banco já efetivou com outro código, #172):
// ela não existe mais para a tela abrir. Ela continua contada em atualizadas, como antes da #688: o número do aviso pode
// passar da quantidade de ids.
func semAsApagadas(lista []*transacoes.Transacao, apagar []int64) []*transacoes.Transacao {
	return slices.DeleteFunc(lista, func(t *transacoes.Transacao) bool { return slices.Contains(apagar, t.Id) })
}

// aplicar passa os dados da Pluggy para a transação: a regra de descrição usa o valor, e a categoria usa
// a descrição.
func (r *rodada) aplicar(t *transacoes.Transacao, pt *pluggy.Transacao, nova, ehCartao bool, mapaFaturas map[string]int64) error {
	recebida := "(sem descrição)"
	if pt.Description != nil {
		if d := limitado(strings.TrimSpace(*pt.Description), 300); d != "" {
			recebida = d
		}
	}
	// Nome automático (o do banco ou o de uma regra, #123) acompanha o banco e as regras; nome escolhido à mão fica.
	nomeAutomatico := nova || regrasdescricao.NomeAutomatico(t)
	t.DescricaoOriginal = &recebida
	t.Estabelecimento = estabelecimento(pt.Merchant)
	t.Data = pt.Date.Data()
	valor, err := calcularValor(pt, ehCartao)
	if err != nil {
		return err
	}
	t.Valor = valor
	if nomeAutomatico {
		t.Descricao = recebida
		t.RegraDescricaoId = nil
		r.descricoes.Aplicar(t) // depois do valor: a regra pode ter faixa de valor (#241)
	}
	t.Status = efetivada
	if pt.Status != nil && strings.EqualFold(*pt.Status, "PENDING") {
		t.Status = pendente
	}
	t.PluggyCategoriaId = limitar(pt.CategoryId, 20)
	t.ParcelaNumero, t.ParcelaTotal = nil, nil
	if m := pt.CreditCardMetadata; m != nil {
		t.ParcelaNumero, t.ParcelaTotal = parcela(m.InstallmentNumber), parcela(m.TotalInstallments)
		if m.BillId != nil {
			if id, ok := mapaFaturas[*m.BillId]; ok {
				t.FaturaCartaoId = &id
			}
		}
	}
	// #111: como foi (Pix, boleto, pagamento de fatura...) e se foi entre contas do mesmo titular.
	t.MeioPagamento = meioDePagamento(pt)
	t.MesmaTitularidade = mesmoTitular(pt.PaymentData)

	anterior := t.CategoriaId
	if !t.CategoriaManual {
		t.CategoriaId = r.regras.Resolver(t)
	}
	// #156: com a categoria igual, o tipo já foi decidido (inclusive pela reclassificação das transferências, no fim).
	// Reaplicar marcaria de novo como transferência o que ela devolveu para despesa ou receita, e a transação contaria
	// como atualizada a cada rodada. Só o sinal do valor ainda muda o tipo de uma despesa ou receita.
	switch {
	case nova || !mesmoId(t.CategoriaId, anterior):
		r.regras.AplicarTipo(t)
	case t.Tipo != transacoes.Transferencia && t.TransferenciaGrupo == nil:
		t.Tipo = categorizacao.TipoPeloSinal(t.Valor, ehCartao)
	}
	return nil
}

func mesmoId(a, b *int64) bool {
	return (a == nil && b == nil) || (a != nil && b != nil && *a == *b)
}

func estabelecimento(e *pluggy.Estabelecimento) *string {
	if e == nil {
		return nil
	}
	if e.BusinessName != nil {
		return limitar(e.BusinessName, 200)
	}
	return limitar(e.Name, 200)
}

// parcela: o int vira 16 bits sem conferir.
func parcela(n *pluggy.Inteiro) *int64 {
	if n == nil {
		return nil
	}
	v := int64(int16(*n))
	return &v
}

func meioDePagamento(pt *pluggy.Transacao) *string {
	meio := pt.OperationType
	if meio == nil && pt.PaymentData != nil {
		meio = pt.PaymentData.PaymentMethod
	}
	if meio == nil {
		return nil
	}
	maiusculas := texto.MaiusculasInvariantes(strings.TrimSpace(*meio))
	return limitar(&maiusculas, 40)
}

// calcularValor normaliza o sinal: no banco local, negativo é saída. Na Pluggy, em cartão, valor positivo é compra; em
// conta, o tipo DEBIT ou CREDIT define o sentido.
func calcularValor(pt *pluggy.Transacao, ehCartao bool) (tipos.Decimal, error) {
	numero := pt.AmountInAccountCurrency
	if numero == nil {
		numero = pt.Amount
	}
	valor, err := arredondar(numero)
	if err != nil {
		return tipos.Decimal{}, err
	}
	negativo := tipos.DeDecimal(valor.Decimal().Abs().Neg())
	if ehCartao {
		return tipos.DeDecimal(valor.Decimal().Neg()), nil
	}
	if pt.Type != nil {
		switch texto.MaiusculasInvariantes(*pt.Type) {
		case "DEBIT":
			return negativo, nil
		case "CREDIT":
			return tipos.DeDecimal(valor.Decimal().Abs()), nil
		}
	}
	return valor, nil
}

// mesmoTitular (#111): pagador e recebedor com o mesmo CPF ou CNPJ, só dígitos, completos. Documento mascarado ou ausente
// dá nil (não dá para saber). Só o resultado é gravado; os documentos não.
func mesmoTitular(dados *pluggy.DadosPagamento) *bool {
	if dados == nil {
		return nil
	}
	pagador, recebedor := digitos(dados.Payer), digitos(dados.Receiver)
	if pagador == "" || recebedor == "" {
		return nil
	}
	igual := pagador == recebedor
	return &igual
}

func digitos(p *pluggy.Participante) string {
	documento := p.Documento()
	if strings.TrimSpace(documento) == "" || strings.ContainsRune(documento, '*') {
		return ""
	}
	soDigitos := strings.Map(func(r rune) rune {
		if unicode.IsDigit(r) {
			return r
		}
		return -1
	}, documento)
	if n := len([]rune(soDigitos)); n != 11 && n != 14 {
		return ""
	}
	return soDigitos
}

// pendentesJaEfetivadas (#172, #844): a pendente que tem, na mesma conta, uma efetivada do mesmo valor (o sinal já diz
// se é entrada ou saída) entre 2 dias antes e 10 dias depois não conta: o banco a efetivou com outro código. Vale para a
// pendente já gravada (apagar) e para a que chegou nesta rodada (pular, não se grava). A pendente de antes da janela
// relida e a que o banco ainda manda dentro dela entram na mesma conta; a efetivada pode estar no banco ou ser desta
// rodada (inserir). A pendente que a rodada já apaga porque sumiu (jaApagadas) fica de fora. Uma efetivada cobre uma
// pendente só, a mais próxima.
func (r *rodada) pendentesJaEfetivadas(ctx context.Context, tx *sql.Tx, contaId int64, carregadas map[int64]*transacoes.Transacao, inserir []*transacoes.Transacao, jaApagadas []int64) (apagar []int64, pular map[*transacoes.Transacao]bool, err error) {
	gravadas, err := transacoes.Listar(ctx, tx, `WHERE "ContaId" = ? AND "Status" = ? AND "PluggyTransactionId" IS NOT NULL`, contaId, pendente)
	if err != nil {
		return nil, nil, err
	}
	var pendentes []*transacoes.Transacao
	for _, t := range gravadas {
		t = comOsValoresDaRodada(t, carregadas) // como o EF, que devolve a entidade que já acompanha
		if t.Status == pendente && !slices.Contains(jaApagadas, t.Id) {
			pendentes = append(pendentes, t)
		}
	}
	for _, t := range inserir {
		if t.Status == pendente {
			pendentes = append(pendentes, t)
		}
	}
	if len(pendentes) == 0 {
		return nil, nil, nil
	}
	de, ate := pendentes[0].Data, pendentes[0].Data
	for _, t := range pendentes {
		if t.Data.Antes(de) {
			de = t.Data
		}
		if t.Data.Depois(ate) {
			ate = t.Data
		}
	}
	doBanco, err := transacoes.Listar(ctx, tx, `WHERE "ContaId" = ? AND "Status" = ? AND "Data" >= ? AND "Data" <= ? ORDER BY "Data" DESC, "Id"`,
		contaId, efetivada, de.SomarDias(-diasAntesDaPendente), ate.SomarDias(diasPendenteEfetivada))
	if err != nil {
		return nil, nil, err
	}
	// A que era pendente no banco e a Pluggy efetivou nesta rodada também cobre: ela só aparece em carregadas.
	var efetivadas []*transacoes.Transacao
	vistas := map[int64]bool{}
	for _, t := range doBanco {
		t = comOsValoresDaRodada(t, carregadas)
		vistas[t.Id] = true
		if t.Status == efetivada {
			efetivadas = append(efetivadas, t)
		}
	}
	for _, id := range slices.Sorted(maps.Keys(carregadas)) {
		if t := carregadas[id]; !vistas[id] && t.Status == efetivada {
			efetivadas = append(efetivadas, t)
		}
	}
	for _, t := range inserir {
		if t.Status == efetivada {
			efetivadas = append(efetivadas, t)
		}
	}
	slices.SortStableFunc(pendentes, func(a, b *transacoes.Transacao) int {
		return cmp.Or(cmp.Compare(a.Data.NumeroDoDia(), b.Data.NumeroDoDia()), cmp.Compare(a.Id, b.Id))
	})
	usadas := map[*transacoes.Transacao]bool{}
	pular = map[*transacoes.Transacao]bool{}
	for _, p := range pendentes {
		var par *transacoes.Transacao
		for _, e := range efetivadas {
			if usadas[e] || e.Valor.Decimal().Cmp(p.Valor.Decimal()) != 0 || e.Data.Antes(p.Data.SomarDias(-diasAntesDaPendente)) || e.Data.Depois(p.Data.SomarDias(diasPendenteEfetivada)) {
				continue
			}
			if par == nil || distancia(e, p) < distancia(par, p) {
				par = e
			}
		}
		if par == nil {
			continue
		}
		usadas[par] = true
		if p.Id == 0 {
			// Vem de novo a cada rodada enquanto o banco a mandar: só no nível de depuração.
			r.log.Debug("pendente ignorada: o banco já a efetivou com outro código", "origem", "Open Finance", "efetivada", par.Id)
			pular[p] = true
			continue
		}
		apagar = append(apagar, p.Id)
		r.log.Info("pendente removida: o banco a efetivou com outro código", "origem", "Open Finance", "pendente", p.Id, "efetivada", par.Id)
	}
	return apagar, pular, nil
}

// comOsValoresDaRodada devolve a transação que a rodada já carregou e mudou, no lugar da lida do banco.
func comOsValoresDaRodada(t *transacoes.Transacao, carregadas map[int64]*transacoes.Transacao) *transacoes.Transacao {
	if carregada, ok := carregadas[t.Id]; ok {
		return carregada
	}
	return t
}

func distancia(a, b *transacoes.Transacao) int {
	d := a.Data.NumeroDoDia() - b.Data.NumeroDoDia()
	if d < 0 {
		return -d
	}
	return d
}
