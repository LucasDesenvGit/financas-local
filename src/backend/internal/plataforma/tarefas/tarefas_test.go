package tarefas

import (
	"bytes"
	"context"
	"errors"
	"log/slog"
	"strings"
	"sync"
	"testing"
	"testing/synctest"
	"time"
)

type logEmMemoria struct {
	mu sync.Mutex
	b  bytes.Buffer
}

func (l *logEmMemoria) Write(p []byte) (int, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.b.Write(p)
}

func (l *logEmMemoria) String() string {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.b.String()
}

// Dentro do synctest.Test o relógio é de mentira: o time.Sleep do teste só avança o relógio quando todas as
// goroutines da bolha estão paradas, e o synctest.Wait espera a tarefa chegar à próxima espera. Nada de tempo real.
func TestPeriodicaRodaNoAtrasoENoIntervaloEParaComOContexto(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		inicio := time.Now()
		var mu sync.Mutex
		var quando []time.Duration
		ctx, cancelar := context.WithCancel(t.Context())
		terminou := make(chan struct{})
		go func() {
			defer close(terminou)
			Periodica(ctx, slog.New(slog.DiscardHandler), "o teste", time.Minute, 15*time.Minute, func(context.Context) error {
				mu.Lock()
				defer mu.Unlock()
				quando = append(quando, time.Since(inicio))
				return nil
			})
		}()
		vezes := func() []time.Duration { mu.Lock(); defer mu.Unlock(); return append([]time.Duration{}, quando...) }

		time.Sleep(time.Minute - time.Second)
		synctest.Wait()
		if len(vezes()) != 0 {
			t.Fatalf("rodou antes do atraso de 1 minuto: %v", vezes())
		}
		time.Sleep(time.Second)
		synctest.Wait()
		time.Sleep(30 * time.Minute) // mais dois ciclos: 16 e 31 minutos
		synctest.Wait()
		esperado := []time.Duration{time.Minute, 16 * time.Minute, 31 * time.Minute}
		if obtido := vezes(); len(obtido) != len(esperado) || obtido[0] != esperado[0] || obtido[1] != esperado[1] || obtido[2] != esperado[2] {
			t.Fatalf("rodou em %v, esperado %v", obtido, esperado)
		}

		cancelar()
		synctest.Wait()
		select {
		case <-terminou:
		default:
			t.Fatal("a tarefa não parou com o contexto cancelado")
		}
	})
}

// O sinal roda o ciclo na hora, no atraso e no intervalo; sinais seguidos viram um só.
func TestPeriodicaOuAoSinal(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		inicio := time.Now()
		var mu sync.Mutex
		var quando []time.Duration
		sinal := make(chan struct{}, 1)
		ctx, cancelar := context.WithCancel(t.Context())
		terminou := make(chan struct{})
		go func() {
			defer close(terminou)
			PeriodicaOuAoSinal(ctx, slog.New(slog.DiscardHandler), "o teste", time.Hour, time.Hour, sinal, func(context.Context) error {
				mu.Lock()
				defer mu.Unlock()
				quando = append(quando, time.Since(inicio))
				return nil
			})
		}()
		vezes := func() []time.Duration { mu.Lock(); defer mu.Unlock(); return append([]time.Duration{}, quando...) }

		time.Sleep(time.Minute)
		sinal <- struct{}{} // no atraso: roda aos 1 min
		synctest.Wait()
		time.Sleep(time.Minute)
		sinal <- struct{}{} // no intervalo: roda aos 2 min
		synctest.Wait()
		// #750: o ticker recomeça no ciclo do sinal. Antes, ele seguia do primeiro ciclo e rodava de novo à 1 h 1 min,
		// 59 minutos depois do ciclo do sinal; agora, 1 h depois dele.
		time.Sleep(time.Hour - time.Second)
		synctest.Wait()
		if n := len(vezes()); n != 2 {
			t.Fatalf("rodou de novo antes de 1 h depois do ciclo do sinal: %v", vezes())
		}
		time.Sleep(time.Second)
		synctest.Wait()
		esperado := []time.Duration{time.Minute, 2 * time.Minute, time.Hour + 2*time.Minute}
		if obtido := vezes(); len(obtido) != len(esperado) || obtido[0] != esperado[0] || obtido[1] != esperado[1] || obtido[2] != esperado[2] {
			t.Fatalf("rodou em %v, esperado %v", obtido, esperado)
		}
		cancelar()
		synctest.Wait()
		<-terminou
	})
}

func TestPeriodicaCanceladaNoAtrasoNaoRoda(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		ctx, cancelar := context.WithCancel(t.Context())
		rodou := false
		terminou := make(chan struct{})
		go func() {
			defer close(terminou)
			Periodica(ctx, slog.New(slog.DiscardHandler), "o teste", time.Minute, time.Minute, func(context.Context) error {
				rodou = true
				return nil
			})
		}()
		time.Sleep(30 * time.Second)
		cancelar()
		<-terminou
		if rodou {
			t.Error("rodou mesmo cancelada antes do primeiro minuto (o Task.Delay do .NET volta sem rodar)")
		}
	})
}

func TestPanicoEErroNoCicloViramLogEATarefaSegue(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		var log logEmMemoria
		ctx, cancelar := context.WithCancel(t.Context())
		defer cancelar()
		ciclos := 0
		go Periodica(ctx, slog.New(slog.NewTextHandler(&log, nil)), "o câmbio", time.Minute, time.Minute, func(context.Context) error {
			ciclos++
			switch ciclos {
			case 1:
				panic("bug no ciclo")
			case 2:
				return errors.New("banco ocupado")
			}
			return nil
		})
		time.Sleep(3 * time.Minute)
		synctest.Wait()
		if ciclos != 3 {
			t.Fatalf("%d ciclos: o pânico ou o erro pararam a tarefa", ciclos)
		}
		texto := log.String()
		for _, trecho := range []string{"Falha na atualização automática do câmbio.", "bug no ciclo", "pilha=", "banco ocupado", "origem=Câmbio"} {
			if !strings.Contains(texto, trecho) {
				t.Errorf("o log não tem %q:\n%s", trecho, texto)
			}
		}
	})
}

func TestCanceladoNoMeioDoCicloNaoEhErro(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		var log logEmMemoria
		ctx, cancelar := context.WithCancel(t.Context())
		go Periodica(ctx, slog.New(slog.NewTextHandler(&log, nil)), "o câmbio", time.Minute, time.Minute, func(ctx context.Context) error {
			cancelar()
			return ctx.Err()
		})
		time.Sleep(time.Minute)
		synctest.Wait()
		if strings.Contains(log.String(), "Falha") {
			t.Errorf("parar o serviço no meio do ciclo virou erro no log:\n%s", log.String())
		}
	})
}

// Regra: o Go sozinho na frente roda todas as tarefas conhecidas, inclusive a sincronização (#85).
func TestTodas(t *testing.T) {
	t.Parallel()
	todas := Todas()
	if len(todas) != 4 || !todas["OportunidadesFii"] || !todas["Sincronizacao"] || !todas["Cambio"] || !todas["Cripto"] {
		t.Fatalf("Todas() = %v", todas)
	}
	todas["Cambio"] = false // o mapa é novo a cada chamada: mudar um não muda o outro
	if !Todas()["Cambio"] {
		t.Fatal("Todas() devolveu o mesmo mapa")
	}
}

// Regra: a origem na tela de erros é a do .NET (RegistroErrosLoggerProvider.Origem): o câmbio em "Câmbio", a sincronização
// (Servicos.Pluggy) em "Open Finance" e, desde a #298, a cripto em "Cripto"; o resto em "Sistema".
func TestOrigemComoNoDotnet(t *testing.T) {
	casos := []struct{ nome, origem string }{
		{"o câmbio", "Câmbio"},
		{"a cotação de criptomoedas", "Cripto"},
		{"a cotação dos FIIs", "Investimentos"},
		{"a sincronização", "Open Finance"},
		{"outra tarefa", "Sistema"},
	}
	for _, c := range casos {
		t.Run(c.nome, func(t *testing.T) {
			if got := origem(c.nome); got != c.origem {
				t.Errorf("origem(%q) = %q, esperado %q", c.nome, got, c.origem)
			}
		})
	}
}

// Regra: a mensagem da falha é a do .NET, e a da sincronização fala da verificação, que é o que a tarefa faz.
func TestMensagemDeFalhaComoNoDotnet(t *testing.T) {
	casos := []struct{ nome, mensagem string }{
		{"o câmbio", "Falha na atualização automática do câmbio."},
		{"a sincronização", "Falha na verificação da sincronização automática."},
	}
	for _, c := range casos {
		t.Run(c.nome, func(t *testing.T) {
			if got := mensagemDeFalha(c.nome); got != c.mensagem {
				t.Errorf("mensagemDeFalha(%q) = %q, esperado %q", c.nome, got, c.mensagem)
			}
		})
	}
}
