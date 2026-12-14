// Pacote testeapoio é o apoio comum aos testes do back-end em Go (#369, ADR 0051): banco temporário com o esquema
// real, fábrica de dados inventados, relógio parado no fuso de Brasília e chamada de handler com o usuário logado.
//
// Só arquivos _test.go importam este pacote: ele importa testing e não pode entrar no executável. O teste
// TestSoImportadoPorTestes confere isso. Exemplo de uso no README.md desta pasta.
package testeapoio

import (
	"context"
	"database/sql"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"sync"
	"testing"

	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/banco"
)

// modelo é o banco novo com o esquema aplicado, montado uma vez por execução de testes: aplicar os scripts custa
// ~370 ms com o -race, e um pacote com 60 testes passava a maior parte do tempo nisso (#542).
var modelo struct {
	sync.Once
	dados, vazio []byte
	err          error
}

// bancoModelo monta o banco-modelo numa pasta temporária, apagada logo em seguida, e devolve os bytes do arquivo
// (dados) e os do mesmo banco sem as categorias e regras padrão (vazio).
func bancoModelo() (dados, vazio []byte, err error) {
	modelo.Do(func() {
		pasta, err := os.MkdirTemp("", "financas-modelo-*")
		if err != nil {
			modelo.err = fmt.Errorf("criar a pasta do banco-modelo: %w", err)
			return
		}
		defer os.RemoveAll(pasta)
		modelo.dados, modelo.vazio, modelo.err = montarModelo(pasta)
	})
	return modelo.dados, modelo.vazio, modelo.err
}

// montarModelo aplica o esquema num banco na pasta, junta o WAL no arquivo principal (o único copiado) e lê o arquivo;
// depois deriva dele o banco sem os dados iniciais, para o NovoBancoVazio.
func montarModelo(pasta string) (dados, vazio []byte, err error) {
	ctx := context.Background()
	caminho := filepath.Join(pasta, "FinancasLocal.db")
	if err := banco.AplicarEsquema(ctx, caminho, RelogioDosTestes(), slog.New(slog.DiscardHandler)); err != nil {
		return nil, nil, fmt.Errorf("aplicar o esquema no banco-modelo: %w", err)
	}
	db, err := banco.Abrir(ctx, caminho)
	if err != nil {
		return nil, nil, fmt.Errorf("abrir o banco-modelo: %w", err)
	}
	defer db.Close()
	if dados, err = fecharEmUmArquivo(ctx, db, caminho); err != nil {
		return nil, nil, err
	}
	vazio, err = derivar(dados, esvaziarDadosIniciais)
	return dados, vazio, err
}

// derivar grava a base num banco de uma pasta temporária, apagada em seguida, roda o passo nele e devolve os bytes do
// resultado, com o WAL já junto no arquivo.
func derivar(base []byte, passo func(context.Context, *sql.DB) error) ([]byte, error) {
	pasta, err := os.MkdirTemp("", "financas-modelo-*")
	if err != nil {
		return nil, fmt.Errorf("criar a pasta do banco derivado: %w", err)
	}
	defer os.RemoveAll(pasta)
	ctx := context.Background()
	caminho := filepath.Join(pasta, "FinancasLocal.db")
	if err := os.WriteFile(caminho, base, 0o600); err != nil {
		return nil, fmt.Errorf("copiar o banco-modelo: %w", err)
	}
	db, err := banco.Abrir(ctx, caminho)
	if err != nil {
		return nil, fmt.Errorf("abrir o banco derivado: %w", err)
	}
	defer db.Close()
	if err := passo(ctx, db); err != nil {
		return nil, err
	}
	return fecharEmUmArquivo(ctx, db, caminho)
}

// fecharEmUmArquivo junta o WAL no arquivo principal e devolve os bytes dele.
func fecharEmUmArquivo(ctx context.Context, db *sql.DB, caminho string) ([]byte, error) {
	if _, err := db.ExecContext(ctx, "PRAGMA wal_checkpoint(TRUNCATE)"); err != nil {
		return nil, fmt.Errorf("juntar o WAL do banco-modelo: %w", err)
	}
	return os.ReadFile(caminho)
}

// NovoBanco cria um banco SQLite num arquivo do t.TempDir(), com o esquema real: os scripts de banco/ embutidos,
// aplicados pelo banco.AplicarEsquema, como num banco novo do usuário. Por isso ele já vem com os dados iniciais
// (categorias padrão, regras das corretoras, configurações); para começar sem eles, use NovoBancoVazio.
//
// O esquema é aplicado uma vez por execução, num banco-modelo, e cada chamada recebe uma cópia do arquivo (#542): o
// resultado é o mesmo de aplicar de novo, porque o relógio dos testes é fixo.
//
// O banco fecha sozinho no fim do teste (t.Cleanup), antes de a pasta temporária ser apagada. Cada chamada cria um
// arquivo próprio, então testes com t.Parallel() não dividem banco.
func NovoBanco(t testing.TB) *sql.DB {
	t.Helper()
	dados, _, err := bancoModelo()
	if err != nil {
		t.Fatalf("montar o banco-modelo: %v", err)
	}
	return abrirCopia(t, dados)
}

// abrirCopia grava os bytes do banco-modelo num arquivo do t.TempDir() e o abre.
func abrirCopia(t testing.TB, dados []byte) *sql.DB {
	t.Helper()
	caminho := filepath.Join(t.TempDir(), "FinancasLocal.db")
	if err := os.WriteFile(caminho, dados, 0o600); err != nil {
		t.Fatalf("copiar o banco-modelo: %v", err)
	}
	db, err := banco.Abrir(t.Context(), caminho)
	if err != nil {
		t.Fatalf("abrir o banco temporário: %v", err)
	}
	t.Cleanup(func() {
		if err := db.Close(); err != nil {
			t.Errorf("fechar o banco temporário: %v", err)
		}
	})
	return db
}

// tabelasDosDadosIniciais são as que o 02-dados-iniciais.sql preenche e que os testes de assunto querem controlar.
// A ordem respeita as chaves estrangeiras (a regra aponta para a categoria). Configuracao fica: é a configuração
// padrão do sistema, não dado do usuário.
var tabelasDosDadosIniciais = []string{"RegraCategorizacao", "Categoria"}

// NovoBancoVazio é o NovoBanco sem as categorias e regras padrão, e com o AUTOINCREMENT delas zerado: o primeiro
// Id gravado pela fábrica é 1. Use quando o teste confere uma lista inteira ou os Ids no JSON. Vem de uma cópia do
// banco-modelo já esvaziado, sem apagar as linhas a cada teste.
func NovoBancoVazio(t testing.TB) *sql.DB {
	t.Helper()
	_, vazio, err := bancoModelo()
	if err != nil {
		t.Fatalf("montar o banco-modelo: %v", err)
	}
	return abrirCopia(t, vazio)
}

// esvaziarDadosIniciais apaga as linhas das tabelas dos dados iniciais e zera o AUTOINCREMENT delas.
func esvaziarDadosIniciais(ctx context.Context, db *sql.DB) error {
	for _, tabela := range tabelasDosDadosIniciais {
		// tabela vem da lista fixa acima, nunca de fora.
		if _, err := db.ExecContext(ctx, "DELETE FROM "+tabela); err != nil {
			return fmt.Errorf("esvaziar %s: %w", tabela, err)
		}
		if _, err := db.ExecContext(ctx, "DELETE FROM sqlite_sequence WHERE name = ?", tabela); err != nil {
			return fmt.Errorf("zerar o AUTOINCREMENT de %s: %w", tabela, err)
		}
	}
	return nil
}

// BancoComScript devolve a função que dá, a cada teste, uma cópia do NovoBancoVazio com o script do arquivo já
// aplicado. Serve ao cenário que muitos testes do pacote usam: o script (caminho a partir da pasta do pacote) roda
// uma vez por execução, no primeiro uso, e não a cada teste. A cópia é byte a byte o mesmo banco que aplicar o
// script no NovoBancoVazio daria.
func BancoComScript(arquivo string) func(testing.TB) *sql.DB {
	var (
		uma   sync.Once
		dados []byte
		err   error
	)
	return func(t testing.TB) *sql.DB {
		t.Helper()
		uma.Do(func() { dados, err = montarComScript(arquivo) })
		if err != nil {
			t.Fatalf("montar o banco com %s: %v", arquivo, err)
		}
		return abrirCopia(t, dados)
	}
}

// montarComScript aplica o script do arquivo sobre o banco-modelo vazio e devolve os bytes do banco.
func montarComScript(arquivo string) ([]byte, error) {
	script, err := os.ReadFile(arquivo)
	if err != nil {
		return nil, fmt.Errorf("ler o script: %w", err)
	}
	_, vazio, err := bancoModelo()
	if err != nil {
		return nil, err
	}
	return derivar(vazio, func(ctx context.Context, db *sql.DB) error {
		if _, err := db.ExecContext(ctx, string(script)); err != nil {
			return fmt.Errorf("aplicar o script: %w", err)
		}
		return nil
	})
}
