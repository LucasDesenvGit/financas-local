package autenticacao

import (
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha1" //nolint:gosec // só para ler hash antigo (v2 e v3 com HMAC-SHA1), como o PasswordHasher
	"crypto/sha256"
	"crypto/sha512"
	"crypto/subtle"
	"encoding/base64"
	"encoding/binary"
	"hash"
)

// O hash de senha, no formato que já está no banco: o Go lê e grava no mesmo
// formato, para ninguém precisar trocar a senha.
//
// Versão 3 (a de hoje): 0x01 | PRF (uint32, big-endian) | iterações (uint32) | tamanho do sal (uint32) | sal | chave,
// em Base64. Grava-se PBKDF2 com HMAC-SHA512, 100 mil iterações, sal de 16 bytes e chave de 32 bytes.
// Versão 2 (antiga): 0x00 | sal (16) | chave (32), PBKDF2 com HMAC-SHA1 e mil iterações.
const (
	iteracoesV3  = 100_000
	tamanhoSalV3 = 16
	tamanhoChave = 32
	cabecalhoV3  = 13 // 1 byte de formato e 3 uint32

	prfSHA1   = 0 // KeyDerivationPrf.HMACSHA1
	prfSHA256 = 1 // KeyDerivationPrf.HMACSHA256
	prfSHA512 = 2 // KeyDerivationPrf.HMACSHA512
)

// ResultadoSenha é o resultado da conferência da senha.
type ResultadoSenha int

const (
	SenhaErrada       ResultadoSenha = iota // Failed
	SenhaCerta                              // Success
	SenhaCertaRefazer                       // SuccessRehashNeeded: certa, mas num formato mais fraco que o de hoje
)

// GerarHash faz o hash da senha no formato v3 (HMAC-SHA512, 100 mil iterações, sal aleatório).
func GerarHash(senha string) (string, error) { return gerarHashCom(senha, iteracoesV3) }

// iteracoes é o custo do hash desta autenticação: sempre iteracoesV3, menos num teste do pacote.
func (a *Autenticacao) iteracoes() int {
	if a.iteracoesDaSenha > 0 {
		return a.iteracoesDaSenha
	}
	return iteracoesV3
}

func (a *Autenticacao) gerarHash(senha string) (string, error) {
	return gerarHashCom(senha, a.iteracoes())
}

func (a *Autenticacao) verificarHash(hashBase64, senha string) ResultadoSenha {
	return verificarHashCom(hashBase64, senha, a.iteracoes())
}

// gerarHashCom é o GerarHash com as iterações dadas. O código de produção só passa iteracoesV3 (ver
// Autenticacao.iteracoes); outro valor só entra por teste do mesmo pacote.
func gerarHashCom(senha string, iteracoes int) (string, error) {
	sal := make([]byte, tamanhoSalV3)
	if _, err := rand.Read(sal); err != nil {
		return "", err
	}
	chave, err := pbkdf2.Key(sha512.New, senha, sal, iteracoes, tamanhoChave)
	if err != nil {
		return "", err
	}
	saida := make([]byte, cabecalhoV3+len(sal)+len(chave))
	saida[0] = 0x01
	binary.BigEndian.PutUint32(saida[1:], prfSHA512)
	binary.BigEndian.PutUint32(saida[5:], uint32(iteracoes))
	binary.BigEndian.PutUint32(saida[9:], tamanhoSalV3)
	copy(saida[cabecalhoV3:], sal)
	copy(saida[cabecalhoV3+len(sal):], chave)
	return base64.StdEncoding.EncodeToString(saida), nil
}

// VerificarHash confere a senha com o hash do banco, em tempo constante na comparação da chave. Hash inválido ou de
// formato desconhecido é senha errada.
func VerificarHash(hashBase64, senha string) ResultadoSenha {
	return verificarHashCom(hashBase64, senha, iteracoesV3)
}

// verificarHashCom é o VerificarHash pedindo o v3 refeito se tiver menos que minimoIteracoes (o de hoje é iteracoesV3).
func verificarHashCom(hashBase64, senha string, minimoIteracoes int) ResultadoSenha {
	dados, err := base64.StdEncoding.DecodeString(hashBase64)
	if err != nil || len(dados) == 0 {
		return SenhaErrada
	}
	switch dados[0] {
	case 0x00:
		if verificarV2(dados, senha) {
			return SenhaCertaRefazer // o hash v2 também é refeito
		}
	case 0x01:
		certa, prf, iteracoes := verificarV3(dados, senha)
		if !certa {
			return SenhaErrada
		}
		// Menos iterações que as de hoje, ou PRF mais fraca que SHA-512, pede para refazer o hash.
		if int(iteracoes) < minimoIteracoes || prf != prfSHA512 {
			return SenhaCertaRefazer
		}
		return SenhaCerta
	}
	return SenhaErrada
}

func verificarV2(dados []byte, senha string) bool {
	const sal, chave = 16, 32
	if len(dados) != 1+sal+chave {
		return false
	}
	calculada, err := pbkdf2.Key(sha1.New, senha, dados[1:1+sal], 1000, chave)
	return err == nil && subtle.ConstantTimeCompare(calculada, dados[1+sal:]) == 1
}

func verificarV3(dados []byte, senha string) (certa bool, prf, iteracoes uint32) {
	if len(dados) < cabecalhoV3 {
		return false, 0, 0
	}
	prf = binary.BigEndian.Uint32(dados[1:])
	iteracoes = binary.BigEndian.Uint32(dados[5:])
	tamanhoSal := int(binary.BigEndian.Uint32(dados[9:]))
	// Sal ou chave com menos de 128 bits é recusado.
	if tamanhoSal < 16 || tamanhoSal > len(dados)-cabecalhoV3 || iteracoes == 0 {
		return false, prf, iteracoes
	}
	sal := dados[cabecalhoV3 : cabecalhoV3+tamanhoSal]
	esperada := dados[cabecalhoV3+tamanhoSal:]
	if len(esperada) < 16 {
		return false, prf, iteracoes
	}
	var funcao func() hash.Hash
	switch prf {
	case prfSHA1:
		funcao = sha1.New
	case prfSHA256:
		funcao = sha256.New
	case prfSHA512:
		funcao = sha512.New
	default:
		return false, prf, iteracoes
	}
	calculada, err := pbkdf2.Key(funcao, senha, sal, int(iteracoes), len(esperada))
	if err != nil {
		return false, prf, iteracoes
	}
	return subtle.ConstantTimeCompare(calculada, esperada) == 1, prf, iteracoes
}
