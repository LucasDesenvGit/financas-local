// Pacote tarefas roda as tarefas em segundo plano (#81).
//
// Quem chama inicia a goroutine, quem cancela é o context (o serviço parou) e quem espera é o sync.WaitGroup de quem
// iniciou. Desde a #85 o site roda todas as tarefas (tarefas.Todas): câmbio, cripto, a sincronização e as oportunidades em FIIs.
package tarefas

import (
	"context"
	"fmt"
	"log/slog"
	"runtime/debug"
	"strings"
	"time"

	"github.com/LucasDesenvGit/financas-local/src/backend/internal/plataforma/erros"
)

// Periodica roda ciclo depois de atraso e, dali em diante, a cada intervalo, até o ctx acabar:
//   - o ticker começa depois do primeiro ciclo esperar o atraso, e um ciclo demorado não acumula voltas (o
//     time.Ticker descarta as que perdeu);
//   - erro do ciclo vira log de erro, e pânico também (com a pilha): a tarefa segue no próximo ciclo e o processo
//     não cai. O recover fica aqui, em volta de cada ciclo, e não no processo inteiro: um pânico em outro lugar
//     continua derrubando o Go, que é o certo para um bug fora das tarefas;
//   - cancelamento não é erro: a função só volta quando o ctx acaba.
func Periodica(ctx context.Context, log *slog.Logger, nome string, atraso, intervalo time.Duration, ciclo func(context.Context) error) {
	PeriodicaOuAoSinal(ctx, log, nome, atraso, intervalo, nil, ciclo)
}

// PeriodicaOuAoSinal é a Periodica que também roda o ciclo na hora em que chega um sinal, sem esperar o atraso nem o
// intervalo: o módulo que acabou de ser ligado busca logo (#191). Sinais que chegam durante um ciclo viram um só, se
// quem manda não espera (o canal com espaço para um, e o envio com default). Sinal nil: só a Periodica.
func PeriodicaOuAoSinal(ctx context.Context, log *slog.Logger, nome string, atraso, intervalo time.Duration, sinal <-chan struct{},
	ciclo func(context.Context) error) {
	espera := time.NewTimer(atraso)
	defer espera.Stop()
	select {
	case <-ctx.Done():
		return
	case <-espera.C:
	case <-sinal:
	}

	ticker := time.NewTicker(intervalo)
	defer ticker.Stop()
	for {
		rodarCiclo(ctx, log, nome, ciclo)
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		case <-sinal:
			// O próximo ciclo fica um intervalo depois deste (#750): sem isso, o tick que já vinha rodaria de novo logo
			// depois do sinal. Desde o Go 1.23, o Reset não deixa tick antigo no canal.
			ticker.Reset(intervalo)
		}
	}
}

// rodarCiclo roda um ciclo protegido: erro e pânico viram log.
func rodarCiclo(ctx context.Context, log *slog.Logger, nome string, ciclo func(context.Context) error) {
	defer func() {
		if r := recover(); r != nil {
			log.Error(mensagemDeFalha(nome), "origem", origem(nome), "erro", fmt.Sprint(r), "pilha", string(debug.Stack()))
		}
	}()
	if err := ciclo(ctx); err != nil && ctx.Err() == nil {
		log.Error(mensagemDeFalha(nome), "origem", origem(nome), "erro", err)
	}
}

// mensagemDeFalha é a mensagem da falha: a tarefa da sincronização só verifica se é hora, e a falha fala disso.
func mensagemDeFalha(nome string) string {
	if strings.Contains(nome, "sincronização") {
		return "Falha na verificação da sincronização automática."
	}
	return "Falha na atualização automática d" + nome + "."
}

// origem é a origem do erro em Configurações › Erros, a que a tela mostra: o câmbio
// em "Câmbio", a sincronização em "Open Finance" e, desde a #298, a cripto em "Cripto".
func origem(nome string) string {
	switch {
	case strings.Contains(nome, "cripto"):
		return erros.OrigemCripto
	case strings.Contains(nome, "câmbio"):
		return "Câmbio"
	case strings.Contains(nome, "sincronização"):
		return "Open Finance"
	case strings.Contains(nome, "FIIs"):
		return "Investimentos"
	}
	return erros.OrigemSistema
}

// Conhecidas são as tarefas em segundo plano do site.
var Conhecidas = []string{"Sincronizacao", "Cambio", "Cripto", "OportunidadesFii"}

// Todas são as tarefas que o site roda.
func Todas() map[string]bool {
	todas := map[string]bool{}
	for _, c := range Conhecidas {
		todas[c] = true
	}
	return todas
}
