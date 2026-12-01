package feriados

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"time"

	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/relogio"
	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/tipos"
)

// Os anos que o cadastro aceita (a Páscoa e os feriados são conta de calendário; fora disso é erro de digitação).
const (
	anoMinimo = 1900
	anoMaximo = 2200
)

// Mensagens que a pessoa vê.
const (
	MensagemAno       = "O ano vai de 1900 a 2200."
	MensagemNome      = "O nome do feriado vai de 1 a 100 caracteres."
	MensagemDuplicado = "Esse feriado já está cadastrado."
	MensagemData      = "A data do feriado vai de 1900 a 2200."
)

// ErrNaoEncontrado: o feriado local não existe (404).
var ErrNaoEncontrado = errors.New("feriado local não encontrado")

type erroDeValidacao string

func (e erroDeValidacao) Error() string { return string(e) }

// Local é um feriado estadual ou municipal que a pessoa cadastrou: uma data e, se repete todo ano, o mesmo dia e mês
// em qualquer ano (29/02 só nos bissextos). Vale para todos os empregos (inferido, ADR 0065).
type Local struct {
	Id            int64      `json:"id"`
	Data          tipos.Data `json:"data"`
	Nome          string     `json:"nome"`
	RepeteTodoAno bool       `json:"repeteTodoAno"`
}

// Dados é o que a pessoa preenche no feriado local.
type Dados struct {
	Data          tipos.Data
	Nome          string
	RepeteTodoAno bool
}

// Servico lê e grava os feriados locais e junta os do ano.
type Servico struct {
	db      *sql.DB
	relogio relogio.Relogio
	log     *slog.Logger
}

func NovoServico(db *sql.DB, r relogio.Relogio, log *slog.Logger) *Servico {
	return &Servico{db: db, relogio: r, log: log}
}

// validar normaliza (o nome sem espaços nas pontas) e confere os dados.
func validar(d *Dados) error {
	d.Nome = strings.TrimSpace(d.Nome)
	if n := len([]rune(d.Nome)); n < 1 || n > 100 {
		return erroDeValidacao(MensagemNome)
	}
	if d.Data.Ano() < anoMinimo || d.Data.Ano() > anoMaximo {
		return erroDeValidacao(MensagemData)
	}
	return nil
}

// Locais devolve os feriados locais cadastrados, na ordem das datas.
func (s *Servico) Locais(ctx context.Context) ([]Local, error) {
	linhas, err := s.db.QueryContext(ctx, `SELECT "Id", "Data", "Nome", "RepeteTodoAno" FROM "FeriadoLocal" ORDER BY "Data", "Id"`)
	if err != nil {
		return nil, fmt.Errorf("ler os feriados locais: %w", err)
	}
	defer linhas.Close()
	lista := []Local{}
	for linhas.Next() {
		var l Local
		if err := linhas.Scan(&l.Id, &l.Data, &l.Nome, &l.RepeteTodoAno); err != nil {
			return nil, fmt.Errorf("ler o feriado local: %w", err)
		}
		lista = append(lista, l)
	}
	return lista, linhas.Err()
}

func (s *Servico) obter(ctx context.Context, id int64) (Local, error) {
	var l Local
	err := s.db.QueryRowContext(ctx, `SELECT "Id", "Data", "Nome", "RepeteTodoAno" FROM "FeriadoLocal" WHERE "Id" = ?`, id).
		Scan(&l.Id, &l.Data, &l.Nome, &l.RepeteTodoAno)
	if errors.Is(err, sql.ErrNoRows) {
		return Local{}, ErrNaoEncontrado
	}
	if err != nil {
		return Local{}, fmt.Errorf("ler o feriado local: %w", err)
	}
	return l, nil
}

// conferirDuplicado recusa o mesmo nome na mesma data, fora o próprio feriado (idProprio, 0 ao criar).
func (s *Servico) conferirDuplicado(ctx context.Context, d Dados, idProprio int64) error {
	var existe bool
	err := s.db.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM "FeriadoLocal" WHERE "Data" = ? AND "Nome" = ? AND "Id" <> ?)`,
		d.Data, d.Nome, idProprio).Scan(&existe)
	if err != nil {
		return fmt.Errorf("conferir o feriado local: %w", err)
	}
	if existe {
		return erroDeValidacao(MensagemDuplicado)
	}
	return nil
}

// Criar grava um feriado local.
func (s *Servico) Criar(ctx context.Context, d Dados) (Local, error) {
	if err := validar(&d); err != nil {
		return Local{}, err
	}
	if err := s.conferirDuplicado(ctx, d, 0); err != nil {
		return Local{}, err
	}
	r, err := s.db.ExecContext(ctx, `INSERT INTO "FeriadoLocal" ("Data", "Nome", "RepeteTodoAno", "CriadoEm") VALUES (?, ?, ?, ?)`,
		d.Data, d.Nome, d.RepeteTodoAno, tipos.NovaDataHora(s.relogio.Agora()))
	if err != nil {
		return Local{}, fmt.Errorf("gravar o feriado local: %w", err)
	}
	id, err := r.LastInsertId()
	if err != nil {
		return Local{}, err
	}
	return s.obter(ctx, id)
}

// Atualizar troca os dados de um feriado local.
func (s *Servico) Atualizar(ctx context.Context, id int64, d Dados) (Local, error) {
	if err := validar(&d); err != nil {
		return Local{}, err
	}
	if _, err := s.obter(ctx, id); err != nil {
		return Local{}, err
	}
	if err := s.conferirDuplicado(ctx, d, id); err != nil {
		return Local{}, err
	}
	_, err := s.db.ExecContext(ctx, `UPDATE "FeriadoLocal" SET "Data" = ?, "Nome" = ?, "RepeteTodoAno" = ? WHERE "Id" = ?`,
		d.Data, d.Nome, d.RepeteTodoAno, id)
	if err != nil {
		return Local{}, fmt.Errorf("atualizar o feriado local: %w", err)
	}
	return s.obter(ctx, id)
}

// Excluir apaga um feriado local.
func (s *Servico) Excluir(ctx context.Context, id int64) error {
	r, err := s.db.ExecContext(ctx, `DELETE FROM "FeriadoLocal" WHERE "Id" = ?`, id)
	if err != nil {
		return fmt.Errorf("excluir o feriado local: %w", err)
	}
	if n, _ := r.RowsAffected(); n == 0 {
		return ErrNaoEncontrado
	}
	return nil
}

// noAno são os feriados locais que caem no ano: o de data única, só no ano dele; o que repete, no mesmo dia e mês de
// todo ano (29/02 só no bissexto).
func noAno(locais []Local, ano int) []Feriado {
	var lista []Feriado
	for _, l := range locais {
		if !l.RepeteTodoAno && l.Data.Ano() != ano {
			continue
		}
		dia := tipos.NovaData(ano, l.Data.Mes(), l.Data.Dia())
		if dia.Mes() != l.Data.Mes() { // 29/02 num ano que não é bissexto: o calendário passou para março
			continue
		}
		id := l.Id
		lista = append(lista, Feriado{Data: dia, Nome: l.Nome, Origem: OrigemLocal, Id: &id})
	}
	return lista
}

// Entre devolve os feriados (nacionais, móveis e locais) de um dia até o outro, inclusive, na ordem das datas.
func (s *Servico) Entre(ctx context.Context, de, ate tipos.Data) ([]Feriado, error) {
	locais, err := s.Locais(ctx)
	if err != nil {
		return nil, err
	}
	lista := []Feriado{}
	for ano := de.Ano(); ano <= ate.Ano(); ano++ {
		for _, f := range append(Nacionais(ano), noAno(locais, ano)...) {
			if !f.Data.Antes(de) && !f.Data.Depois(ate) {
				lista = append(lista, f)
			}
		}
	}
	ordenar(lista)
	return lista, nil
}

// DoAno devolve os feriados do ano, com a origem de cada um.
func (s *Servico) DoAno(ctx context.Context, ano int) ([]Feriado, error) {
	if ano < anoMinimo || ano > anoMaximo {
		return nil, erroDeValidacao(MensagemAno)
	}
	return s.Entre(ctx, tipos.NovaData(ano, time.January, 1), tipos.NovaData(ano, time.December, 31))
}
