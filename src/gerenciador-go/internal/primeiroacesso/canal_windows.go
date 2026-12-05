package primeiroacesso

import (
	"errors"
	"io"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"

	"github.com/LucasDesenvGit/financas-local/src/gerenciador-go/internal/elevacao"
)

// Pedir é o PedirElevado do Windows: a pasta das chaves só abre para administradores.
var Pedir PedirElevado = func() (string, Resultado) { return pedirPeloElevado(elevacao.Executar) }

// esperaDoToken é quanto se espera o token depois de o elevado terminar.
var esperaDoToken = 5 * time.Second

// errDesistiu é a operação no pipe cancelada porque se desistiu de esperar o token.
var errDesistiu = errors.New("desistiu de esperar o token")

// pipeServidor é o servidor do pipe com I/O overlapped (#882): cada operação espera o próprio evento ou o desistir, e
// com o desistir ligado é cancelada. No handle síncrono, nem DisconnectNamedPipe nem CloseHandle soltam uma leitura
// presa: esperam a vez dela.
type pipeServidor struct {
	h, evento, desistir windows.Handle // desistir é um evento manual: ligado, cancela a operação em curso e as próximas
}

// esperar termina a operação o, que a chamada começou com erro err.
func (p pipeServidor) esperar(o *windows.Overlapped, err error) (uint32, error) {
	if err != nil && !errors.Is(err, windows.ERROR_IO_PENDING) {
		return 0, err
	}
	qual, err := windows.WaitForMultipleObjects([]windows.Handle{p.evento, p.desistir}, false, windows.INFINITE)
	if err != nil {
		return 0, err
	}
	desistiu := qual == windows.WAIT_OBJECT_0+1
	if desistiu {
		windows.CancelIoEx(p.h, o)
	}
	var n uint32
	err = windows.GetOverlappedResult(p.h, o, &n, true)
	if desistiu && errors.Is(err, windows.ERROR_OPERATION_ABORTED) {
		return n, errDesistiu
	}
	return n, err
}

// conectar espera o cliente; o que conectou antes da chamada também vale.
func (p pipeServidor) conectar() error {
	o := windows.Overlapped{HEvent: p.evento}
	err := windows.ConnectNamedPipe(p.h, &o)
	if errors.Is(err, windows.ERROR_PIPE_CONNECTED) {
		return nil
	}
	_, err = p.esperar(&o, err)
	return err
}

// Read lê do cliente; o pipe quebrado (o cliente fechou) é o fim.
func (p pipeServidor) Read(b []byte) (int, error) {
	o := windows.Overlapped{HEvent: p.evento}
	n, err := p.esperar(&o, windows.ReadFile(p.h, b, nil, &o))
	if errors.Is(err, windows.ERROR_BROKEN_PIPE) || (err == nil && n == 0) {
		return int(n), io.EOF
	}
	return int(n), err
}

// criarServidor cria o pipe só para esta vez: entrada apenas, uma instância (FIRST_PIPE_INSTANCE: ninguém ocupou o
// nome antes), recusa quem vem da rede e só o usuário atual e os administradores podem abrir. O elevado do UAC com a
// conta do próprio usuário tem o mesmo SID; com as credenciais de outro administrador, o SID é outro, mas o token
// elevado traz o grupo Administradores (BA) ligado, e o ACE de BA só vale para token elevado.
func criarServidor(nome string) (windows.Handle, error) {
	usuario, err := windows.GetCurrentProcessToken().GetTokenUser()
	if err != nil {
		return 0, err
	}
	sd, err := windows.SecurityDescriptorFromString("D:P(A;;GA;;;" + usuario.User.Sid.String() + ")(A;;GA;;;BA)")
	if err != nil {
		return 0, err
	}
	atributos := windows.SecurityAttributes{SecurityDescriptor: sd}
	atributos.Length = uint32(unsafe.Sizeof(atributos))
	ponteiro, err := windows.UTF16PtrFromString(nome)
	if err != nil {
		return 0, err
	}
	return windows.CreateNamedPipe(ponteiro, windows.PIPE_ACCESS_INBOUND|windows.FILE_FLAG_FIRST_PIPE_INSTANCE|windows.FILE_FLAG_OVERLAPPED,
		windows.PIPE_TYPE_BYTE|windows.PIPE_READMODE_BYTE|windows.PIPE_WAIT|windows.PIPE_REJECT_REMOTE_CLIENTS,
		1, 0, 512, 0, &atributos)
}

type leitura struct {
	token string
	err   error
}

// pedirPeloElevado cria o pipe, abre a instância elevada (UAC) com o nome dele e lê o token que ela escreve. Se o
// elevado não deu certo, ou o token não chega a tempo, desiste da leitura e espera a goroutine terminar.
func pedirPeloElevado(executar func(...string) elevacao.Resultado) (string, Resultado) {
	nome, err := NovoNomeDoCanal()
	if err != nil {
		return "", Falhou
	}
	servidor, err := criarServidor(nome)
	if err != nil {
		return "", Falhou
	}
	defer windows.CloseHandle(servidor)
	evento, err := windows.CreateEvent(nil, 1, 0, nil)
	if err != nil {
		return "", Falhou
	}
	defer windows.CloseHandle(evento)
	desistir, err := windows.CreateEvent(nil, 1, 0, nil)
	if err != nil {
		return "", Falhou
	}
	defer windows.CloseHandle(desistir)
	pipe := pipeServidor{servidor, evento, desistir}
	chegou := make(chan leitura, 1)
	go func() {
		if err := pipe.conectar(); err != nil {
			chegou <- leitura{err: err}
			return
		}
		token, err := LerToken(pipe)
		chegou <- leitura{token, err}
	}()
	// Os handles só fecham (defer) depois de a goroutine responder: com o desistir ligado, ela responde logo.
	desistirELer := func() leitura {
		windows.SetEvent(desistir)
		return <-chegou
	}

	switch executar("--primeiro-acesso", nome) {
	case elevacao.Cancelado:
		desistirELer()
		return "", Cancelado
	case elevacao.Falhou:
		desistirELer()
		return "", Falhou
	}
	var l leitura
	select {
	case l = <-chegou:
	case <-time.After(esperaDoToken):
		l = desistirELer()
	}
	if l.err != nil {
		return "", Falhou
	}
	return l.token, Feito
}
